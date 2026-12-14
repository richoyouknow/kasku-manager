package com.kasku.financetracker

import android.Manifest
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.service.notification.NotificationListenerService
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

@CapacitorPlugin(name = "NotificationBridge")
class NotificationBridgePlugin : Plugin() {

    private val isDownloadingApk = AtomicBoolean(false)

    private val downloadHttpClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(120, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .followRedirects(true)
            .followSslRedirects(true)
            .build()
    }

    @PluginMethod
    fun saveConfig(call: PluginCall) {
        val endpointUrl = call.getString("endpointUrl")?.trim().orEmpty()
        val webhookSecret = call.getString("webhookSecret")?.trim()
        val enabled = call.getBoolean("enabled", true) ?: true

        NotificationConfigStore.save(
            context = context,
            endpointUrl = endpointUrl,
            webhookSecret = webhookSecret,
            enabled = enabled
        )
        ListenerWatchdogWorker.schedule(context)
        NotificationKeepAliveService.syncState(context)
        if (NotificationQueueStore.size(context) > 0) {
            WebhookSyncWorker.enqueueNow(context)
        }

        val ret = JSObject().apply {
            put("saved", true)
            put("endpointUrl", NotificationConfigStore.getEndpointUrl(context))
            put("hasSecret", NotificationConfigStore.getWebhookSecret(context).isNotBlank())
        }
        call.resolve(ret)
    }

    @PluginMethod
    fun getConfig(call: PluginCall) {
        val packages = JSArray()
        for (pkg in NotificationConfigStore.ALLOWED_BANK_PACKAGES.keys) {
            packages.put(pkg)
        }
        val recentPackages = JSArray()
        for (pkg in NotificationConfigStore.getRecentPackages(context)) {
            recentPackages.put(pkg)
        }

        val ret = JSObject().apply {
            put("endpointUrl", NotificationConfigStore.getEndpointUrl(context))
            put("hasSecret", NotificationConfigStore.getWebhookSecret(context).isNotBlank())
            put("enabled", NotificationConfigStore.isEnabled(context))
            put("allowedPackages", packages)
            put("recentPackages", recentPackages)
            put("listenerConnected", NotificationConfigStore.isListenerConnected(context))
            put("lastConnectedAt", NotificationConfigStore.getLastConnectedAt(context))
            put("lastNotifSummary", NotificationConfigStore.getLastNotifSummary(context))
            put("lastWebhookStatus", NotificationConfigStore.getLastWebhookStatus(context))
            put("lastWebhookTime", NotificationConfigStore.getLastWebhookTime(context))
            put("pendingQueueCount", NotificationQueueStore.size(context))
            put("keepAliveEnabled", NotificationConfigStore.isKeepAliveEnabled(context))
            put("keepAliveRunning", NotificationKeepAliveService.isRunning)
            put("postNotificationsGranted", hasPostNotificationsPermission())
        }
        call.resolve(ret)
    }

    @PluginMethod
    fun setKeepAlive(call: PluginCall) {
        val enabled = call.getBoolean("enabled", true) ?: true
        NotificationConfigStore.setKeepAliveEnabled(context, enabled)
        ListenerWatchdogWorker.schedule(context)
        NotificationKeepAliveService.syncState(context)

        val ret = JSObject().apply {
            put("enabled", NotificationConfigStore.isKeepAliveEnabled(context))
            put("running", NotificationKeepAliveService.isRunning)
            put("postNotificationsGranted", hasPostNotificationsPermission())
        }
        call.resolve(ret)
    }

    @PluginMethod
    fun flushQueue(call: PluginCall) {
        val pendingBefore = NotificationQueueStore.size(context)
        if (pendingBefore > 0) {
            WebhookSyncWorker.enqueueNow(context)
        }
        val ret = JSObject().apply {
            put("queued", pendingBefore)
            put("triggered", pendingBefore > 0)
        }
        call.resolve(ret)
    }

    @PluginMethod
    fun requestPostNotifications(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            call.resolve(JSObject().apply {
                put("requested", false)
                put("granted", true)
            })
            return
        }

        val alreadyGranted = hasPostNotificationsPermission()
        if (alreadyGranted) {
            call.resolve(JSObject().apply {
                put("requested", false)
                put("granted", true)
            })
            return
        }

        val currentActivity = activity
        if (currentActivity != null) {
            ActivityCompat.requestPermissions(
                currentActivity,
                arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                9042
            )
        } else {
            try {
                val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
            } catch (_: Exception) {
                // Ignore settings launch error
            }
        }

        call.resolve(JSObject().apply {
            put("requested", true)
            put("granted", hasPostNotificationsPermission())
        })
    }

    @PluginMethod
    fun checkPermission(call: PluginCall) {
        val granted = isNotificationServiceEnabled()
        val ret = JSObject().apply {
            put("granted", granted)
            put("listenerConnected", NotificationConfigStore.isListenerConnected(context))
        }
        call.resolve(ret)
    }

    @PluginMethod
    fun rebindService(call: PluginCall) {
        val granted = isNotificationServiceEnabled()
        var requested = false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                NotificationListenerService.requestRebind(
                    ComponentName(context, FinanceNotificationService::class.java)
                )
                requested = true
            } catch (_: Exception) {
                requested = false
            }
        }
        val ret = JSObject().apply {
            put("granted", granted)
            put("requested", requested)
            put("listenerConnected", NotificationConfigStore.isListenerConnected(context))
        }
        call.resolve(ret)
    }

    @PluginMethod
    fun sendTestWebhook(call: PluginCall) {
        val payload = JSONObject().apply {
            put("packageName", "id.co.bankbkemobile.digitalbank")
            put("appName", "SeaBank")
            put("title", call.getString("title")?.trim().takeUnless { it.isNullOrEmpty() } ?: "Tes Koneksi Listener Android")
            put("text", call.getString("text")?.trim().takeUnless { it.isNullOrEmpty() } ?: "Perangkat Android berhasil terhubung ke webhook KasKu.")
            put("timestamp", System.currentTimeMillis())
        }

        NotificationConfigStore.recordLastNotifSummary(
            context,
            "Tes Android | ${payload.optString("title")}"
        )

        FinanceNotificationService.sendWebhookPayload(context, "SeaBank", payload) { ok, detail ->
            val ret = JSObject().apply {
                put("ok", ok)
                put("detail", detail)
            }
            call.resolve(ret)
        }
    }

    @PluginMethod
    fun openNotificationSettings(call: PluginCall) {
        try {
            val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            val ret = JSObject().apply { put("opened", true) }
            call.resolve(ret)
        } catch (e: Exception) {
            call.reject("Gagal membuka halaman Notification Access: ${e.message}")
        }
    }

    @PluginMethod
    fun openBatterySettings(call: PluginCall) {
        try {
            val intent = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            val ret = JSObject().apply { put("opened", true) }
            call.resolve(ret)
        } catch (_: Exception) {
            try {
                val fallback = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = Uri.fromParts("package", context.packageName, null)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(fallback)
                val ret = JSObject().apply { put("opened", true) }
                call.resolve(ret)
            } catch (e: Exception) {
                call.reject("Gagal membuka pengaturan baterai: ${e.message}")
            }
        }
    }

    @PluginMethod
    fun getAppVersion(call: PluginCall) {
        try {
            val pInfo = context.packageManager.getPackageInfo(context.packageName, 0)
            val versionCode = PackageInfoCompat.getLongVersionCode(pInfo)
            val versionName = pInfo.versionName ?: "1.0"
            val ret = JSObject().apply {
                put("versionCode", versionCode.toInt())
                put("versionName", versionName)
            }
            call.resolve(ret)
        } catch (e: Exception) {
            call.reject("Gagal membaca versi aplikasi: ${e.message}")
        }
    }

    @PluginMethod
    fun canInstallPackages(call: PluginCall) {
        val granted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.packageManager.canRequestPackageInstalls()
        } else {
            true
        }
        val ret = JSObject().apply {
            put("granted", granted)
        }
        call.resolve(ret)
    }

    @PluginMethod
    fun downloadAndInstallApk(call: PluginCall) {
        val url = call.getString("url")?.trim().orEmpty()
        if (url.isEmpty() || (!url.startsWith("http://") && !url.startsWith("https://"))) {
            call.reject("URL unduhan APK tidak valid.")
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.packageManager.canRequestPackageInstalls()) {
            try {
                val intent = Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${context.packageName}")
                ).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
            } catch (_: Exception) {
                try {
                    val fallback = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                        data = Uri.fromParts("package", context.packageName, null)
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    context.startActivity(fallback)
                } catch (_: Exception) {
                    // Ignore settings launch error and still prompt user
                }
            }
            val ret = JSObject().apply {
                put("status", "permission_required")
                put(
                    "message",
                    "Aktifkan izin 'Izinkan dari sumber ini' untuk KasKu, lalu ketuk Update Sekarang sekali lagi."
                )
            }
            call.resolve(ret)
            return
        }

        if (!isDownloadingApk.compareAndSet(false, true)) {
            val ret = JSObject().apply {
                put("status", "busy")
                put("message", "Unduhan pembaruan sedang berjalan.")
            }
            call.resolve(ret)
            return
        }

        Thread {
            try {
                val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
                val apkFile = File(updatesDir, "KasKu-update.apk")
                if (apkFile.exists()) {
                    apkFile.delete()
                }

                val request = Request.Builder()
                    .url(url)
                    .get()
                    .build()

                downloadHttpClient.newCall(request).execute().use { response ->
                    if (!response.isSuccessful) {
                        throw IllegalStateException("Server mengembalikan HTTP ${response.code}")
                    }
                    val contentType = response.header("Content-Type").orEmpty().lowercase()
                    if (contentType.contains("text/html")) {
                        throw IllegalStateException("Respons server bukan file APK yang valid.")
                    }

                    val body = response.body
                        ?: throw IllegalStateException("Isi respons unduhan kosong.")
                    val contentLength = body.contentLength()

                    body.byteStream().use { input ->
                        FileOutputStream(apkFile).use { output ->
                            val buffer = ByteArray(8192)
                            var totalRead = 0L
                            var lastEmittedPercent = -1

                            while (true) {
                                val read = input.read(buffer)
                                if (read == -1) break
                                output.write(buffer, 0, read)
                                totalRead += read

                                if (contentLength > 0L) {
                                    val percent = ((totalRead * 100L) / contentLength)
                                        .toInt()
                                        .coerceIn(0, 100)
                                    if (percent >= lastEmittedPercent + 2 || percent == 100) {
                                        lastEmittedPercent = percent
                                        val progressData = JSObject().apply {
                                            put("percent", percent)
                                            put("downloadedBytes", totalRead)
                                            put("totalBytes", contentLength)
                                        }
                                        notifyListeners("apkDownloadProgress", progressData)
                                    }
                                }
                            }
                            output.flush()
                        }
                    }
                }

                val fileLength = apkFile.length()
                if (fileLength <= 100_000L) {
                    apkFile.delete()
                    throw IllegalStateException("File APK terlalu kecil atau rusak ($fileLength byte).")
                }

                val magic = ByteArray(2)
                val headerRead = FileInputStream(apkFile).use { it.read(magic) }
                if (headerRead < 2 || magic[0] != 0x50.toByte() || magic[1] != 0x4B.toByte()) {
                    apkFile.delete()
                    throw IllegalStateException("File yang diunduh bukan arsip APK yang valid.")
                }

                val apkUri = FileProvider.getUriForFile(
                    context,
                    "${context.packageName}.fileprovider",
                    apkFile
                )

                val installIntent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(apkUri, "application/vnd.android.package-archive")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                context.startActivity(installIntent)

                val ret = JSObject().apply {
                    put("status", "installing")
                    put("fileSize", fileLength)
                }
                call.resolve(ret)
            } catch (e: Exception) {
                call.reject("Gagal mengunduh pembaruan APK: ${e.message ?: "kesalahan tidak diketahui"}")
            } finally {
                isDownloadingApk.set(false)
            }
        }.start()
    }

    private fun hasPostNotificationsPermission(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return true
        }
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
    }

    private fun isNotificationServiceEnabled(): Boolean {
        return NotificationConfigStore.isNotificationServiceEnabled(context)
    }
}

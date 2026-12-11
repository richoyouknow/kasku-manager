package com.kasku.financetracker

import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.service.notification.NotificationListenerService
import androidx.core.content.pm.PackageInfoCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject

@CapacitorPlugin(name = "NotificationBridge")
class NotificationBridgePlugin : Plugin() {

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

        val ret = JSObject().apply {
            put("endpointUrl", NotificationConfigStore.getEndpointUrl(context))
            put("hasSecret", NotificationConfigStore.getWebhookSecret(context).isNotBlank())
            put("enabled", NotificationConfigStore.isEnabled(context))
            put("allowedPackages", packages)
            put("listenerConnected", NotificationConfigStore.isListenerConnected(context))
            put("lastConnectedAt", NotificationConfigStore.getLastConnectedAt(context))
            put("lastNotifSummary", NotificationConfigStore.getLastNotifSummary(context))
            put("lastWebhookStatus", NotificationConfigStore.getLastWebhookStatus(context))
            put("lastWebhookTime", NotificationConfigStore.getLastWebhookTime(context))
        }
        call.resolve(ret)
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

    private fun isNotificationServiceEnabled(): Boolean {
        val enabledListeners = Settings.Secure.getString(
            context.contentResolver,
            "enabled_notification_listeners"
        ) ?: return false

        val expectedComponent = ComponentName(
            context,
            FinanceNotificationService::class.java
        ).flattenToString()

        return enabledListeners.split(":").any { entry ->
            entry.equals(expectedComponent, ignoreCase = true) ||
                entry.contains(context.packageName, ignoreCase = true)
        }
    }
}

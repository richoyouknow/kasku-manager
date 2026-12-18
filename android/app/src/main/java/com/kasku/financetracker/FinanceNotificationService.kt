package com.kasku.financetracker

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

class FinanceNotificationService : NotificationListenerService() {

    companion object {
        private const val TAG = "FinanceNotifService"
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()

        private val httpClient: OkHttpClient by lazy {
            OkHttpClient.Builder()
                .connectTimeout(15, TimeUnit.SECONDS)
                .readTimeout(25, TimeUnit.SECONDS)
                .writeTimeout(15, TimeUnit.SECONDS)
                .build()
        }

        fun sendWebhookPayload(
            context: Context,
            appLabel: String,
            payload: JSONObject,
            onComplete: ((Boolean, String) -> Unit)? = null
        ) {
            val appCtx = context.applicationContext
            val endpointUrl = NotificationConfigStore.getEndpointUrl(appCtx)
            val webhookSecret = NotificationConfigStore.getWebhookSecret(appCtx)

            if (endpointUrl.isBlank() || webhookSecret.isBlank()) {
                val msg = "WEBHOOK_SECRET belum tersimpan di aplikasi Android."
                Log.w(TAG, msg)
                NotificationConfigStore.recordWebhookResult(appCtx, "Gagal: $msg")
                onComplete?.invoke(false, msg)
                return
            }

            val payloadJson = payload.toString()

            fun executeAttempt(attempt: Int) {
                val request = Request.Builder()
                    .url(endpointUrl)
                    .addHeader("Authorization", "Bearer $webhookSecret")
                    .addHeader("Content-Type", "application/json")
                    .post(payloadJson.toRequestBody(JSON_MEDIA_TYPE))
                    .build()

                httpClient.newCall(request).enqueue(object : Callback {
                    override fun onFailure(call: Call, e: IOException) {
                        if (attempt < 2) {
                            Log.w(TAG, "Percobaan $attempt gagal untuk $appLabel, mengulang: ${e.message}")
                            executeAttempt(attempt + 1)
                            return
                        }
                        val errMsg = "Error jaringan: ${e.message ?: "timeout"}"
                        Log.e(TAG, "Gagal mengirim notifikasi $appLabel ke webhook: $errMsg")
                        NotificationConfigStore.recordWebhookResult(appCtx, errMsg)
                        onComplete?.invoke(false, errMsg)
                    }

                    override fun onResponse(call: Call, response: Response) {
                        response.use { res ->
                            val code = res.code
                            val bodyPreview = res.body?.string().orEmpty().trim().take(140)
                            if (!res.isSuccessful && code >= 500 && attempt < 2) {
                                Log.w(TAG, "HTTP $code untuk $appLabel, mencoba ulang...")
                                executeAttempt(attempt + 1)
                                return
                            }

                            val statusText = if (bodyPreview.isNotEmpty()) {
                                "HTTP $code: $bodyPreview"
                            } else {
                                "HTTP $code (${res.message})"
                            }
                            Log.d(TAG, "Webhook $appLabel selesai -> $statusText")
                            NotificationConfigStore.recordWebhookResult(appCtx, statusText)
                            onComplete?.invoke(res.isSuccessful, statusText)
                        }
                    }
                })
            }

            executeAttempt(1)
        }
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        NotificationConfigStore.recordListenerConnected(applicationContext, true)
        ListenerWatchdogWorker.schedule(applicationContext)
        NotificationKeepAliveService.syncState(applicationContext)
        if (NotificationQueueStore.size(applicationContext) > 0) {
            WebhookSyncWorker.enqueueNow(applicationContext)
        }
        Log.i(TAG, "NotificationListenerService terhubung ke sistem Android.")
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        NotificationConfigStore.recordListenerConnected(applicationContext, false)
        Log.w(TAG, "NotificationListenerService terputus, meminta rebind...")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                requestRebind(ComponentName(this, FinanceNotificationService::class.java))
            } catch (e: Exception) {
                Log.e(TAG, "Gagal memanggil requestRebind: ${e.message}")
            }
        }
    }

    private fun extractBodyText(extras: Bundle, notification: Notification): String {
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim().orEmpty()
        val shortText = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim().orEmpty()
        val subText = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()?.trim().orEmpty()
        val lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
            ?.mapNotNull { it?.toString()?.trim()?.takeIf(String::isNotEmpty) }
            .orEmpty()

        val parts = linkedSetOf<String>()
        if (bigText.isNotEmpty()) {
            parts.add(bigText)
        } else if (shortText.isNotEmpty()) {
            parts.add(shortText)
        }

        if (lines.isNotEmpty()) {
            val joinedLines = lines.joinToString(" | ")
            if (joinedLines.isNotEmpty() && parts.none { it.contains(joinedLines) }) {
                parts.add(joinedLines)
            }
        }

        if (subText.isNotEmpty() && parts.none { it.contains(subText) }) {
            parts.add(subText)
        }

        if (parts.isEmpty()) {
            val ticker = notification.tickerText?.toString()?.trim().orEmpty()
            if (ticker.isNotEmpty()) {
                parts.add(ticker)
            }
        }

        return parts.joinToString(" - ").trim()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return

        val packageName = sbn.packageName?.trim() ?: return
        if (
            packageName == applicationContext.packageName ||
            packageName == "android" ||
            packageName == "com.android.systemui"
        ) {
            return
        }

        val notification = sbn.notification ?: return
        if ((notification.flags and Notification.FLAG_ONGOING_EVENT) != 0) return

        NotificationConfigStore.recordRecentPackage(applicationContext, packageName)

        val appLabel = NotificationConfigStore.ALLOWED_BANK_PACKAGES[packageName] ?: return

        if (!NotificationConfigStore.isEnabled(applicationContext)) {
            return
        }

        val extras = notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim()
            ?: extras.getCharSequence(Notification.EXTRA_TITLE_BIG)?.toString()?.trim()
            ?: ""
        val bodyText = extractBodyText(extras, notification)

        if (title.isEmpty() && bodyText.isEmpty()) return

        val hasRupiah = Regex(
            """\b(?:rp\.?|idr)\s*\d|\b(?:sebesar|senilai|nominal|sejumlah)\s+\d""",
            RegexOption.IGNORE_CASE
        ).containsMatchIn("$title $bodyText")
        if ((notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0 && !hasRupiah) {
            return
        }

        NotificationConfigStore.recordListenerConnected(applicationContext, true)
        NotificationConfigStore.recordLastNotifSummary(
            applicationContext,
            "$appLabel | ${listOf(title, bodyText).filter { it.isNotEmpty() }.joinToString(" - ")}"
        )

        val payload = JSONObject().apply {
            put("packageName", packageName)
            put("appName", appLabel)
            put("title", title)
            put("text", bodyText)
            put("timestamp", sbn.postTime)
        }

        val queueSize = NotificationQueueStore.enqueue(applicationContext, appLabel, payload)
        NotificationConfigStore.recordWebhookResult(
            applicationContext,
            "Masuk antrean ($queueSize item), mengirim $appLabel..."
        )
        WebhookSyncWorker.enqueueNow(applicationContext)
    }
}

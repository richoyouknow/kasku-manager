package com.kasku.financetracker

import android.app.Notification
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
                .readTimeout(20, TimeUnit.SECONDS)
                .writeTimeout(15, TimeUnit.SECONDS)
                .build()
        }
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return

        val packageName = sbn.packageName ?: return
        val appLabel = NotificationConfigStore.ALLOWED_BANK_PACKAGES[packageName] ?: return

        if (!NotificationConfigStore.isEnabled(applicationContext)) {
            return
        }

        val notification = sbn.notification ?: return
        // Abaikan notifikasi ongoing atau ringkasan grup untuk mencegah kirim ganda
        if ((notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return
        if ((notification.flags and Notification.FLAG_ONGOING_EVENT) != 0) return

        val extras = notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
        val shortText = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim().orEmpty()
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim().orEmpty()

        val bodyText = when {
            bigText.isNotEmpty() -> bigText
            shortText.isNotEmpty() -> shortText
            else -> ""
        }

        if (title.isEmpty() && bodyText.isEmpty()) return

        val endpointUrl = NotificationConfigStore.getEndpointUrl(applicationContext)
        val webhookSecret = NotificationConfigStore.getWebhookSecret(applicationContext)
        if (endpointUrl.isBlank() || webhookSecret.isBlank()) {
            Log.w(TAG, "Endpoint URL atau WEBHOOK_SECRET belum diatur di SharedPreferences.")
            return
        }

        val payload = JSONObject().apply {
            put("packageName", packageName)
            put("appName", appLabel)
            put("title", title)
            put("text", bodyText)
            put("timestamp", sbn.postTime)
        }

        val request = Request.Builder()
            .url(endpointUrl)
            .addHeader("Authorization", "Bearer $webhookSecret")
            .addHeader("Content-Type", "application/json")
            .post(payload.toString().toRequestBody(JSON_MEDIA_TYPE))
            .build()

        // Pengiriman HTTP asinkron agar tidak memblokir thread sistem Android
        httpClient.newCall(request).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                Log.e(TAG, "Gagal mengirim notifikasi $appLabel ke webhook: ${e.message}")
            }

            override fun onResponse(call: Call, response: Response) {
                response.use {
                    Log.d(TAG, "Webhook $appLabel selesai dengan HTTP ${it.code}")
                }
            }
        })
    }
}

package com.kasku.financetracker

import android.content.Context
import android.util.Log
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

class WebhookSyncWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : Worker(appContext, workerParams) {

    companion object {
        private const val TAG = "WebhookSyncWorker"
        const val UNIQUE_WORK_NAME = "kasku_flush_webhook_queue"
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()

        private val httpClient: OkHttpClient by lazy {
            OkHttpClient.Builder()
                .connectTimeout(15, TimeUnit.SECONDS)
                .readTimeout(25, TimeUnit.SECONDS)
                .writeTimeout(15, TimeUnit.SECONDS)
                .build()
        }

        @JvmStatic
        fun enqueueNow(context: Context) {
            try {
                val constraints = Constraints.Builder()
                    .setRequiredNetworkType(NetworkType.CONNECTED)
                    .build()

                val request = OneTimeWorkRequest.Builder(WebhookSyncWorker::class.java)
                    .setConstraints(constraints)
                    .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
                    .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                    .build()

                WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
                    UNIQUE_WORK_NAME,
                    ExistingWorkPolicy.REPLACE,
                    request
                )
            } catch (e: Exception) {
                Log.e(TAG, "Gagal menjadwalkan WebhookSyncWorker: ${e.message}")
            }
        }
    }

    override fun doWork(): Result {
        val items = NotificationQueueStore.peekAll(applicationContext)
        if (items.isEmpty()) {
            return Result.success()
        }

        val endpointUrl = NotificationConfigStore.getEndpointUrl(applicationContext)
        val webhookSecret = NotificationConfigStore.getWebhookSecret(applicationContext)

        if (endpointUrl.isBlank() || webhookSecret.isBlank()) {
            NotificationConfigStore.recordWebhookResult(
                applicationContext,
                "Menunggu WEBHOOK_SECRET tersinkron di aplikasi"
            )
            return Result.retry()
        }

        var needsRetry = false

        for (item in items) {
            try {
                val request = Request.Builder()
                    .url(endpointUrl)
                    .addHeader("Authorization", "Bearer $webhookSecret")
                    .addHeader("Content-Type", "application/json")
                    .post(item.payload.toString().toRequestBody(JSON_MEDIA_TYPE))
                    .build()

                httpClient.newCall(request).execute().use { res ->
                    val code = res.code
                    val bodyPreview = res.body?.string().orEmpty().trim().take(120)

                    when {
                        res.isSuccessful -> {
                            NotificationQueueStore.removeById(applicationContext, item.id)
                            NotificationConfigStore.recordWebhookResult(
                                applicationContext,
                                "HTTP $code: terkirim (${item.appLabel})"
                            )
                        }
                        code == 400 -> {
                            NotificationQueueStore.removeById(applicationContext, item.id)
                            NotificationConfigStore.recordWebhookResult(
                                applicationContext,
                                "HTTP 400: payload ditolak (${item.appLabel})"
                            )
                        }
                        else -> {
                            NotificationQueueStore.incrementAttempt(applicationContext, item.id)
                            val detail = if (bodyPreview.isNotEmpty()) bodyPreview else res.message
                            NotificationConfigStore.recordWebhookResult(
                                applicationContext,
                                "HTTP $code: antre ulang (${item.appLabel}) $detail"
                            )
                            needsRetry = true
                        }
                    }
                }
            } catch (e: Exception) {
                NotificationQueueStore.incrementAttempt(applicationContext, item.id)
                NotificationConfigStore.recordWebhookResult(
                    applicationContext,
                    "Antre ulang (${item.appLabel}): ${e.message ?: "jaringan tidak tersedia"}"
                )
                needsRetry = true
            }
        }

        return if (needsRetry && NotificationQueueStore.size(applicationContext) > 0) {
            Result.retry()
        } else {
            Result.success()
        }
    }
}

package com.kasku.financetracker

import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.service.notification.NotificationListenerService
import android.util.Log
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

class ListenerWatchdogWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : Worker(appContext, workerParams) {

    companion object {
        private const val TAG = "ListenerWatchdogWorker"
        const val UNIQUE_WORK_NAME = "kasku_listener_watchdog"

        @JvmStatic
        fun schedule(context: Context) {
            try {
                val request = PeriodicWorkRequest.Builder(
                    ListenerWatchdogWorker::class.java,
                    15,
                    TimeUnit.MINUTES
                ).build()

                WorkManager.getInstance(context.applicationContext).enqueueUniquePeriodicWork(
                    UNIQUE_WORK_NAME,
                    ExistingPeriodicWorkPolicy.KEEP,
                    request
                )
            } catch (e: Exception) {
                Log.e(TAG, "Gagal menjadwalkan ListenerWatchdogWorker: ${e.message}")
            }
        }
    }

    override fun doWork(): Result {
        if (
            NotificationConfigStore.isEnabled(applicationContext) &&
            NotificationConfigStore.isNotificationServiceEnabled(applicationContext)
        ) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                try {
                    NotificationListenerService.requestRebind(
                        ComponentName(applicationContext, FinanceNotificationService::class.java)
                    )
                } catch (e: Exception) {
                    Log.w(TAG, "requestRebind watchdog gagal: ${e.message}")
                }
            }
        }

        NotificationKeepAliveService.syncState(applicationContext)

        if (NotificationQueueStore.size(applicationContext) > 0) {
            WebhookSyncWorker.enqueueNow(applicationContext)
        }

        return Result.success()
    }
}

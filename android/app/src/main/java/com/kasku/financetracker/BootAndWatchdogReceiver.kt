package com.kasku.financetracker

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.service.notification.NotificationListenerService
import android.util.Log

class BootAndWatchdogReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "BootWatchdogReceiver"
    }

    override fun onReceive(context: Context?, intent: Intent?) {
        if (context == null || intent == null) return
        val action = intent.action ?: return

        if (
            action != Intent.ACTION_BOOT_COMPLETED &&
            action != Intent.ACTION_LOCKED_BOOT_COMPLETED &&
            action != Intent.ACTION_MY_PACKAGE_REPLACED
        ) {
            return
        }

        val appCtx = context.applicationContext
        try {
            ListenerWatchdogWorker.schedule(appCtx)

            if (
                NotificationConfigStore.isEnabled(appCtx) &&
                NotificationConfigStore.isNotificationServiceEnabled(appCtx)
            ) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    try {
                        NotificationListenerService.requestRebind(
                            ComponentName(appCtx, FinanceNotificationService::class.java)
                        )
                    } catch (e: Exception) {
                        Log.w(TAG, "requestRebind setelah boot gagal: ${e.message}")
                    }
                }
                NotificationKeepAliveService.syncState(appCtx)
            }

            if (NotificationQueueStore.size(appCtx) > 0) {
                WebhookSyncWorker.enqueueNow(appCtx)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Gagal memproses broadcast $action: ${e.message}")
        }
    }
}

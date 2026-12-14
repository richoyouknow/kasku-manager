package com.kasku.financetracker

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

class NotificationKeepAliveService : Service() {

    companion object {
        private const val TAG = "KeepAliveService"
        private const val CHANNEL_ID = "kasku_keepalive"
        private const val CHANNEL_NAME = "Pemantau Transaksi KasKu"
        private const val NOTIFICATION_ID = 1042

        @Volatile
        var isRunning: Boolean = false
            private set

        @JvmStatic
        fun start(context: Context) {
            try {
                val appCtx = context.applicationContext
                val intent = Intent(appCtx, NotificationKeepAliveService::class.java)
                ContextCompat.startForegroundService(appCtx, intent)
            } catch (e: Exception) {
                Log.w(TAG, "Tidak dapat memulai NotificationKeepAliveService: ${e.message}")
            }
        }

        @JvmStatic
        fun stop(context: Context) {
            try {
                val appCtx = context.applicationContext
                appCtx.stopService(Intent(appCtx, NotificationKeepAliveService::class.java))
            } catch (e: Exception) {
                Log.w(TAG, "Gagal menghentikan NotificationKeepAliveService: ${e.message}")
            }
        }

        @JvmStatic
        fun syncState(context: Context) {
            val appCtx = context.applicationContext
            val shouldRun = NotificationConfigStore.isEnabled(appCtx) &&
                NotificationConfigStore.isKeepAliveEnabled(appCtx) &&
                NotificationConfigStore.isNotificationServiceEnabled(appCtx)
            if (shouldRun) {
                start(appCtx)
            } else {
                stop(appCtx)
            }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        ensureNotificationChannel()

        val launchIntent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        val pendingIntentFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        val pendingIntent = PendingIntent.getActivity(this, 0, launchIntent, pendingIntentFlags)

        val notification: Notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("KasKu aktif memantau transaksi")
            .setContentText("Notifikasi bank dan e-Wallet dipantau otomatis")
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setContentIntent(pendingIntent)
            .build()

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                )
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
            isRunning = true
            ListenerWatchdogWorker.schedule(applicationContext)
            return START_STICKY
        } catch (e: Exception) {
            isRunning = false
            Log.e(TAG, "startForeground ditolak sistem: ${e.message}")
            stopSelf()
            return START_NOT_STICKY
        }
    }

    override fun onDestroy() {
        isRunning = false
        super.onDestroy()
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java) ?: return
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return

        val channel = NotificationChannel(
            CHANNEL_ID,
            CHANNEL_NAME,
            NotificationManager.IMPORTANCE_MIN
        ).apply {
            description = "Menjaga layanan pemantau notifikasi transaksi KasKu tetap aktif"
            setShowBadge(false)
            enableLights(false)
            enableVibration(false)
        }
        manager.createNotificationChannel(channel)
    }
}

package com.kasku.financetracker

import android.content.ComponentName
import android.content.Context
import android.content.SharedPreferences
import android.provider.Settings

object NotificationConfigStore {
    private const val PREFS_NAME = "kasku_notif_config"
    private const val KEY_ENDPOINT_URL = "api_endpoint_url"
    private const val KEY_WEBHOOK_SECRET = "webhook_secret"
    private const val KEY_ENABLED = "service_enabled"
    private const val KEY_LISTENER_CONNECTED = "listener_connected"
    private const val KEY_LAST_CONNECTED_AT = "last_connected_at"
    private const val KEY_LAST_NOTIF_SUMMARY = "last_notif_summary"
    private const val KEY_LAST_WEBHOOK_STATUS = "last_webhook_status"
    private const val KEY_LAST_WEBHOOK_TIME = "last_webhook_time"
    private const val KEY_RECENT_PACKAGES = "recent_notif_packages"
    private const val KEY_KEEP_ALIVE_ENABLED = "keep_alive_enabled"

    const val DEFAULT_ENDPOINT_URL = "https://kasku-manager.vercel.app/api/webhook/notif"

    /**
     * Daftar paket aplikasi bank & e-Wallet Indonesia yang diizinkan untuk ditangkap.
     */
    val ALLOWED_BANK_PACKAGES: Map<String, String> = mapOf(
        "com.bca" to "BCA",
        "com.bca.mybca" to "BCA",
        "com.bca.mybca.omni.android" to "BCA",
        "com.bcadigital.blu" to "blu BCA",
        "id.bmri.livin" to "Mandiri",
        "com.bankmandiri.mandirionline" to "Mandiri",
        "id.co.bri.brimo" to "BRI",
        "src.com.bni" to "BNI",
        "id.bni.wondr" to "BNI",
        "id.co.bankbkemobile.digitalbank" to "SeaBank",
        "com.gojek.app" to "GoPay",
        "com.gojek.gopay" to "GoPay",
        "com.gojek.gopaymerchant" to "GoPay",
        "ovo.id" to "OVO",
        "id.dana" to "DANA",
        "com.shopee.id" to "ShopeePay",
        "com.shopeepay.id" to "ShopeePay",
        "com.shopee.pay.id" to "ShopeePay",
        "com.airpay.id" to "ShopeePay",
        "com.jago.digitalBanking" to "Bank Jago",
        "com.bsm.activity2" to "BSI",
        "id.co.bankbsi.byond" to "BSI",
        "com.btpn.dc" to "Jenius",
        "com.bnc.finance" to "Bank Neo",
        "id.co.cimbniaga.mobile.android" to "CIMB Niaga",
        "id.flip" to "Flip",
        "net.myinfosys.PermataMobileX" to "Permata",
        "com.ocbc.mobile" to "OCBC"
    )

    private fun prefs(context: Context): SharedPreferences {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    }

    fun save(
        context: Context,
        endpointUrl: String,
        webhookSecret: String?,
        enabled: Boolean
    ) {
        val cleanUrl = endpointUrl.trim().ifEmpty { DEFAULT_ENDPOINT_URL }
        val editor = prefs(context).edit()
            .putString(KEY_ENDPOINT_URL, cleanUrl)
            .putBoolean(KEY_ENABLED, enabled)

        if (!webhookSecret.isNullOrBlank()) {
            editor.putString(KEY_WEBHOOK_SECRET, webhookSecret.trim())
        }
        editor.apply()
    }

    fun getEndpointUrl(context: Context): String {
        val saved = prefs(context).getString(KEY_ENDPOINT_URL, "")?.trim().orEmpty()
        return saved.ifEmpty { DEFAULT_ENDPOINT_URL }
    }

    fun getWebhookSecret(context: Context): String {
        return prefs(context).getString(KEY_WEBHOOK_SECRET, "")?.trim() ?: ""
    }

    fun isEnabled(context: Context): Boolean {
        return prefs(context).getBoolean(KEY_ENABLED, true)
    }

    fun recordListenerConnected(context: Context, connected: Boolean) {
        val editor = prefs(context).edit()
            .putBoolean(KEY_LISTENER_CONNECTED, connected)
        if (connected) {
            editor.putLong(KEY_LAST_CONNECTED_AT, System.currentTimeMillis())
        }
        editor.apply()
    }

    fun isListenerConnected(context: Context): Boolean {
        return prefs(context).getBoolean(KEY_LISTENER_CONNECTED, false)
    }

    fun getLastConnectedAt(context: Context): Long {
        return prefs(context).getLong(KEY_LAST_CONNECTED_AT, 0L)
    }

    fun recordLastNotifSummary(context: Context, summary: String) {
        prefs(context).edit()
            .putString(KEY_LAST_NOTIF_SUMMARY, summary.take(180))
            .apply()
    }

    fun getLastNotifSummary(context: Context): String {
        return prefs(context).getString(KEY_LAST_NOTIF_SUMMARY, "") ?: ""
    }

    fun recordWebhookResult(context: Context, status: String) {
        prefs(context).edit()
            .putString(KEY_LAST_WEBHOOK_STATUS, status.take(200))
            .putLong(KEY_LAST_WEBHOOK_TIME, System.currentTimeMillis())
            .apply()
    }

    fun getLastWebhookStatus(context: Context): String {
        return prefs(context).getString(KEY_LAST_WEBHOOK_STATUS, "") ?: ""
    }

    fun getLastWebhookTime(context: Context): Long {
        return prefs(context).getLong(KEY_LAST_WEBHOOK_TIME, 0L)
    }

    fun recordRecentPackage(context: Context, pkg: String) {
        val cleanPkg = pkg.trim()
        if (cleanPkg.isEmpty()) return
        val existing = getRecentPackages(context).filterNot { it == cleanPkg }
        val updated = (listOf(cleanPkg) + existing).take(8)
        prefs(context).edit()
            .putString(KEY_RECENT_PACKAGES, updated.joinToString(","))
            .apply()
    }

    fun getRecentPackages(context: Context): List<String> {
        val raw = prefs(context).getString(KEY_RECENT_PACKAGES, "") ?: ""
        return raw.split(",").map { it.trim() }.filter { it.isNotEmpty() }
    }

    fun setKeepAliveEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_KEEP_ALIVE_ENABLED, enabled).apply()
    }

    fun isKeepAliveEnabled(context: Context): Boolean {
        return prefs(context).getBoolean(KEY_KEEP_ALIVE_ENABLED, true)
    }

    fun isNotificationServiceEnabled(context: Context): Boolean {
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

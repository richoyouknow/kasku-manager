package com.kasku.financetracker

import android.content.Context
import android.content.SharedPreferences

object NotificationConfigStore {
    private const val PREFS_NAME = "kasku_notif_config"
    private const val KEY_ENDPOINT_URL = "api_endpoint_url"
    private const val KEY_WEBHOOK_SECRET = "webhook_secret"
    private const val KEY_ENABLED = "service_enabled"

    /**
     * Daftar paket aplikasi bank & e-Wallet Indonesia yang diizinkan untuk ditangkap.
     */
    val ALLOWED_BANK_PACKAGES: Map<String, String> = mapOf(
        "com.bca" to "BCA",
        "com.bca.mybca.omni.android" to "BCA",
        "id.bmri.livin" to "Mandiri",
        "com.bankmandiri.mandirionline" to "Mandiri",
        "id.co.bri.brimo" to "BRI",
        "src.com.bni" to "BNI",
        "id.bni.wondr" to "BNI",
        "id.co.bankbkemobile.digitalbank" to "SeaBank",
        "com.gojek.app" to "GoPay",
        "com.gojek.gopay" to "GoPay",
        "ovo.id" to "OVO",
        "id.dana" to "DANA",
        "com.shopee.id" to "ShopeePay",
        "com.shopeepay.id" to "ShopeePay"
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
        val editor = prefs(context).edit()
            .putString(KEY_ENDPOINT_URL, endpointUrl.trim())
            .putBoolean(KEY_ENABLED, enabled)

        if (!webhookSecret.isNullOrBlank()) {
            editor.putString(KEY_WEBHOOK_SECRET, webhookSecret.trim())
        }
        editor.apply()
    }

    fun getEndpointUrl(context: Context): String {
        return prefs(context).getString(KEY_ENDPOINT_URL, "") ?: ""
    }

    fun getWebhookSecret(context: Context): String {
        return prefs(context).getString(KEY_WEBHOOK_SECRET, "") ?: ""
    }

    fun isEnabled(context: Context): Boolean {
        return prefs(context).getBoolean(KEY_ENABLED, true)
    }
}

package com.kasku.financetracker

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

data class QueuedWebhookItem(
    val id: String,
    val appLabel: String,
    val payload: JSONObject,
    val createdAt: Long,
    val attempts: Int
)

object NotificationQueueStore {
    private const val PREFS_NAME = "kasku_notif_queue"
    private const val KEY_ITEMS = "pending_items"
    private const val MAX_ITEMS = 100
    private const val MAX_AGE_MS = 72L * 60L * 60L * 1000L
    private const val MAX_ATTEMPTS = 12

    private fun prefs(context: Context): SharedPreferences {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    }

    private fun loadPrunedArray(context: Context): JSONArray {
        val raw = prefs(context).getString(KEY_ITEMS, "[]") ?: "[]"
        val parsed = try {
            JSONArray(raw)
        } catch (_: Exception) {
            JSONArray()
        }

        val now = System.currentTimeMillis()
        val kept = ArrayList<JSONObject>()
        for (i in 0 until parsed.length()) {
            val obj = parsed.optJSONObject(i) ?: continue
            val id = obj.optString("id").trim()
            val appLabel = obj.optString("appLabel").trim()
            val payload = obj.optJSONObject("payload") ?: continue
            val createdAt = obj.optLong("createdAt", 0L)
            val attempts = obj.optInt("attempts", 0)
            if (id.isEmpty() || appLabel.isEmpty()) continue
            if (createdAt > 0L && now - createdAt > MAX_AGE_MS) continue
            if (attempts >= MAX_ATTEMPTS) continue
            kept.add(obj)
        }

        val trimmed = if (kept.size > MAX_ITEMS) {
            kept.subList(kept.size - MAX_ITEMS, kept.size)
        } else {
            kept
        }

        val result = JSONArray()
        for (obj in trimmed) {
            result.put(obj)
        }
        return result
    }

    private fun saveArray(context: Context, arr: JSONArray) {
        prefs(context).edit().putString(KEY_ITEMS, arr.toString()).commit()
    }

    @Synchronized
    fun enqueue(context: Context, appLabel: String, payload: JSONObject): Int {
        val arr = loadPrunedArray(context)
        val entry = JSONObject().apply {
            put("id", UUID.randomUUID().toString())
            put("appLabel", appLabel)
            put("payload", payload)
            put("createdAt", System.currentTimeMillis())
            put("attempts", 0)
        }
        arr.put(entry)

        val finalArr = if (arr.length() > MAX_ITEMS) {
            val sliced = JSONArray()
            for (i in (arr.length() - MAX_ITEMS) until arr.length()) {
                sliced.put(arr.get(i))
            }
            sliced
        } else {
            arr
        }

        saveArray(context, finalArr)
        return finalArr.length()
    }

    @Synchronized
    fun peekAll(context: Context): List<QueuedWebhookItem> {
        val arr = loadPrunedArray(context)
        saveArray(context, arr)
        val list = ArrayList<QueuedWebhookItem>(arr.length())
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val id = obj.optString("id")
            val appLabel = obj.optString("appLabel")
            val payload = obj.optJSONObject("payload") ?: continue
            val createdAt = obj.optLong("createdAt", System.currentTimeMillis())
            val attempts = obj.optInt("attempts", 0)
            list.add(QueuedWebhookItem(id, appLabel, payload, createdAt, attempts))
        }
        return list
    }

    @Synchronized
    fun removeById(context: Context, id: String) {
        val arr = loadPrunedArray(context)
        val next = JSONArray()
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            if (obj.optString("id") != id) {
                next.put(obj)
            }
        }
        saveArray(context, next)
    }

    @Synchronized
    fun incrementAttempt(context: Context, id: String) {
        val arr = loadPrunedArray(context)
        val next = JSONArray()
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            if (obj.optString("id") == id) {
                val updatedAttempts = obj.optInt("attempts", 0) + 1
                if (updatedAttempts < MAX_ATTEMPTS) {
                    obj.put("attempts", updatedAttempts)
                    next.put(obj)
                }
            } else {
                next.put(obj)
            }
        }
        saveArray(context, next)
    }

    @Synchronized
    fun size(context: Context): Int {
        val arr = loadPrunedArray(context)
        return arr.length()
    }
}

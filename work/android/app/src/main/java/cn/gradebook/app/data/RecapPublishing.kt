package cn.gradebook.app.data

import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale

internal val publicationThemes = linkedMapOf(
    "rotate" to "按场次轮换",
    "magazine" to "成长杂志",
    "cosmos" to "星空旅程",
    "journal" to "校园手账",
)

internal const val publicationDay = 86_400_000L
internal val publicationZone: ZoneOffset = ZoneOffset.ofHours(8)
private val publicationClock = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm", Locale.CHINA)
    .withZone(publicationZone)

internal fun publicationTime(ms: Long): String = publicationClock.format(Instant.ofEpochMilli(ms))

internal data class PublicationDraft(
    val classId: Int,
    val examIds: List<Int>,
    val theme: String,
    val start: Long?,
    val end: Long,
) {
    val period get() = "${start?.let(::publicationTime) ?: "立即开放"} 至 ${publicationTime(end)}"

    fun error(now: Long): String? = when {
        classId <= 0 -> "请先选择班级"
        examIds.isEmpty() || examIds.any { it <= 0 } -> "请选择至少一场考试"
        theme !in publicationThemes -> "请选择有效的回顾主题"
        start != null && start <= now -> "定时开放需选择未来的时间，或改为立即开放"
        end <= (start ?: now) -> "结束时间必须晚于开始时间和当前时间"
        end - (start ?: now) > 366 * publicationDay -> "单次开放时间不能超过 366 天"
        else -> null
    }

    fun body(now: Long = System.currentTimeMillis()): JSONObject {
        error(now)?.let { throw IllegalArgumentException(it) }
        return JSONObject()
            .put("class_id", classId)
            .put("exam_ids", JSONArray(examIds.distinct()))
            .put("theme", theme)
            .put("ends_at", Instant.ofEpochMilli(end).toString())
            .apply { start?.let { put("starts_at", Instant.ofEpochMilli(it).toString()) } }
    }
}

internal data class PublicationRecord(
    val id: Int,
    val exams: Map<Int, String>,
    val currentIds: Set<Int>,
    val status: String,
    val period: String,
    val theme: String,
    val students: Int,
    val actor: String,
) {
    val canRevoke get() = status in setOf("open", "scheduled") && currentIds.isNotEmpty()
    val statusLabel get() = when (status) {
        "open" -> "开放中"
        "scheduled" -> "待开放"
        "archived" -> "已归档"
        "revoked" -> "已撤回"
        "superseded" -> "已被新版替代"
        else -> "状态未知"
    }
}

internal fun parsePublicationRecords(response: JSONObject, classId: Int): List<PublicationRecord> =
    response.getJSONArray("publications").objects().filter { it.getInt("class_id") == classId }.map { row ->
        val exams = row.getJSONArray("exams").objects().associate { it.getInt("id") to it.getString("name") }
        val current = row.getJSONArray("current_exam_ids")
        fun time(field: String): String = runCatching {
            publicationTime(Instant.parse(row.getString(field)).toEpochMilli())
        }.getOrDefault("时间未知")
        PublicationRecord(
            id = row.getInt("id"),
            exams = exams,
            currentIds = (0 until current.length()).map { current.getInt(it) }.intersect(exams.keys),
            status = row.getString("status"),
            period = "${time("starts_at")} 至 ${time("ends_at")}",
            theme = row.getString("theme"),
            students = row.optInt("students"),
            actor = row.optString("actor"),
        )
    }

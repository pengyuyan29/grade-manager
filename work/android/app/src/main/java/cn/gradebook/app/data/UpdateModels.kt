package cn.gradebook.app.data

import org.json.JSONArray
import org.json.JSONObject

/** 新安装与版本更新操作指引类型。 */
enum class GuideMode {
    FRESH_INSTALL,
    UPDATED,
}

/** 服务端或 GitHub Release 返回的 Android 最新版本信息。 */
data class AppReleaseInfo(
    val appName: String,
    val versionName: String,
    val versionCode: Int,
    val minSupportedCode: Int,
    val forceUpdate: Boolean,
    val releasedAt: String,
    val fileName: String,
    val downloadUrl: String,
    val fallbackDownloadUrl: String = "",
    val githubReleaseUrl: String = "",
    val pageUrl: String,
    val sha256: String,
    val sizeBytes: Long,
    val minAndroid: String,
    val highlights: List<String>,
    val changelog: List<String>,
    val available: Boolean,
) {
    /** 判定远端版本是否高于当前本地版本。 */
    fun isNewerThan(currentCode: Int, currentName: String): Boolean {
        if (versionCode > currentCode) return true
        if (versionCode < currentCode) return false
        return compareSemver(versionName, currentName) > 0
    }

    /** 是否为强制升级（服务端标记 forceUpdate 或本地低于最低支持版本号）。 */
    fun requiresForceUpdate(currentCode: Int): Boolean =
        forceUpdate || (minSupportedCode > 0 && currentCode < minSupportedCode)

    fun resolvedDownloadUrl(server: String): String = resolveAgainstServer(server, downloadUrl)

    fun resolvedFallbackDownloadUrl(): String =
        fallbackDownloadUrl.trim().takeIf { it.startsWith("https://", ignoreCase = true) || it.startsWith("http://", ignoreCase = true) }.orEmpty()

    fun resolvedPageUrl(server: String): String {
        if (server.isNotBlank()) return resolveAgainstServer(server, pageUrl.ifBlank { "/app.html" })
        return githubReleaseUrl.ifBlank { resolvedFallbackDownloadUrl() }
    }
}

private fun resolveAgainstServer(server: String, raw: String): String {
    val trimmed = raw.trim()
    if (trimmed.startsWith("https://", ignoreCase = true) || trimmed.startsWith("http://", ignoreCase = true)) {
        return trimmed
    }
    val base = server.trimEnd('/')
    if (base.isBlank()) return ""
    val path = if (trimmed.startsWith("/")) trimmed else "/$trimmed"
    return base + path
}

/** 语义化版本比较（支持 1.1.0 / v1.2.3 / 1.1.0-beta 等格式）。 */
fun compareSemver(a: String, b: String): Int {
    fun parts(v: String): List<Int> = v.trim()
        .removePrefix("v")
        .removePrefix("V")
        .substringBefore('-')
        .substringBefore('+')
        .split('.')
        .map { it.toIntOrNull() ?: 0 }

    val pa = parts(a)
    val pb = parts(b)
    val len = maxOf(pa.size, pb.size)
    for (i in 0 until len) {
        val diff = pa.getOrElse(i) { 0 } - pb.getOrElse(i) { 0 }
        if (diff != 0) return diff
    }
    return 0
}

fun semverToVersionCode(versionName: String): Int {
    val parts = versionName.trim()
        .removePrefix("v")
        .removePrefix("V")
        .substringBefore('-')
        .substringBefore('+')
        .split('.')
        .map { it.toIntOrNull() ?: 0 }
    val major = parts.getOrElse(0) { 0 }
    val minor = parts.getOrElse(1) { 0 }
    val patch = parts.getOrElse(2) { 0 }
    return major * 100 + minor * 10 + patch
}

/**
 * 决定是否需要弹出操作指引以及弹出哪种模式：
 * - 从未看过且没有任何旧版本偏好：全新安装欢迎指引；
 * - 曾看过旧版本指引，或升级自未记录该字段的旧版：版本更新指引；
 * - 已看过当前或更高版本指引：不再自动弹出。
 */
fun determineGuideMode(lastSeenCode: Int, hasLegacyState: Boolean, currentCode: Int): GuideMode? = when {
    lastSeenCode >= currentCode -> null
    lastSeenCode in 1 until currentCode -> GuideMode.UPDATED
    hasLegacyState -> GuideMode.UPDATED
    else -> GuideMode.FRESH_INSTALL
}

private fun parseStringList(array: JSONArray?): List<String> {
    if (array == null) return emptyList()
    return List(array.length()) { array.optString(it).trim() }.filter { it.isNotEmpty() }
}

fun parseAppRelease(json: JSONObject): AppReleaseInfo {
    val versionName = json.optString("versionName").trim().ifBlank { "1.1.0" }
    val versionCode = json.optInt("versionCode", 0)
    val fileName = json.optString("fileName").trim().ifBlank { "gradebook-$versionName.apk" }
    return AppReleaseInfo(
        appName = json.optString("appName").trim().ifBlank { "成绩册" },
        versionName = versionName,
        versionCode = versionCode,
        minSupportedCode = json.optInt("minSupportedCode", 1),
        forceUpdate = json.optBoolean("forceUpdate", false),
        releasedAt = json.optString("releasedAt").trim(),
        fileName = fileName,
        downloadUrl = json.optString("downloadUrl").trim().ifBlank { "/downloads/$fileName" },
        fallbackDownloadUrl = json.optString("fallbackDownloadUrl").trim(),
        githubReleaseUrl = json.optString("githubReleaseUrl").trim(),
        pageUrl = json.optString("pageUrl").trim().ifBlank { "/app.html" },
        sha256 = json.optString("sha256").trim().uppercase(),
        sizeBytes = json.optLong("sizeBytes", 0L).coerceAtLeast(0L),
        minAndroid = json.optString("minAndroid").trim().ifBlank { "Android 8.0+" },
        highlights = parseStringList(json.optJSONArray("highlights")),
        changelog = parseStringList(json.optJSONArray("changelog")),
        available = json.optBoolean("available", true),
    )
}

/** 解析 GitHub `/repos/<owner>/<repo>/releases/latest` 响应，作为服务器不可达或未配置时的兜底更新源。 */
fun parseGithubRelease(json: JSONObject, repo: String): AppReleaseInfo? {
    val tag = json.optString("tag_name").trim()
    val versionName = tag.removePrefix("v").removePrefix("V").ifBlank { return null }
    val body = json.optString("body")
    val assets = json.optJSONArray("assets") ?: JSONArray()
    var apkName = ""
    var apkUrl = ""
    var apkSize = 0L
    for (i in 0 until assets.length()) {
        val item = assets.optJSONObject(i) ?: continue
        val name = item.optString("name").trim()
        if (name.endsWith(".apk", ignoreCase = true)) {
            apkName = name
            apkUrl = item.optString("browser_download_url").trim()
            apkSize = item.optLong("size", 0L).coerceAtLeast(0L)
            break
        }
    }
    if (apkUrl.isBlank()) return null

    val shaMatch = Regex("sha-?256\\s*[:：]\\s*([0-9a-fA-F]{64})", RegexOption.IGNORE_CASE).find(body)
    val codeMatch = Regex("versionCode\\s*[:：=]\\s*(\\d{1,9})", RegexOption.IGNORE_CASE).find(body)
    val versionCode = codeMatch?.groupValues?.getOrNull(1)?.toIntOrNull() ?: semverToVersionCode(versionName)
    val changelog = body.lineSequence()
        .map { it.trim() }
        .filter { it.startsWith("- ") || it.startsWith("* ") || it.startsWith("• ") }
        .map { it.drop(2).trim() }
        .filter { it.isNotEmpty() && !it.startsWith("SHA-256", ignoreCase = true) && !it.startsWith("versionCode", ignoreCase = true) }
        .take(10)
        .toList()

    return AppReleaseInfo(
        appName = "成绩册",
        versionName = versionName,
        versionCode = versionCode,
        minSupportedCode = 1,
        forceUpdate = false,
        releasedAt = json.optString("published_at").take(10),
        fileName = apkName,
        downloadUrl = apkUrl,
        fallbackDownloadUrl = apkUrl,
        githubReleaseUrl = json.optString("html_url").ifBlank { "https://github.com/$repo/releases/latest" },
        pageUrl = "/app.html",
        sha256 = shaMatch?.groupValues?.getOrNull(1)?.uppercase().orEmpty(),
        sizeBytes = apkSize,
        minAndroid = "Android 8.0+",
        highlights = emptyList(),
        changelog = changelog,
        available = true,
    )
}

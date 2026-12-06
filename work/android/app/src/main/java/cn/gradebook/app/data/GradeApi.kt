package cn.gradebook.app.data

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

class ApiException(val status: Int, message: String) : IOException(message)

class GradeApi(val server: String, private val client: OkHttpClient = OkHttpClient.Builder()
    .connectTimeout(15, TimeUnit.SECONDS).readTimeout(25, TimeUnit.SECONDS)
    .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false).build()) {
    fun request(path: String, token: String? = null, body: JSONObject? = null): JSONObject {
        val builder = Request.Builder().url(server + path).header("Accept", "application/json")
        if (!token.isNullOrBlank()) builder.header("Authorization", "Bearer $token")
        if (body != null) builder.post(body.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
        return client.newCall(builder.build()).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val data = try { JSONObject(raw) } catch (_: Exception) {
                throw ApiException(response.code, if (response.code == 403) "服务暂时拒绝访问，请稍后重试" else "服务返回了无法读取的数据（${response.code}）")
            }
            if (!response.isSuccessful) throw ApiException(response.code, data.optString("error").ifBlank { "请求失败（${response.code}）" })
            data
        }
    }
    fun login(username: String, password: String, captcha: String) = request("/api/auth/login", body = JSONObject().put("username", username.trim()).put("password", password).put("captchaToken", captcha))
    fun dataset(token: String, classId: Int?) = parseDataset(request("/api/dataset" + (classId?.let { "?class_id=$it" } ?: ""), token))
    fun myAchievements(token: String) = parseAchievementArchive(request("/api/achievements/me", token))
    fun classAchievements(token: String, classId: Int) = parseClassAchievements(request("/api/achievements?class_id=$classId", token))
    fun studentAchievements(token: String, studentId: Int) = parseAchievementArchive(request("/api/achievements/student/$studentId", token))
    fun latestAppRelease() = parseAppRelease(request("/api/app/version"))
}

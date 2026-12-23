package cn.gradebook.app.data

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import cn.gradebook.app.BuildConfig
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class SessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("gradebook", Context.MODE_PRIVATE)
    /** 启动时检测是否存在旧版本（如 0.3.1）遗留配置，用于精准区分「全新安装」与「覆盖更新」。 */
    val hasLegacyState: Boolean = prefs.contains("token") ||
        prefs.contains("theme") ||
        prefs.contains("server") ||
        prefs.all.keys.any { it.startsWith("equipped_ach_") }
    init { if (prefs.contains("palette")) prefs.edit().remove("palette").apply() }
    var server: String
        get() = prefs.getString("server", BuildConfig.DEFAULT_SERVER)!!
        set(value) { if (value != server) clear(); prefs.edit().putString("server", value).apply() }
    var theme: String
        get() = prefs.getString("theme", "system")!!
        set(value) { prefs.edit().putString("theme", value).apply() }
    var reduceTransparency: Boolean
        get() = prefs.getBoolean("reduceTransparency", false)
        set(value) { prefs.edit().putBoolean("reduceTransparency", value).apply() }
    var reduceMotion: Boolean
        get() = prefs.getBoolean("reduceMotion", false)
        set(value) { prefs.edit().putBoolean("reduceMotion", value).apply() }
    var glassOpacity: Float
        get() = prefs.getFloat("glass_opacity", 0.25f).coerceIn(0.05f, 0.90f)
        set(value) { prefs.edit().putFloat("glass_opacity", value.coerceIn(0.05f, 0.90f)).apply() }
    var glassBlur: Float
        get() = prefs.getFloat("glass_blur", 1.0f).coerceIn(0.2f, 2.4f)
        set(value) { prefs.edit().putFloat("glass_blur", value.coerceIn(0.2f, 2.4f)).apply() }
    var lastSeenGuideVersionCode: Int
        get() = prefs.getInt("last_seen_guide_version_code", 0)
        set(value) { prefs.edit().putInt("last_seen_guide_version_code", value).apply() }
    var ignoredUpdateVersionCode: Int
        get() = prefs.getInt("ignored_update_version_code", 0)
        set(value) { prefs.edit().putInt("ignored_update_version_code", value).apply() }
    fun equippedAchievement(accountKey: String): String? =
        prefs.getString("equipped_ach_$accountKey", null)
    fun setEquippedAchievement(accountKey: String, achievementId: String?) {
        prefs.edit().apply {
            if (achievementId.isNullOrBlank()) remove("equipped_ach_$accountKey")
            else putString("equipped_ach_$accountKey", achievementId)
        }.apply()
    }
    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey("gradebook-session", null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder("gradebook-session", KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }
    fun saveToken(token: String) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()) }
        val encrypted = cipher.doFinal(token.toByteArray(Charsets.UTF_8))
        prefs.edit().putString("token", Base64.encodeToString(encrypted, Base64.NO_WRAP))
            .putString("iv", Base64.encodeToString(cipher.iv, Base64.NO_WRAP)).apply()
    }
    fun token(): String? {
        val saved = prefs.getString("token", null) ?: return null
        return try {
            val iv = Base64.decode(prefs.getString("iv", ""), Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, iv)) }
            String(cipher.doFinal(Base64.decode(saved, Base64.NO_WRAP)), Charsets.UTF_8)
        } catch (_: Exception) { clear(); null }
    }
    fun clear() { prefs.edit().remove("token").remove("iv").apply() }
}

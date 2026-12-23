package cn.gradebook.app

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import cn.gradebook.app.data.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException

data class AppState(
    val user: User? = null, val data: Dataset? = null, val classes: List<SchoolClass> = emptyList(),
    val classId: Int? = null, val examId: Int? = null, val studentId: Int? = null, val scoreGroup: String = "total",
    val analysisSubject: String? = null,
    val scoreDraft: ScoreDraft? = null,
    val scoreRefreshRequired: Boolean = false,
    val myAchievements: AchievementArchive? = null,
    val classAchievements: ClassAchievementOverview? = null,
    val studentArchives: Map<Int, AchievementArchive> = emptyMap(),
    val recapOpen: Boolean = false,
    val recapData: RecapData? = null,
    val recapLoading: Boolean = false,
    val recapError: String? = null,
    val equippedAchievementId: String? = null,
    val availableUpdate: AppReleaseInfo? = null,
    val showUpdateDialog: Boolean = false,
    val checkingUpdate: Boolean = false,
    val downloadProgress: Float? = null,
    val downloadStatus: String? = null,
    val downloadedApkPath: String? = null,
    val updateError: String? = null,
    val activeGuide: GuideMode? = null,
    val loading: Boolean = false, val error: String? = null, val notice: String? = null,
    val captchaKey: String? = null, val captchaReady: Boolean = false, val captchaGeneration: Int = 0,
) {
    /** 当前登录账号佩戴的成就徽章：优先用户手动选择，否则自动佩戴价值最高的已解锁成就。 */
    val equippedAchievement: AchievementItem?
        get() = myAchievements?.resolveEquipped(equippedAchievementId)
}

class GradeViewModel(application: Application) : AndroidViewModel(application) {
    private val appContext = application.applicationContext
    private val store = SessionStore(application)
    private var token = store.token()
    private var loadJob: Job? = null
    private var achievementJob: Job? = null
    private var recapJob: Job? = null
    private var recapExpiry: Job? = null
    private var updateCheckJob: Job? = null
    private var downloadJob: Job? = null
    private var lastSyncAtMs: Long = 0L
    private var pendingGuide: GuideMode? = determineGuideMode(
        lastSeenCode = store.lastSeenGuideVersionCode,
        hasLegacyState = store.hasLegacyState,
        currentCode = BuildConfig.VERSION_CODE,
    )
    var state by mutableStateOf(AppState()); private set
    var server by mutableStateOf(store.server); private set
    var theme by mutableStateOf(store.theme); private set
    var reduceTransparency by mutableStateOf(store.reduceTransparency); private set
    var reduceMotion by mutableStateOf(store.reduceMotion); private set
    var glassOpacity by mutableStateOf(store.glassOpacity); private set
    var glassBlur by mutableStateOf(store.glassBlur); private set

    init {
        if (server.isNotBlank()) {
            if (token != null) refresh() else loadCaptcha()
        }
        checkAppUpdate(manual = false)
    }

    fun updateTheme(value: String) { theme = value; store.theme = value }
    fun updateTransparency(value: Boolean) { reduceTransparency = value; store.reduceTransparency = value }
    fun updateMotion(value: Boolean) { reduceMotion = value; store.reduceMotion = value }
    fun updateGlassOpacity(value: Float) {
        val v = value.coerceIn(0.05f, 0.90f)
        glassOpacity = v
        store.glassOpacity = v
    }
    fun updateGlassBlur(value: Float) {
        val v = value.coerceIn(0.2f, 2.4f)
        glassBlur = v
        store.glassBlur = v
    }
    fun resetGlassStyle() {
        updateTransparency(false)
        updateGlassOpacity(0.25f)
        updateGlassBlur(1.0f)
    }
    fun dismissNotice() { state = state.copy(notice = null) }

    private fun errorMessage(error: Exception): String = when (error) {
        is ApiException -> error.message ?: "请求失败"
        is IllegalArgumentException -> error.message ?: "输入有误"
        is IOException -> "暂时无法连接，请检查网络或服务地址后重试"
        else -> "数据读取失败，请重试"
    }

    private suspend fun fail(error: Exception, afterScoreSave: Boolean = false) {
        if (error is CancellationException) throw error
        currentCoroutineContext().ensureActive()
        if (error is ApiException && error.status == 401 && token != null) {
            closeRecap()
            achievementJob?.cancel()
            val message = if (afterScoreSave) "成绩已保存，请重新登录查看最新排名" else "登录已过期，请重新登录"
            token = null; store.clear()
            state = AppState(
                availableUpdate = state.availableUpdate,
                showUpdateDialog = state.showUpdateDialog,
                downloadedApkPath = state.downloadedApkPath,
            )
            if (server.isNotBlank()) loadCaptcha()
            state = state.copy(error = message)
        } else {
            val message = if (afterScoreSave) {
                "成绩已保存，当前仍为旧数据，请重试刷新。"
            } else errorMessage(error)
            val teacherRecap = state.recapOpen && state.user?.isTeacher == true
            state = state.copy(
                loading = false, error = message,
                recapLoading = if (teacherRecap) false else state.recapLoading,
                recapError = if (teacherRecap) message else state.recapError,
            )
        }
    }

    fun changeServer(input: String): Boolean {
        return try {
            val next = normalizeServer(input, allowLocalHttp = true)
            closeRecap()
            achievementJob?.cancel()
            loadJob?.cancel(); store.clear(); store.server = next; server = next; token = null
            state = AppState(
                availableUpdate = state.availableUpdate,
                showUpdateDialog = state.showUpdateDialog,
                downloadedApkPath = state.downloadedApkPath,
                notice = "已切换至服务地址",
            )
            loadCaptcha()
            checkAppUpdate(manual = false)
            true
        } catch (e: IllegalArgumentException) {
            state = state.copy(error = e.message)
            false
        }
    }

    /**
     * 自动或手动检测最新版本：
     * 优先级 1：当前连接的自建服务器 GET /api/app/version；
     * 优先级 2：若自建服务器未配置或请求失败，则回退检测 GitHub Releases API。
     */
    fun checkAppUpdate(manual: Boolean = false) {
        if (state.checkingUpdate) return
        updateCheckJob?.cancel()
        state = state.copy(checkingUpdate = true, updateError = null)
        val currentServer = server
        val githubRepo = BuildConfig.GITHUB_REPO
        updateCheckJob = viewModelScope.launch {
            try {
                val release = withContext(Dispatchers.IO) {
                    val fromServer = if (currentServer.isNotBlank()) {
                        runCatching { GradeApi(currentServer).latestAppRelease() }.getOrNull()
                    } else null
                    fromServer ?: AppUpdater.fetchGithubRelease(githubRepo)
                }
                if (release == null) {
                    state = state.copy(
                        checkingUpdate = false,
                        notice = if (manual) "暂时无法检测新版本，请检查网络后重试" else state.notice,
                    )
                    return@launch
                }
                val newer = release.isNewerThan(BuildConfig.VERSION_CODE, BuildConfig.VERSION_NAME)
                if (newer) {
                    val force = release.requiresForceUpdate(BuildConfig.VERSION_CODE)
                    val ignored = !manual && !force && store.ignoredUpdateVersionCode == release.versionCode
                    state = state.copy(
                        checkingUpdate = false,
                        availableUpdate = release,
                        showUpdateDialog = !ignored,
                        downloadedApkPath = state.downloadedApkPath?.takeIf {
                            state.availableUpdate?.versionCode == release.versionCode && File(it).isFile
                        },
                        updateError = null,
                    )
                } else {
                    state = state.copy(
                        checkingUpdate = false,
                        availableUpdate = null,
                        showUpdateDialog = false,
                        notice = if (manual) "当前已是最新版本 v${BuildConfig.VERSION_NAME}" else state.notice,
                    )
                }
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                state = state.copy(
                    checkingUpdate = false,
                    notice = if (manual) "暂时无法检测新版本，请检查网络后重试" else state.notice,
                )
            }
        }
    }

    fun dismissUpdateDialog(ignoreThisVersion: Boolean = false) {
        val release = state.availableUpdate
        if (release != null && release.requiresForceUpdate(BuildConfig.VERSION_CODE)) return
        if (ignoreThisVersion && release != null) {
            store.ignoredUpdateVersionCode = release.versionCode
        }
        state = state.copy(showUpdateDialog = false, updateError = null)
    }

    fun downloadAndInstallUpdate() {
        val release = state.availableUpdate ?: return
        if (state.downloadProgress != null) return

        val readyPath = state.downloadedApkPath
        if (readyPath != null && File(readyPath).isFile) {
            try {
                val launched = AppUpdater.launchInstaller(appContext, File(readyPath))
                if (!launched) {
                    state = state.copy(notice = "请先开启「允许安装应用」授权，完成后返回再点一次立即安装")
                }
            } catch (e: Exception) {
                state = state.copy(updateError = e.message ?: "无法调起系统安装器，请前往下载页获取")
            }
            return
        }

        downloadJob?.cancel()
        val primaryUrl = release.resolvedDownloadUrl(server)
        val fallbackUrl = release.resolvedFallbackDownloadUrl()
        state = state.copy(downloadProgress = 0.02f, downloadStatus = "正在准备下载…", updateError = null)
        downloadJob = viewModelScope.launch {
            try {
                val apkFile = withContext(Dispatchers.IO) {
                    AppUpdater.downloadApkWithFallback(
                        context = appContext,
                        primaryUrl = primaryUrl,
                        fallbackUrl = fallbackUrl,
                        fileName = release.fileName,
                        expectedSha256 = release.sha256,
                        onStatus = { statusText ->
                            viewModelScope.launch(Dispatchers.Main.immediate) {
                                state = state.copy(downloadStatus = statusText)
                            }
                        },
                        onProgress = { progress ->
                            viewModelScope.launch(Dispatchers.Main.immediate) {
                                state = state.copy(downloadProgress = progress)
                            }
                        },
                    )
                }
                state = state.copy(
                    downloadProgress = null,
                    downloadStatus = null,
                    downloadedApkPath = apkFile.absolutePath,
                    updateError = null,
                )
                val launched = AppUpdater.launchInstaller(appContext, apkFile)
                if (!launched) {
                    state = state.copy(notice = "安装包已就绪，请授权安装权限后点击「立即安装」")
                }
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                state = state.copy(
                    downloadProgress = null,
                    downloadStatus = null,
                    updateError = e.message ?: "下载失败，可点击下方按钮通过浏览器下载",
                )
            }
        }
    }

    fun reopenGuide(mode: GuideMode = GuideMode.FRESH_INSTALL) {
        state = state.copy(activeGuide = mode)
    }

    fun dismissGuide() {
        store.lastSeenGuideVersionCode = BuildConfig.VERSION_CODE
        pendingGuide = null
        state = state.copy(activeGuide = null)
    }

    fun loadCaptcha() {
        if (server.isBlank()) {
            state = state.copy(captchaReady = false, loading = false, captchaKey = null)
            return
        }
        loadJob?.cancel()
        state = state.copy(captchaReady = false, loading = true, error = null, captchaGeneration = state.captchaGeneration + 1)
        loadJob = viewModelScope.launch {
            try {
                val config = withContext(Dispatchers.IO) { GradeApi(server).request("/api/captcha-config") }
                state = state.copy(loading = false, captchaReady = true, captchaKey = if (config.optBoolean("enabled")) config.getString("siteKey") else null)
            } catch (e: Exception) { fail(e) }
        }
    }

    fun login(username: String, password: String, captcha: String) {
        if (server.isBlank()) { state = state.copy(error = "请先点击上方设置您的服务器地址"); return }
        if (username.isBlank() || password.isBlank()) { state = state.copy(error = "请填写账号和密码"); return }
        if (!state.captchaReady) { state = state.copy(error = "请先连接服务并加载登录验证"); return }
        if (state.captchaKey != null && captcha.isBlank()) { state = state.copy(error = "请先完成人机验证"); return }
        loadJob?.cancel(); state = state.copy(loading = true, error = null)
        loadJob = viewModelScope.launch {
            try {
                val result = withContext(Dispatchers.IO) { GradeApi(server).login(username, password, captcha) }
                token = result.getString("token"); store.saveToken(token!!)
                val user = parseUser(result.getJSONObject("user"))
                state = AppState(
                    user = user,
                    loading = !user.mustChangePassword,
                    availableUpdate = state.availableUpdate,
                    showUpdateDialog = state.showUpdateDialog,
                    downloadedApkPath = state.downloadedApkPath,
                )
                if (!user.mustChangePassword) loadData()
            } catch (e: Exception) { fail(e); state = state.copy(captchaGeneration = state.captchaGeneration + 1) }
        }
    }

    fun refresh() {
        if (state.scoreDraft != null) return
        if (server.isBlank()) { state = state.copy(loading = false); return }
        if (token == null) { loadCaptcha(); return }
        loadJob?.cancel(); state = state.copy(loading = true, error = null)
        loadJob = viewModelScope.launch {
            try {
                loadData()
            } catch (e: Exception) {
                fail(e, afterScoreSave = state.scoreRefreshRequired)
            }
        }
    }

    /**
     * 切回前台时静默同步最新考试成绩与成就（25 秒节流，不打断当前浏览、失败静默忽略）。
     * 若服务端新增了考试且用户之前正停留在最新场次，则自动切至最新考试并给出轻提示。
     */
    fun refreshOnForegroundIfStale(minIntervalMs: Long = 25_000L) {
        if (server.isBlank() || token == null || state.loading || state.user == null ||
            state.user?.mustChangePassword == true || state.scoreDraft != null) return
        val now = System.currentTimeMillis()
        if (now - lastSyncAtMs < minIntervalMs) return
        loadJob?.cancel()
        loadJob = viewModelScope.launch {
            try {
                loadData(silent = true)
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                // 静默同步网络抖动不打断当前阅读；401 登录过期仍正常走 fail
                if (e is ApiException && e.status == 401) fail(e, afterScoreSave = state.scoreRefreshRequired)
            }
        }
    }

    private fun accountKey(user: User?): String = "${server}-${user?.id ?: 0}"

    fun openRecap() {
        val user = state.user ?: return
        if (user.mustChangePassword || state.scoreDraft != null) return
        state = state.copy(recapOpen = true)
        if (user.isTeacher && state.data != null) {
            state = state.copy(recapData = teacherRecapData(requireNotNull(state.data)))
        } else refreshRecap()
    }

    fun closeRecap() {
        recapJob?.cancel()
        recapExpiry?.cancel()
        if (state.recapOpen) state = state.copy(
            recapOpen = false, recapData = null, recapLoading = false, recapError = null,
        )
    }

    fun pauseStudentRecap() {
        if (!state.recapOpen || state.user?.isTeacher == true) return
        recapJob?.cancel()
        recapJob = null
        recapExpiry?.cancel()
        state = state.copy(recapData = null, recapLoading = true)
    }

    fun resumeStudentRecap() {
        if (state.recapOpen && state.user?.isTeacher == false && recapJob == null) refreshRecap()
    }

    fun refreshRecap() {
        if (!state.recapOpen) return
        val user = state.user ?: return
        val currentToken = token ?: return
        if (user.isTeacher) {
            state = state.copy(recapLoading = true, recapError = null)
            refresh()
            return
        }
        val api = GradeApi(server)
        recapJob?.cancel()
        state = state.copy(recapLoading = true, recapError = null)
        recapJob = viewModelScope.launch {
            try {
                while (state.recapOpen && currentToken == token) {
                    val result = withContext(Dispatchers.IO) {
                        parseRecapData(api.request("/api/recap/dataset", currentToken))
                    }
                    require(result.dataset.user.id == user.id) { "回顾与当前账号不匹配" }
                    state = state.copy(recapData = result, recapLoading = false, recapError = null)
                    // 定时核对撤回和新增场次。开放期结束时立即移除快照，即使网络请求还在等待。
                    recapExpiry?.cancel()
                    recapExpiry = result.expiresAt?.let { deadline ->
                        viewModelScope.launch {
                            delay((deadline - System.currentTimeMillis()).coerceAtLeast(1))
                            state = state.copy(recapData = null)
                            refreshRecap()
                        }
                    }
                    delay(60_000)
                }
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                currentCoroutineContext().ensureActive()
                recapExpiry?.cancel()
                if (e is ApiException && e.status == 401) fail(e)
                else state = state.copy(recapData = null, recapLoading = false, recapError = errorMessage(e))
            }
        }
    }

    suspend fun requestPublication(path: String, body: JSONObject? = null): JSONObject {
        val currentToken = token ?: throw CancellationException()
        val classId = state.classId ?: throw IllegalArgumentException("请先选择班级")
        require(state.user?.isTeacher == true && state.recapOpen) { "请先进入教师回顾" }
        require(
            if (body == null) path == "/api/publications?class_id=$classId" ||
                path.matches(Regex("/api/publications/[0-9]+/preview"))
            else (path == "/api/publications" && body.optInt("class_id") == classId) ||
                path.matches(Regex("/api/publications/[0-9]+/revoke"))
        ) { "发布请求与当前班级不匹配" }
        val api = GradeApi(server)
        fun checkSession() {
            if (token != currentToken || state.classId != classId || !state.recapOpen) throw CancellationException()
        }
        return try {
            val response = withContext(Dispatchers.IO) { api.request(path, currentToken, body) }
            checkSession()
            response
        } catch (e: ApiException) {
            checkSession()
            if (e.status == 401) fail(e)
            throw e
        }
    }

    fun equipAchievement(achievementId: String?) {
        val key = accountKey(state.user)
        store.setEquippedAchievement(key, achievementId)
        val resolved = state.myAchievements?.resolveEquipped(achievementId)
        state = state.copy(
            equippedAchievementId = achievementId,
            notice = if (achievementId == null) "已切换为自动佩戴最高价值成就" else resolved?.let { "已佩戴「${it.name}」" },
        )
    }

    fun loadStudentAchievements(studentId: Int) {
        if (state.studentArchives.containsKey(studentId)) return
        val currentToken = token ?: return
        val snapshot = state.data ?: return
        val api = GradeApi(server)
        if (!snapshot.user.isTeacher || snapshot.students.none { it.id == studentId }) return
        viewModelScope.launch {
            try {
                val archive = withContext(Dispatchers.IO) { api.studentAchievements(currentToken, studentId) }
                if (archive != null && token == currentToken && state.data === snapshot) {
                    state = state.copy(studentArchives = state.studentArchives + (studentId to archive))
                }
            } catch (e: Exception) {
                if (e is CancellationException) throw e
            }
        }
    }

    private fun loadAchievements(api: GradeApi, currentToken: String, classId: Int?) {
        achievementJob?.cancel()
        val teacher = state.user?.isTeacher == true
        if (teacher && classId == null) return
        achievementJob = viewModelScope.launch {
            try {
                if (teacher) {
                    val overview = withContext(Dispatchers.IO) { api.classAchievements(currentToken, requireNotNull(classId)) }
                    state = state.copy(classAchievements = overview)
                } else {
                    val archive = withContext(Dispatchers.IO) { api.myAchievements(currentToken) }
                    state = state.copy(myAchievements = archive)
                }
            } catch (e: Exception) {
                // 成就服务暂不可用时保留同一账号、同一班级的上次结果。
                if (e is CancellationException) throw e
            }
        }
    }

    private suspend fun loadData(silent: Boolean = false) {
        val currentToken = token ?: return
        val api = GradeApi(server)
        val me = withContext(Dispatchers.IO) { api.request("/api/auth/me", currentToken) }
        val user = me.optJSONObject("user")?.let(::parseUser) ?: throw ApiException(401, "请重新登录")
        if (user.mustChangePassword) {
            closeRecap()
            achievementJob?.cancel()
            state = state.copy(user = user, loading = false, data = null,
                myAchievements = null, classAchievements = null, studentArchives = emptyMap())
            return
        }
        val bootstrap = withContext(Dispatchers.IO) { api.request("/api/bootstrap", currentToken) }
        val classes = parseClasses(bootstrap.optJSONArray("classes") ?: JSONArray())
        val selected = state.classId?.takeIf { id -> classes.any { it.id == id } } ?: classes.firstOrNull()?.id
        val data = withContext(Dispatchers.IO) { api.dataset(currentToken, selected) }
        val sameClass = state.classId == selected && state.user?.id == data.user.id && state.user?.role == data.user.role
        val prevExams = state.data?.exams.orEmpty()
        val wasViewingLatest = state.examId == null || state.examId == prevExams.lastOrNull()?.id
        val savedEquip = store.equippedAchievement(accountKey(data.user))
        val newLatestExam = data.exams.lastOrNull()
        val hasNewExam = prevExams.isNotEmpty() && newLatestExam != null && prevExams.none { it.id == newLatestExam.id }
        val resolvedExamId = if (hasNewExam && wasViewingLatest && !state.scoreRefreshRequired) {
            newLatestExam?.id
        } else {
            state.examId?.takeIf { id -> data.exams.any { it.id == id } } ?: newLatestExam?.id
        }
        val selectedExam = data.exams.find { it.id == resolvedExamId }
        lastSyncAtMs = System.currentTimeMillis()
        if (!sameClass && state.data != null) closeRecap()
        state = state.copy(
            user = data.user, data = data, classes = classes, classId = selected,
            recapData = if (state.recapOpen && data.user.isTeacher) teacherRecapData(data) else state.recapData,
            recapLoading = if (data.user.isTeacher) false else state.recapLoading,
            recapError = if (data.user.isTeacher) null else state.recapError,
            examId = resolvedExamId,
            scoreGroup = state.scoreGroup.takeIf { selectedExam?.hasGroup(it) == true } ?: "total",
            analysisSubject = state.analysisSubject?.takeIf { key ->
                sameClass && data.exams.any { exam -> exam.subjects.any { it.key == key } }
            },
            studentId = state.studentId?.takeIf { id -> data.students.any { it.id == id } },
            myAchievements = state.myAchievements.takeIf { sameClass },
            classAchievements = state.classAchievements.takeIf { sameClass },
            studentArchives = if (sameClass && state.data == data) state.studentArchives else emptyMap(),
            equippedAchievementId = savedEquip,
            activeGuide = state.activeGuide ?: pendingGuide,
            notice = if (silent && hasNewExam) "已自动同步新考试「${newLatestExam.name}」" else state.notice,
            loading = false, error = null, scoreRefreshRequired = false,
        )
        loadAchievements(api, currentToken, selected)
    }

    fun selectClass(id: Int) {
        if (id == state.classId || state.scoreDraft != null) return
        closeRecap()
        achievementJob?.cancel()
        state = state.copy(
            classId = id, examId = null, studentId = null, data = null, analysisSubject = null,
            classAchievements = null, myAchievements = null, studentArchives = emptyMap(), scoreRefreshRequired = false,
        )
        refresh()
    }

    fun selectExam(id: Int) {
        if (state.scoreDraft != null) return
        val nextExam = state.data?.exams?.find { it.id == id }
        val nextGroup = if (nextExam != null && nextExam.hasGroup(state.scoreGroup)) state.scoreGroup else "total"
        state = state.copy(examId = id, scoreGroup = nextGroup)
    }

    fun selectScoreGroup(group: String) {
        val exam = state.data?.exams?.find { it.id == state.examId }
        val resolved = if (exam == null || exam.hasGroup(group)) group else "total"
        state = state.copy(scoreGroup = resolved, analysisSubject = null)
    }

    fun selectAnalysisSubject(key: String?) { state = state.copy(analysisSubject = key) }

    fun selectStudent(id: Int?) { state = state.copy(studentId = id) }

    fun logout() {
        closeRecap()
        achievementJob?.cancel()
        loadJob?.cancel()
        val previousToken = token; val previousServer = server
        token = null; store.clear()
        state = AppState(
            availableUpdate = state.availableUpdate,
            showUpdateDialog = state.showUpdateDialog,
            downloadedApkPath = state.downloadedApkPath,
        )
        if (previousToken != null && previousServer.isNotBlank()) viewModelScope.launch {
            try { withContext(Dispatchers.IO) { GradeApi(previousServer).request("/api/auth/logout", previousToken, JSONObject()) } } catch (_: IOException) { /* 本机会话已清除，离线退出不会保留凭据。 */ }
        }
        if (server.isNotBlank()) loadCaptcha()
    }

    fun changePassword(old: String, new: String, confirm: String, onSuccess: () -> Unit) {
        if (new.length < 6 || new != confirm || old == new) { state = state.copy(error = "新密码至少 6 位，与原密码不同，且两次输入一致"); return }
        loadJob?.cancel()
        state = state.copy(loading = true, error = null)
        loadJob = viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { GradeApi(server).request("/api/auth/change-password", token, JSONObject().put("oldPassword", old).put("newPassword", new)) }
                loadData(); state = state.copy(notice = "密码已更新"); onSuccess()
            } catch (e: Exception) { fail(e) }
        }
    }

    fun beginScoreEdit(exam: Exam, student: Student) {
        if (state.user?.isTeacher != true || state.loading || state.scoreDraft != null) return
        if (state.scoreRefreshRequired) {
            refresh()
            return
        }
        val data = state.data ?: return
        if (state.examId != exam.id || data.exams.none { it == exam } || data.students.none { it == student }) return
        // 编辑期间固定考试与原始分数，避免后台刷新改变正在修改的记录。
        loadJob?.cancel()
        state = state.copy(scoreDraft = ScoreDraft(exam, student), error = null)
    }

    fun editScore(key: String, text: String) {
        val draft = state.scoreDraft ?: return
        if (!state.loading) state = state.copy(scoreDraft = draft.edit(key, text), error = null)
    }

    fun discardScoreDraft() {
        if (!state.loading) state = state.copy(scoreDraft = null, error = null)
    }

    fun saveScores() {
        val currentToken = token ?: return
        val draft = state.scoreDraft ?: return
        if (state.user?.isTeacher != true || state.loading || draft.changedCount == 0) return
        draft.invalidSubject()?.let { subject ->
            state = state.copy(error = "${subject.name}请输入 0–${subject.full.scoreInputText()} 之间的成绩")
            return
        }
        val api = GradeApi(server)
        state = state.copy(loading = true, error = null)
        loadJob = viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    api.request("/api/exams/${draft.exam.id}/scores", currentToken, draft.requestBody())
                }
                // 收到服务器确认后结束编辑。后续重试只刷新成绩和排名。
                state = state.copy(scoreDraft = null, scoreRefreshRequired = true)
                loadData()
                val action = if (draft.clearsRecord) "已清空" else "已保存"
                state = state.copy(notice = "${draft.studentName}的成绩$action")
            } catch (e: Exception) {
                fail(e, afterScoreSave = state.scoreRefreshRequired)
            }
        }
    }
}

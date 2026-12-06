package cn.gradebook.app.ui

import android.annotation.SuppressLint
import android.net.Uri
import android.os.Build
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import cn.gradebook.app.GradeViewModel
import cn.gradebook.app.R

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun LoginScreen(model: GradeViewModel) {
    val state = model.state
    var username by rememberSaveable { mutableStateOf("") }
    // 密码仅保留在当前界面内存中。
    var password by remember { mutableStateOf("") }
    var visible by remember { mutableStateOf(false) }
    var showServer by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    val keyboardOpen = WindowInsets.ime.getBottom(LocalDensity.current) > 0
    val hasServer = model.server.isNotBlank()
    val canSubmit = hasServer && !state.loading && state.captchaReady
    val appearance = LocalAppearance.current
    val dark = appearance.dark
    val backdrop = rememberBackdrop()
    val liveGlass = !appearance.reduceTransparency && Build.VERSION.SDK_INT >= 31

    Box(Modifier.fillMaxSize()) {
        // 底层纯无色建筑光影画布，供居中高透玻璃登录面板实时折射采样
        MonochromeStudioBackdrop(
            modifier = Modifier
                .fillMaxSize()
                .then(if (liveGlass) Modifier.backdropSource(backdrop) else Modifier),
        ) {}

        BoxWithConstraints(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .displayCutoutPadding()
                .imePadding()
                .padding(horizontal = 20.dp),
            contentAlignment = Alignment.Center,
        ) {
            val compact = maxHeight < 420.dp
            val editing = compact && keyboardOpen
            val padSplit = maxWidth >= 700.dp && maxHeight >= 460.dp && !editing
            val fieldsInRow = compact && maxWidth >= 480.dp
            val showActions = !editing || maxHeight >= (if (fieldsInRow) 120.dp else 200.dp)
            val compactVerification = maxWidth < 300.dp
            var captcha by remember(model.server, state.captchaGeneration, compactVerification) { mutableStateOf("") }
            var captchaError by remember(model.server, state.captchaGeneration, compactVerification) { mutableStateOf<String?>(null) }
            val submit = {
                focus.clearFocus()
                model.login(username, password, captcha)
            }

            val formFields: @Composable ColumnScope.() -> Unit = {
                // 服务地址状态条（支持开源版无默认地址时一目了然点击配置，已配置时显示当前服务器域名）
                if (!editing) {
                    val serverDisplay = remember(model.server) {
                        if (model.server.isBlank()) "点击配置您的服务器地址"
                        else Uri.parse(model.server).let { u ->
                            val host = u.host.orEmpty()
                            if (u.port > 0) "$host:${u.port}" else host
                        }.ifBlank { model.server }
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(DesignShape.Control)
                            .background(
                                if (!hasServer) NumberAccent.copy(alpha = if (dark) 0.20f else 0.10f)
                                else if (dark) Color.White.copy(alpha = 0.055f) else Color.Black.copy(alpha = 0.035f),
                                DesignShape.Control,
                            )
                            .border(
                                width = 0.8.dp,
                                color = if (!hasServer) NumberAccent.copy(alpha = 0.42f)
                                else if (dark) Color.White.copy(alpha = 0.10f) else Color.Black.copy(alpha = 0.06f),
                                shape = DesignShape.Control,
                            )
                            .clickable(role = Role.Button, onClick = { showServer = true })
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(
                            imageVector = if (hasServer) Icons.Rounded.Dns else Icons.Rounded.AddLink,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                            tint = if (hasServer) NumberAccent else NumberAccent,
                        )
                        Text(
                            text = if (hasServer) "当前服务：$serverDisplay" else serverDisplay,
                            fontSize = 12.sp,
                            fontWeight = if (hasServer) FontWeight.Medium else FontWeight.SemiBold,
                            color = if (hasServer) MaterialTheme.colorScheme.onSurface else NumberAccent,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        Text(
                            text = if (hasServer) "更换" else "去设置",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = NumberAccent,
                        )
                    }
                }

                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    maxItemsInEachRow = if (fieldsInRow) 2 else 1,
                ) {
                    OutlinedTextField(
                        value = username,
                        onValueChange = { username = it },
                        modifier = Modifier.weight(1f).testTag("login-username"),
                        label = { Text("账号") },
                        leadingIcon = { Icon(Icons.Rounded.PersonOutline, null, Modifier.size(19.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant) },
                        singleLine = true,
                        shape = DesignShape.Control,
                        colors = glassTextFieldColors(),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next),
                    )
                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it },
                        modifier = Modifier.weight(1f).testTag("login-password"),
                        label = { Text("密码") },
                        leadingIcon = { Icon(Icons.Rounded.Lock, null, Modifier.size(19.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant) },
                        singleLine = true,
                        shape = DesignShape.Control,
                        colors = glassTextFieldColors(),
                        visualTransformation = if (visible) VisualTransformation.None else PasswordVisualTransformation(),
                        trailingIcon = {
                            IconButton(onClick = { visible = !visible }) {
                                Icon(
                                    imageVector = if (visible) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                    contentDescription = if (visible) "隐藏密码" else "显示密码",
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                        },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = { if (canSubmit) submit() else focus.clearFocus() }),
                    )
                }

                if (state.captchaKey != null) {
                    key(model.server, state.captchaKey, state.captchaGeneration, compactVerification) {
                        val height = if (editing) 0.dp else if (compactVerification) 144.dp else 72.dp
                        CaptchaWidget(
                            server = model.server,
                            siteKey = state.captchaKey,
                            compact = compactVerification,
                            modifier = Modifier.fillMaxWidth().height(height),
                            onToken = { captcha = it; captchaError = null },
                            onError = { captcha = ""; captchaError = it },
                        )
                    }
                }

                val error = state.error ?: captchaError
                if (error != null && !editing) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(error, Modifier.weight(1f), color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
                        if (!state.loading && (!state.captchaReady || captchaError != null)) {
                            TextButton(onClick = model::loadCaptcha) { Text("重试") }
                        }
                    }
                }

                if (showActions) {
                    GlassPrimaryButton(
                        text = if (hasServer) "登录" else "请先设置服务地址",
                        onClick = { if (hasServer) submit() else showServer = true },
                        modifier = Modifier.fillMaxWidth().testTag("login-submit"),
                        enabled = !hasServer || canSubmit,
                        loading = state.loading,
                    )
                }
            }

            if (padSplit) {
                Row(
                    modifier = Modifier
                        .widthIn(max = 760.dp)
                        .fillMaxWidth()
                        .height(IntrinsicSize.Min)
                        .testTag("login-form")
                        .clearLiquidGlass(
                            backdrop = backdrop,
                            shape = DesignShape.Panel,
                            cornerRadius = 30.dp,
                            blurRadius = 3.0.dp,
                            rimWidth = 18.dp,
                            tintAlphaLight = 0.24f,
                            tintAlphaDark = 0.30f,
                            elevation = 16.dp,
                        )
                        .padding(28.dp),
                    horizontalArrangement = Arrangement.spacedBy(28.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(
                        modifier = Modifier.weight(0.42f).fillMaxHeight(),
                        verticalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                            Image(
                                painter = painterResource(R.drawable.ic_launcher),
                                contentDescription = "成绩册图标",
                                modifier = Modifier
                                    .size(54.dp)
                                    .shadow(
                                        elevation = if (dark) 10.dp else 8.dp,
                                        shape = DesignShape.Control,
                                        ambientColor = Color.Black.copy(alpha = if (dark) 0.42f else 0.16f),
                                        spotColor = Color.Black.copy(alpha = if (dark) 0.50f else 0.22f),
                                    )
                                    .clip(DesignShape.Control),
                            )
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text("成绩册", style = MaterialTheme.typography.headlineLarge)
                                Text("清晰记录每一次成长", fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        Text(
                            text = "成绩概览 · 趋势分析 · 多端适配",
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    VerticalDivider(
                        modifier = Modifier.fillMaxHeight().padding(vertical = 4.dp),
                        thickness = 0.7.dp,
                        color = if (dark) Color.White.copy(alpha = 0.09f) else Color.Black.copy(alpha = 0.08f),
                    )
                    Column(
                        modifier = Modifier.weight(0.58f),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Text("账号登录", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                            Box(
                                modifier = Modifier
                                    .size(38.dp)
                                    .testTag("server-settings")
                                    .cleanSurface(shape = CircleShape, recessed = true)
                                    .clickable(role = Role.Button, onClick = { showServer = true })
                                    .semantics { contentDescription = "服务设置" },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.Tune, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        formFields()
                    }
                }
            } else {
                Column(
                    modifier = Modifier
                        .widthIn(max = if (fieldsInRow) 600.dp else 420.dp)
                        .fillMaxWidth()
                        .testTag("login-form")
                        .clearLiquidGlass(
                            backdrop = backdrop,
                            shape = DesignShape.Panel,
                            cornerRadius = 30.dp,
                            blurRadius = 3.0.dp,
                            rimWidth = 18.dp,
                            tintAlphaLight = 0.24f,
                            tintAlphaDark = 0.30f,
                            elevation = 16.dp,
                        )
                        .padding(horizontal = if (compact) 18.dp else 24.dp, vertical = if (compact) 14.dp else 24.dp),
                    verticalArrangement = Arrangement.spacedBy(if (compact) 8.dp else 14.dp),
                ) {
                    if (!editing) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Image(
                                painter = painterResource(R.drawable.ic_launcher),
                                contentDescription = "成绩册图标",
                                modifier = Modifier
                                    .size(46.dp)
                                    .shadow(
                                        elevation = if (dark) 9.dp else 7.dp,
                                        shape = DesignShape.Control,
                                        ambientColor = Color.Black.copy(alpha = if (dark) 0.40f else 0.15f),
                                        spotColor = Color.Black.copy(alpha = if (dark) 0.48f else 0.20f),
                                    )
                                    .clip(DesignShape.Control),
                            )
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text("成绩册", style = MaterialTheme.typography.headlineMedium)
                                Text("清晰记录每一次成长", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Box(
                                modifier = Modifier
                                    .size(40.dp)
                                    .testTag("server-settings")
                                    .cleanSurface(shape = CircleShape, recessed = true)
                                    .clickable(role = Role.Button, onClick = { showServer = true })
                                    .semantics { contentDescription = "服务设置" },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.Tune, null, Modifier.size(19.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                    formFields()
                }
            }
        }

        // 登录前如检测到新版本，同样弹出高透升级提示窗
        val updateRelease = state.availableUpdate
        AnimatedVisibility(
            visible = state.showUpdateDialog && updateRelease != null,
            enter = if (appearance.reduceMotion) fadeIn(tween(0)) else fadeIn(tween(200)) + scaleIn(initialScale = 0.94f, animationSpec = tween(220)),
            exit = if (appearance.reduceMotion) fadeOut(tween(0)) else fadeOut(tween(150)) + scaleOut(targetScale = 0.95f, animationSpec = tween(150)),
        ) {
            updateRelease?.let { release ->
                AppUpdateOverlay(
                    release = release,
                    model = model,
                    backdrop = backdrop,
                    onDismiss = { model.dismissUpdateDialog(ignoreThisVersion = false) },
                    onIgnore = { model.dismissUpdateDialog(ignoreThisVersion = true) },
                )
            }
        }
    }

    if (showServer) {
        var address by remember(model.server) { mutableStateOf(model.server) }
        AlertDialog(
            onDismissRequest = { showServer = false },
            containerColor = if (dark) Color(0xFF23252B) else Color(0xFFFFFFFF),
            shape = DesignShape.Card,
            title = { Text("配置服务地址") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = "请输入您或学校部署的成绩系统地址，支持公网 HTTPS 或局域网/本机 HTTP。",
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    OutlinedTextField(
                        value = address,
                        onValueChange = { address = it },
                        label = { Text("服务地址") },
                        placeholder = { Text("https://grades.example.com", fontSize = 13.sp) },
                        singleLine = true,
                        shape = DesignShape.Control,
                        colors = glassTextFieldColors(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                        modifier = Modifier.fillMaxWidth().testTag("server-address"),
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = { if (model.changeServer(address)) showServer = false }) {
                    Text("保存并连接", fontWeight = FontWeight.SemiBold)
                }
            },
            dismissButton = { TextButton(onClick = { showServer = false }) { Text("取消", color = MaterialTheme.colorScheme.onSurfaceVariant) } },
        )
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun CaptchaWidget(
    server: String,
    siteKey: String,
    compact: Boolean,
    modifier: Modifier,
    onToken: (String) -> Unit,
    onError: (String) -> Unit,
) {
    val currentToken by rememberUpdatedState(onToken)
    val currentError by rememberUpdatedState(onError)
    require(siteKey.matches(Regex("[A-Za-z0-9_-]+")))
    val widgetSize = if (compact) "compact" else "flexible"
    AndroidView(
        modifier = modifier.testTag("login-verification"),
        factory = { context ->
            WebView(context).apply {
                setBackgroundColor(android.graphics.Color.TRANSPARENT)
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                android.webkit.CookieManager.getInstance().setAcceptCookie(true)
                android.webkit.CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                settings.allowFileAccess = false
                settings.allowContentAccess = false
                settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
                webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                        val uri = request.url
                        if (uri.toString() == "about:blank" || uri.toString() == "about:srcdoc") return false
                        if (uri.scheme == "grade-captcha") {
                            if (uri.host == "success") {
                                val token = uri.getQueryParameter("token").orEmpty()
                                if (token.isNotBlank() && token.length <= 2048) currentToken(token)
                            } else if (uri.host == "expired") currentToken("")
                            else currentError("验证暂未通过，请重试")
                            return true
                        }
                        return uri.scheme != "https" || uri.host !in setOf(Uri.parse(server).host, "challenges.cloudflare.com")
                    }
                }
                val html = """<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:transparent}body{display:flex;justify-content:center}</style></head><body><div class="cf-turnstile" data-sitekey="$siteKey" data-size="$widgetSize" data-language="zh-cn" data-theme="auto" data-callback="done" data-expired-callback="expired" data-error-callback="failed"></div><script>function done(t){location.href='grade-captcha://success?token='+encodeURIComponent(t)}function expired(){location.href='grade-captcha://expired'}function failed(){location.href='grade-captcha://error'}</script><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script></body></html>"""
                loadDataWithBaseURL("$server/", html, "text/html", "UTF-8", null)
            }
        },
        onRelease = { it.stopLoading(); it.destroy() },
    )
}

@Composable
fun PasswordScreen(model: GradeViewModel, required: Boolean, onClose: () -> Unit) {
    var old by remember { mutableStateOf("") }
    var next by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    val appearance = LocalAppearance.current
    val backdrop = rememberBackdrop()
    val liveGlass = !appearance.reduceTransparency && Build.VERSION.SDK_INT >= 31
    BackHandler(enabled = !required, onBack = onClose)

    Box(Modifier.fillMaxSize()) {
        MonochromeStudioBackdrop(
            modifier = Modifier
                .fillMaxSize()
                .then(if (liveGlass) Modifier.backdropSource(backdrop) else Modifier),
        ) {}

        Box(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(20.dp),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                modifier = Modifier
                    .widthIn(max = 520.dp)
                    .fillMaxWidth()
                    .clearLiquidGlass(
                        backdrop = backdrop,
                        shape = DesignShape.Panel,
                        cornerRadius = 30.dp,
                        blurRadius = 3.0.dp,
                        rimWidth = 18.dp,
                        tintAlphaLight = 0.24f,
                        tintAlphaDark = 0.30f,
                        elevation = 16.dp,
                    )
                    .padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(15.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    IconTile(Icons.Rounded.LockReset, MaterialTheme.colorScheme.onSurface, 42)
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text("修改密码", style = MaterialTheme.typography.headlineMedium)
                        if (required) {
                            Text("首次登录需修改初始密码。", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
                listOf(
                    Triple("原密码", old, { value: String -> old = value }),
                    Triple("新密码（至少 6 位）", next, { value: String -> next = value }),
                    Triple("再次输入新密码", confirm, { value: String -> confirm = value }),
                ).forEach { (label, value, change) ->
                    OutlinedTextField(
                        value = value,
                        onValueChange = change,
                        label = { Text(label) },
                        modifier = Modifier.fillMaxWidth(),
                        shape = DesignShape.Control,
                        colors = glassTextFieldColors(),
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                        enabled = !model.state.loading,
                    )
                }
                if (model.state.error != null) ErrorCard(model.state.error!!)
                GlassPrimaryButton(
                    text = if (model.state.loading) "正在更新…" else "保存并继续",
                    onClick = { model.changePassword(old, next, confirm, onClose) },
                    modifier = Modifier.fillMaxWidth(),
                    enabled = !model.state.loading,
                    loading = model.state.loading,
                )
                TextButton(
                    onClick = { if (required) model.logout() else onClose() },
                    enabled = !model.state.loading,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(if (required) "退出账号" else "返回", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}

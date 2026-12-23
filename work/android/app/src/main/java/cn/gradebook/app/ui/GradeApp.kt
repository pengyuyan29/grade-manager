package cn.gradebook.app.ui

import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import cn.gradebook.app.GradeViewModel

data class NavItem(val label: String, val icon: ImageVector)

private val navItems = listOf(
    NavItem("首页", Icons.Rounded.Home),
    NavItem("成绩", Icons.Rounded.Description),
    NavItem("分析", Icons.Rounded.BarChart),
    NavItem("我的", Icons.Rounded.PersonOutline),
)

private val pageTitles = listOf("成绩概览", "成绩", "成绩分析", "我的")

@Composable
fun GradeApp(model: GradeViewModel) {
    val state = model.state
    var tab by rememberSaveable { mutableIntStateOf(0) }
    var showThemeSettings by rememberSaveable { mutableStateOf(false) }
    var showAchievementHall by rememberSaveable { mutableStateOf(false) }
    var manageRecap by rememberSaveable(state.recapOpen) { mutableStateOf(false) }
    var achievementStudentId by rememberSaveable { mutableStateOf<Int?>(null) }
    var accountKey by rememberSaveable { mutableStateOf<String?>(null) }
    val snackbar = remember { SnackbarHostState() }
    val pages = rememberSaveableStateHolder()
    val appearance = LocalAppearance.current

    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                model.resumeStudentRecap()
                model.refreshOnForegroundIfStale()
            }
            if (event == Lifecycle.Event.ON_STOP) model.pauseStudentRecap()
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    LaunchedEffect(state.notice) { state.notice?.let { snackbar.showSnackbar(it); model.dismissNotice() } }
    LaunchedEffect(state.user?.id) {
        val key = "${state.user?.id}"
        if (accountKey != key) {
            tab = 0
            showThemeSettings = false
            showAchievementHall = false
            achievementStudentId = null
            accountKey = key
        }
    }
    val updateRelease = state.availableUpdate
    val showUpdate = state.showUpdateDialog && updateRelease != null
    val forceUpdate = updateRelease?.requiresForceUpdate(cn.gradebook.app.BuildConfig.VERSION_CODE) == true
    val activeGuide = state.activeGuide

    BackHandler(enabled = showUpdate && !forceUpdate && state.downloadProgress == null) { model.dismissUpdateDialog() }
    BackHandler(enabled = !showUpdate && activeGuide != null) { model.dismissGuide() }
    BackHandler(enabled = !showUpdate && activeGuide == null && showAchievementHall) { showAchievementHall = false }
    BackHandler(enabled = !showUpdate && activeGuide == null && !showAchievementHall && showThemeSettings) { showThemeSettings = false }
    BackHandler(enabled = !showUpdate && activeGuide == null && !showAchievementHall && !showThemeSettings && state.user != null && tab != 0) { tab = 0 }

    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        if (state.user == null) {
            LoginScreen(model)
        } else if (state.user.mustChangePassword) {
            PasswordScreen(model, required = true, onClose = {})
        } else {
            BoxWithConstraints(
                Modifier
                    .fillMaxSize()
                    .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal)),
            ) {
                val rail = maxWidth >= 600.dp
                val layout = PageLayout(rail, maxWidth >= 840.dp && LocalDensity.current.fontScale <= 1.5f)
                val backdrop = rememberBackdrop()
                val liveGlass = !appearance.reduceTransparency && Build.VERSION.SDK_INT >= 31
                val railInset = if (rail) 88.dp else 0.dp
                val maxContentWidth = if (layout.dualPane) 1680.dp else 960.dp

                CompositionLocalProvider(LocalPageLayout provides layout) {
                    if (state.recapOpen && !showUpdate && activeGuide == null) {
                        BackHandler { model.closeRecap() }
                        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
                            if (manageRecap && state.user.isTeacher) {
                                RecapPublishing(model, onClose = { manageRecap = false })
                            } else {
                                pages.SaveableStateProvider("recap-${state.user.id}-${state.classId}") {
                                    RecapScreen(model, onClose = model::closeRecap, onManage = { manageRecap = true })
                                }
                            }
                        }
                        return@CompositionLocalProvider
                    }
                    // 底层纯净画布与滚动页面：在 Pad 侧栏右侧严格居中，供上方高透玻璃实时折射采样
                    Box(
                        Modifier
                            .fillMaxSize()
                            .then(if (liveGlass) Modifier.backdropSource(backdrop) else Modifier)
                            .background(MaterialTheme.colorScheme.background),
                    ) {
                        Box(
                            modifier = Modifier.fillMaxSize().padding(start = railInset),
                            contentAlignment = Alignment.TopCenter,
                        ) {
                            Box(Modifier.widthIn(max = maxContentWidth).fillMaxSize()) {
                                AnimatedContent(
                                    targetState = tab,
                                    transitionSpec = {
                                        if (appearance.reduceMotion) {
                                            fadeIn(tween(0)) togetherWith fadeOut(tween(0))
                                        } else {
                                            (fadeIn(tween(170)) + scaleIn(initialScale = 0.988f, animationSpec = tween(170)))
                                                .togetherWith(fadeOut(tween(120)))
                                        }
                                    },
                                    label = "页面切换",
                                ) { current ->
                                    val openAchievements: (Int?) -> Unit = { sid ->
                                        achievementStudentId = sid
                                        showAchievementHall = true
                                    }
                                    pages.SaveableStateProvider("${state.user.id}-$current") {
                                        when (current) {
                                            0 -> HomeScreen(model, onScores = { tab = 1 }, onAnalysis = { tab = 2 }, onOpenAchievements = { openAchievements(null) })
                                            1 -> ScoresScreen(model, onAnalyze = { student -> model.selectStudent(student.id); model.selectAnalysisSubject(null); tab = 2 }, onOpenStudentAchievements = { sid -> openAchievements(sid) })
                                            2 -> AnalysisScreen(model)
                                            else -> ProfileScreen(model, onOpenAppearance = { showThemeSettings = true }, onOpenAchievements = { openAchievements(null) })
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // 顶部悬浮栏：
                    // - 平板（rail）：单行统一 iPadOS 顶栏（左侧页面大标题 + 右侧高透玻璃班级/状态/刷新胶囊），节省 60dp 垂直空间
                    // - 手机（!rail）：首页/成绩/分析页顶部悬浮班级与刷新玻璃胶囊，避免窄屏拥挤
                    if (rail || tab in 0..2) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .align(Alignment.TopCenter)
                                .padding(start = railInset),
                            contentAlignment = Alignment.TopCenter,
                        ) {
                            FloatingTopGlassBar(
                                title = pageTitles.getOrElse(tab) { "" },
                                showDataControls = tab in 0..2,
                                padStyle = rail,
                                model = model,
                                backdrop = backdrop,
                                modifier = Modifier
                                    .widthIn(max = maxContentWidth)
                                    .fillMaxWidth()
                                    .statusBarsPadding()
                                    .padding(
                                        horizontal = when {
                                            layout.dualPane -> 16.dp
                                            rail -> 16.dp
                                            else -> 16.dp
                                        },
                                        vertical = if (rail) 8.dp else 8.dp,
                                    ),
                            )
                        }
                    }

                    // 手机底部悬浮高透液态玻璃胶囊 / 平板左侧悬浮高透玻璃导轨
                    FloatingNavigation(
                        selected = tab,
                        onSelect = { tab = it },
                        backdrop = backdrop,
                        vertical = rail,
                        modifier = if (rail) {
                            Modifier
                                .align(Alignment.CenterStart)
                                .padding(start = 12.dp)
                                .statusBarsPadding()
                                .navigationBarsPadding()
                        } else {
                            Modifier
                                .align(Alignment.BottomCenter)
                                .navigationBarsPadding()
                                .padding(horizontal = 24.dp, vertical = 14.dp)
                        },
                    )

                    SnackbarHost(
                        hostState = snackbar,
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(start = railInset)
                            .navigationBarsPadding()
                            .padding(bottom = if (rail) 20.dp else 98.dp, start = 20.dp, end = 20.dp),
                    )

                    if (state.loading) {
                        LinearProgressIndicator(
                            modifier = Modifier.fillMaxWidth().statusBarsPadding().align(Alignment.TopCenter),
                            color = MaterialTheme.colorScheme.primary,
                            trackColor = Color.Transparent,
                        )
                    }

                    // 同根悬浮高透玻璃外观设置面板：直接折射透出底层页面
                    AnimatedVisibility(
                        visible = showThemeSettings,
                        enter = if (appearance.reduceMotion) fadeIn(tween(0)) else fadeIn(tween(180)) + scaleIn(initialScale = 0.95f, animationSpec = tween(200)),
                        exit = if (appearance.reduceMotion) fadeOut(tween(0)) else fadeOut(tween(140)) + scaleOut(targetScale = 0.96f, animationSpec = tween(140)),
                    ) {
                        ThemeSettingsOverlay(
                            model = model,
                            backdrop = backdrop,
                            onDismiss = { showThemeSettings = false },
                        )
                    }

                    // 炫彩成就殿堂与佩戴中心浮层
                    AnimatedVisibility(
                        visible = showAchievementHall,
                        enter = if (appearance.reduceMotion) fadeIn(tween(0)) else fadeIn(tween(200)) + scaleIn(initialScale = 0.94f, animationSpec = tween(220)),
                        exit = if (appearance.reduceMotion) fadeOut(tween(0)) else fadeOut(tween(150)) + scaleOut(targetScale = 0.95f, animationSpec = tween(150)),
                    ) {
                        AchievementHallOverlay(
                            model = model,
                            backdrop = backdrop,
                            initialStudentId = achievementStudentId,
                            onDismiss = { showAchievementHall = false },
                        )
                    }

                    // 新安装 / 版本更新交互式操作指引浮层
                    AnimatedVisibility(
                        visible = activeGuide != null && !showUpdate,
                        enter = if (appearance.reduceMotion) fadeIn(tween(0)) else fadeIn(tween(200)) + scaleIn(initialScale = 0.94f, animationSpec = tween(220)),
                        exit = if (appearance.reduceMotion) fadeOut(tween(0)) else fadeOut(tween(150)) + scaleOut(targetScale = 0.95f, animationSpec = tween(150)),
                    ) {
                        activeGuide?.let { mode ->
                            OperationGuideOverlay(
                                mode = mode,
                                backdrop = backdrop,
                                onFinish = model::dismissGuide,
                            )
                        }
                    }

                    // 自动/手动版本检测升级弹窗浮层
                    AnimatedVisibility(
                        visible = showUpdate,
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
            }
        }
    }
}

/**
 * 顶部悬浮无色高透玻璃控制栏：
 * - 平板模式（padStyle = true）：单行左侧放页面大标题，右侧放高透班级胶囊、状态标签与刷新圆形玻璃按钮；
 * - 手机模式（padStyle = false）：左侧高透班级胶囊，右侧高透刷新圆形按钮，不挤压大标题。
 */
@Composable
private fun FloatingTopGlassBar(
    title: String,
    showDataControls: Boolean,
    padStyle: Boolean,
    model: GradeViewModel,
    backdrop: Backdrop,
    modifier: Modifier = Modifier,
) {
    val state = model.state
    val current = state.classes.find { it.id == state.classId }
    var expanded by remember { mutableStateOf(false) }
    val dark = LocalAppearance.current.dark
    val reducedMotion = LocalAppearance.current.reduceMotion

    val refreshInteraction = remember { MutableInteractionSource() }
    val refreshPressed by refreshInteraction.collectIsPressedAsState()
    val refreshScale by animateFloatAsState(
        targetValue = if (refreshPressed && !reducedMotion) 0.90f else 1f,
        animationSpec = if (reducedMotion) snap() else spring(dampingRatio = 1f, stiffness = 950f),
        label = "顶部刷新按钮缩放",
    )

    Row(
        modifier = modifier.heightIn(min = 44.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (padStyle) {
            Text(
                text = title,
                style = MaterialTheme.typography.headlineMedium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
        }

        if (showDataControls) {
            Box {
                Row(
                    modifier = Modifier
                        .height(42.dp)
                        .clearLiquidGlass(
                            backdrop = backdrop,
                            shape = DesignShape.Pill,
                            cornerRadius = 21.dp,
                            blurRadius = 2.0.dp,
                            rimWidth = 12.dp,
                            tintAlphaLight = 0.08f,
                            tintAlphaDark = 0.14f,
                            elevation = 10.dp,
                        )
                        .clickable { expanded = true }
                        .padding(horizontal = 13.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(Icons.Rounded.School, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurface)
                    Text(
                        text = current?.name ?: "暂无班级",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Icon(Icons.Rounded.ExpandMore, "选择班级", Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                DropdownMenu(
                    expanded = expanded,
                    onDismissRequest = { expanded = false },
                    shape = DesignShape.Control,
                    containerColor = if (dark) Color(0xFF24262C) else Color(0xFFFFFFFF),
                ) {
                    state.classes.forEach { c ->
                        DropdownMenuItem(
                            text = {
                                Text(
                                    text = c.name,
                                    fontWeight = if (c.id == state.classId) FontWeight.SemiBold else FontWeight.Normal,
                                    color = MaterialTheme.colorScheme.onSurface,
                                )
                            },
                            onClick = { model.selectClass(c.id); expanded = false },
                        )
                    }
                }
            }

            if (!padStyle) Spacer(Modifier.weight(1f))

            val statusLabel = current?.term.orEmpty()
            if (padStyle && statusLabel.isNotBlank()) {
                Box(
                    modifier = Modifier
                        .height(34.dp)
                        .clearLiquidGlass(
                            backdrop = backdrop,
                            shape = DesignShape.Pill,
                            cornerRadius = 17.dp,
                            blurRadius = 2.0.dp,
                            rimWidth = 10.dp,
                            tintAlphaLight = 0.07f,
                            tintAlphaDark = 0.12f,
                            elevation = 8.dp,
                        )
                        .padding(horizontal = 11.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = statusLabel,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                    )
                }
            }

            Box(
                modifier = Modifier
                    .size(42.dp)
                    .graphicsLayer { scaleX = refreshScale; scaleY = refreshScale }
                    .clearLiquidGlass(
                        backdrop = backdrop,
                        shape = CircleShape,
                        cornerRadius = 21.dp,
                        blurRadius = 2.0.dp,
                        rimWidth = 12.dp,
                        tintAlphaLight = 0.08f,
                        tintAlphaDark = 0.14f,
                        elevation = 10.dp,
                    )
                    .clickable(
                        interactionSource = refreshInteraction,
                        indication = null,
                        role = Role.Button,
                        onClick = model::refresh,
                    )
                    .semantics { contentDescription = "刷新数据" },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Rounded.Refresh, null, Modifier.size(19.dp), tint = MaterialTheme.colorScheme.onSurface)
            }
        }
    }
}

/**
 * 苹果纯无色高透液态玻璃悬浮导航胶囊 / 平板侧栏：
 * - 极轻模糊（2.2dp）+ 强边缘光学折射（17dp 弯月折射带）+ 纯白双侧菲涅尔亮边
 * - 选中态为透明“液态水滴透镜”（无色高光边 + 轻悬浮投影，弹簧平滑跟随）
 */
@Composable
private fun FloatingNavigation(
    selected: Int,
    onSelect: (Int) -> Unit,
    backdrop: Backdrop,
    vertical: Boolean,
    modifier: Modifier,
) {
    val appearance = LocalAppearance.current
    val dark = appearance.dark
    val reducedMotion = appearance.reduceMotion
    val reducedTrans = appearance.reduceTransparency
    val haptic = LocalHapticFeedback.current
    val sizeMod = if (vertical) {
        Modifier.width(64.dp).height(272.dp)
    } else {
        Modifier.widthIn(max = 332.dp).fillMaxWidth().height(64.dp)
    }

    Box(
        modifier
            .then(sizeMod)
            .testTag(if (vertical) "navigation-rail" else "navigation-bar")
            .clearLiquidGlass(
                backdrop = backdrop,
                shape = DesignShape.Pill,
                cornerRadius = 32.dp,
                blurRadius = 2.2.dp,
                rimWidth = 17.dp,
                tintAlphaLight = 0.08f,
                tintAlphaDark = 0.13f,
                elevation = 14.dp,
            )
            .padding(5.dp),
    ) {
        BoxWithConstraints(Modifier.fillMaxSize().selectableGroup()) {
            val count = navItems.size
            val slotSize = if (vertical) maxHeight / count else maxWidth / count
            val offset by animateDpAsState(
                targetValue = slotSize * selected,
                animationSpec = if (reducedMotion) snap() else spring(dampingRatio = 0.78f, stiffness = 420f),
                label = "液态水滴滑动透镜",
            )

            val dropletFill = when {
                reducedTrans && dark -> Brush.verticalGradient(listOf(Color(0xFF323236), Color(0xFF28282C)))
                reducedTrans -> Brush.verticalGradient(listOf(Color(0xFFEAEAEF), Color(0xFFE0E0E6)))
                dark -> Brush.verticalGradient(
                    listOf(
                        Color.White.copy(alpha = 0.22f),
                        Color.White.copy(alpha = 0.08f),
                    ),
                )
                else -> Brush.verticalGradient(
                    listOf(
                        Color.White.copy(alpha = 0.44f),
                        Color.White.copy(alpha = 0.16f),
                    ),
                )
            }
            val dropletRim = if (dark) {
                Brush.linearGradient(
                    listOf(
                        Color.White.copy(alpha = 0.56f),
                        Color.White.copy(alpha = 0.10f),
                        Color.White.copy(alpha = 0.26f),
                    ),
                )
            } else {
                Brush.linearGradient(
                    listOf(
                        Color.White.copy(alpha = 0.98f),
                        Color.Black.copy(alpha = 0.08f),
                        Color.White.copy(alpha = 0.86f),
                    ),
                )
            }
            val pillMod = if (vertical) {
                Modifier.offset(y = offset).fillMaxWidth().height(slotSize)
            } else {
                Modifier.offset(x = offset).width(slotSize).fillMaxHeight()
            }
            Box(
                pillMod
                    .padding(1.dp)
                    .then(
                        if (!reducedTrans) Modifier.shadow(
                            elevation = if (dark) 5.dp else 3.dp,
                            shape = DesignShape.Pill,
                            ambientColor = Color.Black.copy(alpha = if (dark) 0.36f else 0.10f),
                            spotColor = Color.Black.copy(alpha = if (dark) 0.44f else 0.12f),
                        ) else Modifier
                    )
                    .clip(DesignShape.Pill)
                    .background(dropletFill, DesignShape.Pill)
                    .border(0.95.dp, dropletRim, DesignShape.Pill),
            )

            if (vertical) {
                Column(Modifier.fillMaxSize()) {
                    navItems.forEachIndexed { index, item ->
                        NavigationIcon(
                            item = item,
                            active = selected == index,
                            onClick = {
                                if (selected != index && !reducedMotion) {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                }
                                onSelect(index)
                            },
                            modifier = Modifier.weight(1f).fillMaxWidth().testTag("nav-$index"),
                        )
                    }
                }
            } else {
                Row(Modifier.fillMaxSize()) {
                    navItems.forEachIndexed { index, item ->
                        NavigationIcon(
                            item = item,
                            active = selected == index,
                            onClick = {
                                if (selected != index && !reducedMotion) {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                }
                                onSelect(index)
                            },
                            modifier = Modifier.weight(1f).fillMaxHeight().testTag("nav-$index"),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun NavigationIcon(item: NavItem, active: Boolean, onClick: () -> Unit, modifier: Modifier) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val reduced = LocalAppearance.current.reduceMotion
    val scale by animateFloatAsState(
        targetValue = when {
            pressed && !reduced -> 0.86f
            active && !reduced -> 1.06f
            else -> 1f
        },
        animationSpec = if (reduced) snap() else spring(dampingRatio = 0.78f, stiffness = 700f),
        label = "导航图标缩放",
    )
    Box(
        modifier
            .clip(DesignShape.Pill)
            .selectable(active, interaction, indication = null, role = Role.Tab, onClick = onClick)
            .semantics { contentDescription = item.label },
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = item.icon,
            contentDescription = null,
            modifier = Modifier.size(23.dp).graphicsLayer { scaleX = scale; scaleY = scale },
            tint = if (active) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
fun PageHeader(title: String, trailing: String? = null) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(title, Modifier.weight(1f).marqueeTitle(), style = MaterialTheme.typography.headlineLarge, maxLines = 1, softWrap = false)
        if (!trailing.isNullOrBlank()) {
            Text(trailing, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
        }
    }
}

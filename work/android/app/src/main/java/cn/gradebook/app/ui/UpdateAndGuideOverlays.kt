package cn.gradebook.app.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cn.gradebook.app.BuildConfig
import cn.gradebook.app.GradeViewModel
import cn.gradebook.app.data.AppReleaseInfo
import cn.gradebook.app.data.AppUpdater
import cn.gradebook.app.data.GuideMode
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/**
 * 新版本升级弹窗（同根悬浮纯无色高透液态玻璃面板）：
 * 展示版本号变化、安装包体积、更新日志，并支持应用内直下校验安装或跳转官网展示页下载。
 */
@Composable
fun AppUpdateOverlay(
    release: AppReleaseInfo,
    model: GradeViewModel,
    backdrop: Backdrop?,
    onDismiss: () -> Unit,
    onIgnore: () -> Unit,
) {
    val state = model.state
    val appearance = LocalAppearance.current
    val dark = appearance.dark
    val context = LocalContext.current
    val force = release.requiresForceUpdate(BuildConfig.VERSION_CODE)
    val progress = state.downloadProgress
    val downloading = progress != null
    val readyToInstall = !downloading && !state.downloadedApkPath.isNullOrBlank()

    val openBrowser: (String) -> Unit = { url ->
        runCatching {
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = if (dark) 0.34f else 0.18f))
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = { if (!force && !downloading) onDismiss() },
            )
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .padding(start = 20.dp, end = 20.dp, top = 20.dp, bottom = 20.dp),
        contentAlignment = Alignment.Center,
    ) {
        val surfaceMod = if (backdrop != null) {
            Modifier.clearLiquidGlass(
                backdrop = backdrop,
                shape = DesignShape.Panel,
                cornerRadius = 30.dp,
                blurRadius = 4.0.dp,
                rimWidth = 18.dp,
                tintAlphaLight = 0.30f,
                tintAlphaDark = 0.38f,
                elevation = 22.dp,
            )
        } else {
            Modifier.cleanSurface(shape = DesignShape.Panel)
        }

        Column(
            modifier = Modifier
                .widthIn(max = 480.dp)
                .fillMaxWidth()
                .heightIn(max = 680.dp)
                .testTag("app-update-dialog")
                .then(surfaceMod)
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = {},
                )
                .padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // 顶部图标与版本跃迁标题
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(
                    modifier = Modifier
                        .size(46.dp)
                        .shadow(
                            elevation = if (dark) 8.dp else 6.dp,
                            shape = DesignShape.Control,
                            ambientColor = Color.Black.copy(alpha = if (dark) 0.38f else 0.12f),
                            spotColor = Color.Black.copy(alpha = if (dark) 0.46f else 0.16f),
                        )
                        .clip(DesignShape.Control)
                        .background(if (dark) Color(0xFF2E313A) else Color(0xFFFFFFFF), DesignShape.Control)
                        .border(
                            0.85.dp,
                            if (dark) Color.White.copy(alpha = 0.22f) else Color.Black.copy(alpha = 0.07f),
                            DesignShape.Control,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Rounded.SystemUpdate, null, Modifier.size(23.dp), tint = NumberAccent)
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(
                        text = if (force) "发现重要更新" else "发现新版本",
                        style = MaterialTheme.typography.titleLarge,
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(
                            text = "v${BuildConfig.VERSION_NAME}",
                            style = TabularStyle,
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Icon(
                            Icons.AutoMirrored.Rounded.ArrowForward,
                            null,
                            Modifier.size(13.dp),
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Text(
                            text = "v${release.versionName}",
                            style = TabularStyle,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = NumberAccent,
                        )
                        if (release.sizeBytes > 0L) {
                            Text(
                                text = "· ${AppUpdater.formatBytes(release.sizeBytes)}",
                                style = TabularStyle,
                                fontSize = 11.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
                if (!force && !downloading) {
                    Box(
                        modifier = Modifier
                            .size(34.dp)
                            .testTag("update-close")
                            .cleanSurface(shape = CircleShape, recessed = true)
                            .clickable(role = Role.Button, onClick = onDismiss)
                            .semantics { contentDescription = "关闭更新弹窗" },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.Rounded.Close, null, Modifier.size(17.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }

            // 更新内容列表（可滚动以防内容过长）
            val notes = release.changelog.ifEmpty { release.highlights }.ifEmpty {
                listOf("包含体验优化与稳定性提升，建议升级至最新版本。")
            }
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f, fill = false)
                    .clip(DesignShape.Control)
                    .background(
                        if (dark) Color.White.copy(alpha = 0.045f) else Color.Black.copy(alpha = 0.03f),
                        DesignShape.Control,
                    )
                    .verticalScroll(rememberScrollState())
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("更新内容", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    if (release.releasedAt.isNotBlank()) {
                        Text(release.releasedAt, style = TabularStyle, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                notes.forEach { line ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(9.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Box(
                            Modifier
                                .padding(top = 6.dp)
                                .size(6.dp)
                                .clip(CircleShape)
                                .background(NumberAccent),
                        )
                        Text(
                            text = line,
                            fontSize = 13.sp,
                            lineHeight = 19.sp,
                            color = MaterialTheme.colorScheme.onSurface,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }

            // 下载进度条（支持展示自服优先 / GitHub 回退状态）
            if (progress != null) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(state.downloadStatus ?: "正在下载安装包…", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(
                            "${(progress * 100f).roundToInt().coerceIn(0, 100)}%",
                            style = TabularStyle,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = NumberAccent,
                        )
                    }
                    ProgressBar(value = (progress * 100.0).coerceIn(2.0, 100.0), color = NumberAccent)
                }
            }

            if (!state.updateError.isNullOrBlank()) {
                ErrorCard(state.updateError)
            }

            // 操作按钮区
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                GlassPrimaryButton(
                    text = when {
                        downloading -> "下载中…"
                        readyToInstall -> "立即安装 v${release.versionName}"
                        else -> "立即下载更新"
                    },
                    onClick = {
                        if (release.available) model.downloadAndInstallUpdate()
                        else openBrowser(release.resolvedPageUrl(model.server))
                    },
                    modifier = Modifier.fillMaxWidth().testTag("update-confirm"),
                    enabled = !downloading,
                    loading = downloading,
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    val pageUrl = release.resolvedPageUrl(model.server)
                    if (pageUrl.isNotBlank()) {
                        GlassSecondaryButton(
                            text = "浏览器下载",
                            onClick = { openBrowser(pageUrl) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                    if (!force && !downloading) {
                        GlassSecondaryButton(
                            text = "暂不更新",
                            onClick = onDismiss,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                if (!force && !downloading) {
                    TextButton(
                        onClick = onIgnore,
                        modifier = Modifier.align(Alignment.CenterHorizontally),
                    ) {
                        Text(
                            text = "忽略此版本（后续仍可在「我的 → 检查更新」升级）",
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }
}

private data class GuideStepSpec(
    val badge: String,
    val title: String,
    val description: String,
    val tips: List<String>,
    val icon: ImageVector,
    val visualKind: Int,
)

private fun buildGuideSteps(mode: GuideMode): List<GuideStepSpec> = when (mode) {
    GuideMode.FRESH_INSTALL -> listOf(
        GuideStepSpec(
            badge = "STEP 01 · 高透界面与多端适配",
            title = "纯净高透玻璃，手机平板皆顺手",
            description = "底部（或平板左侧）悬浮液态玻璃胶囊快速切换「首页 / 成绩 / 分析 / 我的」，平板端自动展开左右等高对齐双栏。",
            tips = listOf(
                "顶部悬浮玻璃胶囊可随时切换班级与刷新实时数据",
                "前往「我的 → 外观」可切换浅色 / 深色与无障碍透明度",
            ),
            icon = Icons.Rounded.AutoAwesome,
            visualKind = 0,
        ),
        GuideStepSpec(
            badge = "STEP 02 · 文理科与多维成绩",
            title = "总成绩、文科、理科一键切换",
            description = "在首页、成绩页与分析页中自由切换总分、文科（语数英政史地）或理科（语数英物化生），九科柔彩进度条自动标出同场班均线。",
            tips = listOf(
                "点首页考试名称换场次，点学科表现查看单科趋势",
                "在分析页选择学期或学年，点热力图色块查看单科明细",
            ),
            icon = Icons.Rounded.BarChart,
            visualKind = 1,
        ),
        GuideStepSpec(
            badge = "STEP 03 · 炫彩成就与徽章佩戴",
            title = "点亮专属成就，戴在姓名身旁",
            description = "系统按历次考试成绩自动解锁五大稀有度成就。默认佩戴价值最高的炫彩徽章，也可自由挑选心仪称号展示在姓名后方。",
            tips = listOf(
                "点击姓名旁的成就徽章，或从「我的 → 成就殿堂」进入",
                "在殿堂内点击任意已解锁成就即可实时切换佩戴效果",
            ),
            icon = Icons.Rounded.EmojiEvents,
            visualKind = 2,
        ),
        GuideStepSpec(
            badge = "STEP 04 · 回顾书架",
            title = "从一场考试读到一学年",
            description = "点首页的「回顾」，或从「我的 → 考试回顾与学年回顾」进入书架。学生可以阅读老师当前开放的场次。",
            tips = listOf(
                "左右滑动翻页，点击页码选择章节",
                "教师可以选择学生预览，进入「发布管理」按学年或场次开放回顾",
            ),
            icon = Icons.Rounded.AutoStories,
            visualKind = 1,
        ),
        GuideStepSpec(
            badge = "STEP 05 · 实时同步与自动更新",
            title = "直连官网数据，新版本自动提醒",
            description = "账号与网页端成绩管理系统实时互通，教师录入成绩后手机端下拉或点击刷新即刻同步；新版本发布时自动弹窗提醒升级。",
            tips = listOf(
                "点击「我的 → 检查更新」可随时手动核对最新版本",
                "点击「我的 → 使用指引」可随时再次回顾本操作向导",
            ),
            icon = Icons.Rounded.CloudDone,
            visualKind = 3,
        ),
    )

    GuideMode.UPDATED -> listOf(
        GuideStepSpec(
            badge = "WHAT'S NEW · v${BuildConfig.VERSION_NAME}",
            title = "首页概览与选考体验更清晰",
            description = "首页移除重复分数卡片，圆环直接表示你的得分率并用刻度线标出同场班均；首页、成绩页与分析页统一通过标题下拉切换考试。",
            tips = listOf(
                "点击考试标题即可快速切换场次，减少顶部冗余胶囊",
                "总成绩、文科与理科改为单行分段切换",
            ),
            icon = Icons.Rounded.Insights,
            visualKind = 1,
        ),
        GuideStepSpec(
            badge = "学情热力图",
            title = "单色阶梯与自适应列宽",
            description = "学科热力图改用由浅到深的单色蓝阶梯，得分率高低一眼可辨，并随场次数量自动铺满卡片宽度。",
            tips = listOf(
                "深色模式下同步采用高对比度蓝阶配色",
                "点击色块即可查看单科明细并一键选为本场",
            ),
            icon = Icons.Rounded.AutoStories,
            visualKind = 2,
        ),
        GuideStepSpec(
            badge = "细节打磨",
            title = "字号提升与个人页精简",
            description = "全端最小辅文字号提升至 11sp，纯展示元信息去掉按钮外框；「我的」页面统计栏新增最近班排或班级人数。",
            tips = listOf(
                "纯展示的学期、科数与场次改为普通文字，不再误导点击",
                "可在「我的 → 外观」继续按需调节深浅色与减弱动效",
            ),
            icon = Icons.Rounded.CloudDone,
            visualKind = 3,
        ),
    )
}

/**
 * 新安装 / 版本更新交互式操作指引弹窗（支持左右滑动翻页与一步步引导）。
 */
@Composable
fun OperationGuideOverlay(
    mode: GuideMode,
    backdrop: Backdrop,
    onFinish: () -> Unit,
) {
    val steps = remember(mode) { buildGuideSteps(mode) }
    val pagerState = rememberPagerState(pageCount = { steps.size })
    val scope = rememberCoroutineScope()
    val appearance = LocalAppearance.current
    val dark = appearance.dark
    val reducedMotion = appearance.reduceMotion
    val isLast = pagerState.currentPage == steps.lastIndex

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = if (dark) 0.36f else 0.18f))
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = {},
            )
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .padding(start = 20.dp, end = 20.dp, top = 20.dp, bottom = 20.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 520.dp)
                .fillMaxWidth()
                .heightIn(max = 660.dp)
                .testTag("operation-guide")
                .clearLiquidGlass(
                    backdrop = backdrop,
                    shape = DesignShape.Panel,
                    cornerRadius = 30.dp,
                    blurRadius = 4.0.dp,
                    rimWidth = 18.dp,
                    tintAlphaLight = 0.32f,
                    tintAlphaDark = 0.40f,
                    elevation = 22.dp,
                )
                .padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // 顶部模式标识与跳过按钮
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Row(
                    modifier = Modifier
                        .clip(DesignShape.Pill)
                        .background(
                            if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.05f),
                            DesignShape.Pill,
                        )
                        .padding(horizontal = 11.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Box(Modifier.size(6.dp).clip(CircleShape).background(NumberAccent))
                    Text(
                        text = if (mode == GuideMode.UPDATED) {
                            "已更新至 v${BuildConfig.VERSION_NAME} · 操作指引"
                        } else {
                            "欢迎使用成绩册 · v${BuildConfig.VERSION_NAME}"
                        },
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                }
                Spacer(Modifier.weight(1f))
                TextButton(
                    onClick = onFinish,
                    modifier = Modifier.testTag("guide-skip"),
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                ) {
                    Text("跳过", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }

            // 中部可滑动引导页
            HorizontalPager(
                state = pagerState,
                modifier = Modifier.fillMaxWidth().weight(1f, fill = false),
            ) { page ->
                val step = steps[page]
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    GuideVisualIllustration(kind = step.visualKind, icon = step.icon)

                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(
                            text = step.badge,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.8.sp,
                            color = NumberAccent,
                        )
                        Text(
                            text = step.title,
                            style = MaterialTheme.typography.titleLarge,
                        )
                        Text(
                            text = step.description,
                            fontSize = 13.sp,
                            lineHeight = 20.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }

                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(DesignShape.Control)
                            .background(
                                if (dark) Color.White.copy(alpha = 0.05f) else Color.Black.copy(alpha = 0.032f),
                                DesignShape.Control,
                            )
                            .padding(13.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        step.tips.forEach { tip ->
                            Row(
                                verticalAlignment = Alignment.Top,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Icon(
                                    Icons.Rounded.CheckCircle,
                                    null,
                                    Modifier.padding(top = 2.dp).size(15.dp),
                                    tint = Green,
                                )
                                Text(
                                    text = tip,
                                    fontSize = 12.sp,
                                    lineHeight = 18.sp,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }
                }
            }

            // 底部页码指示点 + 上一步 / 下一步
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.weight(1f),
                ) {
                    repeat(steps.size) { idx ->
                        val active = idx == pagerState.currentPage
                        val width by animateDpAsState(
                            targetValue = if (active) 22.dp else 7.dp,
                            animationSpec = if (reducedMotion) snap() else spring(dampingRatio = 0.8f, stiffness = 460f),
                            label = "指引页码点宽度",
                        )
                        Box(
                            Modifier
                                .height(7.dp)
                                .width(width)
                                .clip(CircleShape)
                                .background(
                                    if (active) NumberAccent
                                    else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.16f),
                                ),
                        )
                    }
                }

                if (pagerState.currentPage > 0) {
                    Box(
                        modifier = Modifier
                            .size(44.dp)
                            .cleanSurface(shape = CircleShape, recessed = true)
                            .clickable(role = Role.Button) {
                                scope.launch {
                                    val prev = (pagerState.currentPage - 1).coerceAtLeast(0)
                                    if (reducedMotion) pagerState.scrollToPage(prev)
                                    else pagerState.animateScrollToPage(prev)
                                }
                            }
                            .semantics { contentDescription = "上一步" },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            Icons.AutoMirrored.Rounded.ArrowBack,
                            null,
                            Modifier.size(18.dp),
                            tint = MaterialTheme.colorScheme.onSurface,
                        )
                    }
                }

                GlassPrimaryButton(
                    text = if (isLast) "开始体验" else "下一步",
                    onClick = {
                        if (isLast) {
                            onFinish()
                        } else {
                            scope.launch {
                                val next = (pagerState.currentPage + 1).coerceAtMost(steps.lastIndex)
                                if (reducedMotion) pagerState.scrollToPage(next)
                                else pagerState.animateScrollToPage(next)
                            }
                        }
                    },
                    modifier = Modifier.widthIn(min = 124.dp).testTag("guide-next"),
                )
            }
        }
    }
}

/** 每页指引顶部的纯代码高质感示意图，呼应应用真实组件风格。 */
@Composable
private fun GuideVisualIllustration(kind: Int, icon: ImageVector) {
    val dark = LocalAppearance.current.dark
    val boxBg = if (dark) Color.White.copy(alpha = 0.055f) else Color.Black.copy(alpha = 0.032f)
    val rim = if (dark) Color.White.copy(alpha = 0.12f) else Color.Black.copy(alpha = 0.06f)

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(126.dp)
            .clip(DesignShape.Card)
            .background(boxBg, DesignShape.Card)
            .border(0.8.dp, rim, DesignShape.Card)
            .padding(16.dp),
        contentAlignment = Alignment.Center,
    ) {
        when (kind) {
            0 -> {
                // 高透玻璃双栏与悬浮胶囊示意
                Row(
                    Modifier.fillMaxSize(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(
                        modifier = Modifier
                            .weight(0.46f)
                            .fillMaxHeight()
                            .cleanSurface(shape = RoundedCornerShape(16.dp))
                            .padding(10.dp),
                        verticalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(icon, null, Modifier.size(15.dp), tint = NumberAccent)
                            Text("高透玻璃", fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                        }
                        Text("886.5", style = TabularStyle, fontSize = 20.sp, fontWeight = FontWeight.Bold, color = NumberAccent)
                        Text("手机 / 平板双端适配", fontSize = 9.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Column(
                        modifier = Modifier
                            .weight(0.54f)
                            .fillMaxHeight()
                            .cleanSurface(shape = RoundedCornerShape(16.dp))
                            .padding(10.dp),
                        verticalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("卡片内顺畅滚动", fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                        ProgressBar(value = 88.0, color = SubjectColors[0], benchmark = 74.0)
                        ProgressBar(value = 92.0, color = SubjectColors[1], benchmark = 78.0)
                        ProgressBar(value = 81.0, color = SubjectColors[2], benchmark = 75.0)
                    }
                }
            }
            1 -> {
                // 文科 / 理科 / 总分三维度与九科柔彩进度条示意
                Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.SpaceBetween) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("总成绩" to true, "理科" to false, "文科" to false).forEach { (label, active) ->
                            Box(
                                modifier = Modifier
                                    .clip(DesignShape.Pill)
                                    .background(
                                        if (active) NumberAccent.copy(alpha = if (dark) 0.24f else 0.14f)
                                        else if (dark) Color.White.copy(alpha = 0.06f) else Color.Black.copy(alpha = 0.04f),
                                        DesignShape.Pill,
                                    )
                                    .padding(horizontal = 10.dp, vertical = 4.dp),
                            ) {
                                Text(
                                    label,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (active) NumberAccent else MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            ProgressBar(value = 86.0, color = SubjectColors[0], benchmark = 74.0)
                            ProgressBar(value = 93.0, color = SubjectColors[1], benchmark = 78.0)
                            ProgressBar(value = 79.0, color = SubjectColors[3], benchmark = 72.0)
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text("87.2%", style = TabularStyle, fontSize = 19.sp, fontWeight = FontWeight.Bold, color = NumberAccent)
                            Text("高于班均 +8.4%", fontSize = 10.sp, color = Green, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }
            2 -> {
                // 炫彩成就徽章佩戴示意
                Column(
                    Modifier.fillMaxSize(),
                    verticalArrangement = Arrangement.SpaceEvenly,
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("林同学", fontSize = 15.sp, fontWeight = FontWeight.Bold)
                        Box(
                            modifier = Modifier
                                .clip(DesignShape.Pill)
                                .background(
                                    Brush.horizontalGradient(
                                        listOf(Color(0xFFFF5E8E), Color(0xFF9B6BFF), Color(0xFF38BDF8)),
                                    ),
                                    DesignShape.Pill,
                                )
                                .border(1.dp, Color.White.copy(alpha = 0.65f), DesignShape.Pill)
                                .padding(horizontal = 10.dp, vertical = 4.dp),
                        ) {
                            Text("✦ 星耀满贯", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = Color.White)
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(
                            "神话" to Color(0xFFFF5E8E),
                            "传说" to Color(0xFFF59E0B),
                            "史诗" to Color(0xFF8B5CF6),
                            "稀有" to Color(0xFF38BDF8),
                        ).forEach { (tier, color) ->
                            Box(
                                modifier = Modifier
                                    .clip(DesignShape.Pill)
                                    .background(color.copy(alpha = if (dark) 0.24f else 0.14f), DesignShape.Pill)
                                    .padding(horizontal = 9.dp, vertical = 3.dp),
                            ) {
                                Text(tier, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = color)
                            }
                        }
                    }
                }
            }
            else -> {
                // 实时同步与自动更新示意
                Row(
                    Modifier.fillMaxSize(),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        IconTile(Icons.Rounded.CloudSync, NumberAccent, 42)
                        Text("官网实时同步", fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Icon(Icons.AutoMirrored.Rounded.ArrowForward, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        IconTile(Icons.Rounded.SystemUpdate, Green, 42)
                        Text("自动版本升级", fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

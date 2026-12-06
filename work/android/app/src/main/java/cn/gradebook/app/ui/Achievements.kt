package cn.gradebook.app.ui

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cn.gradebook.app.GradeViewModel
import cn.gradebook.app.data.*
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/** 五大稀有度极简材质配色（素光微雕体系：黑曜流金 / 香槟流金 / 暮光靛紫 / 冰川青蓝 / 微雾钛银）。 */
data class RarityFx(
    val primary: Color,
    val secondary: Color,
    val highlight: Color,
    val glow: Color,
    val textOnBadgeLight: Color,
    val textOnBadgeDark: Color,
    val surfaceLight: List<Color>,
    val surfaceDark: List<Color>,
    val borderLight: Color,
    val borderDark: Color,
    val borderSweep: List<Color>,
)

fun rarityFxOf(rarity: String): RarityFx = when (rarity) {
    "mythic" -> RarityFx(
        primary = Color(0xFFB58224),
        secondary = Color(0xFFE5BF6E),
        highlight = Color(0xFFF9E5AE),
        glow = Color(0xFFD9AE58),
        textOnBadgeLight = Color(0xFFF6D98E),
        textOnBadgeDark = Color(0xFFF8DF9C),
        surfaceLight = listOf(Color(0xFF282530), Color(0xFF191720)),
        surfaceDark = listOf(Color(0xFF312C3C), Color(0xFF1B1824)),
        borderLight = Color(0xFFE2BC6B),
        borderDark = Color(0xFFE8C678),
        borderSweep = listOf(Color(0xFF8C6B29), Color(0xFFF8E5AF), Color(0xFFD5A84C), Color(0xFF8C6B29)),
    )
    "legend" -> RarityFx(
        primary = Color(0xFF9C6912),
        secondary = Color(0xFFDDB358),
        highlight = Color(0xFFFFFBF0),
        glow = Color(0xFFD9A641),
        textOnBadgeLight = Color(0xFF825409),
        textOnBadgeDark = Color(0xFFF4CE74),
        surfaceLight = listOf(Color(0xFFFFF9EA), Color(0xFFF6E3B4)),
        surfaceDark = listOf(Color(0xFF362C1A), Color(0xFF282012)),
        borderLight = Color(0xFFDBB259),
        borderDark = Color(0xFFA87E2E),
        borderSweep = listOf(Color(0xFFC99B3B), Color(0xFFFFF6D6), Color(0xFFE5BD64), Color(0xFFC99B3B)),
    )
    "epic" -> RarityFx(
        primary = Color(0xFF5D4BB8),
        secondary = Color(0xFF9B8CE0),
        highlight = Color(0xFFFFFFFF),
        glow = Color(0xFF7B6AD1),
        textOnBadgeLight = Color(0xFF5442AE),
        textOnBadgeDark = Color(0xFFC6BCFA),
        surfaceLight = listOf(Color(0xFFF5F2FF), Color(0xFFE4DDFD)),
        surfaceDark = listOf(Color(0xFF28233E), Color(0xFF1F1B32)),
        borderLight = Color(0xFFB5A7EE),
        borderDark = Color(0xFF6B5CB5),
        borderSweep = listOf(Color(0xFFB5A7EE), Color(0xFFFFFFFF), Color(0xFF9E8EE5), Color(0xFFB5A7EE)),
    )
    "rare" -> RarityFx(
        primary = Color(0xFF2D5B94),
        secondary = Color(0xFF6FA3DB),
        highlight = Color(0xFFFFFFFF),
        glow = Color(0xFF3E76B8),
        textOnBadgeLight = Color(0xFF26538A),
        textOnBadgeDark = Color(0xFF95C5FA),
        surfaceLight = listOf(Color(0xFFF0F6FE), Color(0xFFDAEAFB)),
        surfaceDark = listOf(Color(0xFF1B2A3D), Color(0xFF152232)),
        borderLight = Color(0xFF9EC2EA),
        borderDark = Color(0xFF3E6CA0),
        borderSweep = listOf(Color(0xFF9EC2EA), Color(0xFFFFFFFF), Color(0xFF7AAAE0), Color(0xFF9EC2EA)),
    )
    else -> RarityFx(
        primary = Color(0xFF5A6577),
        secondary = Color(0xFF94A3B8),
        highlight = Color(0xFFFFFFFF),
        glow = Color(0xFF64748B),
        textOnBadgeLight = Color(0xFF475569),
        textOnBadgeDark = Color(0xFFCBD5E1),
        surfaceLight = listOf(Color(0xFFF6F7F9), Color(0xFFE7EBF0)),
        surfaceDark = listOf(Color(0xFF282C34), Color(0xFF20232B)),
        borderLight = Color(0xFFCFD6E0),
        borderDark = Color(0xFF475060),
        borderSweep = listOf(Color(0xFFCFD6E0), Color(0xFFFFFFFF), Color(0xFFB8C2D0), Color(0xFFCFD6E0)),
    )
}

fun levelColorsOf(key: String): Pair<Color, Color> = when (key) {
    "king" -> Color(0xFF26232F) to Color(0xFFB58224)
    "diamond" -> Color(0xFF2D5B94) to Color(0xFF5D4BB8)
    "platinum" -> Color(0xFF2D7A84) to Color(0xFF2D5B94)
    "gold" -> Color(0xFFB58224) to Color(0xFFD9AE58)
    "silver" -> Color(0xFF64748B) to Color(0xFF94A3B8)
    else -> Color(0xFF946444) to Color(0xFFB88864)
}

/**
 * 佩戴在名字后方的极简微光成就胶囊（与高透液态玻璃视觉统一）：
 * - 柔和金属/陶瓷微质感底色 + 精工细边 + 柔和斜向丝光扫过 + 专属 24×24 单线图腾
 */
@Composable
fun EquippedAchievementBadge(
    item: AchievementItem,
    modifier: Modifier = Modifier,
    compact: Boolean = false,
    onClick: (() -> Unit)? = null,
) {
    val fx = remember(item.rarity) { rarityFxOf(item.rarity) }
    val dark = LocalAppearance.current.dark
    val reducedMotion = LocalAppearance.current.reduceMotion

    val infinite = rememberInfiniteTransition(label = "佩戴徽章丝光")
    val shimmer by infinite.animateFloat(
        initialValue = -0.8f,
        targetValue = 2.0f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = if (item.rarityOrder >= 3) 3400 else 4400, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "斜向丝光",
    )
    val phase = if (reducedMotion) -9f else shimmer
    val ink = if (dark) fx.textOnBadgeDark else fx.textOnBadgeLight
    val bgBrush = Brush.linearGradient(if (dark) fx.surfaceDark else fx.surfaceLight)
    val borderBrush = if (item.rarityOrder >= 3 && !reducedMotion) {
        Brush.linearGradient(
            colors = fx.borderSweep,
            start = Offset(phase * 140f, 0f),
            end = Offset(phase * 140f + 130f, 50f),
        )
    } else {
        val c = if (dark) fx.borderDark else fx.borderLight
        Brush.linearGradient(listOf(c, c))
    }

    Row(
        modifier = modifier
            .shadow(
                elevation = if (item.rarityOrder >= 3) 4.dp else 2.dp,
                shape = DesignShape.Pill,
                ambientColor = fx.glow.copy(alpha = if (dark) 0.22f else 0.14f),
                spotColor = fx.glow.copy(alpha = if (dark) 0.26f else 0.16f),
            )
            .clip(DesignShape.Pill)
            .background(bgBrush, DesignShape.Pill)
            .drawWithContent {
                drawContent()
                if (phase > -5f) {
                    val w = size.width
                    val h = size.height
                    val bandX = phase * w
                    drawRect(
                        brush = Brush.linearGradient(
                            colors = listOf(
                                Color.Transparent,
                                fx.highlight.copy(alpha = if (item.rarityOrder >= 3) 0.34f else 0.22f),
                                Color.Transparent,
                            ),
                            start = Offset(bandX - h * 0.85f, 0f),
                            end = Offset(bandX + h * 0.85f, h),
                        ),
                    )
                }
            }
            .border(if (item.rarityOrder >= 3) 1.dp else 0.85.dp, borderBrush, DesignShape.Pill)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(
                horizontal = if (compact) 8.dp else 10.dp,
                vertical = if (compact) 3.dp else 4.dp,
            ),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.5.dp),
    ) {
        AchievementGlyphIcon(item.id, ink, if (compact) 12.dp else 14.dp)
        Text(
            text = item.name,
            color = ink,
            fontSize = if (compact) 10.sp else 11.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = 0.15.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/**
 * 极简「素光微雕」成就徽章（Apple Watch 奖章 / 液态玻璃质感）：
 * - 去掉所有花哨射线、漂浮粒子、锯齿星与飘带，回归克制精工的金属/陶瓷圆章与 Squircle；
 * - 保留高级丝滑的斜向镜面扫光与传说/神话流动细边。
 */
@Composable
fun AchievementShowcaseCrest(
    rarity: String,
    unlocked: Boolean,
    modifier: Modifier = Modifier,
    size: Dp = 84.dp,
    achievementId: String = "",
    expired: Boolean = false,
) {
    val fx = remember(rarity) { rarityFxOf(rarity) }
    val dark = LocalAppearance.current.dark
    val reducedMotion = LocalAppearance.current.reduceMotion
    val activeFx = unlocked && !expired
    val subMark = remember(achievementId) { if (achievementId.isNotBlank()) achievementSubMark(achievementId) else null }

    val infinite = rememberInfiniteTransition(label = "徽章丝光")
    val shimmer by infinite.animateFloat(
        initialValue = -1.4f,
        targetValue = 2.6f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = if (rarity == "mythic" || rarity == "legend") 3600 else 4600, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "金属斜向扫光",
    )
    val sheenPhase = if (reducedMotion || !activeFx) -99f else shimmer
    val crestAlpha = if (expired && unlocked) 0.56f else 1f
    val glyphTint = when {
        !unlocked -> MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.42f)
        dark -> fx.textOnBadgeDark
        else -> fx.textOnBadgeLight
    }

    Box(
        modifier
            .size(size)
            .graphicsLayer { alpha = crestAlpha },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.fillMaxSize()) {
            val c = Offset(this.size.width / 2f, this.size.height / 2f)
            val r = minOf(this.size.width, this.size.height) * 0.43f

            if (!unlocked) {
                val lockedBg = if (dark) Color.White.copy(alpha = 0.05f) else Color.Black.copy(alpha = 0.035f)
                val lockedStroke = if (dark) Color.White.copy(alpha = 0.14f) else Color.Black.copy(alpha = 0.10f)
                drawMinimalCrestShape(
                    rarity = rarity,
                    center = c,
                    radius = r,
                    fill = Brush.verticalGradient(listOf(lockedBg, lockedBg)),
                    borderBrush = Brush.linearGradient(listOf(lockedStroke, lockedStroke)),
                    innerStroke = Color.Transparent,
                    strokeWidth = 1.dp.toPx(),
                    sheenPhase = -99f,
                    sheenColor = Color.Transparent,
                )
                return@Canvas
            }

            // 极克制柔和环境微晕（仅传说/神话/史诗轻度托起）
            if (activeFx && rarity != "common") {
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(fx.glow.copy(alpha = if (rarity == "mythic" || rarity == "legend") 0.22f else 0.12f), Color.Transparent),
                        center = c,
                        radius = r * 1.24f,
                    ),
                    radius = r * 1.24f,
                    center = c,
                )
            }

            val fillBrush = Brush.linearGradient(
                colors = if (dark) fx.surfaceDark else fx.surfaceLight,
                start = Offset(c.x - r, c.y - r),
                end = Offset(c.x + r, c.y + r),
            )
            val borderBrush = if ((rarity == "mythic" || rarity == "legend") && activeFx && !reducedMotion) {
                Brush.linearGradient(
                    colors = fx.borderSweep,
                    start = Offset(c.x - r + sheenPhase * r, c.y - r),
                    end = Offset(c.x + r + sheenPhase * r, c.y + r),
                )
            } else {
                val b = if (dark) fx.borderDark else fx.borderLight
                Brush.linearGradient(listOf(b, b.copy(alpha = 0.72f)))
            }
            val innerStroke = if (rarity == "mythic") {
                fx.secondary.copy(alpha = 0.34f)
            } else if (dark) {
                Color.White.copy(alpha = 0.12f)
            } else {
                Color.White.copy(alpha = 0.72f)
            }

            drawMinimalCrestShape(
                rarity = rarity,
                center = c,
                radius = r,
                fill = fillBrush,
                borderBrush = borderBrush,
                innerStroke = innerStroke,
                strokeWidth = if (rarity == "mythic" || rarity == "legend") 1.35.dp.toPx() else 1.1.dp.toPx(),
                sheenPhase = sheenPhase,
                sheenColor = fx.highlight.copy(alpha = if (rarity == "mythic") 0.24f else if (rarity == "legend") 0.42f else 0.32f),
            )
        }

        // 中央纯净极简单线图腾
        val glyphSize = size * 0.42f
        val resolvedId = achievementId.ifBlank {
            when (rarity) {
                "mythic" -> "g1"
                "legend" -> "rank1"
                "epic" -> "iron"
                "rare" -> "all80"
                else -> "first_exam"
            }
        }
        AchievementGlyphIcon(
            achievementId = resolvedId,
            tint = glyphTint,
            size = glyphSize,
        )

        // 仅学科名次/达人保留极简素雅小角标（小圆点印记，绝不厚重抢戏）
        if (subMark != null && size >= 54.dp) {
            val dotBg = if (!unlocked) {
                if (dark) Color(0xFF262A33) else Color(0xFFECEFF4)
            } else if (rarity == "mythic") {
                Color(0xFF2B2735)
            } else if (dark) {
                Color(0xFF1F232C)
            } else {
                Color.White
            }
            val dotBorder = if (!unlocked) Color.Gray.copy(alpha = 0.25f) else if (dark) fx.borderDark else fx.borderLight
            Box(
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(end = 4.dp, bottom = 4.dp)
                    .size(18.dp)
                    .clip(CircleShape)
                    .background(dotBg, CircleShape)
                    .border(0.9.dp, dotBorder, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = subMark,
                    color = glyphTint,
                    fontSize = 9.sp,
                    fontWeight = FontWeight.Bold,
                    lineHeight = 10.sp,
                )
            }
        }
    }
}

private fun DrawScope.drawMinimalCrestShape(
    rarity: String,
    center: Offset,
    radius: Float,
    fill: Brush,
    borderBrush: Brush,
    innerStroke: Color,
    strokeWidth: Float,
    sheenPhase: Float,
    sheenColor: Color,
) {
    val path = Path()
    val innerPath = Path()
    when (rarity) {
        "mythic", "rare" -> {
            // Apple 连续圆角精工方章（Squircle 感圆角矩形）
            val half = radius * 0.94f
            val cr = radius * 0.56f
            path.addRoundRect(
                androidx.compose.ui.geometry.RoundRect(
                    left = center.x - half,
                    top = center.y - half,
                    right = center.x + half,
                    bottom = center.y + half,
                    cornerRadius = androidx.compose.ui.geometry.CornerRadius(cr, cr),
                ),
            )
            val ih = half - 3.dp.toPx()
            val icr = (cr - 2.2.dp.toPx()).coerceAtLeast(4f)
            innerPath.addRoundRect(
                androidx.compose.ui.geometry.RoundRect(
                    left = center.x - ih,
                    top = center.y - ih,
                    right = center.x + ih,
                    bottom = center.y + ih,
                    cornerRadius = androidx.compose.ui.geometry.CornerRadius(icr, icr),
                ),
            )
        }
        "epic" -> {
            // 极简柔和六边形圆润切面章
            val pts = (0 until 6).map { i ->
                val a = -PI / 2.0 + 2.0 * PI * i / 6.0
                Offset(center.x + (radius * 1.02f * cos(a)).toFloat(), center.y + (radius * 1.02f * sin(a)).toFloat())
            }
            path.addSmoothPolygon(pts, cornerFraction = 0.22f)
            val iPts = (0 until 6).map { i ->
                val a = -PI / 2.0 + 2.0 * PI * i / 6.0
                val ir = (radius * 1.02f - 3.dp.toPx()).coerceAtLeast(4f)
                Offset(center.x + (ir * cos(a)).toFloat(), center.y + (ir * sin(a)).toFloat())
            }
            innerPath.addSmoothPolygon(iPts, cornerFraction = 0.22f)
        }
        else -> {
            // 普通（微雾钛银）与传说（香槟流金）：极致纯粹的精工圆章
            val r = radius * 0.96f
            path.addOval(androidx.compose.ui.geometry.Rect(center.x - r, center.y - r, center.x + r, center.y + r))
            val ir = (r - 3.2.dp.toPx()).coerceAtLeast(4f)
            innerPath.addOval(androidx.compose.ui.geometry.Rect(center.x - ir, center.y - ir, center.x + ir, center.y + ir))
        }
    }

    drawPath(path, fill)

    // 柔和斜向金属/玻璃镜面扫光（严格裁切在徽章内）
    if (sheenPhase > -10f && sheenColor.alpha > 0f) {
        clipPath(path) {
            val sweepX = center.x + (sheenPhase - 0.5f) * radius * 2.2f
            drawRect(
                brush = Brush.linearGradient(
                    colors = listOf(Color.Transparent, sheenColor, Color.Transparent),
                    start = Offset(sweepX - radius * 0.45f, center.y - radius),
                    end = Offset(sweepX + radius * 0.45f, center.y + radius),
                ),
                topLeft = Offset(center.x - radius * 1.2f, center.y - radius * 1.2f),
                size = Size(radius * 2.4f, radius * 2.4f),
            )
        }
    }

    if (innerStroke.alpha > 0f) {
        drawPath(innerPath, innerStroke, style = Stroke(0.85.dp.toPx()))
    }
    drawPath(path, borderBrush, style = Stroke(strokeWidth, join = StrokeJoin.Round))
}

private fun Path.addSmoothPolygon(points: List<Offset>, cornerFraction: Float) {
    val n = points.size
    if (n < 3) return
    for (i in 0 until n) {
        val prev = points[(i - 1 + n) % n]
        val curr = points[i]
        val next = points[(i + 1) % n]
        val p1 = Offset(curr.x + (prev.x - curr.x) * cornerFraction, curr.y + (prev.y - curr.y) * cornerFraction)
        val p2 = Offset(curr.x + (next.x - curr.x) * cornerFraction, curr.y + (next.y - curr.y) * cornerFraction)
        if (i == 0) moveTo(p1.x, p1.y) else lineTo(p1.x, p1.y)
        quadraticTo(curr.x, curr.y, p2.x, p2.y)
    }
    close()
}

/** 入口展示卡（用于「我的」页）：展示段位、成就积分、当前佩戴徽章与一键进入成就殿堂。 */
@Composable
fun AchievementEntryCard(
    archive: AchievementArchive?,
    classOverview: ClassAchievementOverview?,
    equipped: AchievementItem?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val fx = remember(equipped?.rarity) { rarityFxOf(equipped?.rarity ?: "legend") }
    val dark = LocalAppearance.current.dark
    val (lvStart, lvEnd) = levelColorsOf(archive?.level?.key ?: "gold")

    Column(
        modifier = modifier
            .fillMaxWidth()
            .shadow(
                elevation = if (dark) 10.dp else 7.dp,
                shape = DesignShape.Card,
                ambientColor = fx.glow.copy(alpha = if (dark) 0.34f else 0.18f),
                spotColor = fx.glow.copy(alpha = if (dark) 0.42f else 0.22f),
            )
            .clip(DesignShape.Card)
            .background(
                Brush.linearGradient(
                    if (dark) listOf(Color(0xFF23242C), fx.primary.copy(alpha = 0.20f))
                    else listOf(Color.White, fx.secondary.copy(alpha = 0.14f)),
                ),
                DesignShape.Card,
            )
            .border(1.dp, Brush.linearGradient(listOf(fx.highlight.copy(alpha = 0.72f), fx.primary.copy(alpha = 0.32f))), DesignShape.Card)
            .clickable(onClick = onClick)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            if (equipped != null) {
                AchievementShowcaseCrest(equipped.rarity, unlocked = true, size = 56.dp, achievementId = equipped.id, expired = equipped.status == "expired")
            } else {
                AchievementShowcaseCrest("legend", unlocked = true, size = 56.dp, achievementId = "rank1")
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("成就殿堂", style = MaterialTheme.typography.titleMedium)
                    if (archive != null) {
                        Text(
                            text = archive.level.label,
                            color = Color.White,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier
                                .clip(DesignShape.Pill)
                                .background(Brush.horizontalGradient(listOf(lvStart, lvEnd)), DesignShape.Pill)
                                .padding(horizontal = 8.dp, vertical = 2.dp),
                        )
                    }
                }
                Text(
                    text = when {
                        archive != null -> "已解锁 ${archive.unlocked}/${archive.total} 枚 · ${archive.points} 成就分 · 点击切换佩戴"
                        classOverview != null -> "全班共 ${classOverview.total} 枚勋章 · 点击查看班级成就榜"
                        else -> "查看全部成就勋章与佩戴特效"
                    },
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                )
            }
            Icon(Icons.Rounded.ChevronRight, null, Modifier.size(20.dp), tint = fx.primary)
        }
        if (equipped != null) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("当前佩戴", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                EquippedAchievementBadge(equipped, compact = true)
                Spacer(Modifier.weight(1f))
                Text("+${equipped.points} 分", style = TabularStyle, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = fx.primary)
            }
        }
    }
}

/**
 * 全屏炫彩「成就殿堂」浮层：
 * - 学生模式：顶部大舞台佩戴预览 + 段位进度条 + 8 维度筛选 + 多列动态流光勋章墙（点击任意已解锁勋章即刻佩戴）
 * - 教师模式：班级成就榜（点击学生展开该生完整勋章墙）+ 全班勋章解锁率图鉴
 */
@Composable
fun AchievementHallOverlay(
    model: GradeViewModel,
    backdrop: Backdrop,
    initialStudentId: Int? = null,
    onDismiss: () -> Unit,
) {
    val state = model.state
    val dark = LocalAppearance.current.dark
    val teacher = state.user?.isTeacher == true
    var inspectingStudentId by remember(initialStudentId) { mutableStateOf(initialStudentId) }
    var teacherTab by remember { mutableIntStateOf(0) } // 0=班级成就榜 1=全班勋章图鉴
    var selectedCategory by remember { mutableStateOf("all") }

    LaunchedEffect(inspectingStudentId) {
        inspectingStudentId?.let { model.loadStudentAchievements(it) }
    }

    val activeArchive = if (inspectingStudentId != null) {
        state.studentArchives[inspectingStudentId]
    } else if (!teacher) {
        state.myAchievements
    } else null

    val canEquip = !teacher && inspectingStudentId == null
    val equipped = if (canEquip) state.equippedAchievement else activeArchive?.highestValueUnlocked()

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = if (dark) 0.54f else 0.26f))
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = onDismiss)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .padding(start = 14.dp, end = 14.dp, top = 16.dp, bottom = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 980.dp)
                .fillMaxSize()
                .clearLiquidGlass(
                    backdrop = backdrop,
                    shape = DesignShape.Panel,
                    cornerRadius = 28.dp,
                    blurRadius = 4.5.dp,
                    rimWidth = 18.dp,
                    tintAlphaLight = 0.72f,
                    tintAlphaDark = 0.74f,
                    elevation = 22.dp,
                )
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = {})
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // 顶部标题栏
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (teacher && inspectingStudentId != null) {
                    Box(
                        modifier = Modifier
                            .size(36.dp)
                            .clip(CircleShape)
                            .background(if (dark) Color.White.copy(alpha = 0.10f) else Color.Black.copy(alpha = 0.06f))
                            .clickable { inspectingStudentId = null },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, "返回班级榜", Modifier.size(18.dp))
                    }
                }
                Column(Modifier.weight(1f)) {
                    Text(
                        text = when {
                            inspectingStudentId != null -> "${activeArchive?.name ?: "学生"}的成就殿堂"
                            teacher -> "班级成就殿堂"
                            else -> "我的成就殿堂"
                        },
                        style = MaterialTheme.typography.titleLarge,
                    )
                    Text(
                        text = if (canEquip) "点击任意已解锁勋章即可佩戴在名字后方，默认佩戴价值最高勋章" else "同步服务端实时成就档案",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .background(if (dark) Color.White.copy(alpha = 0.10f) else Color.Black.copy(alpha = 0.06f))
                        .clickable(role = Role.Button, onClick = onDismiss)
                        .semantics { contentDescription = "关闭成就殿堂" },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Rounded.Close, null, Modifier.size(18.dp))
                }
            }

            if (activeArchive != null) {
                StudentAchievementHallBody(
                    archive = activeArchive,
                    equipped = equipped,
                    canEquip = canEquip,
                    hasManualChoice = state.equippedAchievementId != null,
                    selectedCategory = selectedCategory,
                    onSelectCategory = { selectedCategory = it },
                    onEquip = model::equipAchievement,
                    modifier = Modifier.weight(1f),
                )
            } else if (teacher && inspectingStudentId != null) {
                Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(strokeWidth = 2.5.dp, color = NumberAccent)
                }
            } else if (teacher && state.classAchievements != null) {
                TeacherAchievementHallBody(
                    overview = state.classAchievements,
                    tab = teacherTab,
                    onTabChange = { teacherTab = it },
                    onInspectStudent = { inspectingStudentId = it },
                    modifier = Modifier.weight(1f),
                )
            } else {
                Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                    Text("暂无成就数据，请刷新或登录后查看", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}

@Composable
private fun StudentAchievementHallBody(
    archive: AchievementArchive,
    equipped: AchievementItem?,
    canEquip: Boolean,
    hasManualChoice: Boolean,
    selectedCategory: String,
    onSelectCategory: (String) -> Unit,
    onEquip: (String?) -> Unit,
    modifier: Modifier = Modifier,
) {
    val dark = LocalAppearance.current.dark
    val haptic = LocalHapticFeedback.current
    val reducedMotion = LocalAppearance.current.reduceMotion
    val fx = remember(equipped?.rarity) { rarityFxOf(equipped?.rarity ?: "legend") }
    val (lvStart, lvEnd) = levelColorsOf(archive.level.key)

    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        // 炫彩佩戴主舞台
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .shadow(12.dp, DesignShape.Card, ambientColor = fx.glow.copy(alpha = 0.36f), spotColor = fx.glow.copy(alpha = 0.44f))
                .clip(DesignShape.Card)
                .background(
                    Brush.linearGradient(
                        if (dark) listOf(Color(0xFF1D1E26), fx.primary.copy(alpha = 0.26f), Color(0xFF1A1B22))
                        else listOf(Color.White, fx.secondary.copy(alpha = 0.16f), Color(0xFFFDFDFF)),
                    ),
                    DesignShape.Card,
                )
                .border(1.2.dp, Brush.linearGradient(fx.borderSweep), DesignShape.Card)
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            AchievementShowcaseCrest(
                rarity = equipped?.rarity ?: "common",
                unlocked = equipped != null,
                size = 86.dp,
                achievementId = equipped?.id.orEmpty(),
                expired = equipped?.status == "expired",
            )
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = archive.name,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                    )
                    if (equipped != null) {
                        EquippedAchievementBadge(equipped, compact = false)
                    }
                }
                if (equipped != null) {
                    Text(
                        text = "${equipped.rarityLabel} · +${equipped.points} 分 · ${equipped.desc}",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2,
                    )
                }
                // 段位与积分进度条
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = archive.level.label,
                        color = Color.White,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier
                            .clip(DesignShape.Pill)
                            .background(Brush.horizontalGradient(listOf(lvStart, lvEnd)), DesignShape.Pill)
                            .padding(horizontal = 8.dp, vertical = 2.dp),
                    )
                    Text(
                        text = "${archive.points} 分 · 已解锁 ${archive.unlocked}/${archive.total}",
                        style = TabularStyle,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = NumberAccent,
                    )
                    Spacer(Modifier.weight(1f))
                    if (canEquip && hasManualChoice) {
                        Text(
                            text = "恢复默认最高",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = fx.primary,
                            modifier = Modifier
                                .clip(DesignShape.Pill)
                                .background(fx.primary.copy(alpha = 0.12f), DesignShape.Pill)
                                .clickable { onEquip(null) }
                                .padding(horizontal = 9.dp, vertical = 3.dp),
                        )
                    }
                }
                Box(
                    Modifier
                        .fillMaxWidth()
                        .height(6.dp)
                        .clip(DesignShape.Pill)
                        .background(if (dark) Color.White.copy(alpha = 0.10f) else Color.Black.copy(alpha = 0.07f)),
                ) {
                    Box(
                        Modifier
                            .fillMaxWidth((archive.level.pct / 100f).coerceIn(0.05f, 1f))
                            .fillMaxHeight()
                            .clip(DesignShape.Pill)
                            .background(Brush.horizontalGradient(listOf(lvStart, lvEnd))),
                    )
                }
            }
        }

        // 分类筛选横条
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ACHIEVEMENT_CATEGORIES.forEach { (key, label) ->
                GlassFilterPill(label, selected = selectedCategory == key, onClick = { onSelectCategory(key) })
            }
        }

        // 勋章多列网格
        val filtered = remember(archive.items, selectedCategory) {
            archive.items.filter { item ->
                when (selectedCategory) {
                    "all" -> true
                    "unlocked" -> item.unlocked
                    else -> item.cat == selectedCategory
                }
            }.sortedWith(
                compareByDescending<AchievementItem> { it.unlocked }
                    .thenByDescending { it.isActive }
                    .thenByDescending { it.points }
                    .thenByDescending { it.progress },
            )
        }

        LazyVerticalGrid(
            columns = GridCells.Adaptive(minSize = 158.dp),
            modifier = Modifier.weight(1f).fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            items(filtered, key = { it.id }) { item ->
                AchievementWallCard(
                    item = item,
                    isEquipped = equipped?.id == item.id,
                    canEquip = canEquip && item.unlocked,
                    onEquipClick = {
                        if (!reducedMotion) haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        onEquip(item.id)
                    },
                )
            }
        }
    }
}

@Composable
private fun AchievementWallCard(
    item: AchievementItem,
    isEquipped: Boolean,
    canEquip: Boolean,
    onEquipClick: () -> Unit,
) {
    val fx = remember(item.rarity) { rarityFxOf(item.rarity) }
    val dark = LocalAppearance.current.dark
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val reduced = LocalAppearance.current.reduceMotion
    val scale by animateFloatAsState(
        targetValue = if (pressed && canEquip && !reduced) 0.96f else 1f,
        animationSpec = if (reduced) snap() else spring(dampingRatio = 0.8f, stiffness = 700f),
        label = "勋章卡点击缩放",
    )

    val cardBg = when {
        !item.unlocked && dark -> Brush.verticalGradient(listOf(Color(0xFF1F2026), Color(0xFF1B1C21)))
        !item.unlocked -> Brush.verticalGradient(listOf(Color(0xFFF6F6F9), Color(0xFFF0F1F5)))
        dark -> Brush.linearGradient(listOf(Color(0xFF252630), fx.primary.copy(alpha = if (isEquipped) 0.30f else 0.16f)))
        else -> Brush.linearGradient(listOf(Color.White, fx.secondary.copy(alpha = if (isEquipped) 0.20f else 0.10f)))
    }
    val borderBrush = when {
        isEquipped -> Brush.linearGradient(fx.borderSweep)
        item.unlocked -> Brush.linearGradient(listOf(fx.highlight.copy(alpha = 0.72f), fx.primary.copy(alpha = 0.34f)))
        else -> Brush.linearGradient(listOf(Color.Gray.copy(alpha = 0.16f), Color.Gray.copy(alpha = 0.08f)))
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .graphicsLayer { scaleX = scale; scaleY = scale }
            .then(
                if (item.unlocked) Modifier.shadow(
                    elevation = if (isEquipped) 10.dp else 4.dp,
                    shape = RoundedCornerShape(20.dp),
                    ambientColor = fx.glow.copy(alpha = if (isEquipped) 0.45f else 0.18f),
                    spotColor = fx.glow.copy(alpha = if (isEquipped) 0.55f else 0.24f),
                ) else Modifier
            )
            .clip(RoundedCornerShape(20.dp))
            .background(cardBg, RoundedCornerShape(20.dp))
            .border(if (isEquipped) 1.6.dp else 0.9.dp, borderBrush, RoundedCornerShape(20.dp))
            .then(if (canEquip) Modifier.clickable(interactionSource = interaction, indication = null, onClick = onEquipClick) else Modifier)
            .padding(14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = item.rarityLabel,
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold,
                color = if (item.unlocked) fx.primary else MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                text = "+${item.points}",
                style = TabularStyle,
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold,
                color = if (item.unlocked) fx.primary else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        AchievementShowcaseCrest(
            rarity = item.rarity,
            unlocked = item.unlocked,
            size = 70.dp,
            achievementId = item.id,
            expired = item.status == "expired",
        )

        Text(
            text = item.name,
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold,
            color = if (item.unlocked) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Text(
            text = item.desc,
            fontSize = 10.sp,
            lineHeight = 14.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
            maxLines = 2,
            minLines = 2,
            overflow = TextOverflow.Ellipsis,
        )

        if (item.unlocked) {
            val tagText = when {
                isEquipped -> "佩戴中"
                canEquip -> "点击佩戴"
                item.status == "expired" -> "曾达成"
                item.hold > 0 -> "连持 ${item.hold} 场"
                else -> "已解锁"
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(DesignShape.Pill)
                    .background(
                        if (isEquipped) Brush.horizontalGradient(if (dark) fx.surfaceDark else fx.surfaceLight)
                        else Brush.horizontalGradient(listOf(fx.primary.copy(alpha = 0.14f), fx.secondary.copy(alpha = 0.14f))),
                        DesignShape.Pill,
                    )
                    .padding(vertical = 5.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = tagText,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (isEquipped) (if (dark) fx.textOnBadgeDark else fx.textOnBadgeLight) else fx.primary,
                )
            }
        } else {
            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                ProgressBar(item.progress.toDouble(), fx.primary.copy(alpha = 0.65f))
                Text(
                    text = "进度 ${item.progress}%",
                    style = TabularStyle,
                    fontSize = 10.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.align(Alignment.CenterHorizontally),
                )
            }
        }
    }
}

@Composable
private fun TeacherAchievementHallBody(
    overview: ClassAchievementOverview,
    tab: Int,
    onTabChange: (Int) -> Unit,
    onInspectStudent: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            GlassFilterPill("班级成就榜 (${overview.students.size})", selected = tab == 0, onClick = { onTabChange(0) })
            GlassFilterPill("全班勋章图鉴 (${overview.tally.size})", selected = tab == 1, onClick = { onTabChange(1) })
        }

        if (tab == 0) {
            LazyColumn(Modifier.weight(1f).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                itemsIndexed(overview.students, key = { _, s -> s.studentId }) { idx, s ->
                    val (lvStart, lvEnd) = levelColorsOf(s.level.key)
                    InteractiveGlassCard(onClick = { onInspectStudent(s.studentId) }, contentPadding = PaddingValues(14.dp)) {
                        Text(
                            text = "#${idx + 1}",
                            style = TabularStyle,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (idx < 3) lvStart else MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.width(30.dp),
                        )
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(s.name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                Text(
                                    text = s.level.label,
                                    color = Color.White,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier
                                        .clip(DesignShape.Pill)
                                        .background(Brush.horizontalGradient(listOf(lvStart, lvEnd)), DesignShape.Pill)
                                        .padding(horizontal = 7.dp, vertical = 2.dp),
                                )
                            }
                            Text("已解锁 ${s.unlocked}/${s.total} 枚 · 生效 ${s.active} 枚", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text("${s.points}", style = TabularStyle, fontSize = 18.sp, fontWeight = FontWeight.Bold, color = NumberAccent)
                            Text("成就分", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Icon(Icons.Rounded.ChevronRight, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        } else {
            LazyVerticalGrid(
                columns = GridCells.Adaptive(minSize = 180.dp),
                modifier = Modifier.weight(1f).fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                items(overview.tally.sortedByDescending { rarityOrderOf(it.rarity) * 1000 + it.rate }, key = { it.id }) { t ->
                    val fx = rarityFxOf(t.rarity)
                    PaperCard {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            AchievementShowcaseCrest(t.rarity, unlocked = t.unlocked > 0, size = 48.dp, achievementId = t.id)
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(t.name, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text("${rarityLabelOf(t.rarity)} · ${t.unlocked}/${t.total} 人", fontSize = 10.sp, color = fx.primary)
                            }
                        }
                        Text(t.desc, fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2)
                        ProgressBar(t.rate.toDouble(), fx.primary)
                    }
                }
            }
        }
    }
}

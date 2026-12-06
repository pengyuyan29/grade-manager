package cn.gradebook.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.unit.Dp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/**
 * 76 枚成就「素光微雕」极简单线矢量图腾库（SF Symbols 风格统一 1.75px 均宽圆角单线，与 Web SVG 1:1 同步）。
 */
fun achievementGlyphKey(achievementId: String): String {
    if (achievementId.startsWith("subj_")) {
        val parts = achievementId.split('_')
        if (parts.size >= 2) return "subj_${parts[1]}"
    }
    return achievementId
}

/** 仅用于区分同图腾不同档位的极简角标（如九科的 1/2/3/★），其余成就依靠独立图腾区分，保持画面纯净。 */
fun achievementSubMark(achievementId: String): String? = when {
    achievementId.startsWith("subj_") && achievementId.endsWith("_r1") -> "1"
    achievementId.startsWith("subj_") && achievementId.endsWith("_r2") -> "2"
    achievementId.startsWith("subj_") && achievementId.endsWith("_r3") -> "3"
    achievementId.startsWith("subj_") && achievementId.endsWith("_star") -> "★"
    else -> null
}

@Composable
fun AchievementGlyphIcon(
    achievementId: String,
    tint: Color,
    size: Dp,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier.size(size)) {
        drawAchievementGlyph(
            glyphKey = achievementGlyphKey(achievementId),
            tint = tint,
            topLeft = Offset.Zero,
            sizePx = minOf(this.size.width, this.size.height),
        )
    }
}

/**
 * 在 24×24 坐标系内绘制极简均宽单线图腾，无多余色块堆叠，保证 13dp 小标与 68dp 徽章皆克制耐看。
 */
fun DrawScope.drawAchievementGlyph(
    glyphKey: String,
    tint: Color,
    topLeft: Offset,
    sizePx: Float,
) {
    val s = sizePx / 24f
    fun pt(x: Float, y: Float) = Offset(topLeft.x + x * s, topLeft.y + y * s)
    fun st(w: Float = 1.75f) = Stroke(width = w * s, cap = StrokeCap.Round, join = StrokeJoin.Round)
    val subtle = tint.copy(alpha = tint.alpha * 0.52f)

    fun poly(vararg coords: Pair<Float, Float>, close: Boolean = true): Path = Path().apply {
        coords.forEachIndexed { idx, (x, y) ->
            val p = pt(x, y)
            if (idx == 0) moveTo(p.x, p.y) else lineTo(p.x, p.y)
        }
        if (close) close()
    }

    fun starPath(cx: Float, cy: Float, outerR: Float, innerR: Float, points: Int = 5): Path = Path().apply {
        for (i in 0 until points * 2) {
            val r = if (i % 2 == 0) outerR else innerR
            val a = -PI / 2.0 + PI * i / points
            val p = pt(cx + (r * cos(a)).toFloat(), cy + (r * sin(a)).toFloat())
            if (i == 0) moveTo(p.x, p.y) else lineTo(p.x, p.y)
        }
        close()
    }

    when (glyphKey) {
        /* ==================== A. 学业里程碑 ==================== */
        "first_exam" -> {
            drawLine(tint, pt(6.5f, 19.5f), pt(6.5f, 4.5f), strokeWidth = 1.8f * s, cap = StrokeCap.Round)
            drawPath(poly(6.5f to 5.5f, 18f to 9f, 6.5f to 13f), tint, style = st())
        }
        "full_attend" -> {
            drawRoundRect(tint, pt(4.5f, 4.5f), Size(6f * s, 6f * s), CornerRadius(1.5f * s), style = st(1.6f))
            drawRoundRect(tint, pt(13.5f, 4.5f), Size(6f * s, 6f * s), CornerRadius(1.5f * s), style = st(1.6f))
            drawRoundRect(tint, pt(4.5f, 13.5f), Size(6f * s, 6f * s), CornerRadius(1.5f * s), style = st(1.6f))
            drawRoundRect(tint, pt(13.5f, 13.5f), Size(6f * s, 6f * s), CornerRadius(1.5f * s), style = st(1.6f))
        }
        "rank3" -> {
            drawLine(tint, pt(4f, 19f), pt(20f, 19f), strokeWidth = 1.75f * s, cap = StrokeCap.Round)
            drawRoundRect(subtle, pt(4.8f, 14f), Size(4.2f * s, 5f * s), CornerRadius(0.8f * s), style = st(1.5f))
            drawRoundRect(subtle, pt(9.9f, 10f), Size(4.2f * s, 9f * s), CornerRadius(0.8f * s), style = st(1.5f))
            drawRoundRect(tint, pt(15f, 12.2f), Size(4.2f * s, 6.8f * s), CornerRadius(0.8f * s), style = st(1.75f))
            drawCircle(tint, 1.2f * s, pt(17.1f, 8.8f))
        }
        "rank2" -> {
            val cup = Path().apply {
                moveTo(pt(7.5f, 5.5f).x, pt(7.5f, 5.5f).y)
                lineTo(pt(16.5f, 5.5f).x, pt(16.5f, 5.5f).y)
                lineTo(pt(16.5f, 10.2f).x, pt(16.5f, 10.2f).y)
                cubicTo(pt(16.5f, 13.2f).x, pt(16.5f, 13.2f).y, pt(14.5f, 15f).x, pt(14.5f, 15f).y, pt(12f, 15f).x, pt(12f, 15f).y)
                cubicTo(pt(9.5f, 15f).x, pt(9.5f, 15f).y, pt(7.5f, 13.2f).x, pt(7.5f, 13.2f).y, pt(7.5f, 10.2f).x, pt(7.5f, 10.2f).y)
                close()
            }
            drawPath(cup, tint, style = st())
            drawLine(tint, pt(12f, 15f), pt(12f, 18.8f), strokeWidth = 1.75f * s, cap = StrokeCap.Round)
            drawLine(tint, pt(8.8f, 18.8f), pt(15.2f, 18.8f), strokeWidth = 1.75f * s, cap = StrokeCap.Round)
        }
        "rank1" -> {
            drawPath(poly(4.2f to 16.5f, 5.6f to 8.2f, 9.6f to 11.6f, 12f to 5.8f, 14.4f to 11.6f, 18.4f to 8.2f, 19.8f to 16.5f), tint, style = st())
            drawLine(tint, pt(5.2f, 19.2f), pt(18.8f, 19.2f), strokeWidth = 1.8f * s, cap = StrokeCap.Round)
        }
        "g300" -> {
            drawCircle(subtle, 7.5f * s, pt(12f, 12f), style = st(1.5f))
            drawPath(starPath(12f, 12f, 4.2f, 1.9f), tint, style = st(1.55f))
        }
        "g100" -> {
            drawLine(tint, pt(6.6f, 9.2f), pt(6.6f, 14.8f), strokeWidth = 1.8f * s, cap = StrokeCap.Round)
            drawLine(tint, pt(5.3f, 10.4f), pt(6.6f, 9.2f), strokeWidth = 1.65f * s, cap = StrokeCap.Round)
            drawRoundRect(tint, pt(9.4f, 9.2f), Size(3.6f * s, 5.6f * s), CornerRadius(1.8f * s), style = st(1.65f))
            drawRoundRect(tint, pt(14.8f, 9.2f), Size(3.6f * s, 5.6f * s), CornerRadius(1.8f * s), style = st(1.65f))
        }
        "g50" -> {
            drawPath(poly(12f to 4f, 19.5f to 12f, 12f to 20f, 4.5f to 12f), tint, style = st())
            drawPath(poly(12f to 8.2f, 15.6f to 12f, 12f to 15.8f, 8.4f to 12f), subtle, style = st(1.45f))
        }
        "g10" -> {
            drawPath(poly(10.4f to 12.6f, 13.6f to 12.6f, 12.9f to 19.2f, 11.1f to 19.2f), tint, style = st(1.65f))
            drawLine(tint, pt(8.6f, 12.5f), pt(15.4f, 12.5f), strokeWidth = 1.75f * s, cap = StrokeCap.Round)
            val flame = Path().apply {
                moveTo(pt(12f, 4.2f).x, pt(12f, 4.2f).y)
                cubicTo(pt(15f, 6.8f).x, pt(15f, 6.8f).y, pt(15.2f, 9.8f).x, pt(15.2f, 9.8f).y, pt(12f, 11.4f).x, pt(12f, 11.4f).y)
                cubicTo(pt(8.8f, 9.8f).x, pt(8.8f, 9.8f).y, pt(9f, 6.8f).x, pt(9f, 6.8f).y, pt(12f, 4.2f).x, pt(12f, 4.2f).y)
                close()
            }
            drawPath(flame, tint, style = st(1.65f))
        }
        "g1" -> {
            drawLine(subtle, pt(12f, 3.2f), pt(12f, 5.2f), strokeWidth = 1.5f * s, cap = StrokeCap.Round)
            drawLine(subtle, pt(5.8f, 5.8f), pt(7.2f, 7.2f), strokeWidth = 1.5f * s, cap = StrokeCap.Round)
            drawLine(subtle, pt(18.2f, 5.8f), pt(16.8f, 7.2f), strokeWidth = 1.5f * s, cap = StrokeCap.Round)
            drawPath(poly(5.5f to 17.2f, 6.8f to 9.8f, 10f to 12.6f, 12f to 7.6f, 14f to 12.6f, 17.2f to 9.8f, 18.5f to 17.2f), tint, style = st())
            drawLine(tint, pt(6.4f, 19.6f), pt(17.6f, 19.6f), strokeWidth = 1.8f * s, cap = StrokeCap.Round)
        }
        "perfect" -> {
            drawCircle(tint, 8f * s, pt(12f, 12f), style = st())
            drawPath(poly(8.4f to 12.2f, 10.9f to 14.7f, 15.8f to 9.6f, close = false), tint, style = st(1.9f))
        }

        /* ==================== B. 九大学科专精（极简符号） ==================== */
        "subj_yw" -> {
            drawRoundRect(tint, pt(5.5f, 4.8f), Size(11f * s, 14.4f * s), CornerRadius(2f * s), style = st(1.65f))
            drawLine(subtle, pt(8.3f, 8.8f), pt(13.2f, 8.8f), strokeWidth = 1.5f * s, cap = StrokeCap.Round)
            drawLine(subtle, pt(8.3f, 12f), pt(12f, 12f), strokeWidth = 1.5f * s, cap = StrokeCap.Round)
            drawLine(tint, pt(19.2f, 7.2f), pt(13.8f, 16.5f), strokeWidth = 1.85f * s, cap = StrokeCap.Round)
        }
        "subj_sx" -> {
            val topBar = Path().apply {
                moveTo(pt(5.4f, 8f).x, pt(5.4f, 8f).y)
                quadraticTo(pt(12f, 6.4f).x, pt(12f, 6.4f).y, pt(18.8f, 7.6f).x, pt(18.8f, 7.6f).y)
            }
            drawPath(topBar, tint, style = st(1.9f))
            drawLine(tint, pt(9.5f, 7.6f), pt(8.4f, 17.4f), strokeWidth = 1.9f * s, cap = StrokeCap.Round)
            val rightLeg = Path().apply {
                moveTo(pt(15f, 7.6f).x, pt(15f, 7.6f).y)
                lineTo(pt(15f, 15.4f).x, pt(15f, 15.4f).y)
                quadraticTo(pt(15.3f, 17.8f).x, pt(15.3f, 17.8f).y, pt(18.5f, 16.6f).x, pt(18.5f, 16.6f).y)
            }
            drawPath(rightLeg, tint, style = st(1.9f))
        }
        "subj_yy" -> {
            val c = pt(12f, 12f)
            drawCircle(tint, 7.6f * s, c, style = st(1.7f))
            drawOval(subtle, pt(8.4f, 4.4f), Size(7.2f * s, 15.2f * s), style = st(1.45f))
            drawLine(subtle, pt(4.6f, 12f), pt(19.4f, 12f), strokeWidth = 1.45f * s)
        }
        "subj_wl" -> {
            val c = pt(12f, 12f)
            listOf(30f, -30f).forEach { deg ->
                rotate(deg, pivot = c) {
                    drawOval(tint, pt(3.8f, 8.6f), Size(16.4f * s, 6.8f * s), style = st(1.55f))
                }
            }
            drawCircle(tint, 1.9f * s, c)
        }
        "subj_hx" -> {
            drawLine(tint, pt(9.4f, 4.5f), pt(14.6f, 4.5f), strokeWidth = 1.75f * s, cap = StrokeCap.Round)
            drawPath(
                poly(10.5f to 4.5f, 10.5f to 9.4f, 5.8f to 17.6f, 6.6f to 19f, 17.4f to 19f, 18.2f to 17.6f, 13.5f to 9.4f, 13.5f to 4.5f, close = false),
                tint,
                style = st(1.7f),
            )
            drawLine(subtle, pt(8f, 14.6f), pt(16f, 14.6f), strokeWidth = 1.5f * s, cap = StrokeCap.Round)
        }
        "subj_sw" -> {
            val s1 = Path().apply {
                moveTo(pt(7.8f, 4.6f).x, pt(7.8f, 4.6f).y)
                cubicTo(pt(7.8f, 8.6f).x, pt(7.8f, 8.6f).y, pt(16.2f, 9.4f).x, pt(16.2f, 9.4f).y, pt(16.2f, 12f).x, pt(16.2f, 12f).y)
                cubicTo(pt(16.2f, 14.6f).x, pt(16.2f, 14.6f).y, pt(7.8f, 15.4f).x, pt(7.8f, 15.4f).y, pt(7.8f, 19.4f).x, pt(7.8f, 19.4f).y)
            }
            val s2 = Path().apply {
                moveTo(pt(16.2f, 4.6f).x, pt(16.2f, 4.6f).y)
                cubicTo(pt(16.2f, 8.6f).x, pt(16.2f, 8.6f).y, pt(7.8f, 9.4f).x, pt(7.8f, 9.4f).y, pt(7.8f, 12f).x, pt(7.8f, 12f).y)
                cubicTo(pt(7.8f, 14.6f).x, pt(7.8f, 14.6f).y, pt(16.2f, 15.4f).x, pt(16.2f, 15.4f).y, pt(16.2f, 19.4f).x, pt(16.2f, 19.4f).y)
            }
            drawPath(s1, tint, style = st(1.75f))
            drawPath(s2, tint, style = st(1.75f))
            drawLine(subtle, pt(9.2f, 7f), pt(14.8f, 7f), strokeWidth = 1.4f * s, cap = StrokeCap.Round)
            drawLine(subtle, pt(9.2f, 17f), pt(14.8f, 17f), strokeWidth = 1.4f * s, cap = StrokeCap.Round)
        }
        "subj_zz" -> {
            drawLine(tint, pt(12f, 4.8f), pt(12f, 19f), strokeWidth = 1.75f * s, cap = StrokeCap.Round)
            drawLine(tint, pt(7.8f, 19f), pt(16.2f, 19f), strokeWidth = 1.75f * s, cap = StrokeCap.Round)
            drawLine(tint, pt(5.6f, 8.2f), pt(18.4f, 8.2f), strokeWidth = 1.7f * s, cap = StrokeCap.Round)
            drawPath(poly(6.8f to 8.2f, 4.8f to 13f, 8.8f to 13f), tint, style = st(1.45f))
            drawPath(poly(17.2f to 8.2f, 15.2f to 13f, 19.2f to 13f), tint, style = st(1.45f))
        }
        "subj_ls" -> {
            drawLine(tint, pt(7f, 4.8f), pt(17f, 4.8f), strokeWidth = 1.8f * s, cap = StrokeCap.Round)
            drawLine(tint, pt(7f, 19.2f), pt(17f, 19.2f), strokeWidth = 1.8f * s, cap = StrokeCap.Round)
            drawPath(poly(8.2f to 5f, 15.8f to 5f, 15.8f to 7.8f, 12.4f to 12f, 15.8f to 16.2f, 15.8f to 19f, 8.2f to 19f, 8.2f to 16.2f, 11.6f to 12f, 8.2f to 7.8f), tint, style = st(1.6f))
        }
        "subj_dl" -> {
            val c = pt(12f, 12f)
            drawCircle(tint, 7.8f * s, c, style = st(1.7f))
            drawPath(poly(15.4f to 8.6f, 13.1f to 13.1f, 8.6f to 15.4f, 10.9f to 10.9f), tint, style = st(1.55f))
        }
        "five_strong" -> {
            val pts = (0 until 5).map { i ->
                val a = -PI / 2.0 + 2.0 * PI * i / 5.0
                (12f + (7.8f * cos(a)).toFloat()) to (12f + (7.8f * sin(a)).toFloat())
            }
            drawPath(poly(*pts.toTypedArray()), tint, style = st(1.65f))
            drawCircle(tint, 1.5f * s, pt(12f, 12f))
        }

        /* ==================== C. 进步成长 ==================== */
        "up10" -> {
            drawLine(tint, pt(5.5f, 18.2f), pt(17.5f, 6.2f), strokeWidth = 1.9f * s, cap = StrokeCap.Round)
            drawPath(poly(11.4f to 6.2f, 17.5f to 6.2f, 17.5f to 12.3f, close = false), tint, style = st(1.9f))
        }
        "up30" -> {
            drawPath(poly(13.4f to 4f, 6.2f to 13f, 11.6f to 13f, 10.4f to 20f, 17.8f to 10.8f, 12.5f to 10.8f), tint, style = st(1.7f))
        }
        "up2" -> {
            drawPath(poly(4.8f to 18.2f, 9.4f to 18.2f, 9.4f to 13.8f, 14f to 13.8f, 14f to 9.4f, 18.8f to 9.4f, close = false), tint, style = st(1.85f))
            drawPath(poly(15.6f to 6.2f, 18.8f to 6.2f, 18.8f to 9.4f, close = false), subtle, style = st(1.55f))
        }
        "up3" -> {
            drawPath(poly(4.5f to 16.5f, 9.2f to 12.2f, 12.6f to 14.4f, 18.8f to 7.2f, close = false), tint, style = st(1.85f))
            drawPath(poly(14.8f to 7.2f, 18.8f to 7.2f, 18.8f to 11.2f, close = false), tint, style = st(1.85f))
        }
        "beat_zhongkao" -> {
            val arch = Path().apply {
                moveTo(pt(5.8f, 18.8f).x, pt(5.8f, 18.8f).y)
                lineTo(pt(5.8f, 11.2f).x, pt(5.8f, 11.2f).y)
                cubicTo(pt(5.8f, 5.8f).x, pt(5.8f, 5.8f).y, pt(18.2f, 5.8f).x, pt(18.2f, 5.8f).y, pt(18.2f, 11.2f).x, pt(18.2f, 11.2f).y)
                lineTo(pt(18.2f, 18.8f).x, pt(18.2f, 18.8f).y)
            }
            drawPath(arch, subtle, style = st(1.6f))
            drawLine(tint, pt(4.6f, 16.2f), pt(18.6f, 7.2f), strokeWidth = 1.85f * s, cap = StrokeCap.Round)
            drawPath(poly(15.2f to 6.8f, 18.6f to 7.2f, 17.5f to 10.4f, close = false), tint, style = st(1.75f))
        }
        "half_up" -> {
            drawLine(subtle, pt(4.5f, 12.5f), pt(19.5f, 12.5f), strokeWidth = 1.45f * s, cap = StrokeCap.Round)
            drawLine(tint, pt(12f, 18.2f), pt(12f, 5.8f), strokeWidth = 1.85f * s, cap = StrokeCap.Round)
            drawPath(poly(7.8f to 10f, 12f to 5.8f, 16.2f to 10f, close = false), tint, style = st(1.85f))
        }
        "comeback" -> {
            drawPath(poly(4.5f to 10.2f, 8.5f to 15.8f, 12f to 12.6f, 15.5f to 15.8f, 19.5f to 10.2f, close = false), subtle, style = st(1.55f))
            drawLine(tint, pt(12f, 18.5f), pt(12f, 5.6f), strokeWidth = 1.85f * s, cap = StrokeCap.Round)
            drawPath(poly(8.6f to 9f, 12f to 5.6f, 15.4f to 9f, close = false), tint, style = st(1.85f))
        }

        /* ==================== D. 稳定专注 ==================== */
        "attend_all" -> {
            drawRoundRect(tint, pt(4.8f, 6.2f), Size(14.4f * s, 13f * s), CornerRadius(2.2f * s), style = st(1.7f))
            drawLine(tint, pt(8.4f, 4.4f), pt(8.4f, 7.4f), strokeWidth = 1.7f * s, cap = StrokeCap.Round)
            drawLine(tint, pt(15.6f, 4.4f), pt(15.6f, 7.4f), strokeWidth = 1.7f * s, cap = StrokeCap.Round)
            drawPath(poly(8.8f to 13.6f, 11.1f to 15.8f, 15.2f to 11.4f, close = false), tint, style = st(1.8f))
        }
        "iron" -> {
            drawPath(poly(12f to 4.4f, 18.4f to 7.6f, 18.4f to 13.4f, 12f to 19.6f, 5.6f to 13.4f, 5.6f to 7.6f), tint, style = st())
            drawCircle(tint, 1.8f * s, pt(12f, 11.8f))
        }
        "steady3" -> {
            drawLine(subtle, pt(4.5f, 7.8f), pt(19.5f, 7.8f), strokeWidth = 1.35f * s, cap = StrokeCap.Round)
            drawLine(subtle, pt(4.5f, 16.2f), pt(19.5f, 16.2f), strokeWidth = 1.35f * s, cap = StrokeCap.Round)
            drawPath(poly(4.5f to 12f, 8f to 12f, 9.8f to 9.5f, 12f to 14.5f, 14.2f to 9.8f, 16f to 12f, 19.5f to 12f, close = false), tint, style = st(1.85f))
        }
        "excel3" -> {
            val c = pt(12f, 12f)
            rotate(-16f, pivot = c) {
                drawOval(subtle, pt(4f, 8f), Size(16f * s, 8f * s), style = st(1.5f))
            }
            drawCircle(tint, 1.9f * s, c)
            drawCircle(tint, 1.35f * s, pt(6.5f, 13.8f))
            drawCircle(tint, 1.35f * s, pt(17.5f, 10.2f))
        }
        "never_drop" -> {
            drawCircle(tint, 1.9f * s, pt(12f, 6.4f), style = st(1.65f))
            drawLine(tint, pt(12f, 8.4f), pt(12f, 18.8f), strokeWidth = 1.75f * s, cap = StrokeCap.Round)
            drawLine(tint, pt(8.6f, 11.4f), pt(15.4f, 11.4f), strokeWidth = 1.75f * s, cap = StrokeCap.Round)
            val arc = Path().apply {
                moveTo(pt(6.6f, 14.4f).x, pt(6.6f, 14.4f).y)
                cubicTo(pt(6.6f, 18.2f).x, pt(6.6f, 18.2f).y, pt(17.4f, 18.2f).x, pt(17.4f, 18.2f).y, pt(17.4f, 14.4f).x, pt(17.4f, 14.4f).y)
            }
            drawPath(arc, tint, style = st(1.75f))
        }

        /* ==================== E. 挑战突破 ==================== */
        "all80" -> {
            drawPath(starPath(12f, 12f, 7.2f, 3.1f), tint, style = st(1.7f))
        }
        "all70" -> {
            drawPath(poly(4f to 18.2f, 10f to 7.4f, 13.8f to 13.8f, 16.2f to 10.6f, 20f to 18.2f), tint, style = st(1.75f))
        }
        "top3x5" -> {
            drawPath(poly(7.8f to 18.6f, 7.8f to 13f, 16.2f to 13f, 16.2f to 18.6f), tint, style = st(1.65f))
            drawLine(tint, pt(6f, 18.6f), pt(18f, 18.6f), strokeWidth = 1.75f * s, cap = StrokeCap.Round)
            drawPath(starPath(12f, 8.2f, 3.6f, 1.6f), tint, style = st(1.55f))
        }
        "double_full" -> {
            drawPath(starPath(9f, 10f, 4.2f, 1.5f, points = 4), tint, style = st(1.55f))
            drawPath(starPath(15.6f, 14f, 3.8f, 1.4f, points = 4), subtle, style = st(1.55f))
        }
        "rate95" -> {
            drawPath(poly(4.8f to 18.6f, 11.4f to 8.4f, 15.6f to 14.6f, 19.2f to 18.6f), tint, style = st(1.7f))
            drawLine(tint, pt(11.4f, 8.4f), pt(11.4f, 4.2f), strokeWidth = 1.7f * s, cap = StrokeCap.Round)
            drawPath(poly(11.4f to 4.2f, 16.4f to 5.8f, 11.4f to 7.4f), tint, style = st(1.5f))
        }
        "perfect_all" -> {
            drawPath(poly(7.6f to 5.6f, 16.4f to 5.6f, 19.8f to 10.4f, 12f to 18.8f, 4.2f to 10.4f), tint, style = st(1.7f))
            drawLine(subtle, pt(4.4f, 10.4f), pt(19.6f, 10.4f), strokeWidth = 1.35f * s)
        }

        /* ==================== F. 坚持积累 ==================== */
        "n5" -> {
            drawPath(poly(6f to 9.6f, 12f to 15.2f, 18f to 9.6f, close = false), tint, style = st(2f))
        }
        "n10" -> {
            drawPath(poly(6f to 8.4f, 12f to 13.4f, 18f to 8.4f, close = false), tint, style = st(1.85f))
            drawPath(poly(6f to 13.4f, 12f to 18.4f, 18f to 13.4f, close = false), tint, style = st(1.85f))
        }
        "n20" -> {
            drawLine(tint, pt(6f, 6f), pt(17.2f, 17.2f), strokeWidth = 1.85f * s, cap = StrokeCap.Round)
            drawLine(tint, pt(18f, 6f), pt(6.8f, 17.2f), strokeWidth = 1.85f * s, cap = StrokeCap.Round)
            drawLine(subtle, pt(5.4f, 14.6f), pt(9.4f, 18.6f), strokeWidth = 1.6f * s, cap = StrokeCap.Round)
            drawLine(subtle, pt(18.6f, 14.6f), pt(14.6f, 18.6f), strokeWidth = 1.6f * s, cap = StrokeCap.Round)
        }
        "term_full" -> {
            drawCircle(tint, 7.6f * s, pt(12f, 12f), style = st(1.7f))
            drawPath(poly(12f to 7.8f, 12f to 12f, 15f to 14f, close = false), tint, style = st(1.75f))
        }

        /* ==================== G. 班级集体 ==================== */
        "cls_up" -> {
            drawCircle(subtle, 1.9f * s, pt(8f, 10.2f), style = st(1.5f))
            drawCircle(subtle, 1.9f * s, pt(16f, 10.2f), style = st(1.5f))
            drawCircle(tint, 2.2f * s, pt(12f, 7.4f), style = st(1.65f))
            val team = Path().apply {
                moveTo(pt(5f, 18f).x, pt(5f, 18f).y)
                cubicTo(pt(5f, 14.4f).x, pt(5f, 14.4f).y, pt(19f, 14.4f).x, pt(19f, 14.4f).y, pt(19f, 18f).x, pt(19f, 18f).y)
            }
            drawPath(team, tint, style = st(1.75f))
        }
        "cls_all_pass" -> {
            for (i in 0 until 5) {
                val a = -PI / 2.0 + 2.0 * PI * i / 5.0
                drawCircle(subtle, 2.5f * s, pt(12f + (4.5f * cos(a)).toFloat(), 12f + (4.5f * sin(a)).toFloat()), style = st(1.45f))
            }
            drawCircle(tint, 2.2f * s, pt(12f, 12f))
        }
        "cls_top3" -> {
            drawPath(starPath(12f, 8.2f, 3.4f, 1.5f), tint, style = st(1.55f))
            drawPath(starPath(6.8f, 15.2f, 2.5f, 1.1f), subtle, style = st(1.45f))
            drawPath(starPath(17.2f, 15.2f, 2.5f, 1.1f), subtle, style = st(1.45f))
        }

        /* ==================== H. 特殊趣味 ==================== */
        "tie_score" -> {
            drawLine(tint, pt(6f, 18.6f), pt(10.5f, 5.8f), strokeWidth = 1.7f * s, cap = StrokeCap.Round)
            drawLine(tint, pt(18f, 18.6f), pt(13.5f, 5.8f), strokeWidth = 1.7f * s, cap = StrokeCap.Round)
            drawLine(subtle, pt(9.4f, 14.6f), pt(14.6f, 14.6f), strokeWidth = 1.7f * s, cap = StrokeCap.Round)
            drawLine(subtle, pt(9.4f, 17.2f), pt(14.6f, 17.2f), strokeWidth = 1.7f * s, cap = StrokeCap.Round)
        }
        "nine_all" -> {
            val coords = listOf(6.6f, 12f, 17.4f)
            coords.forEach { x ->
                coords.forEach { y ->
                    drawCircle(if (x == 12f && y == 12f) tint else subtle, (if (x == 12f && y == 12f) 2f else 1.35f) * s, pt(x, y))
                }
            }
        }
        "bottom_up" -> {
            drawPath(poly(5f to 9.8f, 10f to 17.4f, 18.4f to 6.4f, close = false), tint, style = st(1.9f))
            drawPath(poly(13.8f to 6.4f, 18.4f to 6.4f, 18.4f to 11f, close = false), tint, style = st(1.9f))
        }

        else -> {
            drawPath(starPath(12f, 12f, 7f, 3f), tint, style = st(1.7f))
        }
    }
}

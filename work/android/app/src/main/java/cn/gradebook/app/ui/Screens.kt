package cn.gradebook.app.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.automirrored.rounded.TrendingDown
import androidx.compose.material.icons.automirrored.rounded.TrendingUp
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cn.gradebook.app.BuildConfig
import cn.gradebook.app.GradeViewModel
import cn.gradebook.app.data.*
import kotlin.math.abs

@Composable
fun HomeScreen(
    model: GradeViewModel,
    onScores: () -> Unit,
    onAnalysis: () -> Unit,
    onOpenAchievements: () -> Unit = {},
) {
    val state = model.state
    val data = state.data
    val exam = data?.exams?.find { it.id == state.examId } ?: data?.exams?.lastOrNull()
    val teacher = state.user?.isTeacher == true
    val layout = LocalPageLayout.current
    val statusTag = exam?.term?.takeIf { it.isNotBlank() } ?: state.classes.find { it.id == state.classId }?.term
    val activeGroup = if (exam != null && exam.hasGroup(state.scoreGroup)) state.scoreGroup else "total"
    val equipped = state.equippedAchievement
    val insights = remember(data, exam, activeGroup) {
        if (data != null && exam != null) data.studyHighlights(exam, null, activeGroup) else null
    }
    val trend = remember(data, exam, activeGroup) {
        if (data == null || exam == null) emptyList() else {
            val index = data.exams.indexOf(exam)
            val start = (index - 3).coerceIn(0, (data.exams.size - 6).coerceAtLeast(0))
            data.studySeries(data.exams.drop(start).take(6), null, activeGroup)
        }
    }
    fun analyze(subject: String? = null) {
        model.selectStudent(null)
        model.selectAnalysisSubject(subject)
        onAnalysis()
    }

    BentoAdaptivePage(
        tag = "home-screen",
        topChromeClearance = if (layout.rail) 60.dp else 56.dp,
        primaryWeight = 0.42f,
        compactHeader = { PageHeader("成绩概览", statusTag) },
        dualLeft = {
            if (state.error != null) ErrorCard(state.error, model::refresh)
            if (data == null || exam == null || insights == null) {
                if (state.error == null) EmptyCard(if (state.loading) "正在加载…" else "暂无考试记录")
                if (!state.loading) RecapEntry(model::openRecap)
            } else {
                HomeHeroSummary(
                    data = data,
                    exam = exam,
                    teacher = teacher,
                    activeGroup = activeGroup,
                    equipped = equipped,
                    onSelectGroup = model::selectScoreGroup,
                    onOpenAchievements = onOpenAchievements,
                    summary = insights.summary,
                    onSelectExam = model::selectExam,
                    onRecap = model::openRecap,
                ) { model.selectExam(exam.id); onScores() }
                // 左侧下半部卡片铺满剩余高度，内部列表独立滚动展示全部历次考试
                BentoCard(Modifier.weight(1f)) {
                    SectionTitle("最近考试", "查看全部", onScores)
                    LazyColumn(
                        modifier = Modifier.weight(1f).fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        val list = data.exams.asReversed()
                        itemsIndexed(list, key = { _, row -> "pad-home-exam-${row.id}" }) { idx, row ->
                            val rowGroup = if (row.hasGroup(activeGroup)) activeGroup else "total"
                            InCardExamRow(row, data.groupRate(row, rowGroup), teacher) { model.selectExam(row.id); onScores() }
                            if (idx < list.lastIndex) GlassDivider()
                        }
                    }
                }
            }
        },
        dualRight = {
            if (data != null && exam != null && insights != null) {
                Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    PaperCard {
                        SectionTitle("${scoreGroupFullLabel(activeGroup)}趋势", "查看分析", { analyze() })
                        StudyTrendChart(trend, selectedExamId = exam.id, onExamClick = model::selectExam)
                    }
                    HomeInsights(insights, ::analyze)
                    SubjectCard(data, exam, if (teacher) null else data.students.firstOrNull()?.id, activeGroup)
                }
            }
        },
        compactContent = {
            if (state.error != null) item { ErrorCard(state.error, model::refresh) }
            if (data == null || exam == null || insights == null) {
                item {
                    if (state.error == null) EmptyCard(if (state.loading) "正在加载…" else "暂无考试记录")
                    if (!state.loading) RecapEntry(model::openRecap)
                }
            } else {
                item {
                    HomeHeroSummary(
                        data = data,
                        exam = exam,
                        teacher = teacher,
                        activeGroup = activeGroup,
                        equipped = equipped,
                        onSelectGroup = model::selectScoreGroup,
                        onOpenAchievements = onOpenAchievements,
                        summary = insights.summary,
                        onSelectExam = model::selectExam,
                        onRecap = model::openRecap,
                    ) { model.selectExam(exam.id); onScores() }
                }
                item { HomeInsights(insights, ::analyze) }
                item {
                    PaperCard {
                        SectionTitle("${scoreGroupFullLabel(activeGroup)}趋势", "查看分析", { analyze() })
                        StudyTrendChart(trend, selectedExamId = exam.id, onExamClick = model::selectExam)
                    }
                }
                item { SectionTitle("最近考试", "查看全部", onScores) }
                items(data.exams.takeLast(3).asReversed(), key = { "home-exam-${it.id}" }) { row ->
                    val rowGroup = if (row.hasGroup(activeGroup)) activeGroup else "total"
                    ExamCard(row, data.groupRate(row, rowGroup), teacher) { model.selectExam(row.id); onScores() }
                }
            }
        },
    )
}

@Composable
private fun RecapEntry(onClick: () -> Unit) {
    FilledTonalButton(
        onClick = onClick,
        modifier = Modifier.testTag("open-recap"),
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
    ) {
        Icon(Icons.Rounded.AutoStories, null, Modifier.size(18.dp))
        Spacer(Modifier.width(5.dp))
        Text("回顾", fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun HomeHeroSummary(
    data: Dataset,
    exam: Exam,
    teacher: Boolean,
    activeGroup: String,
    equipped: AchievementItem?,
    onSelectGroup: (String) -> Unit,
    onOpenAchievements: () -> Unit,
    summary: StudyPoint,
    onSelectExam: (Int) -> Unit,
    onRecap: () -> Unit,
    onScores: () -> Unit,
) {
    val rate = summary.rate
    val previous = summary.previousExam
    val delta = summary.rateChange
    val groupFull = exam.groupFull(activeGroup) ?: exam.full
    val studentGroup = data.students.firstOrNull()?.records?.get(exam.id)?.groupScore(exam, activeGroup)
    val groups = exam.availableGroups()

    HeroGlassCard {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(data.user.name, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)
                    if (equipped != null) {
                        EquippedAchievementBadge(equipped, compact = true, onClick = onOpenAchievements)
                    }
                }
                HomeExamPicker(data.exams, exam, onSelectExam)
            }
            RecapEntry(onRecap)
        }

        // 总成绩 / 文科 / 理科口径切换（分数与排名统一在下方摘要中展示，不再重复罗列）
        if (groups.size > 1) {
            ScoreGroupSelector(exam, activeGroup, onSelectGroup, fillWidth = true)
        }

        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = if (teacher) "班级${scoreGroupFullLabel(activeGroup)}平均得分率" else "我的${scoreGroupFullLabel(activeGroup)}得分率",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 12.sp,
                )
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(
                        text = displayNumber(rate),
                        style = TabularStyle,
                        fontSize = 48.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = (-2.0).sp,
                        color = NumberAccent,
                    )
                    if (rate != null) Text(
                        text = "%",
                        fontSize = 21.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.padding(bottom = 8.dp, start = 4.dp),
                        color = NumberAccent.copy(alpha = 0.72f),
                    )
                }
                if (delta != null && previous != null && delta != 0.0) {
                    val up = delta >= 0
                    val tone = if (up) Green else CoralRed
                    Row(
                        modifier = Modifier
                            .clip(DesignShape.Pill)
                            .background(tone.copy(alpha = if (LocalAppearance.current.dark) 0.16f else 0.09f), DesignShape.Pill)
                            .border(0.7.dp, tone.copy(alpha = 0.22f), DesignShape.Pill)
                            .padding(horizontal = 9.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Icon(
                            imageVector = if (up) Icons.AutoMirrored.Rounded.TrendingUp else Icons.AutoMirrored.Rounded.TrendingDown,
                            contentDescription = null,
                            modifier = Modifier.size(14.dp),
                            tint = tone,
                        )
                        Text(
                            text = "较上场 ${changeText(delta)} 个百分点",
                            style = TabularStyle,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium,
                            color = tone,
                        )
                    }
                }
            }
            val classRate = summary.classRate
            if (teacher) {
                val complete = data.completeGroupRecords(exam, activeGroup).size
                val total = data.students.size
                ScoreRingGauge(
                    rate = if (total > 0) complete * 100.0 / total else null,
                    size = 86.dp,
                    centerValue = "$complete/$total",
                    centerLabel = "完整人数",
                )
            } else if (rate != null && classRate != null) {
                // 圆环表示我的得分率，刻度线标出同场班均，中心给出两者差距
                val gap = rate - classRate
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    ScoreRingGauge(
                        rate = rate,
                        size = 84.dp,
                        benchmark = classRate,
                        centerValue = changeText(gap),
                        centerLabel = "较班均",
                        centerColor = if (gap >= 0) Green else CoralRed,
                        modifier = Modifier.semantics {
                            contentDescription = "我的得分率 ${displayNumber(rate)}%，刻度线为同场班均 ${displayNumber(classRate)}%"
                        },
                    )
                    Text(
                        text = "班均 ${displayNumber(classRate)}%",
                        style = TabularStyle,
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            } else {
                ScoreRingGauge(
                    rate = rate,
                    size = 86.dp,
                    centerValue = displayNumber(studentGroup?.value, 2),
                    centerLabel = scoreGroupLabel(activeGroup),
                )
            }
        }

        GlassDivider()
        if (teacher) HomeMetricsRow(data, exam, activeGroup)
        else ScoreRankSummary(summary)

        GlassDivider()

        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
            Text(
                modifier = Modifier.weight(1f),
                text = if (teacher) {
                    "班均 ${displayNumber(data.groupClassAverage(exam, activeGroup))} / ${displayNumber(groupFull)}"
                } else {
                    "满分 ${displayNumber(groupFull)} · ${exam.date.ifBlank { "日期未设置" }}"
                },
                style = TabularStyle,
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Row(
                modifier = Modifier
                    .cleanSurface(shape = DesignShape.Pill, recessed = true)
                    .clickable(onClick = onScores)
                    .padding(horizontal = 12.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text("查看成绩", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)
                Icon(Icons.AutoMirrored.Rounded.ArrowForward, null, Modifier.size(14.dp), tint = MaterialTheme.colorScheme.onSurface)
            }
        }
    }
}

@Composable
private fun HomeMetricsRow(data: Dataset, exam: Exam, activeGroup: String) {
    val complete = data.completeGroupRecords(exam, activeGroup)
    val high = complete.mapNotNull { it.second.groupScore(exam, activeGroup).value }.maxOrNull()
    Row(Modifier.fillMaxWidth()) {
        Metric(data.exams.size.toString(), "已记录考试", Modifier.weight(1f), "场")
        Metric(data.students.size.toString(), "班级学生", Modifier.weight(1f), "人")
        Metric(displayNumber(high), "本次最高分", Modifier.weight(1f))
    }
}

/**
 * 总成绩 / 文科 / 理科 口径分段切换：与分析页“得分率 / 分数 / 班排 / 年排”同一套分段样式。
 */
@Composable
fun ScoreGroupSelector(
    exam: Exam,
    selected: String,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
    fillWidth: Boolean = false,
) {
    val groups = exam.availableGroups()
    if (groups.size <= 1) return
    Row(
        modifier
            .then(if (fillWidth) Modifier.fillMaxWidth() else Modifier)
            .testTag("score-group-selector")
            .clip(DesignShape.Pill)
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .padding(3.dp)
            .selectableGroup(),
    ) {
        groups.forEach { key ->
            val active = key == selected
            Box(
                Modifier
                    .then(if (fillWidth) Modifier.weight(1f) else Modifier.widthIn(min = 60.dp))
                    .heightIn(min = 34.dp)
                    .clip(DesignShape.Pill)
                    .background(if (active) MaterialTheme.colorScheme.surface else Color.Transparent)
                    .selectable(selected = active, role = Role.Tab, onClick = { onSelect(key) })
                    .padding(horizontal = 14.dp, vertical = 6.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = scoreGroupLabel(key),
                    fontSize = 12.sp,
                    maxLines = 1,
                    color = if (active) NumberAccent else MaterialTheme.colorScheme.onSurfaceVariant,
                    fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                )
            }
        }
    }
}

@Composable
private fun InCardExamRow(
    exam: Exam,
    rate: Double?,
    teacher: Boolean,
    selected: Boolean = false,
    onClick: () -> Unit,
) {
    val dark = LocalAppearance.current.dark
    val bg = if (selected) {
        if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.05f)
    } else Color.Transparent

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(DesignShape.Control)
            .background(bg, DesignShape.Control)
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        IconTile(Icons.Rounded.CalendarMonth, MaterialTheme.colorScheme.onSurfaceVariant, 36)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(exam.name, Modifier.marqueeTitle(), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, softWrap = false)
            Text("${exam.date.ifBlank { "日期未设置" }} · ${exam.subjects.size} 科", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
        }
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                text = if (rate == null) "待完善" else "${displayNumber(rate)}%",
                style = TabularStyle,
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                color = if (rate == null) MaterialTheme.colorScheme.onSurfaceVariant else NumberAccent,
            )
            Text(if (teacher) "班均" else "得分率", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Icon(Icons.Rounded.ChevronRight, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun ExamCard(exam: Exam, rate: Double?, teacher: Boolean, onClick: () -> Unit) {
    InteractiveGlassCard(onClick = onClick, contentPadding = PaddingValues(15.dp)) {
        IconTile(Icons.Rounded.CalendarMonth, MaterialTheme.colorScheme.onSurfaceVariant, 42)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(exam.name, Modifier.marqueeTitle(), fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, softWrap = false)
            Text("${exam.date.ifBlank { "日期未设置" }} · ${exam.subjects.size} 科", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
        }
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(
                text = if (rate == null) "待完善" else "${displayNumber(rate)}%",
                style = TabularStyle,
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
                color = if (rate == null) MaterialTheme.colorScheme.onSurfaceVariant else NumberAccent,
            )
            Text(if (teacher) "班均得分率" else "得分率", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Icon(Icons.Rounded.ChevronRight, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
fun ExamSelector(model: GradeViewModel) {
    val state = model.state
    val exams = state.data?.exams.orEmpty()
    val current = exams.find { it.id == state.examId } ?: exams.lastOrNull() ?: return
    var open by remember { mutableStateOf(false) }
    Box {
        Row(
            Modifier
                .testTag("scores-exam")
                .heightIn(min = 42.dp)
                .cleanSurface(shape = DesignShape.Control)
                .clickable(onClickLabel = "切换考试") { open = true }
                .padding(horizontal = 12.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Rounded.DateRange, null, Modifier.size(17.dp), tint = NumberAccent)
            Text(
                text = current.name,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Icon(Icons.Rounded.ExpandMore, null, Modifier.size(16.dp))
        }
        DropdownMenu(
            expanded = open,
            onDismissRequest = { open = false },
            modifier = Modifier.heightIn(max = 360.dp),
            shape = DesignShape.Control,
            containerColor = MaterialTheme.colorScheme.surface,
        ) {
            exams.asReversed().forEach { item ->
                DropdownMenuItem(
                    text = {
                        Column {
                            Text(item.name, fontWeight = if (current.id == item.id) FontWeight.Bold else FontWeight.Normal)
                            val subtitle = listOf(item.term, item.date).filter(String::isNotBlank).joinToString(" · ")
                            if (subtitle.isNotEmpty()) Text(subtitle, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    },
                    onClick = { open = false; model.selectExam(item.id) },
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ScoresScreen(
    model: GradeViewModel,
    onAnalyze: (Student) -> Unit,
    onOpenStudentAchievements: (Int) -> Unit = {},
) {
    val focus = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val state = model.state
    val data = state.data
    val exam = data?.exams?.find { it.id == state.examId }
    var search by rememberSaveable { mutableStateOf("") }
    var detailId by rememberSaveable(state.classId, state.examId) { mutableStateOf<Int?>(null) }
    val layout = LocalPageLayout.current
    val dual = layout.dualPane
    val selectedStudent = data?.students?.find { it.id == detailId }
        ?: if (dual) data?.students?.firstOrNull() else null
    val dark = LocalAppearance.current.dark
    val teacher = state.user?.isTeacher == true
    LaunchedEffect(selectedStudent?.id, teacher, data) {
        if (teacher && selectedStudent != null) model.loadStudentAchievements(selectedStudent.id)
    }
    val statusTag = exam?.term?.takeIf { it.isNotBlank() } ?: state.classes.find { it.id == state.classId }?.term
    val activeGroup = if (exam != null && exam.hasGroup(state.scoreGroup)) state.scoreGroup else "total"
    val groupFull = exam?.groupFull(activeGroup) ?: exam?.full ?: 0.0

    BentoAdaptivePage(
        tag = "scores-screen",
        topChromeClearance = if (layout.rail) 60.dp else 56.dp,
        primaryWeight = if (teacher) 0.45f else 0.42f,
        compactHeader = { PageHeader("成绩", statusTag) },
        dualTopStrip = if (data != null && exam != null) {
            {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(Modifier.weight(1f)) { ExamSelector(model) }
                    ScoreGroupSelector(exam, activeGroup, model::selectScoreGroup)
                }
            }
        } else null,
        dualLeft = {
            if (state.error != null) ErrorCard(state.error, model::refresh)
            if (data == null || exam == null) {
                if (state.error == null) EmptyCard(if (state.loading) "正在加载…" else "暂无考试记录")
            } else if (teacher) {
                HeroGlassCard {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("${exam.name} · ${scoreGroupFullLabel(activeGroup)}", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f).marqueeTitle(), maxLines = 1, softWrap = false)
                        Pill("${exam.groupSubjects(activeGroup).size} 科")
                    }
                    Row(Modifier.fillMaxWidth()) {
                        Metric(data.groupRate(exam, activeGroup)?.let { "${displayNumber(it)}%" } ?: "—", "班均得分率", Modifier.weight(1f))
                        Metric(displayNumber(groupFull), "本场满分", Modifier.weight(1f), "分")
                        Metric(data.completeGroupRecords(exam, activeGroup).size.toString(), "完整成绩", Modifier.weight(1f), "份")
                    }
                    val rates = data.completeGroupRecords(exam, activeGroup).mapNotNull { it.second.groupRate(exam, activeGroup) }
                    if (rates.isNotEmpty()) {
                        GlassDivider()
                        StackedDistributionBar(
                            buckets = listOf(
                                Triple("85%+", rates.count { it >= 85 }, Green),
                                Triple("70–85%", rates.count { it >= 70 && it < 85 }, SubjectColors[1]),
                                Triple("60–70%", rates.count { it >= 60 && it < 70 }, SubjectColors[0]),
                                Triple("<60%", rates.count { it < 60 }, SubjectColors[3]),
                            ),
                        )
                    }
                }
                // 教师端学生列表在卡片内部滚动，铺满左栏剩余全部高度
                BentoCard(Modifier.weight(1f)) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text("学生成绩 · ${scoreGroupLabel(activeGroup)}", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                        Pill("${data.students.size} 人")
                    }
                    val rows = data.students.filter { it.name.contains(search.trim()) || it.sno.contains(search.trim()) }
                        .sortedByDescending { it.records[exam.id]?.groupScore(exam, activeGroup)?.value ?: -1.0 }
                    LazyColumn(
                        modifier = Modifier.weight(1f).fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        item(key = "pad-student-search") {
                            OutlinedTextField(
                                value = search,
                                onValueChange = { search = it },
                                modifier = Modifier.fillMaxWidth().testTag("student-search"),
                                singleLine = true,
                                placeholder = { Text("搜索姓名或学号", fontSize = 13.sp) },
                                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                                keyboardActions = KeyboardActions(onSearch = { focus.clearFocus(); keyboard?.hide() }),
                                leadingIcon = { Icon(Icons.Rounded.Search, null, Modifier.size(19.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant) },
                                trailingIcon = if (search.isNotEmpty()) {
                                    { IconButton(onClick = { search = "" }) { Icon(Icons.Rounded.Close, "清除搜索", Modifier.size(18.dp)) } }
                                } else null,
                                shape = DesignShape.Control,
                                colors = glassTextFieldColors(),
                            )
                        }
                        if (rows.isEmpty()) {
                            item {
                                Column(
                                    Modifier.fillMaxWidth().padding(vertical = 24.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Text("没有找到学生", fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                                    Text("换个姓名或学号试试", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                                }
                            }
                        }
                        itemsIndexed(rows, key = { _, s -> s.id }) { idx, student ->
                            val isSel = selectedStudent?.id == student.id
                            InCardStudentRow(
                                student = student,
                                exam = exam,
                                groupKey = activeGroup,
                                selected = isSel,
                                onClick = { focus.clearFocus(); keyboard?.hide(); detailId = student.id },
                            )
                            if (idx < rows.lastIndex) GlassDivider()
                        }
                    }
                }
            } else {
                // 学生端左栏：本场总览卡（含环形得分率与文理科对比）+ 全部考试卡内滚动切换列表，与右栏顶部齐平
                HeroGlassCard {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text("${exam.name} · ${scoreGroupFullLabel(activeGroup)}", Modifier.marqueeTitle(), style = MaterialTheme.typography.titleMedium, maxLines = 1, softWrap = false)
                            Text("${exam.term} · ${exam.date.ifBlank { "日期未设置" }}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                        }
                        ScoreRingGauge(
                            rate = data.groupRate(exam, activeGroup),
                            size = 66.dp,
                            centerValue = data.groupRate(exam, activeGroup)?.let { "${displayNumber(it, 0)}%" } ?: "—",
                        )
                    }
                    GlassDivider()
                    ScoreRankSummary(remember(data, exam, activeGroup) {
                        data.studySeries(listOf(exam), null, activeGroup).single()
                    })
                    Text("满分 ${displayNumber(groupFull)}", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                BentoCard(Modifier.weight(1f)) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text("全部考试", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                        Pill("${data.exams.size} 场")
                    }
                    LazyColumn(
                        modifier = Modifier.weight(1f).fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        val list = data.exams.asReversed()
                        itemsIndexed(list, key = { _, e -> "pad-scores-exam-${e.id}" }) { idx, e ->
                            val eg = if (e.hasGroup(activeGroup)) activeGroup else "total"
                            InCardExamRow(
                                exam = e,
                                rate = data.groupRate(e, eg),
                                teacher = false,
                                selected = e.id == state.examId,
                                onClick = { model.selectExam(e.id) },
                            )
                            if (idx < list.lastIndex) GlassDivider()
                        }
                    }
                }
            }
        },
        dualRight = {
            if (data != null && exam != null) {
                if (teacher) {
                    if (selectedStudent != null) {
                        val sg = selectedStudent.records[exam.id]?.groupScore(exam, activeGroup)
                        val groupSubs = exam.groupSubjects(activeGroup)
                        BentoCard(Modifier.weight(1f)) {
                            LazyColumn(
                                modifier = Modifier.weight(1f).fillMaxWidth(),
                                verticalArrangement = Arrangement.spacedBy(14.dp),
                            ) {
                                item(key = "selected-student-header") {
                                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                            MonochromeAvatar(selectedStudent.name.take(1), size = 46, prominent = true)
                                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                                val topBadge = state.studentArchives[selectedStudent.id]?.highestValueUnlocked()
                                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                    Text(selectedStudent.name, style = MaterialTheme.typography.titleLarge)
                                                    if (topBadge != null) {
                                                        EquippedAchievementBadge(topBadge, compact = true, onClick = { onOpenStudentAchievements(selectedStudent.id) })
                                                    }
                                                }
                                                Text("${selectedStudent.sno} · ${exam.name}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                                            }
                                            Column(horizontalAlignment = Alignment.End) {
                                                Text(displayNumber(sg?.value), style = TabularStyle, fontSize = 22.sp, fontWeight = FontWeight.Bold, color = NumberAccent)
                                                Text(
                                                    text = if (sg?.complete == true) "班排 ${sg.classRank ?: "—"} · 年排 ${sg.gradeRank ?: "—"}" else "成绩未齐",
                                                    fontSize = 11.sp,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                )
                                            }
                                        }
                                        if (exam.availableGroups().size > 1) {
                                            ScoreGroupSelector(exam, activeGroup, model::selectScoreGroup, fillWidth = true)
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                            GlassSecondaryButton("个人分析", onClick = { onAnalyze(selectedStudent) }, modifier = Modifier.weight(1f))
                                            GlassPrimaryButton("编辑成绩", onClick = { detailId = selectedStudent.id; model.beginScoreEdit(exam, selectedStudent) }, modifier = Modifier.weight(1f))
                                        }
                                        GlassDivider()
                                        if (groupSubs.size >= 3) {
                                            SubjectRadarOverview(data, exam, selectedStudent.id, activeGroup)
                                            GlassDivider()
                                        }
                                        Text("${scoreGroupLabel(activeGroup)}学科表现 · 竖线为同场班均", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                                itemsIndexed(groupSubs, key = { _, s -> "pad-t-sub-$activeGroup-${s.key}" }) { _, subject ->
                                    SubjectBarItem(data, exam, subject, selectedStudent.id)
                                }
                            }
                        }
                    } else {
                        BentoCard(Modifier.weight(1f)) {
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                Text("暂无学生", color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                } else {
                    val student = data.students.firstOrNull()
                    if (student != null) {
                        ScrollableSubjectCard(
                            data = data,
                            exam = exam,
                            studentId = student.id,
                            groupKey = activeGroup,
                            title = if (activeGroup == "total") "学科表现" else "${scoreGroupLabel(activeGroup)}学科表现",
                            showRadar = true,
                            modifier = Modifier.weight(1f),
                        )
                        GlassSecondaryButton(
                            text = "查看完整分析",
                            onClick = { onAnalyze(student) },
                            modifier = Modifier.fillMaxWidth().height(50.dp),
                            trailingIcon = Icons.AutoMirrored.Rounded.ArrowForward,
                        )
                    }
                }
            }
        },
        compactContent = {
            if (state.error != null) item { ErrorCard(state.error, model::refresh) }
            if (data == null || exam == null) {
                item { if (state.error == null) EmptyCard(if (state.loading) "正在加载…" else "暂无考试记录") }
            } else {
                item {
                    HeroGlassCard {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            ExamPicker(
                                exams = data.exams,
                                exam = exam,
                                onSelect = model::selectExam,
                                modifier = Modifier.weight(1f),
                                tag = "scores-exam",
                                suffix = scoreGroupFullLabel(activeGroup),
                            )
                            Pill("${exam.groupSubjects(activeGroup).size} 科")
                        }
                        Text("${exam.term} · ${exam.date.ifBlank { "日期未设置" }}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                        if (exam.availableGroups().size > 1) {
                            ScoreGroupSelector(exam, activeGroup, model::selectScoreGroup, fillWidth = true)
                        }
                        if (!teacher) {
                            val point = remember(data, exam, activeGroup) {
                                data.studySeries(listOf(exam), null, activeGroup).single()
                            }
                            ScoreRankSummary(point)
                            Text("满分 ${displayNumber(groupFull)}  ·  " + (point.rate?.let { "得分率 ${displayNumber(it)}%" } ?: "成绩未齐"),
                                fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        } else Row(Modifier.fillMaxWidth()) {
                            Metric(data.groupRate(exam, activeGroup)?.let { "${displayNumber(it)}%" } ?: "—", "班均得分率", Modifier.weight(1f))
                            Metric(displayNumber(groupFull), "本场满分", Modifier.weight(1f), "分")
                            Metric(data.completeGroupRecords(exam, activeGroup).size.toString(), "完整成绩", Modifier.weight(1f), "份")
                        }
                    }
                }
                if (teacher) {
                    item {
                        OutlinedTextField(
                            value = search,
                            onValueChange = { search = it },
                            modifier = Modifier.fillMaxWidth().testTag("student-search"),
                            singleLine = true,
                            placeholder = { Text("搜索姓名或学号", fontSize = 13.sp) },
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                            keyboardActions = KeyboardActions(onSearch = { focus.clearFocus(); keyboard?.hide() }),
                            leadingIcon = { Icon(Icons.Rounded.Search, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant) },
                            trailingIcon = if (search.isNotEmpty()) {
                                { IconButton(onClick = { search = "" }) { Icon(Icons.Rounded.Close, "清除搜索", Modifier.size(18.dp)) } }
                            } else null,
                            shape = DesignShape.Control,
                            colors = glassTextFieldColors(),
                        )
                    }
                    item { Text("学生成绩 · ${scoreGroupLabel(activeGroup)} · ${data.students.size} 人", style = MaterialTheme.typography.titleMedium) }
                    val rows = data.students.filter { it.name.contains(search.trim()) || it.sno.contains(search.trim()) }
                        .sortedByDescending { it.records[exam.id]?.groupScore(exam, activeGroup)?.value ?: -1.0 }
                    if (rows.isEmpty()) item { EmptyCard("没有找到学生", "换个姓名或学号试试") }
                    items(rows, key = { it.id }) { student ->
                        InteractiveGlassCard(
                            onClick = { focus.clearFocus(); keyboard?.hide(); detailId = student.id },
                            contentPadding = PaddingValues(15.dp),
                        ) {
                            MonochromeAvatar(student.name.take(1), size = 40)
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Text(student.name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                Text(student.sno, style = TabularStyle, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                            }
                            val sg = student.records[exam.id]?.groupScore(exam, activeGroup)
                            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Text(displayNumber(sg?.value), style = TabularStyle, fontWeight = FontWeight.Bold, fontSize = 17.sp)
                                Text(
                                    text = if (sg?.complete == true) "班级第 ${sg.classRank ?: "—"} 名" else "成绩未齐",
                                    fontSize = 11.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            Icon(Icons.Rounded.ChevronRight, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                } else {
                    val student = data.students.firstOrNull()
                    if (student != null) item { SubjectCard(data, exam, student.id, activeGroup) }
                    if (student != null) {
                        item {
                            GlassSecondaryButton(
                                text = "查看完整分析",
                                onClick = { onAnalyze(student) },
                                modifier = Modifier.fillMaxWidth().height(50.dp),
                                trailingIcon = Icons.AutoMirrored.Rounded.ArrowForward,
                            )
                        }
                    }
                }
            }
        },
    )

    val student = data?.students?.find { it.id == detailId }
    if (state.scoreDraft != null) {
        ScoreEditor(model, state.scoreDraft)
    } else if (student != null && exam != null && !dual) {
        ModalBottomSheet(
            onDismissRequest = { if (!state.loading) { detailId = null } },
            modifier = Modifier
                .statusBarsPadding()
                .displayCutoutPadding()
                .padding(top = 20.dp),
            sheetMaxWidth = 560.dp,
            containerColor = if (dark) Color(0xFF1C1D22) else Color(0xFFF5F5F7),
            shape = DesignShape.Panel,
            contentWindowInsets = { WindowInsets(0, 0, 0, 0) },
            dragHandle = {
                Box(
                    Modifier
                        .padding(vertical = 12.dp)
                        .size(width = 38.dp, height = 4.dp)
                        .clip(DesignShape.Pill)
                        .background(if (dark) Color.White.copy(alpha = 0.22f) else Color.Black.copy(alpha = 0.16f)),
                )
            },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        ) {
            LazyColumn(
                modifier = Modifier.fillMaxWidth().navigationBarsPadding().testTag("student-detail"),
                contentPadding = PaddingValues(start = 22.dp, end = 22.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                if (state.scoreRefreshRequired && state.error != null) item { ErrorCard(state.error, model::refresh) }
                item {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                        MonochromeAvatar(student.name.take(1), size = 48, prominent = true)
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            val topBadge = state.studentArchives[student.id]?.highestValueUnlocked()
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(student.name, style = MaterialTheme.typography.headlineMedium)
                                if (topBadge != null) {
                                    EquippedAchievementBadge(topBadge, compact = true, onClick = { detailId = null; onOpenStudentAchievements(student.id) })
                                }
                            }
                            Text("${student.sno} · ${exam.name}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                        }
                    }
                }
                item {
                    if (exam.availableGroups().size > 1) {
                        ScoreGroupSelector(exam, activeGroup, model::selectScoreGroup, fillWidth = true)
                    }
                }
                item {
                    ScoreRankSummary(remember(data, exam, student.id, activeGroup) {
                        data!!.studySeries(listOf(exam), student.id, activeGroup).single()
                    })
                }
                item { SubjectCard(data!!, exam, student.id, activeGroup) }
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        GlassSecondaryButton("个人分析", onClick = { detailId = null; onAnalyze(student) }, modifier = Modifier.weight(1f))
                        GlassPrimaryButton("编辑成绩", onClick = { model.beginScoreEdit(exam, student) }, modifier = Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

@Composable
private fun InCardStudentRow(student: Student, exam: Exam, groupKey: String = "total", selected: Boolean, onClick: () -> Unit) {
    val dark = LocalAppearance.current.dark
    val bg = if (selected) {
        if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.05f)
    } else Color.Transparent

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(DesignShape.Control)
            .background(bg, DesignShape.Control)
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(11.dp),
    ) {
        MonochromeAvatar(student.name.take(1), size = 36)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(student.name, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(student.sno, style = TabularStyle, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
        }
        val sg = student.records[exam.id]?.groupScore(exam, groupKey)
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(displayNumber(sg?.value), style = TabularStyle, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = NumberAccent)
            Text(
                text = if (sg?.complete == true) "第 ${sg.classRank ?: "—"} 名" else "未齐",
                fontSize = 11.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Icon(Icons.Rounded.ChevronRight, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
internal fun SubjectBarItem(data: Dataset, exam: Exam, subject: Subject, studentId: Int?) {
    val index = exam.subjects.indexOf(subject).coerceAtLeast(0)
    val value = data.subjectAverage(exam, subject, studentId)
    val color = SubjectColors[index % SubjectColors.size]
    val pct = value?.let { if (subject.full > 0) it / subject.full * 100.0 else null }
    val avg = if (!data.user.isTeacher || studentId != null) {
        data.averages[exam.id]?.get(subject.key)?.takeIf { it.count >= 2 }?.average
    } else null
    val benchmarkPct = if (avg != null && subject.full > 0) avg / subject.full * 100.0 else null
    val diff = if (value != null && avg != null) value - avg else null

    Column(verticalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(vertical = 3.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(7.dp).clip(CircleShape).background(color))
            Text(subject.name, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f).padding(start = 9.dp))
            Text(if (studentId == null && data.user.isTeacher) displayNumber(value, 2) else value?.scoreInputText() ?: "—", style = TabularStyle, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = NumberAccent)
            Text(" / ${displayNumber(subject.full)}", style = TabularStyle, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (pct != null) {
                Text(
                    text = "  ${displayNumber(pct, 0)}%",
                    style = TabularStyle,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        ProgressBar(value = pct, color = color, benchmark = benchmarkPct)
        if (avg != null) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("同场班均 ${displayNumber(avg)}", style = TabularStyle, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (diff != null) {
                    val up = diff >= 0
                    Text(
                        text = "较班均 ${if (up) "+" else "−"}${displayNumber(abs(diff))}",
                        style = TabularStyle,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                        color = if (up) Green else CoralRed,
                    )
                }
            }
        }
    }
}

/** 学科均衡度雷达图 + 优势/待提升/均分洞察横条，用于宽屏 Bento 卡片提升信息密度。 */
@Composable
internal fun SubjectRadarOverview(data: Dataset, exam: Exam, studentId: Int?, groupKey: String = "total") {
    val scopedSubjects = exam.groupSubjects(groupKey)
    val entries = scopedSubjects.map { subject ->
        val score = data.subjectAverage(exam, subject, studentId)
        val pct = score?.let { if (subject.full > 0) it / subject.full * 100.0 else null }
        val avg = if (!data.user.isTeacher || studentId != null) {
            data.averages[exam.id]?.get(subject.key)?.takeIf { it.count >= 2 }?.average
        } else null
        val benchPct = if (avg != null && subject.full > 0) avg / subject.full * 100.0 else null
        Triple(subject.name, pct, benchPct)
    }
    val valid = entries.mapNotNull { (n, p, _) -> p?.let { n to it } }
    val best = valid.maxByOrNull { it.second }
    val weakest = valid.minByOrNull { it.second }
    val avgPct = valid.takeIf { it.isNotEmpty() }?.map { it.second }?.average()

    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        SubjectRadarChart(
            labels = entries.map { it.first },
            values = entries.map { it.second },
            benchmarks = entries.map { it.third },
            modifier = Modifier.size(146.dp),
        )
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            RadarInsightRow("优势学科", best?.first ?: "—", best?.let { "${displayNumber(it.second)}%" } ?: "—", Green)
            RadarInsightRow("待提升", weakest?.first ?: "—", weakest?.let { "${displayNumber(it.second)}%" } ?: "—", CoralRed)
            RadarInsightRow("学科均率", if (entries.any { it.third != null }) "虚线为班均" else "${scopedSubjects.size} 科均值", avgPct?.let { "${displayNumber(it)}%" } ?: "—", MaterialTheme.colorScheme.onSurface)
        }
    }
}

@Composable
private fun RadarInsightRow(title: String, name: String, value: String, tone: Color) {
    val dark = LocalAppearance.current.dark
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(DesignShape.Control)
            .background(if (dark) Color.White.copy(alpha = 0.045f) else Color.Black.copy(alpha = 0.03f), DesignShape.Control)
            .padding(horizontal = 10.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(title, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(name, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Text(value, style = TabularStyle, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = tone)
    }
}

/** 固定高度自适应 + 卡片内部滚动的学科表现 Bento 卡片，可选内置雷达洞察区。 */
@Composable
fun ScrollableSubjectCard(
    data: Dataset,
    exam: Exam,
    studentId: Int?,
    groupKey: String = "total",
    title: String = "学科表现",
    action: String? = null,
    onAction: () -> Unit = {},
    showRadar: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val scopedSubjects = exam.groupSubjects(groupKey)
    val validSubjects = scopedSubjects.mapNotNull { s ->
        data.subjectAverage(exam, s, studentId)?.takeIf { s.full > 0 }?.let { s.name to (it / s.full * 100.0) }
    }
    BentoCard(modifier) {
        SectionTitle(title, action, onAction)
        if (!showRadar && validSubjects.size >= 2) {
            val best = validSubjects.maxByOrNull { it.second }
            val weak = validSubjects.minByOrNull { it.second }
            StatMiniStrip(
                listOf(
                    "优势学科" to "${best?.first ?: "—"} ${displayNumber(best?.second, 0)}%",
                    "待提升" to "${weak?.first ?: "—"} ${displayNumber(weak?.second, 0)}%",
                    "学科均率" to "${displayNumber(validSubjects.map { it.second }.average())}%",
                ),
            )
        }
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (showRadar && scopedSubjects.size >= 3) {
                item(key = "radar-${exam.id}-$studentId-$groupKey") {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        SubjectRadarOverview(data, exam, studentId, groupKey)
                        GlassDivider()
                    }
                }
            }
            items(scopedSubjects, key = { "sub-scroll-${exam.id}-$groupKey-${it.key}" }) { subject ->
                SubjectBarItem(data, exam, subject, studentId)
            }
        }
    }
}

@Composable
fun SubjectCard(data: Dataset, exam: Exam, studentId: Int?, groupKey: String = "total") {
    val scopedSubjects = exam.groupSubjects(groupKey)
    PaperCard {
        SectionTitle(if (groupKey == "total") "学科表现" else "${scoreGroupLabel(groupKey)}学科表现")
        Text(
            text = if (studentId != null || !data.user.isTeacher) "成绩 / 满分 · 竖线为同场班均" else "各科班级平均分 / 满分",
            fontSize = 11.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        scopedSubjects.forEach { subject ->
            SubjectBarItem(data, exam, subject, studentId)
        }
    }
}

@Composable
fun ProfileScreen(
    model: GradeViewModel,
    onOpenAppearance: () -> Unit,
    onOpenAchievements: () -> Unit = {},
) {
    val state = model.state
    val user = state.user!!
    val context = LocalContext.current
    var showPassword by remember { mutableStateOf(false) }
    var confirmLogout by remember { mutableStateOf(false) }
    if (showPassword) {
        PasswordScreen(model, false) { showPassword = false }
        return
    }
    val layout = LocalPageLayout.current
    val equipped = state.equippedAchievement
    val latestRank = remember(state.data, user.isTeacher) {
        if (user.isTeacher) null
        else {
            val student = state.data?.students?.firstOrNull()
            state.data?.exams?.asReversed()?.firstNotNullOfOrNull { e ->
                student?.records?.get(e.id)?.total?.classRank
            }
        }
    }
    val thirdMetricValue = if (user.isTeacher) (state.data?.students?.size ?: 0).toString() else latestRank?.toString() ?: "—"
    val thirdMetricSuffix = if (user.isTeacher) "人" else if (latestRank != null) "名" else ""
    val thirdMetricLabel = if (user.isTeacher) "班级人数" else "最近班排"

    BentoAdaptivePage(
        tag = "profile-screen",
        topChromeClearance = if (layout.rail) 60.dp else 10.dp,
        primaryWeight = 0.46f,
        compactHeader = { PageHeader("我的") },
        dualLeft = {
            // 左上：紧凑个人档案卡（名字后方直接佩戴炫光成就徽章）
            HeroGlassCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    MonochromeAvatar(user.name.take(1), size = 56, prominent = true)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(user.name, style = MaterialTheme.typography.titleLarge)
                            if (equipped != null) {
                                EquippedAchievementBadge(equipped, compact = false, onClick = onOpenAchievements)
                            }
                        }
                        Text(
                            text = state.classes.find { it.id == state.classId }?.let { "${it.school} · ${it.name}" }.orEmpty(),
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Pill(user.roleName)
                }
                GlassDivider()
                Row {
                    Metric(state.data?.exams?.size?.toString() ?: "0", "考试记录", Modifier.weight(1f), "场")
                    Metric(state.classes.size.toString(), "所属班级", Modifier.weight(1f), "个")
                    Metric(thirdMetricValue, thirdMetricLabel, Modifier.weight(1f), thirdMetricSuffix)
                }
            }
            // 左中：炫彩成就殿堂入口卡（可随时进入切换佩戴徽章）
            AchievementEntryCard(
                archive = state.myAchievements,
                classOverview = state.classAchievements,
                equipped = equipped,
                onClick = onOpenAchievements,
            )
            // 左下：学业数据快照大卡（历次走势迷你柱图 + 四项量化指标 + 版本信息），内容饱满不空洞
            val data = state.data
            val recent = data?.exams?.takeLast(6).orEmpty()
            val recentRates = recent.map { data?.rate(it) }
            val allRates = data?.exams?.mapNotNull { data.rate(it) }.orEmpty()
            val subjectCount = data?.exams?.flatMap { it.subjects }?.distinctBy { it.key }?.size ?: 0
            BentoCard(Modifier.weight(1f)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(if (user.isTeacher) "班级学业快照" else "个人学业快照", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                    Pill(if (allRates.isNotEmpty()) "均率 ${displayNumber(allRates.average())}%" else "暂无数据")
                }
                StatMiniStrip(
                    listOf(
                        "最近" to (allRates.lastOrNull()?.let { "${displayNumber(it)}%" } ?: "—"),
                        "最高" to (allRates.maxOrNull()?.let { "${displayNumber(it)}%" } ?: "—"),
                        "学科" to "${subjectCount} 科",
                        "场次" to "${data?.exams?.size ?: 0} 场",
                    ),
                )
                if (recent.isNotEmpty()) {
                    MiniExamBarChart(
                        labels = recent.map { it.short },
                        values = recentRates,
                        modifier = Modifier.weight(1f).fillMaxWidth(),
                    )
                } else {
                    Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                        Text("暂无考试趋势数据", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                GlassDivider()
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("成绩册 v${BuildConfig.VERSION_NAME}", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    val host = Uri.parse(model.server).host.orEmpty()
                    Text(host, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        },
        dualRight = {
            // 右上：紧凑偏好设置卡（支持 performScrollTo）
            PaperCard {
                SectionTitle("偏好设置")
                Column(
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    SettingRow(
                        icon = Icons.Rounded.Contrast,
                        label = "外观与透明度",
                        value = run {
                            val m = when (model.theme) { "dark" -> "深色"; "light" -> "浅色"; else -> "跟随系统" }
                            if (model.reduceTransparency) "$m · 实色" else "$m · 透明 ${(model.glassOpacity * 100).toInt()}%"
                        },
                        onClick = onOpenAppearance,
                    )
                    GlassDivider()
                    SettingRow(Icons.Rounded.Lock, "修改密码") { showPassword = true }
                    GlassDivider()
                    SettingRow(
                        icon = Icons.Rounded.Explore,
                        label = "使用指引",
                        onClick = { model.reopenGuide() },
                    )
                    GlassDivider()
                    SettingRow(
                        icon = Icons.Rounded.SystemUpdate,
                        label = "检查更新",
                        value = when {
                            state.checkingUpdate -> "检查中…"
                            state.availableUpdate != null -> "发现 v${state.availableUpdate.versionName}"
                            else -> "v${BuildConfig.VERSION_NAME}"
                        },
                        onClick = { model.checkAppUpdate(manual = true) },
                    )
                    GlassDivider()
                    SettingRow(Icons.Rounded.AutoStories, "考试回顾与学年回顾", onClick = model::openRecap)
                    GlassDivider()
                    SettingRow(Icons.Rounded.Language, "网页版") {
                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(model.server)))
                    }
                }
            }
            // 右中：所属班级与学科概览卡（可切换班级、查看最近覆盖学科与切换演示角色），填满右栏空间
            BentoCard(Modifier.weight(1f)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text("班级与课程", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                    Pill("${state.classes.size} 个班级")
                }
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    itemsIndexed(state.classes, key = { _, c -> "pad-profile-class-${c.id}" }) { idx, c ->
                        val active = c.id == state.classId
                        val dark = LocalAppearance.current.dark
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(DesignShape.Control)
                                .background(
                                    if (active) (if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.05f)) else Color.Transparent,
                                    DesignShape.Control,
                                )
                                .clickable { model.selectClass(c.id) }
                                .padding(horizontal = 10.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            IconTile(Icons.Rounded.School, MaterialTheme.colorScheme.onSurfaceVariant, 34)
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(c.name, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                Text("${c.school} · ${c.term}", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            if (active) Pill("当前")
                        }
                        if (idx < state.classes.lastIndex) GlassDivider()
                    }
                    val lastSubjects = state.data?.exams?.lastOrNull()?.subjects.orEmpty()
                    if (lastSubjects.isNotEmpty()) {
                        item(key = "pad-profile-subjects") {
                            Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text("最近考试学科", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    lastSubjects.forEach { s -> Pill("${s.name} ${displayNumber(s.full, 0)}") }
                                }
                            }
                        }
                    }
                }
            }
            GlassSecondaryButton(
                text = "退出登录",
                onClick = { confirmLogout = true },
                modifier = Modifier.fillMaxWidth().height(50.dp),
                tint = CoralRed,
            )
        },
        compactContent = {
            item {
                HeroGlassCard {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                        MonochromeAvatar(user.name.take(1), size = 58, prominent = true)
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(user.name, style = MaterialTheme.typography.titleLarge)
                                if (equipped != null) {
                                    EquippedAchievementBadge(equipped, compact = false, onClick = onOpenAchievements)
                                }
                            }
                            Text(
                                text = state.classes.find { it.id == state.classId }?.let { "${it.school} · ${it.name}" }.orEmpty(),
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Pill(user.roleName)
                    }
                    GlassDivider()
                    Row {
                        Metric(state.data?.exams?.size?.toString() ?: "0", "考试记录", Modifier.weight(1f), "场")
                        Metric(state.classes.size.toString(), "所属班级", Modifier.weight(1f), "个")
                        Metric(thirdMetricValue, thirdMetricLabel, Modifier.weight(1f), thirdMetricSuffix)
                    }
                }
            }
            item {
                AchievementEntryCard(
                    archive = state.myAchievements,
                    classOverview = state.classAchievements,
                    equipped = equipped,
                    onClick = onOpenAchievements,
                )
            }
            item {
                PaperCard {
                    SectionTitle("偏好设置")
                    SettingRow(
                        icon = Icons.Rounded.Contrast,
                        label = "外观与透明度",
                        value = run {
                            val m = when (model.theme) { "dark" -> "深色"; "light" -> "浅色"; else -> "跟随系统" }
                            if (model.reduceTransparency) "$m · 实色" else "$m · 透明 ${(model.glassOpacity * 100).toInt()}%"
                        },
                        onClick = onOpenAppearance,
                    )
                    GlassDivider()
                    SettingRow(Icons.Rounded.Lock, "修改密码") { showPassword = true }
                    GlassDivider()
                    SettingRow(
                        icon = Icons.Rounded.Explore,
                        label = "使用指引",
                        onClick = { model.reopenGuide() },
                    )
                    GlassDivider()
                    SettingRow(
                        icon = Icons.Rounded.SystemUpdate,
                        label = "检查更新",
                        value = when {
                            state.checkingUpdate -> "检查中…"
                            state.availableUpdate != null -> "发现 v${state.availableUpdate.versionName}"
                            else -> "v${BuildConfig.VERSION_NAME}"
                        },
                        onClick = { model.checkAppUpdate(manual = true) },
                    )
                    GlassDivider()
                    SettingRow(Icons.Rounded.AutoStories, "考试回顾与学年回顾", onClick = model::openRecap)
                    GlassDivider()
                    SettingRow(Icons.Rounded.Language, "网页版") {
                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(model.server)))
                    }
                }
            }
            item {
                PaperCard {
                    SectionTitle("关于成绩册")
                    Text("版本 ${BuildConfig.VERSION_NAME}", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    if (model.server.isNotBlank()) Text(Uri.parse(model.server).host.orEmpty(), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            item {
                GlassSecondaryButton(
                    text = "退出登录",
                    onClick = { confirmLogout = true },
                    modifier = Modifier.fillMaxWidth().height(52.dp),
                    tint = CoralRed,
                )
            }
        },
    )

    if (confirmLogout) {
        AlertDialog(
            onDismissRequest = { confirmLogout = false },
            containerColor = if (LocalAppearance.current.dark) Color(0xFF23252B) else Color(0xFFFFFFFF),
            shape = DesignShape.Card,
            title = { Text("退出当前账号？") },
            confirmButton = { TextButton(onClick = { confirmLogout = false; model.logout() }) { Text("退出登录", color = CoralRed, fontWeight = FontWeight.SemiBold) } },
            dismissButton = { TextButton(onClick = { confirmLogout = false }) { Text("取消", color = MaterialTheme.colorScheme.onSurfaceVariant) } },
        )
    }
}

/** 柔影浮起无色圆形头像徽章（告别重黑圆块，改用浮起浅灰/柔石墨 + 柔和阴影）。 */
@Composable
private fun MonochromeAvatar(initial: String, size: Int = 44, prominent: Boolean = false) {
    val dark = LocalAppearance.current.dark
    val bg = when {
        prominent && dark -> Color(0xFF32343C)
        prominent -> Color(0xFFFFFFFF)
        dark -> Color(0xFF2B2D34)
        else -> Color(0xFFF2F2F6)
    }
    val fg = MaterialTheme.colorScheme.onSurface
    val rim = if (dark) Color.White.copy(alpha = if (prominent) 0.24f else 0.12f) else Color.Black.copy(alpha = if (prominent) 0.07f else 0.05f)
    Box(
        modifier = Modifier
            .size(size.dp)
            .then(
                if (prominent) Modifier.shadow(
                    elevation = if (dark) 8.dp else 6.dp,
                    shape = CircleShape,
                    ambientColor = Color.Black.copy(alpha = if (dark) 0.38f else 0.12f),
                    spotColor = Color.Black.copy(alpha = if (dark) 0.46f else 0.15f),
                ) else Modifier
            )
            .clip(CircleShape)
            .background(bg, CircleShape)
            .border(0.85.dp, rim, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = initial,
            fontSize = (size * 0.42f).sp,
            fontWeight = FontWeight.SemiBold,
            color = fg,
        )
    }
}

@Composable
private fun SettingRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    value: String? = null,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(DesignShape.Control)
            .clickable(onClick = onClick)
            .heightIn(min = 52.dp)
            .padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        IconTile(icon, MaterialTheme.colorScheme.onSurfaceVariant, 36)
        Text(label, Modifier.weight(1f), fontSize = 14.sp, fontWeight = FontWeight.Medium)
        if (value != null) Text(value, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Icon(Icons.Rounded.ChevronRight, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

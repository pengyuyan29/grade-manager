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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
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
    val exam = data?.exams?.lastOrNull()
    val teacher = state.user?.isTeacher == true
    val layout = LocalPageLayout.current
    val statusTag = state.classes.find { it.id == state.classId }?.term
    val activeGroup = if (exam != null && exam.hasGroup(state.scoreGroup)) state.scoreGroup else "total"
    val equipped = state.equippedAchievement

    BentoAdaptivePage(
        tag = "home-screen",
        topChromeClearance = if (layout.rail) 60.dp else 56.dp,
        primaryWeight = 0.42f,
        compactHeader = { PageHeader("成绩概览", statusTag) },
        dualLeft = {
            if (state.error != null) ErrorCard(state.error, model::refresh)
            if (data == null || exam == null) {
                if (state.error == null) EmptyCard(if (state.loading) "正在加载…" else "暂无考试记录")
            } else {
                HomeHeroSummary(
                    data = data,
                    exam = exam,
                    teacher = teacher,
                    activeGroup = activeGroup,
                    equipped = equipped,
                    onSelectGroup = model::selectScoreGroup,
                    onOpenAchievements = onOpenAchievements,
                    includeMetrics = true,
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
            if (data != null && exam != null) {
                BentoCard(Modifier.weight(0.50f)) {
                    SectionTitle("${scoreGroupFullLabel(activeGroup)}趋势", "查看分析", onAnalysis)
                    Text(
                        text = if (teacher) "历次班均得分率 · 仅统计完整成绩" else "历次${scoreGroupFullLabel(activeGroup)}得分率",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    val recent = data.exams.takeLast(6)
                    TrendChart(
                        labels = recent.map { it.short },
                        values = recent.map { e -> if (e.hasGroup(activeGroup)) data.groupRate(e, activeGroup) else null },
                        modifier = Modifier.weight(1f).fillMaxWidth(),
                        fillHeight = true,
                    )
                }
                ScrollableSubjectCard(
                    data = data,
                    exam = exam,
                    studentId = if (teacher) null else data.students.firstOrNull()?.id,
                    groupKey = activeGroup,
                    title = if (activeGroup == "total") "本场学科表现" else "本场${scoreGroupLabel(activeGroup)}学科表现",
                    action = "查看明细",
                    onAction = { model.selectExam(exam.id); onScores() },
                    modifier = Modifier.weight(0.50f),
                )
            }
        },
        compactContent = {
            if (state.error != null) item { ErrorCard(state.error, model::refresh) }
            if (data == null || exam == null) {
                item {
                    if (state.error == null) EmptyCard(if (state.loading) "正在加载…" else "暂无考试记录")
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
                        includeMetrics = false,
                    ) { model.selectExam(exam.id); onScores() }
                }
                item {
                    PaperCard {
                        HomeMetricsRow(data, exam, teacher, activeGroup)
                    }
                }
                item {
                    PaperCard {
                        SectionTitle("${scoreGroupFullLabel(activeGroup)}趋势", "查看分析", onAnalysis)
                        Text(
                            text = if (teacher) "历次班均得分率 · 仅统计完整成绩" else "历次${scoreGroupFullLabel(activeGroup)}得分率",
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        val recent = data.exams.takeLast(6)
                        TrendChart(recent.map { it.short }, recent.map { e -> if (e.hasGroup(activeGroup)) data.groupRate(e, activeGroup) else null })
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
private fun HomeHeroSummary(
    data: Dataset,
    exam: Exam,
    teacher: Boolean,
    activeGroup: String,
    equipped: AchievementItem?,
    onSelectGroup: (String) -> Unit,
    onOpenAchievements: () -> Unit,
    includeMetrics: Boolean,
    onScores: () -> Unit,
) {
    val rate = data.groupRate(exam, activeGroup)
    val previous = data.exams.dropLast(1).lastOrNull { it.hasGroup(activeGroup) && data.groupRate(it, activeGroup) != null }
    val delta = if (previous != null && rate != null) data.groupRate(previous, activeGroup)?.let { rate - it } else null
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
                Text(exam.name, style = MaterialTheme.typography.titleMedium)
            }
            Pill("${exam.groupSubjects(activeGroup).size} 科")
        }

        // 文理科成绩快捷切换对比条（仅在当前考试同时具备文科/理科组合时展示）
        if (groups.size > 1) {
            ScoreGroupCompareStrip(
                data = data,
                exam = exam,
                studentId = if (teacher) null else data.students.firstOrNull()?.id,
                selected = activeGroup,
                onSelect = onSelectGroup,
            )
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
                    Text(
                        text = "%",
                        fontSize = 21.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.padding(bottom = 8.dp, start = 4.dp),
                        color = NumberAccent.copy(alpha = 0.72f),
                    )
                }
                if (delta != null && previous != null) {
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
                            text = "较${previous.short} ${if (up) "+" else "−"}${displayNumber(abs(delta))}%",
                            style = TabularStyle,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium,
                            color = tone,
                        )
                    }
                }
            }
            val completeSize = data.completeGroupRecords(exam, activeGroup).size
            ScoreRingGauge(
                rate = rate,
                size = 86.dp,
                centerValue = if (teacher) "$completeSize/${data.students.size}" else displayNumber(studentGroup?.value, 0),
                centerLabel = if (teacher) "完整人数" else scoreGroupLabel(activeGroup),
            )
        }

        if (includeMetrics) {
            GlassDivider()
            HomeMetricsRow(data, exam, teacher, activeGroup)
        }

        GlassDivider()

        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
            Text(
                text = if (teacher) {
                    "班均 ${displayNumber(data.groupClassAverage(exam, activeGroup))} / ${displayNumber(groupFull)}"
                } else {
                    "${scoreGroupLabel(activeGroup)} ${displayNumber(studentGroup?.value)} / ${displayNumber(groupFull)}"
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
private fun HomeMetricsRow(data: Dataset, exam: Exam, teacher: Boolean, activeGroup: String) {
    val completeRows = data.completeGroupRecords(exam, activeGroup)
    val studentGroup = data.students.firstOrNull()?.records?.get(exam.id)?.groupScore(exam, activeGroup)
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Metric(data.exams.size.toString(), "已记录考试", Modifier.weight(1f), "场")
        Metric(
            value = if (teacher) data.students.size.toString() else exam.groupSubjects(activeGroup).size.toString(),
            label = if (teacher) "班级学生" else "${scoreGroupLabel(activeGroup)}学科",
            modifier = Modifier.weight(1f),
            suffix = if (teacher) "人" else "科",
        )
        Metric(
            value = if (teacher) {
                displayNumber(completeRows.mapNotNull { it.second.groupScore(exam, activeGroup).value }.maxOrNull())
            } else {
                studentGroup?.classRank?.toString() ?: "—"
            },
            label = if (teacher) "本次最高分" else "${scoreGroupLabel(activeGroup)}班排",
            modifier = Modifier.weight(1f),
            suffix = if (teacher) "分" else "名",
        )
    }
}

/** 总成绩 / 文科 / 理科 快捷对比切换条：点击可即时切换总分、文科、理科口径。 */
@Composable
fun ScoreGroupCompareStrip(
    data: Dataset,
    exam: Exam,
    studentId: Int?,
    selected: String,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val groups = exam.availableGroups()
    if (groups.size <= 1) return
    val dark = LocalAppearance.current.dark
    val teacherAll = data.user.isTeacher && studentId == null
    val targetStudent = data.students.find { it.id == studentId } ?: data.students.firstOrNull()

    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        groups.forEach { key ->
            val isSel = key == selected
            val scoreVal = if (teacherAll) {
                data.groupClassAverage(exam, key)
            } else {
                targetStudent?.records?.get(exam.id)?.groupScore(exam, key)?.value
            }
            val rankVal = if (teacherAll) null else targetStudent?.records?.get(exam.id)?.groupScore(exam, key)?.classRank
            val bg = when {
                isSel && dark -> Color(0xFF32343C)
                isSel -> Color(0xFFFFFFFF)
                dark -> Color.White.copy(alpha = 0.045f)
                else -> Color.Black.copy(alpha = 0.032f)
            }
            val border = when {
                isSel && dark -> Color.White.copy(alpha = 0.24f)
                isSel -> Color.Black.copy(alpha = 0.08f)
                else -> Color.Transparent
            }
            Column(
                modifier = Modifier
                    .weight(1f)
                    .then(
                        if (isSel) Modifier.shadow(
                            elevation = if (dark) 5.dp else 4.dp,
                            shape = DesignShape.Control,
                            ambientColor = Color.Black.copy(alpha = if (dark) 0.34f else 0.09f),
                            spotColor = Color.Black.copy(alpha = if (dark) 0.42f else 0.12f),
                        ) else Modifier
                    )
                    .clip(DesignShape.Control)
                    .background(bg, DesignShape.Control)
                    .border(0.8.dp, border, DesignShape.Control)
                    .clickable { onSelect(key) }
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(
                        text = scoreGroupLabel(key),
                        fontSize = 11.sp,
                        fontWeight = if (isSel) FontWeight.SemiBold else FontWeight.Medium,
                        color = if (isSel) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    if (rankVal != null) {
                        Text("#$rankVal", style = TabularStyle, fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                Text(
                    text = displayNumber(scoreVal),
                    style = TabularStyle,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = NumberAccent,
                )
            }
        }
    }
}

@Composable
fun ScoreGroupSelector(exam: Exam, selected: String, onSelect: (String) -> Unit, modifier: Modifier = Modifier) {
    val groups = exam.availableGroups()
    if (groups.size <= 1) return
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        groups.forEach { key ->
            GlassFilterPill(
                label = scoreGroupLabel(key),
                selected = selected == key,
                onClick = { onSelect(key) },
            )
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
            Text(exam.name, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("${exam.date.ifBlank { "日期未设置" }} · ${exam.subjects.size} 科", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
        }
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                text = if (rate == null) "待完善" else "${displayNumber(rate)}%",
                style = TabularStyle,
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                color = if (rate == null) MaterialTheme.colorScheme.onSurfaceVariant else NumberAccent,
            )
            Text(if (teacher) "班均" else "得分率", fontSize = 9.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Icon(Icons.Rounded.ChevronRight, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun ExamCard(exam: Exam, rate: Double?, teacher: Boolean, onClick: () -> Unit) {
    InteractiveGlassCard(onClick = onClick, contentPadding = PaddingValues(15.dp)) {
        IconTile(Icons.Rounded.CalendarMonth, MaterialTheme.colorScheme.onSurfaceVariant, 42)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(exam.name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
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
            Text(if (teacher) "班均得分率" else "得分率", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Icon(Icons.Rounded.ChevronRight, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
fun ExamSelector(model: GradeViewModel) {
    val state = model.state
    val exams = state.data?.exams.orEmpty()
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        exams.asReversed().forEach { exam ->
            GlassFilterPill(
                label = exam.short,
                selected = state.examId == exam.id,
                onClick = { model.selectExam(exam.id) },
            )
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
    var editing by rememberSaveable { mutableStateOf(false) }
    val layout = LocalPageLayout.current
    val dual = layout.dualPane
    val selectedStudent = data?.students?.find { it.id == detailId }
        ?: if (dual) data?.students?.firstOrNull() else null
    val dark = LocalAppearance.current.dark
    val teacher = state.user?.isTeacher == true
    LaunchedEffect(selectedStudent?.id, teacher) {
        if (teacher && selectedStudent != null) model.loadStudentAchievements(selectedStudent.id)
    }
    val statusTag = state.classes.find { it.id == state.classId }?.term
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
                        Text("${exam.name} · ${scoreGroupFullLabel(activeGroup)}", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                        Pill("${exam.groupSubjects(activeGroup).size} 科")
                    }
                    Row(Modifier.fillMaxWidth()) {
                        Metric("${displayNumber(data.groupRate(exam, activeGroup))}%", "班均得分率", Modifier.weight(1f))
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
                                onClick = { focus.clearFocus(); keyboard?.hide(); detailId = student.id; editing = false },
                            )
                            if (idx < rows.lastIndex) GlassDivider()
                        }
                    }
                }
            } else {
                // 学生端左栏：本场总览卡（含环形得分率与文理科对比）+ 全部考试卡内滚动切换列表，与右栏顶部齐平
                val sg = data.students.firstOrNull()?.records?.get(exam.id)?.groupScore(exam, activeGroup)
                HeroGlassCard {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text("${exam.name} · ${scoreGroupFullLabel(activeGroup)}", style = MaterialTheme.typography.titleMedium)
                            Text("${exam.term} · ${exam.date.ifBlank { "日期未设置" }}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                        }
                        ScoreRingGauge(
                            rate = data.groupRate(exam, activeGroup),
                            size = 66.dp,
                            centerValue = "${displayNumber(data.groupRate(exam, activeGroup), 0)}%",
                        )
                    }
                    GlassDivider()
                    Row(Modifier.fillMaxWidth()) {
                        Metric(displayNumber(sg?.value), scoreGroupLabel(activeGroup), Modifier.weight(1f), "分")
                        Metric(displayNumber(groupFull), "本场满分", Modifier.weight(1f), "分")
                        Metric(sg?.classRank?.toString() ?: "—", "班级名次", Modifier.weight(1f), "名")
                    }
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
                                                    text = if (sg?.complete == true) "${scoreGroupLabel(activeGroup)}第 ${sg.classRank ?: "—"} 名" else "成绩未齐",
                                                    fontSize = 10.sp,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                )
                                            }
                                        }
                                        if (exam.availableGroups().size > 1) {
                                            ScoreGroupCompareStrip(data, exam, selectedStudent.id, activeGroup, model::selectScoreGroup)
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                            GlassSecondaryButton("个人分析", onClick = { onAnalyze(selectedStudent) }, modifier = Modifier.weight(1f))
                                            GlassPrimaryButton("编辑成绩", onClick = { detailId = selectedStudent.id; editing = true }, modifier = Modifier.weight(1f))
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
            if (data != null && data.exams.isNotEmpty()) item { ExamSelector(model) }
            if (exam != null && exam.availableGroups().size > 1) {
                item { ScoreGroupSelector(exam, activeGroup, model::selectScoreGroup) }
            }
            if (state.error != null) item { ErrorCard(state.error, model::refresh) }
            if (data == null || exam == null) {
                item { if (state.error == null) EmptyCard(if (state.loading) "正在加载…" else "暂无考试记录") }
            } else {
                item {
                    HeroGlassCard {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("${exam.name} · ${scoreGroupFullLabel(activeGroup)}", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                            Pill("${exam.groupSubjects(activeGroup).size} 科")
                        }
                        Text("${exam.term} · ${exam.date.ifBlank { "日期未设置" }}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                        Row(Modifier.fillMaxWidth()) {
                            Metric("${displayNumber(data.groupRate(exam, activeGroup))}%", if (teacher) "班均得分率" else "我的得分率", Modifier.weight(1f))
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
                            onClick = { focus.clearFocus(); keyboard?.hide(); detailId = student.id; editing = false },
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
                                    fontSize = 10.sp,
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
    if (student != null && exam != null && (!dual || editing)) {
        ModalBottomSheet(
            onDismissRequest = { if (!state.loading) { detailId = null; editing = false } },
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
            if (editing) {
                ScoreEditor(model, exam, student) { editing = false }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxWidth().navigationBarsPadding().testTag("student-detail"),
                    contentPadding = PaddingValues(start = 22.dp, end = 22.dp, bottom = 28.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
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
                            ScoreGroupCompareStrip(data!!, exam, student.id, activeGroup, model::selectScoreGroup)
                        }
                    }
                    item { SubjectCard(data!!, exam, student.id, activeGroup) }
                    item {
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            GlassSecondaryButton("个人分析", onClick = { detailId = null; onAnalyze(student) }, modifier = Modifier.weight(1f))
                            GlassPrimaryButton("编辑成绩", onClick = { editing = true }, modifier = Modifier.weight(1f))
                        }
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
            Text(student.sno, style = TabularStyle, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
        }
        val sg = student.records[exam.id]?.groupScore(exam, groupKey)
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(displayNumber(sg?.value), style = TabularStyle, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = NumberAccent)
            Text(
                text = if (sg?.complete == true) "第 ${sg.classRank ?: "—"} 名" else "未齐",
                fontSize = 10.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Icon(Icons.Rounded.ChevronRight, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun ScoreEditor(model: GradeViewModel, exam: Exam, student: Student, onDone: () -> Unit) {
    var values by remember(exam.id, student.id) {
        mutableStateOf(exam.subjects.associate { it.key to (student.records[exam.id]?.subs?.get(it.key)?.value?.let(::displayNumber) ?: "") })
    }
    var confirm by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = Modifier.fillMaxWidth().navigationBarsPadding().imePadding(),
        contentPadding = PaddingValues(start = 22.dp, end = 22.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Text("编辑 ${student.name} 的成绩", style = MaterialTheme.typography.titleLarge)
            Text("${exam.name} · 空白表示未录入，0 为有效成绩", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (model.state.error != null) item { ErrorCard(model.state.error!!) }
        items(exam.subjects, key = { it.key }) { subject ->
            OutlinedTextField(
                value = values[subject.key].orEmpty(),
                onValueChange = { values = values + (subject.key to it) },
                modifier = Modifier.fillMaxWidth(),
                label = { Text(subject.name) },
                suffix = { Text("/ ${displayNumber(subject.full)}", style = TabularStyle) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                shape = DesignShape.Control,
                colors = glassTextFieldColors(),
                enabled = !model.state.loading,
            )
        }
        item {
            GlassPrimaryButton(
                text = if (model.state.loading) "保存中…" else "保存成绩",
                onClick = { confirm = true },
                modifier = Modifier.fillMaxWidth(),
                enabled = !model.state.loading,
                loading = model.state.loading,
            )
        }
        item {
            TextButton(onClick = onDone, modifier = Modifier.fillMaxWidth(), enabled = !model.state.loading) {
                Text("返回明细", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
    if (confirm) {
        AlertDialog(
            onDismissRequest = { confirm = false },
            containerColor = if (LocalAppearance.current.dark) Color(0xFF23252B) else Color(0xFFFFFFFF),
            shape = DesignShape.Card,
            title = { Text("保存这次修改？") },
            text = { Text("将更新${student.name}的「${exam.name}」成绩，并由系统重新计算名次。") },
            confirmButton = { TextButton(onClick = { confirm = false; model.saveScores(exam, student, values, onDone) }) { Text("确认保存", fontWeight = FontWeight.SemiBold) } },
            dismissButton = { TextButton(onClick = { confirm = false }) { Text("继续检查", color = MaterialTheme.colorScheme.onSurfaceVariant) } },
        )
    }
}

@Composable
private fun SubjectBarItem(data: Dataset, exam: Exam, subject: Subject, studentId: Int?) {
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
            Text(displayNumber(value), style = TabularStyle, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = NumberAccent)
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
                Text("同场班均 ${displayNumber(avg)}", style = TabularStyle, fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (diff != null) {
                    val up = diff >= 0
                    Text(
                        text = "较班均 ${if (up) "+" else "−"}${displayNumber(abs(diff))}",
                        style = TabularStyle,
                        fontSize = 10.sp,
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
private fun SubjectRadarOverview(data: Dataset, exam: Exam, studentId: Int?, groupKey: String = "total") {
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
            Text(title, fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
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
fun AnalysisScreen(model: GradeViewModel) {
    val state = model.state
    val data = state.data
    val exam = data?.exams?.find { it.id == state.examId }
    // seriesKey: null=总分, "group:arts"=文科, "group:science"=理科, 其他为单科 key
    var seriesKey by rememberSaveable(state.classId, state.studentId) { mutableStateOf<String?>(null) }
    var studentMenu by remember { mutableStateOf(false) }
    val student = data?.students?.find { it.id == state.studentId }
    val dark = LocalAppearance.current.dark
    val layout = LocalPageLayout.current
    val statusTag = state.classes.find { it.id == state.classId }?.term
    val activeGroup = if (exam != null && exam.hasGroup(state.scoreGroup)) state.scoreGroup else "total"
    val hasArts = data?.exams?.any { it.hasGroup("arts") } == true
    val hasScience = data?.exams?.any { it.hasGroup("science") } == true

    fun computeSeries(ds: Dataset): List<Double?> = ds.exams.map { e ->
        when (seriesKey) {
            null -> ds.rate(e, state.studentId)
            "group:arts" -> if (e.hasGroup("arts")) ds.groupRate(e, "arts", state.studentId) else null
            "group:science" -> if (e.hasGroup("science")) ds.groupRate(e, "science", state.studentId) else null
            else -> e.subjects.find { it.key == seriesKey && it.full > 0 }?.let { s ->
                ds.subjectAverage(e, s, state.studentId)?.div(s.full)?.times(100)
            }
        }
    }

    fun seriesDisplayName(subjects: List<Subject>): String = when (seriesKey) {
        null -> "总分"
        "group:arts" -> "文科"
        "group:science" -> "理科"
        else -> subjects.find { it.key == seriesKey }?.name ?: "总分"
    }

    BentoAdaptivePage(
        tag = "analysis-screen",
        topChromeClearance = if (layout.rail) 60.dp else 56.dp,
        primaryWeight = 0.52f,
        compactHeader = { PageHeader("成绩分析", statusTag) },
        dualTopStrip = if (data != null && exam != null) {
            {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(Modifier.weight(1f)) { ExamSelector(model) }
                    if (data.user.isTeacher) {
                        Box {
                            Row(
                                modifier = Modifier
                                    .height(38.dp)
                                    .cleanSurface(shape = DesignShape.Pill)
                                    .clickable { studentMenu = true }
                                    .padding(horizontal = 13.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Icon(Icons.Rounded.PeopleOutline, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text(student?.name ?: "全班概览", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                Icon(Icons.Rounded.ExpandMore, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            DropdownMenu(
                                expanded = studentMenu,
                                onDismissRequest = { studentMenu = false },
                                modifier = Modifier.heightIn(max = 350.dp),
                                shape = DesignShape.Control,
                                containerColor = if (dark) Color(0xFF24262C) else Color(0xFFFFFFFF),
                            ) {
                                DropdownMenuItem(
                                    text = { Text("全班概览", fontWeight = if (student == null) FontWeight.SemiBold else FontWeight.Normal) },
                                    onClick = { model.selectStudent(null); studentMenu = false },
                                )
                                data.students.forEach { s ->
                                    DropdownMenuItem(
                                        text = { Text("${s.name} · ${s.sno}") },
                                        onClick = { model.selectStudent(s.id); studentMenu = false },
                                    )
                                }
                            }
                        }
                    }
                    ScoreGroupSelector(exam, activeGroup, onSelect = { g ->
                        model.selectScoreGroup(g)
                        seriesKey = when (g) {
                            "arts" -> "group:arts"
                            "science" -> "group:science"
                            else -> null
                        }
                    })
                }
            }
        } else null,
        dualLeft = {
            if (state.error != null) ErrorCard(state.error, model::refresh)
            if (data == null || exam == null) {
                if (state.error == null) EmptyCard(if (state.loading) "正在加载…" else "暂无考试记录")
            } else {
                val subjects = data.exams.flatMap { it.subjects }.distinctBy { it.key }
                val series = computeSeries(data)

                // 趋势大卡自适应撑满上半区域，顶部支持 总分 / 文科 / 理科 / 单科 一键切换
                val nonNullSeries = series.filterNotNull()
                BentoCard(Modifier.weight(0.58f)) {
                    SectionTitle(if (student != null) "${student.name}的成绩趋势" else if (data.user.isTeacher) "班级成绩趋势" else "个人成绩趋势")
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        GlassFilterPill("总分", selected = seriesKey == null, onClick = { seriesKey = null; model.selectScoreGroup("total") })
                        if (hasArts) {
                            GlassFilterPill("文科", selected = seriesKey == "group:arts", onClick = { seriesKey = "group:arts"; model.selectScoreGroup("arts") })
                        }
                        if (hasScience) {
                            GlassFilterPill("理科", selected = seriesKey == "group:science", onClick = { seriesKey = "group:science"; model.selectScoreGroup("science") })
                        }
                        subjects.forEach { s ->
                            GlassFilterPill(s.name, selected = seriesKey == s.key, onClick = { seriesKey = s.key })
                        }
                    }
                    if (nonNullSeries.isNotEmpty()) {
                        StatMiniStrip(
                            listOf(
                                "最新" to "${displayNumber(nonNullSeries.last())}%",
                                "最高" to "${displayNumber(nonNullSeries.maxOrNull())}%",
                                "最低" to "${displayNumber(nonNullSeries.minOrNull())}%",
                                "均值" to "${displayNumber(nonNullSeries.average())}%",
                            ),
                        )
                    }
                    BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
                        val chartWidth = maxOf(maxWidth, (data.exams.size * 52).dp)
                        Box(Modifier.fillMaxHeight().horizontalScroll(rememberScrollState())) {
                            TrendChart(
                                labels = data.exams.map { it.short },
                                values = series,
                                modifier = Modifier.width(chartWidth).fillMaxHeight(),
                                fillHeight = true,
                            )
                        }
                    }
                }

                // 左栏下半区：教师全班视图展示「得分率分布」，个人视图展示「历次得分率明细」卡内滚动
                if (data.user.isTeacher && student == null) {
                    val complete = data.completeGroupRecords(exam, activeGroup)
                    val rates = complete.mapNotNull { it.second.groupRate(exam, activeGroup) }
                    BentoCard(Modifier.weight(0.42f)) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Text("${scoreGroupLabel(activeGroup)}得分率分布", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                            Text("${rates.size} / ${data.students.size} 份完整", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Column(
                            modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            listOf(
                                "85% 及以上" to rates.count { it >= 85 },
                                "70%–85%" to rates.count { it >= 70 && it < 85 },
                                "60%–70%" to rates.count { it >= 60 && it < 70 },
                                "60% 以下" to rates.count { it < 60 },
                            ).forEachIndexed { index, (label, count) ->
                                val color = listOf(Green, SubjectColors[1], SubjectColors[0], SubjectColors[3])[index]
                                Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                    Row {
                                        Text(label, fontSize = 12.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
                                        Text("$count 人", style = TabularStyle, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                    ProgressBar(if (rates.isNotEmpty()) count * 100.0 / rates.size else null, color)
                                }
                            }
                        }
                    }
                } else {
                    val labelName = seriesDisplayName(subjects)
                    BentoCard(Modifier.weight(0.42f)) {
                        SectionTitle("历次${labelName}得分率")
                        LazyColumn(
                            modifier = Modifier.weight(1f).fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            val pairs = data.exams.zip(series).asReversed()
                            itemsIndexed(pairs, key = { _, (e, _) -> "pad-an-hist-${e.id}" }) { idx, (e, pct) ->
                                InCardExamRow(
                                    exam = e,
                                    rate = pct,
                                    teacher = false,
                                    selected = e.id == state.examId,
                                    onClick = { model.selectExam(e.id) },
                                )
                                if (idx < pairs.lastIndex) GlassDivider()
                            }
                        }
                    }
                }
            }
        },
        dualRight = {
            if (data != null && exam != null) {
                ScrollableSubjectCard(
                    data = data,
                    exam = exam,
                    studentId = state.studentId,
                    groupKey = activeGroup,
                    title = "本场${scoreGroupLabel(activeGroup)}表现 · ${exam.short}",
                    showRadar = true,
                    modifier = Modifier.weight(1f),
                )
            }
        },
        compactContent = {
            if (state.error != null) item { ErrorCard(state.error, model::refresh) }
            if (data == null || exam == null) {
                item { if (state.error == null) EmptyCard(if (state.loading) "正在加载…" else "暂无考试记录") }
            } else {
                if (data.user.isTeacher) {
                    item {
                        Box {
                            InteractiveGlassCard(
                                onClick = { studentMenu = true },
                                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 13.dp),
                            ) {
                                Icon(Icons.Rounded.PeopleOutline, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text(student?.name ?: "全班概览", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                                Icon(Icons.Rounded.ExpandMore, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            DropdownMenu(
                                expanded = studentMenu,
                                onDismissRequest = { studentMenu = false },
                                modifier = Modifier.heightIn(max = 350.dp),
                                shape = DesignShape.Control,
                                containerColor = if (dark) Color(0xFF24262C) else Color(0xFFFFFFFF),
                            ) {
                                DropdownMenuItem(
                                    text = { Text("全班概览", fontWeight = if (student == null) FontWeight.SemiBold else FontWeight.Normal) },
                                    onClick = { model.selectStudent(null); studentMenu = false },
                                )
                                data.students.forEach { s ->
                                    DropdownMenuItem(
                                        text = { Text("${s.name} · ${s.sno}") },
                                        onClick = { model.selectStudent(s.id); studentMenu = false },
                                    )
                                }
                            }
                        }
                    }
                }
                item {
                    PaperCard {
                        SectionTitle(if (student != null) "${student.name}的成绩趋势" else if (data.user.isTeacher) "班级成绩趋势" else "个人成绩趋势")
                        val subjects = data.exams.flatMap { it.subjects }.distinctBy { it.key }
                        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            GlassFilterPill("总分", selected = seriesKey == null, onClick = { seriesKey = null; model.selectScoreGroup("total") })
                            if (hasArts) {
                                GlassFilterPill("文科", selected = seriesKey == "group:arts", onClick = { seriesKey = "group:arts"; model.selectScoreGroup("arts") })
                            }
                            if (hasScience) {
                                GlassFilterPill("理科", selected = seriesKey == "group:science", onClick = { seriesKey = "group:science"; model.selectScoreGroup("science") })
                            }
                            subjects.forEach { s ->
                                GlassFilterPill(s.name, selected = seriesKey == s.key, onClick = { seriesKey = s.key })
                            }
                        }
                        val series = computeSeries(data)
                        BoxWithConstraints(Modifier.fillMaxWidth()) {
                            val chartWidth = maxOf(maxWidth, (data.exams.size * 48).dp)
                            Box(Modifier.horizontalScroll(rememberScrollState())) {
                                TrendChart(data.exams.map { it.short }, series, Modifier.width(chartWidth))
                            }
                        }
                        Text("按各场满分折算得分率 · 未录入的成绩留空", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                item { SectionTitle("本场表现") }
                item { ExamSelector(model) }
                if (exam.availableGroups().size > 1) {
                    item { ScoreGroupSelector(exam, activeGroup, model::selectScoreGroup) }
                }
                item { SubjectCard(data, exam, state.studentId, activeGroup) }
                if (data.user.isTeacher && student == null) {
                    item {
                        val complete = data.completeGroupRecords(exam, activeGroup)
                        val rates = complete.mapNotNull { it.second.groupRate(exam, activeGroup) }
                        PaperCard {
                            SectionTitle("${scoreGroupLabel(activeGroup)}得分率分布")
                            listOf(
                                "85% 及以上" to rates.count { it >= 85 },
                                "70%–85%" to rates.count { it >= 70 && it < 85 },
                                "60%–70%" to rates.count { it >= 60 && it < 70 },
                                "60% 以下" to rates.count { it < 60 },
                            ).forEachIndexed { index, (label, count) ->
                                val color = listOf(Green, SubjectColors[1], SubjectColors[0], SubjectColors[3])[index]
                                Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                                    Row {
                                        Text(label, fontSize = 12.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
                                        Text("$count 人", style = TabularStyle, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                    ProgressBar(if (rates.isNotEmpty()) count * 100.0 / rates.size else null, color)
                                }
                            }
                            Text("统计 ${rates.size} 份完整成绩，${data.students.size - rates.size} 人成绩未齐", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                        }
                    }
                }
            }
        },
    )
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
                    Metric(state.data?.exams?.size?.toString() ?: "0", "考试记录", Modifier.weight(1f))
                    Metric(state.classes.size.toString(), "所属班级", Modifier.weight(1f))
                    Metric(user.roleName, "账号身份", Modifier.weight(1f))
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
                        label = "外观",
                        value = when (model.theme) { "dark" -> "深色"; "light" -> "浅色"; else -> "跟随系统" },
                        onClick = onOpenAppearance,
                    )
                    GlassDivider()
                    SettingRow(Icons.Rounded.Lock, "修改密码") { showPassword = true }
                    GlassDivider()
                    SettingRow(
                        icon = Icons.Rounded.Explore,
                        label = "使用指引",
                        value = "v${BuildConfig.VERSION_NAME}",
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
                                Text("${c.school} · ${c.term}", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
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
                        Metric(state.data?.exams?.size?.toString() ?: "0", "考试记录", Modifier.weight(1f))
                        Metric(state.classes.size.toString(), "所属班级", Modifier.weight(1f))
                        Metric(user.roleName, "账号身份", Modifier.weight(1f))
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
                        label = "外观",
                        value = when (model.theme) { "dark" -> "深色"; "light" -> "浅色"; else -> "跟随系统" },
                        onClick = onOpenAppearance,
                    )
                    GlassDivider()
                    SettingRow(Icons.Rounded.Lock, "修改密码") { showPassword = true }
                    GlassDivider()
                    SettingRow(
                        icon = Icons.Rounded.Explore,
                        label = "使用指引",
                        value = "v${BuildConfig.VERSION_NAME}",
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

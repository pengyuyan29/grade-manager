package cn.gradebook.app.ui

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cn.gradebook.app.GradeViewModel
import cn.gradebook.app.data.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime

@Composable
fun RecapPublishing(model: GradeViewModel, onClose: () -> Unit) {
    val state = model.state
    val data = state.data
    val classId = state.classId
    BackHandler(onBack = onClose)
    if (state.user?.isTeacher != true || classId == null || data == null) {
        LaunchedEffect(Unit) { onClose() }
        return
    }
    key(model.server, state.user.id, classId) {
        val name = state.classes.firstOrNull { it.id == classId }?.name ?: "本班"
        Box(Modifier.fillMaxSize().safeDrawingPadding(), contentAlignment = Alignment.TopCenter) {
            PublicationManager(model, data, classId, name, onClose)
        }
    }
}

@Composable
private fun PublicationManager(
    model: GradeViewModel, data: Dataset, classId: Int, className: String, onClose: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    var history by rememberSaveable { mutableStateOf(data.exams.isEmpty()) }
    var refresh by remember { mutableIntStateOf(0) }
    var selected by rememberSaveable {
        mutableStateOf(data.exams.takeLast(1).map { it.id }.toIntArray())
    }
    var theme by rememberSaveable { mutableStateOf("rotate") }
    var start by rememberSaveable { mutableStateOf<Long?>(null) }
    var end by rememberSaveable { mutableLongStateOf(defaultEnd()) }
    var confirming by remember { mutableStateOf(false) }
    var revoke by remember { mutableStateOf<PublicationRecord?>(null) }
    var sending by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }
    var preview by remember { mutableStateOf<RecapData?>(null) }
    if (preview != null) {
        BackHandler { preview = null }
        RecapScreen(model, onClose = { preview = null }, onManage = {}, archived = preview)
        return
    }
    val exams = data.exams.filter { it.id in selected }
    val draft = PublicationDraft(classId, exams.map { it.id }, theme, start, end)

    Box(Modifier.widthIn(max = 1080.dp).fillMaxSize().testTag("recap-publishing")) {
        Column(Modifier.fillMaxSize().padding(horizontal = 16.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onClose) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, "返回回顾书架")
                }
                Text("回顾发布 · $className", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge,
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (history) IconButton(onClick = { refresh++ }) {
                    Icon(Icons.Rounded.Refresh, "刷新发布记录")
                }
            }
            Row(Modifier.padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                GlassFilterPill("新建发布", !history, { history = false }, Modifier.weight(1f))
                GlassFilterPill("发布记录", history, { history = true }, Modifier.weight(1f))
            }
            if (history) {
                PublicationHistory(model, classId, refresh, data.user, onPreview = { preview = it }, onRetry = { refresh++ },
                    onRevoke = { revoke = it; confirming = true },
                    onReuse = { row ->
                        selected = data.exams.filter { it.id in row.exams }.map { it.id }.toIntArray()
                        theme = row.theme.takeIf { it in publicationThemes } ?: "rotate"
                        start = null
                        end = defaultEnd()
                        history = false
                        scope.launch {
                            snackbar.showSnackbar(
                                if (selected.size < row.exams.size) "部分考试已移除，请核对剩余场次"
                                else "已填入场次和主题，发布时将使用当前成绩"
                            )
                        }
                    }
                )
            } else if (data.exams.isEmpty()) {
                EmptyCard("当前班级还没有考试", "添加考试后即可发布回顾。")
            } else {
                BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
                    val choices: @Composable () -> Unit = {
                        PublicationExams(data, draft.examIds.toSet()) { selected = it.toIntArray() }
                    }
                    val settings: @Composable () -> Unit = {
                        PublicationSettings(draft, onTheme = { theme = it }, onStart = { start = it },
                            onEnd = { end = it })
                    }
                    if (maxWidth >= 808.dp) {
                        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                            Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) { choices() }
                            Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) { settings() }
                        }
                    } else {
                        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
                            verticalArrangement = Arrangement.spacedBy(14.dp)) {
                            choices()
                            settings()
                        }
                    }
                }
                GlassPrimaryButton("确认发布 · ${exams.size} 场", onClick = {
                    val error = draft.error(System.currentTimeMillis())
                    if (error == null) confirming = true else scope.launch { snackbar.showSnackbar(error) }
                }, modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp).testTag("recap-publish"),
                    enabled = exams.isNotEmpty())
            }
        }
        SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter))
    }

    if (confirming) {
        val record = revoke
        fun dismiss() {
            if (!sending) {
                confirming = false
                revoke = null
                failure = null
            }
        }
        AlertDialog(
            onDismissRequest = { dismiss() },
            title = { Text(if (record == null) "向${className}发布回顾？" else "撤回第 ${record.id} 版回顾？") },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (record == null) {
                        Text(exams.joinToString(" · ") { it.name })
                        Text("${publicationThemes[draft.theme]}\n${draft.period}（北京时间）")
                        Text("将保存当前成绩快照，立即替换所选考试的旧版回顾。定时发布后，学生需等到开始时间才能查看。")
                    } else {
                        Text(record.exams.filterKeys { it in record.currentIds }.values.joinToString(" · "))
                        Text("${className}的学生将无法查看这些场次的回顾。撤回后不会恢复旧版，成绩查询不受影响。")
                    }
                    failure?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                    if (sending) LinearProgressIndicator(Modifier.fillMaxWidth())
                }
            },
            dismissButton = { TextButton(enabled = !sending, onClick = { dismiss() }) { Text("取消") } },
            confirmButton = {
                TextButton(enabled = !sending, onClick = {
                    if (sending) return@TextButton
                    sending = true
                    failure = null
                    scope.launch {
                        try {
                            if (record == null) model.requestPublication("/api/publications", draft.body())
                            else model.requestPublication("/api/publications/${record.id}/revoke", JSONObject())
                            confirming = false
                            revoke = null
                            history = true
                            refresh++
                        } catch (e: CancellationException) {
                            throw e
                        } catch (e: Exception) {
                            failure = e.message ?: "请求失败，请刷新发布记录后重试"
                            return@launch
                        } finally {
                            sending = false
                        }
                        snackbar.showSnackbar(when {
                            record != null -> "回顾已撤回"
                            draft.start != null -> "已安排定时开放，成绩快照已保存"
                            else -> "回顾已开放，成绩快照已保存"
                        })
                    }
                }) {
                    Text(if (record == null) "保存快照并发布" else "确认撤回")
                }
            },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PublicationExams(data: Dataset, selected: Set<Int>, onChange: (Set<Int>) -> Unit) {
    val years = remember(data) { data.recapYears() }
    val latest = data.exams.last()
    PaperCard {
        SectionTitle("选择考试 · ${selected.size} 场", "清空") { onChange(emptySet()) }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            GlassFilterPill("最新一场", selected == setOf(latest.id), { onChange(setOf(latest.id)) })
            years.forEach { year ->
                val ids = year.exams.map { it.id }.toSet()
                GlassFilterPill("全选${year.label}", selected == ids, { onChange(ids) })
            }
            GlassFilterPill("全部考试", selected.size == data.exams.size, {
                onChange(data.exams.map { it.id }.toSet())
            })
        }
        GlassDivider()
        Column {
            data.exams.asReversed().forEach { exam ->
                val checked = exam.id in selected
                Row(Modifier.fillMaxWidth().heightIn(min = 52.dp).toggleable(checked, role = Role.Checkbox) {
                    onChange(if (it) selected + exam.id else selected - exam.id)
                }.padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(exam.name, style = MaterialTheme.typography.titleSmall)
                        val details = listOf(exam.term, exam.date).filter { it.isNotBlank() }
                        if (details.isNotEmpty()) PublicationNote(details.joinToString(" · "))
                    }
                    Checkbox(checked = checked, onCheckedChange = null)
                }
            }
        }
    }
}

private fun defaultEnd() = System.currentTimeMillis() / 60_000 * 60_000 + 7 * publicationDay

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PublicationSettings(
    draft: PublicationDraft, onTheme: (String) -> Unit, onStart: (Long?) -> Unit, onEnd: (Long) -> Unit,
) {
    PaperCard {
        SectionTitle("默认回顾主题")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            publicationThemes.forEach { (key, label) ->
                GlassFilterPill(label, draft.theme == key, { onTheme(key) })
            }
        }
        GlassDivider()
        SectionTitle("开放时间 · 北京时间")
        Row(Modifier.fillMaxWidth().toggleable(draft.start != null, role = Role.Switch) { checked ->
            onStart(if (checked) (System.currentTimeMillis() / 60_000 + 60) * 60_000 else null)
        }, verticalAlignment = Alignment.CenterVertically) {
            Text(if (draft.start == null) "立即开放" else "定时开放", Modifier.weight(1f))
            Switch(checked = draft.start != null, onCheckedChange = null)
        }
        if (draft.start != null) PublicationDate("开始", draft.start, onStart)
        PublicationDate("结束", draft.end, onEnd)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(1, 7, 30).forEach { days ->
                TextButton(onClick = {
                    onEnd((draft.start ?: (System.currentTimeMillis() / 60_000 * 60_000)) + days * publicationDay)
                }) { Text("开放 $days 天") }
            }
        }
        PublicationNote("到期后回顾自动归档，学生仍可查询成绩。")
    }
}

@Composable
private fun PublicationDate(label: String, ms: Long, onChoose: (Long) -> Unit) {
    val context = LocalContext.current
    val local = Instant.ofEpochMilli(ms).atOffset(publicationZone)
    var open by remember { mutableStateOf(false) }
    var date by remember { mutableStateOf<LocalDate?>(null) }
    GlassSecondaryButton("$label  ${publicationTime(ms)}", onClick = { open = true }, modifier = Modifier.fillMaxWidth())
    if (open) {
        DisposableEffect(context, date) {
            val selected = date
            val dialog = if (selected == null) {
                DatePickerDialog(context, { _, year, month, day ->
                    date = LocalDate.of(year, month + 1, day)
                }, local.year, local.monthValue - 1, local.dayOfMonth)
            } else {
                TimePickerDialog(context, { _, hour, minute ->
                    onChoose(selected.atTime(LocalTime.of(hour, minute)).toInstant(publicationZone).toEpochMilli())
                    open = false
                    date = null
                }, local.hour, local.minute, true)
            }
            dialog.setOnCancelListener { open = false; date = null }
            dialog.show()
            onDispose { dialog.dismiss() }
        }
    }
}

@Composable
private fun PublicationNote(text: String) {
    Text(text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PublicationHistory(
    model: GradeViewModel, classId: Int, refresh: Int, user: User, onPreview: (RecapData) -> Unit, onRetry: () -> Unit,
    onRevoke: (PublicationRecord) -> Unit, onReuse: (PublicationRecord) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var previewId by remember { mutableStateOf<Int?>(null) }
    var previewError by remember { mutableStateOf<Pair<Int, String>?>(null) }
    var records by remember(refresh) { mutableStateOf<List<PublicationRecord>?>(null) }
    var error by remember(refresh) { mutableStateOf<String?>(null) }
    LaunchedEffect(refresh) {
        try {
            val response = model.requestPublication("/api/publications?class_id=$classId")
            records = parsePublicationRecords(response, classId)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.message ?: "暂时无法读取发布记录"
        }
    }
    val rows = records
    when {
        error != null -> ErrorCard(error.orEmpty(), onRetry)
        rows == null -> LinearProgressIndicator(Modifier.fillMaxWidth())
        rows.isEmpty() -> EmptyCard("暂无发布记录", "选择「新建发布」为本班开放回顾。")
        else -> LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(vertical = 8.dp)) {
            items(rows, key = { it.id }) { row ->
                PaperCard {
                    Text("${row.statusLabel} · 第 ${row.id} 版", style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.primary)
                    Text(row.exams.values.joinToString(" · "), style = MaterialTheme.typography.titleMedium)
                    PublicationNote("${row.period}（北京时间）")
                    PublicationNote("${publicationThemes[row.theme] ?: row.theme} · ${row.students} 名学生 · ${row.actor}")
                    if (row.currentIds.isNotEmpty() && row.currentIds.size < row.exams.size) {
                        PublicationNote("已有新版的场次  " + row.exams.filterKeys { it !in row.currentIds }.values.joinToString(" · "))
                    }
                    previewError?.takeIf { it.first == row.id }?.let { ErrorCard(it.second) }
                    FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                        TextButton(enabled = previewId == null, onClick = {
                            previewId = row.id
                            previewError = null
                            scope.launch {
                                try {
                                    val json = model.requestPublication("/api/publications/${row.id}/preview")
                                    onPreview(withContext(Dispatchers.Default) { parsePublishedRecap(json, user, classId) })
                                } catch (e: CancellationException) {
                                    throw e
                                } catch (e: Exception) {
                                    previewError = row.id to (e.message ?: "无法加载留档，请重试")
                                } finally {
                                    previewId = null
                                }
                            }
                        }) { Text(if (previewId == row.id) "加载中…" else "预览留档") }
                        TextButton(enabled = previewId == null, onClick = { onReuse(row) }) { Text("再次开放") }
                        if (row.canRevoke) {
                            TextButton(enabled = previewId == null, onClick = { onRevoke(row) }) { Text("撤回", color = MaterialTheme.colorScheme.error) }
                        }
                    }
                }
            }
        }
    }
}

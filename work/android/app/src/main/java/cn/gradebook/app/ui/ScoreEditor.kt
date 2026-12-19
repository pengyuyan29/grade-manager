package cn.gradebook.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cn.gradebook.app.GradeViewModel
import cn.gradebook.app.data.ScoreDraft
import cn.gradebook.app.data.scoreInputText

private enum class ScorePrompt { Save, Discard }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ScoreEditor(model: GradeViewModel, draft: ScoreDraft) {
    val dark = LocalAppearance.current.dark
    val state = model.state
    val exam = draft.exam
    val changed = draft.changedCount
    val invalid = draft.invalidSubject()
    var prompt by rememberSaveable(exam.id, draft.studentId) { mutableStateOf<ScorePrompt?>(null) }

    // 系统返回、下滑和点击遮罩均可能请求收起面板。
    fun canClose(): Boolean {
        if (model.state.loading) return false
        if ((model.state.scoreDraft?.changedCount ?: 0) == 0) return true
        prompt = ScorePrompt.Discard
        return false
    }
    val close = { if (canClose()) model.discardScoreDraft() }
    ModalBottomSheet(
        onDismissRequest = close,
        sheetState = rememberModalBottomSheetState(
            skipPartiallyExpanded = true,
            confirmValueChange = { it != SheetValue.Hidden || canClose() },
        ),
        modifier = Modifier.statusBarsPadding().displayCutoutPadding().padding(top = 20.dp),
        sheetMaxWidth = 560.dp,
        containerColor = if (dark) Color(0xFF1C1D22) else Color(0xFFF5F5F7),
        shape = DesignShape.Panel,
        contentWindowInsets = { WindowInsets(0, 0, 0, 0) },
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxWidth().navigationBarsPadding().imePadding().testTag("score-editor"),
            contentPadding = PaddingValues(start = 22.dp, end = 22.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Text("编辑 ${draft.studentName} 的成绩", style = MaterialTheme.typography.titleLarge)
                Text("${exam.name} · 空白表示未录入，0 为有效成绩", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            items(exam.subjects, key = { it.key }) { subject ->
                OutlinedTextField(
                    value = draft.values.getValue(subject.key),
                    onValueChange = { model.editScore(subject.key, it) },
                    modifier = Modifier.fillMaxWidth().testTag("score-${subject.key}"),
                    label = { Text(subject.name) },
                    suffix = { Text("/ ${subject.full.scoreInputText()}", style = TabularStyle) },
                    singleLine = true,
                    isError = invalid == subject,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    shape = DesignShape.Control,
                    colors = glassTextFieldColors(),
                    enabled = !state.loading,
                )
            }
            if (invalid != null) item {
                ErrorCard("${invalid.name}请输入 0–${invalid.full.scoreInputText()} 之间的成绩")
            } else if (state.error != null) item { ErrorCard(state.error) }
            item {
                GlassPrimaryButton(
                    text = if (state.loading) "保存中…" else "保存成绩",
                    onClick = { prompt = ScorePrompt.Save },
                    modifier = Modifier.fillMaxWidth(),
                    enabled = changed > 0 && invalid == null && !state.loading,
                    loading = state.loading,
                )
            }
            item {
                TextButton(onClick = close, modifier = Modifier.fillMaxWidth(), enabled = !state.loading) {
                    Text("返回明细", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
    if (prompt != null) {
        val discard = prompt == ScorePrompt.Discard
        val clear = !discard && draft.clearsRecord
        val title = when {
            discard -> "放弃未保存的修改？"
            clear -> "清空本场全部成绩？"
            else -> "保存这次修改？"
        }
        val description = when {
            discard -> "返回明细后，${draft.studentName}的 $changed 科修改将丢失。"
            clear -> "将删除${draft.studentName}在「${exam.name}」的整条成绩记录，系统会重新计算名次。"
            else -> "将更新${draft.studentName}在「${exam.name}」的 $changed 科成绩，系统会重新计算名次。"
        }
        AlertDialog(
            onDismissRequest = { prompt = null },
            containerColor = if (dark) Color(0xFF23252B) else Color.White,
            shape = DesignShape.Card,
            title = { Text(title) },
            text = { Text(description) },
            confirmButton = {
                TextButton(onClick = {
                    prompt = null
                    if (discard) model.discardScoreDraft() else model.saveScores()
                }) {
                    Text(
                        when {
                            discard -> "放弃修改"
                            clear -> "确认清空"
                            else -> "确认保存"
                        },
                        color = if (discard || clear) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            },
            dismissButton = { TextButton(onClick = { prompt = null }) { Text(if (discard) "继续编辑" else "继续检查") } },
        )
    }
}

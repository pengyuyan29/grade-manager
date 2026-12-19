package cn.gradebook.app.data

import org.json.JSONArray
import org.json.JSONObject
import java.math.BigDecimal

/** 编辑器使用可往返的原始数值，成绩卡片的显示精度仅用于阅读。 */
internal fun Double.scoreInputText(): String = BigDecimal.valueOf(this).stripTrailingZeros().toPlainString()

data class ScoreDraft(
    val exam: Exam,
    val studentId: Int,
    val studentName: String,
    private val original: Map<String, String>,
    val values: Map<String, String> = original,
) {
    constructor(exam: Exam, student: Student) : this(
        exam, student.id, student.name, exam.subjects.associate { subject ->
            subject.key to student.records[exam.id]?.subs?.get(subject.key)?.value?.scoreInputText().orEmpty()
        },
    )

    val changedCount get() = original.count { (key, old) ->
        val next = values.getValue(key).trim()
        if (old.isEmpty()) next.isNotEmpty() else old.toDouble() != next.toDoubleOrNull()
    }
    val clearsRecord get() = original.values.any { it.isNotBlank() } && values.values.all { it.isBlank() }

    fun edit(key: String, text: String): ScoreDraft {
        require(key in original)
        return copy(values = values + (key to text))
    }

    fun invalidSubject(): Subject? = exam.subjects.firstOrNull { subject ->
        val text = values.getValue(subject.key).trim()
        val score = text.toDoubleOrNull()
        text.isNotEmpty() && (score == null || !score.isFinite() || score !in 0.0..subject.full)
    }

    /** 服务端按整行替换成绩，未改动科目也必须随请求完整提交。 */
    fun requestBody(): JSONObject {
        require(invalidSubject() == null)
        val subs = JSONObject()
        for (subject in exam.subjects) {
            val text = values.getValue(subject.key).trim()
            subs.put(subject.key, if (text.isEmpty()) JSONObject.NULL else text.toDouble())
        }
        val row = JSONObject().put("student_id", studentId).put("subs", subs)
        return JSONObject().put("rows", JSONArray().put(row))
    }
}

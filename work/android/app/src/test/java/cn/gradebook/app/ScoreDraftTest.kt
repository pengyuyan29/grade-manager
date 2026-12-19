package cn.gradebook.app

import cn.gradebook.app.data.*
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class ScoreDraftTest {
    private val exam = Exam(
        17, "期末考试", "期末", "", "", listOf(
            Subject("sx", "数学", 150.0), Subject("wl", "物理", 100.0), Subject("hx", "化学", 100.0),
        ), 350.0,
    )
    private val student = Student(
        12, "李同学", "S12", 1,
        mapOf(exam.id to Record(
            mapOf("sx" to Score(87.25, 3, 8), "wl" to Score(0.0, 12, 58)),
            Score(null, null, null),
        )),
    )

    @Test fun editingOneSubjectKeepsEveryOtherScoreExact() {
        val original = ScoreDraft(exam, student)
        assertEquals("87.25", original.values["sx"])
        assertEquals("0", original.values["wl"])
        assertEquals("", original.values["hx"])
        val edit = original.edit("hx", " 89.125 ")
        assertEquals(0, original.changedCount)
        assertEquals(1, edit.changedCount)
        val row = JSONObject(edit.requestBody().toString()).getJSONArray("rows").getJSONObject(0)
        assertEquals(student.id, row.getInt("student_id"))
        val subs = row.getJSONObject("subs")
        assertEquals(87.25, subs.getDouble("sx"), 0.0)
        assertEquals(0.0, subs.getDouble("wl"), 0.0)
        assertEquals(89.125, subs.getDouble("hx"), 0.0)
    }

    @Test fun onlyRemovingTheLastScoreClearsTheRecord() {
        val partial = ScoreDraft(exam, student).edit("sx", " ")
        assertFalse(partial.clearsRecord)
        val cleared = partial.edit("wl", "")
        assertTrue(cleared.clearsRecord)
        val subs = cleared.requestBody().getJSONArray("rows").getJSONObject(0).getJSONObject("subs")
        assertTrue(exam.subjects.all { subs.has(it.key) && subs.isNull(it.key) })
        assertFalse(ScoreDraft(exam, student.copy(records = emptyMap())).clearsRecord)
    }

    @Test fun equivalentEditsLeaveNoChangesToSave() {
        val draft = ScoreDraft(exam, student).edit("sx", "87.250").edit("wl", "0.00").edit("hx", " ")
        assertEquals(0, draft.changedCount)
        assertEquals(0, draft.edit("sx", "100").edit("sx", "87.25").changedCount)
    }

    @Test fun invalidOrOutOfRangeScoresCannotBecomePayloads() {
        val draft = ScoreDraft(exam, student)
        listOf("NaN", "Infinity", "100.01", "-0.1", "abc").forEach { input ->
            val edit = draft.edit("wl", input)
            assertEquals("物理", edit.invalidSubject()?.name)
            assertThrows(IllegalArgumentException::class.java) { edit.requestBody() }
        }
        assertNull(draft.edit("wl", "100").invalidSubject())
        assertThrows(IllegalArgumentException::class.java) { draft.edit("unknown", "20") }
    }
}

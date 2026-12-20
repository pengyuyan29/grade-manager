package cn.gradebook.app

import cn.gradebook.app.data.PublicationDraft
import cn.gradebook.app.data.parsePublicationRecords
import cn.gradebook.app.data.publicationDay
import cn.gradebook.app.data.publicationTime
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.time.Instant

class RecapPublishingTest {
    private val now = Instant.parse("2026-08-31T16:30:00Z").toEpochMilli()
    private val draft = PublicationDraft(7, listOf(10, 11, 10), "cosmos", null, now + publicationDay)

    @Test fun immediateStartUsesServerClockAndUniqueExams() {
        val payload = draft.body(now)
        assertEquals(7, payload.getInt("class_id"))
        assertEquals("[10,11]", payload.getJSONArray("exam_ids").toString())
        assertEquals("cosmos", payload.getString("theme"))
        assertFalse(payload.has("starts_at"))
        assertEquals("2026-09-01T16:30:00Z", payload.getString("ends_at"))
    }

    @Test fun scheduledTimeUsesBeijingClockAndUtcPayload() {
        val start = now + 60_000
        val payload = draft.copy(start = start).body(now)
        assertEquals("2026-09-01 00:31", publicationTime(start))
        assertEquals("2026-08-31T16:31:00Z", payload.getString("starts_at"))
    }

    @Test fun rejectsInvalidSelectionAndExpiredSchedules() {
        val invalid = listOf(
            draft.copy(classId = 0), draft.copy(examIds = emptyList()), draft.copy(theme = "unknown"),
            draft.copy(start = now), draft.copy(end = now), draft.copy(start = draft.end),
            draft.copy(end = now + 366 * publicationDay + 1),
        )
        invalid.forEach { input ->
            assertThrows(IllegalArgumentException::class.java) { input.body(now) }
        }
        assertNull(draft.copy(end = now + 366 * publicationDay).error(now))
    }

    @Test fun historyIsClassScopedAndRevokeRetainsOnlyCurrentExams() {
        val record = JSONObject("""{
            "id":9,"class_id":7,"status":"open","theme":"rotate","students":25,"actor":"张老师",
            "exams":[{"id":10,"name":"期中"},{"id":11,"name":"期末"}],"current_exam_ids":[11],
            "starts_at":"2026-08-31T16:30:00.000Z","ends_at":"2026-09-01T16:30:00.000Z"
        }""")
        val response = JSONObject("""{"publications":[{"class_id":8},$record]}""")
        val row = parsePublicationRecords(response, 7).single()
        assertEquals(setOf(11), row.currentIds)
        assertEquals("期中", row.exams[10])
        assertEquals("2026-09-01 00:30 至 2026-09-02 00:30", row.period)
        assertTrue(row.canRevoke)
        assertTrue(row.copy(status = "scheduled").canRevoke)
        assertFalse(row.copy(currentIds = emptySet()).canRevoke)
        listOf("archived", "revoked", "superseded").forEach {
            assertFalse(row.copy(status = it).canRevoke)
        }
    }
}

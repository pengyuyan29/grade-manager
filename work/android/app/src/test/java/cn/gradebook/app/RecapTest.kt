package cn.gradebook.app

import cn.gradebook.app.data.*
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.time.Instant

class RecapTest {
    private val math = Subject("sx", "数学", 100.0)
    private val english = Subject("yy", "英语", 100.0)
    private val first = Exam(1, "开学测试", "开学", "2025-09-01", "高一上", listOf(math, english), 200.0)
    private val last = first.copy(id = 2, name = "期末考试", short = "期末", date = "2026-06-30", term = "高一下")
    private val teacher = User(8, "老师", "teacher", "teacher")

    private fun record(a: Double, b: Double?, place: Int) = Record(
        mapOf("sx" to Score(a, place, place), "yy" to Score(b, place, place)),
        Score(a + (b ?: 0.0), place, place),
    )

    private fun data(exams: List<Exam>, scores: Map<Int, Record> = emptyMap()) = Dataset(
        teacher, emptyList(), exams, listOf(Student(7, "小林", "007", 3, scores)),
    )

    private fun snapshot() = JSONObject("""
        {"dataset":{
           "me":{"id":10,"role":"student","student":{"id":7}},
           "access":{"scope":"recap","restricted":true,"message":"仅展示当前开放的考试。"},
           "exams":[{"id":5,"order_index":3,"name":"期中","term":"初一上","date":"2025-10-01",
             "subjects":{"sx":{"name":"数学","full":100}}}],
           "students":[{"id":7,"name":"小林","class_id":3,"exams":{
             "5":{"subs":{"sx":{"s":0}},"total":{"s":0}},
             "6":{"subs":{"sx":{"s":98}},"total":{"s":98}}}}],
           "classStats":{"6":{"subs":{"sx":{"avg":91,"n":20}}}},
           "publication_by_exam":{"5":{"id":20,"theme":"rotate","ends_at":"2099-01-01T00:00:00Z"}},
           "access_expires_at":"2099-01-01T00:00:00Z"
        },"archive":{"student_id":7,"items":[
           {"id":"a","name":"本场","unlocked":true,"hist":[{"start_exam_id":5,"end_exam_id":"5"}]},
           {"id":"b","name":"另一场","unlocked":true,"firstAt":"2025-10-01","hist":[{"start_exam_id":6}]},
           {"id":"c","name":"连续","unlocked":true,"hist":[{"start_exam_id":2,"end_exam_id":5}]},
           {"id":"d","name":"未达成","unlocked":false,"hist":[{"start_exam_id":5}]}
        ]}}
    """.trimIndent())

    @Test fun studentUsesOnlyPublishedScoresAndAchievementHistory() {
        val parsed = parseRecapData(snapshot())
        assertEquals(setOf(5), parsed.dataset.students.single().records.keys)
        assertTrue(parsed.dataset.averages.isEmpty())
        assertEquals(Instant.parse("2099-01-01T00:00:00Z").toEpochMilli(), parsed.expiresAt)
        val foreign = parseAchievementArchive(JSONObject("""{"student_id":7,"items":[{"id":"foreign","unlocked":true,"hist":[{"start_exam_id":5}]}]}"""))
        val library = parsed.library(7, foreign)
        val exam = library.exams.single()
        assertEquals("journal", exam.theme)
        assertEquals("0 分", exam.pages.single { it.kind == "score" }.value)
        assertFalse(exam.pages.any { it.kind == "trend" })
        assertEquals(setOf("a", "c"), exam.pages.flatMap { it.achievements }.map { it.id }.toSet())
        assertEquals(listOf("a"), library.years.single().pages.flatMap { it.achievements }.map { it.id })
        assertTrue(parsed.library(10).exams.isEmpty())
        val changed = snapshot()
        changed.getJSONObject("dataset").getJSONObject("publication_by_exam").getJSONObject("5").put("id", 21).put("theme", "cosmos")
        val second = parseRecapData(changed).library(7).exams.single()
        assertNotEquals(exam.key, second.key)
        assertEquals("cosmos", second.theme)
    }

    @Test fun studentCannotUseHistoryOrExpiredPublications() {
        val history = snapshot()
        history.getJSONObject("dataset").remove("access")
        assertThrows(IllegalArgumentException::class.java) { parseRecapData(history) }
        assertThrows(IllegalArgumentException::class.java) { teacherRecapData(parseRecapData(snapshot()).dataset) }
        for (end in listOf("2000-01-01T00:00:00Z", "invalid")) {
            val json = snapshot()
            json.getJSONObject("dataset").getJSONObject("publication_by_exam").getJSONObject("5").put("ends_at", end)
            val closed = parseRecapData(json)
            assertTrue(closed.library(7).exams.isEmpty())
            assertTrue(closed.dataset.students.single().records.isEmpty())
            assertNull(closed.expiresAt)
        }
        val expired = snapshot()
        expired.getJSONObject("dataset").put("access_expires_at", "2000-01-01T00:00:00Z")
        assertTrue(parseRecapData(expired).library(7).years.isEmpty())
    }

    @Test fun schoolYearsMergeTermsAndRespectDatesGradesAndMissingLabels() {
        val exams = listOf(first, last, last.copy(id = 3, term = "2025—2026学年下学期", date = ""),
            last.copy(id = 4, term = "", date = "2026-08-31"), last.copy(id = 5, term = "", date = "2026-09-01"),
            last.copy(id = 6, term = "", date = "2026-02-31"))
        val library = teacherRecapData(data(exams)).library(7)
        assertEquals(listOf(listOf(5), listOf(1, 2, 3, 4)), library.years.map { it.examIds })
        assertEquals(6, library.exams.size)
        assertTrue(library.message.contains("1 场"))
        val terms = listOf("初一上", "七年级下学期", "8年级上", "初二下", "高二上", "高 2 年级（下）", "三年级上")
        val groups = data(terms.mapIndexed { i, term -> first.copy(id = i, term = term, date = "") }).recapYears()
        assertEquals(listOf("三年级学年", "高二学年", "初二学年", "初一学年"), groups.map { it.label })
        assertEquals(listOf(1, 2, 2, 2), groups.map { it.exams.size })
    }

    @Test fun changeRequiresComparableTotalsButKeepsCommonSubjects() {
        val changed = last.copy(subjects = listOf(math), full = 100.0)
        val scores = mapOf(1 to record(70.0, 90.0, 4), 2 to record(80.0, null, 2))
        val library = teacherRecapData(data(listOf(first, changed), scores)).library(7)
        val pages = library.exams.first().pages
        assertEquals("提高 10 个百分点", pages.single { it.kind == "trend" }.value)
        assertFalse(pages.single { it.kind == "rank" }.rows.any { it.second.contains("前进") })
        val year = library.years.single()
        assertFalse(year.pages.any { it.kind == "trend" })
        assertEquals(last.name, year.pages.single { it.label == "年度代表考试" }.headline)
    }

    @Test fun annualProgressUsesRatesAndExcludesOtherYears() {
        val prior = first.copy(id = 3, term = "2024-2025学年", date = "2025-01-01")
        val changed = last.copy(subjects = listOf(math.copy(full = 150.0), english), full = 250.0)
        val scores = mapOf(3 to record(100.0, 100.0, 1), 1 to record(80.0, 80.0, 4), 2 to record(100.0, 80.0, 2))
        val library = teacherRecapData(data(listOf(prior, first, changed), scores)).library(7)
        val year = library.years.first()
        assertEquals("下降 8 个百分点", year.pages.single { it.kind == "trend" }.value)
        assertEquals(first.name, year.pages.single { it.label == "年度代表考试" }.headline)
        assertTrue(year.pages.single { it.kind == "trend" }.rows.any { it.second.contains("前进 2 名") })
        assertFalse(library.years.last().pages.any { it.kind == "trend" })
    }

    @Test fun incompleteAndAbsentResultsDoNotProduceTotalsOrRanks() {
        val library = teacherRecapData(data(listOf(first, last), mapOf(1 to record(0.0, null, 5)))).library(7)
        assertEquals(listOf("cover", "end"), library.exams.first().pages.map { it.kind })
        val partial = library.exams.last().pages
        assertFalse(partial.any { it.kind == "rank" })
        assertEquals("0%", partial.single { it.kind == "subject" }.value)
        assertFalse(library.years.single().pages.any { it.label == "年度代表考试" })
    }

    @Test fun teacherPreviewMatchesStudentAndUsesOnlyEarlierDates() {
        val sameDay = last.copy(id = 3, name = "同日")
        val later = last.copy(id = 4, name = "下一场", date = "2026-07-01")
        val scores = mapOf(1 to record(70.0, 70.0, 4), 2 to record(80.0, 80.0, 2),
            3 to record(50.0, 50.0, 1), 4 to record(90.0, 90.0, 1))
        val preview = teacherRecapData(data(listOf(first, sameDay, later, last), scores))
        val archive = parseAchievementArchive(snapshot())!!
        val pages = preview.library(7, archive).exams.first().pages
        assertTrue(pages.single { it.kind == "score" }.description.contains("提高 10 个百分点"))
        assertEquals("c", pages.flatMap { it.achievements }.single().id)
        assertFalse(preview.library(7, archive.copy(studentId = 8)).exams.first().pages.any { it.kind == "achievement" })
    }

    private fun publication() = snapshot().apply {
        val dataset = getJSONObject("dataset")
        dataset.remove("me")
        dataset.remove("access")
        dataset.put("classes", org.json.JSONArray("""[{"id":3}]"""))
        put("publication", JSONObject("""{"id":45,"class_id":3,"actor":"老师","theme":"cosmos","ends_at":"2000-01-01T00:00:00Z"}"""))
        put("archives", org.json.JSONArray().put(remove("archive")))
    }

    @Test fun teacherArchiveKeepsExpiredEditionAndNeverUsesLiveAchievements() {
        val json = publication()
        val archived = parsePublishedRecap(json, teacher, 3)
        assertEquals(teacher, archived.dataset.user)
        assertFalse(json.getJSONObject("dataset").has("me"))
        assertNull(archived.expiresAt)
        assertTrue(archived.message.contains("#45"))
        val exam = archived.library(7).exams.single()
        assertNull(exam.expiresAt)
        assertEquals("cosmos", exam.theme)
        assertEquals(setOf("a", "c"), exam.pages.flatMap { it.achievements }.map { it.id }.toSet())
        val live = teacherRecapData(archived.dataset).library(7).exams.single()
        assertNotEquals(live.key, exam.key)
        json.getJSONObject("publication").put("id", 46).put("theme", "rotate")
        json.remove("archives")
        val next = parsePublishedRecap(json, teacher, 3).library(7, parseAchievementArchive(snapshot())).exams.single()
        assertNotEquals(exam.key, next.key)
        assertEquals("journal", next.theme)
        assertFalse(next.pages.any { it.kind == "achievement" })
    }

    @Test fun teacherArchiveChecksRoleAndClassAtEveryLevel() {
        val json = publication()
        assertThrows(IllegalArgumentException::class.java) { parsePublishedRecap(json, teacher.copy(role = "student"), 3) }
        assertThrows(IllegalArgumentException::class.java) { parsePublishedRecap(json, teacher, 9) }
        json.getJSONObject("dataset").getJSONArray("classes").getJSONObject(0).put("id", 9)
        assertThrows(IllegalArgumentException::class.java) { parsePublishedRecap(json, teacher, 3) }
        json.getJSONObject("publication").put("class_id", 9)
        assertThrows(IllegalArgumentException::class.java) { parsePublishedRecap(json, teacher, 9) }
    }
}

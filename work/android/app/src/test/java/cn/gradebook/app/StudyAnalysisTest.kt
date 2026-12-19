package cn.gradebook.app

import cn.gradebook.app.data.*
import org.junit.Assert.*
import org.junit.Test

class StudyAnalysisTest {
    private val math = Subject("sx", "数学", 100.0)
    private val english = Subject("yy", "英语", 100.0)
    private val first = Exam(1, "期中", "期中", "2026-10-01", "高一上", listOf(math, english), 200.0)
    private val last = first.copy(id = 2, name = "期末", short = "期末", date = "2026-12-21")

    private fun record(a: Double?, b: Double?, cr: Int = 3, gr: Int = 40) = Record(
        mapOf("sx" to Score(a, cr, gr), "yy" to Score(b, cr, gr)),
        Score((a ?: 0.0) + (b ?: 0.0), cr, gr),
    )

    private val student = Student(7, "甲", "007", 9, mapOf(1 to record(70.0, 80.0), 2 to record(90.0, 70.0, 1, 45)))
    private val data = Dataset(User(100, "甲", "甲", "student"), emptyList(), listOf(first, last), listOf(student))

    @Test fun scopesRespectTermAndSchoolYearAndPreserveOrder() {
        val exams = listOf(
            first.copy(term = "高一上"),
            last.copy(term = "高 1 年级（下学期）"),
            first.copy(id = 3, term = ""),
            last.copy(id = 4, term = "高二上"),
            first.copy(id = 5, term = " 高二下 "),
        )
        val scopes = data.copy(exams = exams).studyScopes()
        fun ids(key: String) = scopes.single { it.key == key }.exams.map { it.id }
        assertEquals(listOf(1, 2, 3, 4, 5), ids("all"))
        assertEquals(listOf(4, 5), ids("curyear"))
        assertEquals(listOf(5), ids("curterm"))
        assertEquals(listOf(1, 2), ids("year:高一学年"))
        assertEquals(listOf(3), ids("term:"))
        assertEquals(listOf(2), ids("exam:2"))
        assertTrue(data.copy(exams = emptyList()).studyScopes().isEmpty())
    }

    @Test fun totalRanksAndDeltaUseTheSelectedStudent() {
        val point = data.studyHighlights(last, null).summary
        assertEquals(160.0, point.score!!, .001)
        assertEquals(10.0, point.scoreChange!!, .001)
        assertEquals(5.0, point.rateChange!!, .001)
        assertEquals(1, point.classRank)
        assertEquals(2, point.classRankChange)
        assertEquals(45, point.gradeRank)
        assertEquals(-5, point.gradeRankChange)
        assertNull(point.classAverage)
        assertEquals("sx", data.studyHighlights(last, null).improved?.subject?.key)
        assertNull(data.studyHighlights(first, null).improved)
    }

    @Test fun missingAndIncompleteScoresKeepZeroAndBreakPersonalTrends() {
        val third = last.copy(id = 3, date = "2026-12-26")
        val partial = student.copy(records = mapOf(1 to record(0.0, 0.0), 2 to record(0.0, null), 3 to record(50.0, 50.0)))
        val dataset = data.copy(exams = listOf(first, last, third), students = listOf(partial))
        val totals = dataset.studySeries(dataset.exams, null, "total")
        assertEquals(listOf(0.0, null, 50.0), totals.map { it.rate })
        assertNull(totals[1].gradeRank)
        assertNull(totals[2].rateChange)
        assertNull(totals[2].classRankChange)
        val heatmap = dataset.studyHeatmap(dataset.exams, null)
        assertEquals(0.0, heatmap.first().points[1].rate!!, .001)
        assertNull(heatmap.last().points[1].rate)
        assertEquals(100.0, heatmap.last().points[1].full!!, .001)
    }

    @Test fun differentMaximumUsesPercentagePointsInsteadOfRawScoreGain() {
        val changed = last.copy(subjects = listOf(math.copy(full = 150.0), english), full = 250.0)
        val summary = data.studyHighlights(changed, null).summary
        assertTrue(summary.comparable)
        assertEquals(-11.0, summary.rateChange!!, .001)
        assertNull(summary.scoreChange)
        val subject = data.studySeries(listOf(first, changed), null, "sx").last()
        assertEquals(-10.0, subject.rateChange!!, .001)
        assertNull(subject.scoreChange)
    }

    @Test fun changedCompositionSeparatesTotalsAndKeepsCommonSubjects() {
        val changed = last.copy(subjects = listOf(math), full = 100.0)
        val dataset = data.copy(students = listOf(student.copy(records = student.records + (2 to record(90.0, null)))))
        val summary = dataset.studyHighlights(changed, null).summary
        assertEquals(90.0, summary.score!!, .001)
        assertFalse(summary.comparable)
        assertNull(summary.classRankChange)
        assertNull(summary.rateChange)
        val rows = dataset.studyHeatmap(listOf(first, changed), null)
        assertEquals(20.0, rows.first().current.rateChange!!, .001)
        assertNull(rows.last().current.full)
        assertNull(rows.last().current.score)
    }

    @Test fun singleExamSkipsSameDayFutureAndUndatedBaselines() {
        val exams = listOf(last, first.copy(id = 3, date = last.date), first.copy(id = 4, date = "2027-01-01"),
            first.copy(id = 5, date = ""), first)
        val person = student.copy(records = exams.associate { it.id to record(50.0, 50.0) })
        val dataset = data.copy(exams = exams, students = listOf(person))
        assertEquals(first, dataset.studyHighlights(last, null).summary.previousExam)
        assertNull(dataset.studyHighlights(first, null).summary.previousExam)
    }

    @Test fun teacherClassModeAndPersonModeUseDifferentSeries() {
        val other = Student(8, "乙", "008", 9, mapOf(1 to record(90.0, null), 2 to record(50.0, 50.0)))
        val dataset = data.copy(user = data.user.copy(role = "teacher"), students = listOf(student, other))
        val mean = dataset.studySeries(dataset.exams, null, "total")
        assertEquals(listOf(150.0, 130.0), mean.map { it.score })
        assertTrue(mean.all { it.classRank == null && it.gradeRank == null && it.classAverage == null })
        val selected = dataset.studySeries(dataset.exams, other.id, "total")
        assertNull(selected.first().score)
        assertNull(selected.first().classAverage)
        assertEquals(50.0, selected.last().rate!!, .001)
        assertEquals(65.0, selected.last().classRate!!, .001)
        assertNull(dataset.studyHighlights(last, 99).summary.score)
    }

    @Test fun anonymizedReferenceRequiresTwoScoresAndConsistentBasis() {
        val averages = mapOf("sx" to SubjectAverage(95.0, 10), "yy" to SubjectAverage(50.0, 10))
        val dataset = data.copy(
            averages = mapOf(2 to averages),
            groupStats = mapOf(
                1 to mapOf("total" to GroupStats(1, 150.0, null, null)),
                2 to mapOf("total" to GroupStats(10, 145.0, null, null)),
            ),
        )
        val report = dataset.studyHighlights(last, null)
        assertTrue(report.byClassGap)
        assertEquals("yy", report.strongest?.subject?.key)
        assertEquals("sx", report.focus?.subject?.key)
        assertEquals(72.5, report.summary.classRate!!, .001)
        assertNull(dataset.studyHighlights(first, null).summary.classRate)
        val sparse = dataset.copy(averages = mapOf(2 to (averages + ("yy" to SubjectAverage(70.0, 1)))))
        val fallback = sparse.studyHighlights(last, null)
        assertFalse(fallback.byClassGap)
        assertEquals("sx", fallback.strongest?.subject?.key)
        assertEquals("yy", fallback.focus?.subject?.key)
    }

    @Test fun tiedRatesDoNotSuggestFalseStrengthsOrWeaknesses() {
        val dataset = data.copy(students = listOf(student.copy(records = mapOf(2 to record(70.0, 70.0)))))
        val report = dataset.studyHighlights(last, null)
        assertNull(report.strongest)
        assertNull(report.focus)
        assertNull(report.improved)
    }

    @Test fun scienceGroupUsesServerRanksAndOnlyIncludesItsOwnSubjects() {
        val subjects = (SCIENCE_SUBJECT_KEYS + "ls").map { Subject(it, it, 100.0) }
        val exam = last.copy(subjects = subjects, full = 700.0)
        val rec = Record(
            subjects.associate { it.key to Score(50.0, 1, 3) },
            Score(350.0, 2, 4),
            mapOf("science" to ScoreGroup("science", 300.0, 600.0, true, true, 5, 17)),
        )
        val dataset = data.copy(students = listOf(student.copy(records = mapOf(2 to rec))))
        val science = dataset.studySeries(listOf(first, exam), null, "science")
        assertNull(science.first().full)
        assertEquals(50.0, science.last().rate!!, .001)
        assertEquals(17, science.last().gradeRank)
        assertEquals(SCIENCE_SUBJECT_KEYS, dataset.studyHeatmap(listOf(exam), null, "science").map { it.subject.key })
    }
}

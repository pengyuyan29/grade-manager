package cn.gradebook.app

import cn.gradebook.app.data.*
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class GradeDataTest {
    private val exam = Exam(1, "考试", "考试", "2026-11-01", "高一上", listOf(Subject("a", "语文", 100.0), Subject("b", "数学", 100.0)), 200.0)
    private fun record(a: Double?, b: Double?, total: Double?) = Record(mapOf("a" to Score(a, null, null), "b" to Score(b, null, null)), Score(total, 1, 1))
    @Test fun zeroIsValidAndMissingIsNotZero() {
        assertEquals(0.0, record(0.0, 0.0, 0.0).rate(exam)!!, .001)
        assertNull(record(null, 0.0, 0.0).rate(exam))
    }
    @Test fun incompleteTotalNeverEntersClassAverage() {
        val ds = Dataset(User(1,"教师","teacher","teacher"), emptyList(), listOf(exam), listOf(
            Student(1,"甲","01",1,mapOf(1 to record(80.0, 100.0, 180.0))),
            Student(2,"乙","02",1,mapOf(1 to record(100.0, null, 100.0)))))
        assertEquals(90.0, ds.rate(exam)!!, .001)
        assertEquals(1, ds.completeRecords(exam).size)
        assertEquals(90.0, ds.subjectAverage(exam, exam.subjects[0])!!, .001)
    }
    @Test fun ratesUseEachExamMaximum() {
        assertEquals(80.0, record(80.0,80.0,160.0).rate(exam)!!, .001)
        val other = exam.copy(subjects = listOf(Subject("a","语文",150.0),Subject("b","数学",150.0)), full = 300.0)
        assertEquals(80.0, record(120.0,120.0,240.0).rate(other)!!, .001)
    }
    @Test fun outOfRangeAndInvalidFullAreExcluded() {
        assertNull(record(101.0, 80.0, 181.0).rate(exam))
        assertNull(record(80.0,80.0,160.0).rate(exam.copy(full = 0.0)))
    }
    @Test fun parserPreservesZeroNullAndServerRanks() {
        val obj = JSONObject("""{"me":{"id":7,"name":"甲","role":"student"},"classes":[],"exams":[{"id":1,"name":"测验","subjects":{"a":{"name":"语文","full":100},"b":{"name":"数学","full":100}},"total_full":200}],"students":[{"id":7,"name":"甲","exams":{"1":{"subs":{"a":{"s":0,"cr":2},"b":{"s":null}},"total":{"s":0,"cr":2}}}}],"classStats":{"1":{"subs":{"a":{"avg":40,"n":2}}}}}""")
        val ds = parseDataset(obj); val rec = ds.students.single().records[1]!!
        assertEquals(0.0, rec.subs["a"]!!.value!!, .001)
        assertNull(rec.subs["b"]!!.value)
        assertEquals(2, rec.total.classRank)
        assertNull(rec.rate(ds.exams.single()))
        assertEquals(40.0, ds.averages[1]!!["a"]!!.average!!, .001)
    }
    @Test fun productionServerRequiresHttpsAndNoCredentials() {
        assertEquals("https://grades.example.com", normalizeServer(" https://grades.example.com/ ", false))
        for (url in listOf("http://grades.example.com", "https://user:pass@example.org", "https://example.org/path", "https://example.org?token=x", "file:///etc/passwd", "http://10.0.2.2:34831")) {
            assertThrows(IllegalArgumentException::class.java) { normalizeServer(url, false) }
        }
    }
    @Test fun debugOnlyAllowsExplicitLocalHttp() {
        assertEquals("http://10.0.2.2:34831", normalizeServer("http://10.0.2.2:34831/", true))
        assertEquals("http://192.168.1.25:3000", normalizeServer("http://192.168.1.25:3000/", true))
        assertEquals("https://grades.example.com", normalizeServer("https://grades.example.com/", false))
        assertThrows(IllegalArgumentException::class.java) { normalizeServer("http://example.org", true) }
        assertThrows(IllegalArgumentException::class.java) { normalizeServer("", true) }
    }
    @Test fun emptyDatasetHasNoInventedAverage() {
        val ds = Dataset(User(1,"","","student"), emptyList(), listOf(exam), emptyList())
        assertNull(ds.rate(exam)); assertEquals("—", displayNumber(ds.rate(exam)))
    }
    @Test fun parserPreservesArtsAndScienceScoreGroups() {
        val obj = JSONObject(
            """{"me":{"id":1,"name":"林","role":"student"},"classes":[],"exams":[{"id":1,"name":"期中","subjects":{"yw":{"name":"语文","full":150},"sx":{"name":"数学","full":150},"yy":{"name":"英语","full":150},"wl":{"name":"物理","full":100},"hx":{"name":"化学","full":100},"sw":{"name":"生物","full":100},"zz":{"name":"政治","full":100},"ls":{"name":"历史","full":100},"dl":{"name":"地理","full":100}},"total_full":1050}],"students":[{"id":1,"name":"林","exams":{"1":{"subs":{"yw":{"s":120},"sx":{"s":120},"yy":{"s":120},"wl":{"s":80},"hx":{"s":80},"sw":{"s":80},"zz":{"s":70},"ls":{"s":70},"dl":{"s":70}},"total":{"s":810,"cr":2},"score_groups":{"arts":{"s":570,"full":750,"available":true,"complete":true,"cr":3,"gr":8},"science":{"s":600,"full":750,"available":true,"complete":true,"cr":1,"gr":4},"total":{"s":810,"full":1050,"available":true,"complete":true,"cr":2,"gr":5}}}}}],"classStats":{"1":{"score_groups":{"arts":{"n":20,"avg":520,"max":610,"min":410},"science":{"n":20,"avg":540,"max":640,"min":430}}}}}""",
        )
        val ds = parseDataset(obj)
        val e = ds.exams.single()
        val rec = ds.students.single().records[1]!!
        assertTrue(e.hasGroup("arts"))
        assertTrue(e.hasGroup("science"))
        assertEquals(570.0, rec.groupScore(e, "arts").value!!, .001)
        assertEquals(3, rec.groupScore(e, "arts").classRank)
        assertEquals(600.0, rec.groupScore(e, "science").value!!, .001)
        assertEquals(80.0, rec.groupRate(e, "science")!!, .001)
        assertEquals(520.0, ds.groupClassAverage(e, "arts")!!, .001)
    }
    @Test fun achievementDefaultsToHighestValueAndRespectsManualEquip() {
        val items = listOf(
            AchievementItem("perfect", "满分传奇", "academic", "mythic", "神话", "permanent", "单科满分", 100, true, "active", 0, 1, 1.0, 1.0, 100),
            AchievementItem("rank1", "班级第一", "academic", "legend", "传说", "timed", "总分第一", 60, true, "active", 1, 1, 1.0, 1.0, 100),
            AchievementItem("g1", "年级第一", "academic", "mythic", "神话", "timed", "年级第一", 100, false, "locked", 0, 0, 0.0, 1.0, 0),
        )
        val archive = AchievementArchive(1, "林同学", 160, AchievementLevel("silver", "白银", 100, "黄金", 250, 40), 2, 2, 3, items)
        val highest = archive.resolveEquipped(null)!!
        assertEquals("mythic", highest.rarity)
        assertEquals(100, highest.points)
        val manual = archive.resolveEquipped("rank1")!!
        assertEquals("rank1", manual.id)
        // 未解锁成就不能被强行佩戴，自动回退至最高价值已解锁成就
        val lockedFallback = archive.resolveEquipped("g1")!!
        assertEquals(highest.id, lockedFallback.id)
    }
    @Test fun updateVersionComparisonAndGithubFallbackWork() {
        val release = parseAppRelease(
            JSONObject(
                """{"appName":"成绩册","versionName":"1.2.0","versionCode":120,"minSupportedCode":115,"forceUpdate":false,"releasedAt":"2026-12-20","fileName":"gradebook-1.2.0.apk","downloadUrl":"/downloads/gradebook-1.2.0.apk","fallbackDownloadUrl":"https://github.com/pengyuyan29/grade-manager/releases/download/v1.2.0/gradebook-1.2.0.apk","pageUrl":"/app.html","sha256":"abcd","sizeBytes":18874368,"changelog":["新增功能"],"available":true}""",
            ),
        )
        assertTrue(release.isNewerThan(110, "1.1.0"))
        assertFalse(release.isNewerThan(120, "1.2.0"))
        assertTrue(release.isNewerThan(120, "1.1.9"))
        assertTrue(release.requiresForceUpdate(110))
        assertFalse(release.requiresForceUpdate(115))
        assertEquals("https://grades.example.com/downloads/gradebook-1.2.0.apk", release.resolvedDownloadUrl("https://grades.example.com/"))
        assertEquals("https://github.com/pengyuyan29/grade-manager/releases/download/v1.2.0/gradebook-1.2.0.apk", release.resolvedFallbackDownloadUrl())
        assertEquals("https://grades.example.com/app.html", release.resolvedPageUrl("https://grades.example.com"))

        val gh = parseGithubRelease(
            JSONObject(
                """{"tag_name":"v1.3.0","published_at":"2026-12-25T10:00:00Z","html_url":"https://github.com/pengyuyan29/grade-manager/releases/tag/v1.3.0","body":"- 优化性能\nversionCode: 130\nSHA-256: 0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef","assets":[{"name":"gradebook-1.3.0.apk","browser_download_url":"https://github.com/pengyuyan29/grade-manager/releases/download/v1.3.0/gradebook-1.3.0.apk","size":18200000}]}""",
            ),
            "pengyuyan29/grade-manager",
        )!!
        assertEquals("1.3.0", gh.versionName)
        assertEquals(130, gh.versionCode)
        assertEquals("gradebook-1.3.0.apk", gh.fileName)
        assertEquals(listOf("优化性能"), gh.changelog)
    }
    @Test fun guideModeDistinguishesFreshInstallLegacyUpgradeAndSeen() {
        assertEquals(GuideMode.FRESH_INSTALL, determineGuideMode(lastSeenCode = 0, hasLegacyState = false, currentCode = 100))
        assertEquals(GuideMode.UPDATED, determineGuideMode(lastSeenCode = 0, hasLegacyState = true, currentCode = 100))
        assertEquals(GuideMode.UPDATED, determineGuideMode(lastSeenCode = 4, hasLegacyState = true, currentCode = 100))
        assertNull(determineGuideMode(lastSeenCode = 100, hasLegacyState = true, currentCode = 100))
        assertNull(determineGuideMode(lastSeenCode = 120, hasLegacyState = true, currentCode = 100))
    }
}

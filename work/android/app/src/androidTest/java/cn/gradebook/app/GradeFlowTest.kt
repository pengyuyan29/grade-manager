package cn.gradebook.app

import android.graphics.Bitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class GradeFlowTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()
    private fun model() = ViewModelProvider(compose.activity)[GradeViewModel::class.java]
    private fun screenshot(name: String) {
        compose.mainClock.advanceTimeBy(600)
        compose.waitForIdle()
        val folder = File(InstrumentationRegistry.getInstrumentation().targetContext.getExternalFilesDir(null), "screenshots").apply { mkdirs() }
        File(folder, "$name.png").outputStream().use { compose.onRoot().captureToImage().asAndroidBitmap().compress(Bitmap.CompressFormat.PNG,100,it) }
    }
    private fun login(username: String, password: String) {
        compose.runOnIdle { model().changeServer("http://10.0.2.2:34831"); model().updateTheme("light"); model().updateTransparency(false); model().updateMotion(false); model().dismissGuide() }
        compose.waitUntil(30_000) { model().state.captchaReady && !model().state.loading }
        compose.onNodeWithTag("login-form").assert(SemanticsMatcher.keyNotDefined(androidx.compose.ui.semantics.SemanticsProperties.VerticalScrollAxisRange))
        listOf("login-username", "login-password", "login-submit", "server-settings").forEach {
            compose.onNodeWithTag(it).assertIsDisplayed()
        }
        compose.onNodeWithTag("login-username").performTextInput(username)
        compose.onNodeWithTag("login-password").performTextInput(password)
        compose.onNodeWithTag("login-password").performImeAction()
        compose.waitUntil(30_000) { model().state.user != null && !model().state.loading }
        assertNull(model().state.error)
    }
    @Test fun realStudentLoginIsIsolatedAndRestoresAfterRecreation() {
        login("student", "student123")
        compose.onNodeWithTag("home-screen").assertIsDisplayed()
        compose.runOnIdle {
            assertEquals(1, model().state.data!!.students.size)
            assertEquals("林同学", model().state.data!!.students.single().name)
        }
        screenshot("07-server-student")
        compose.activityRule.scenario.recreate()
        compose.waitUntil(30_000) { model().state.data != null && !model().state.loading }
        compose.onNodeWithTag("home-screen").assertIsDisplayed()
        compose.runOnIdle { model().logout() }
        compose.waitUntil(30_000) { model().state.captchaReady }
        compose.onNodeWithTag("login-username").assertIsDisplayed()
        compose.runOnIdle { assertNull(model().state.data) }
    }
    @Test fun firstLoginRequiresPasswordChange() {
        login("first", "initial123")
        compose.onNodeWithText("修改密码").assertIsDisplayed()
        compose.onNodeWithText("原密码").performTextInput("initial123")
        compose.onNodeWithText("新密码（至少 6 位）").performTextInput("updated123")
        compose.onNodeWithText("再次输入新密码").performTextInput("updated123")
        compose.onNodeWithText("保存并继续").performScrollTo().performClick()
        compose.waitUntil(30_000) { model().state.data != null && !model().state.loading }
        compose.onNodeWithTag("home-screen").assertIsDisplayed()
        compose.runOnIdle { assertFalse(model().state.user!!.mustChangePassword) }
    }
    private fun waitForTag(tag: String) {
        compose.waitUntil(15_000) { compose.onAllNodesWithTag(tag).fetchSemanticsNodes().isNotEmpty() }
    }
    @Test fun studentExamAndYearUseOnlyOpenSnapshots() {
        compose.activity.getSharedPreferences("recap_progress", android.content.Context.MODE_PRIVATE).edit().clear().apply()
        login("student", "student123")
        compose.onNodeWithTag("open-recap").performClick()
        waitForTag("recap-book-0")
        compose.onNodeWithTag("recap-manage").assertDoesNotExist()
        compose.runOnIdle {
            val state = model().state
            val data = state.data!!
            val recap = state.recapData!!
            assertEquals(3, data.exams.size)
            val expected = data.exams.take(2).map { it.id }
            assertEquals(expected, recap.dataset.exams.map { it.id })
            val library = recap.library(data.students.single().id)
            assertEquals(expected, library.years.single().examIds)
            assertEquals("cosmos", library.exams.first().theme)
        }
        compose.onNodeWithTag("recap-exams").assertIsSelected()
        screenshot("08-exam-library")
        compose.onNodeWithTag("recap-book-0").performClick()
        compose.onNodeWithTag("recap-reader").assertIsDisplayed()
        compose.onNodeWithTag("recap-next").performClick()
        screenshot("09-exam-reader")
        compose.onNodeWithTag("recap-back").performClick()
        compose.onNodeWithTag("recap-years").performClick()
        compose.onNodeWithTag("recap-years").assertIsSelected()
        compose.onNodeWithTag("recap-book-0").performClick()
        compose.onNodeWithTag("recap-reader").assertIsDisplayed()
        screenshot("10-year-reader")
        compose.activityRule.scenario.recreate()
        waitForTag("recap-reader")
        compose.onNodeWithTag("recap-close").performClick()
        compose.onNodeWithTag("home-screen").assertIsDisplayed()
        compose.runOnIdle { assertNull(model().state.recapData) }
    }
    @Test fun teacherPublishesAndRevokesLatestExamInFixture() {
        login("teacher", "teacher123")
        compose.onNodeWithTag("open-recap").performClick()
        compose.onNodeWithTag("recap-student").assertIsDisplayed()
        compose.onNodeWithTag("recap-manage").performClick()
        compose.onNodeWithTag("recap-publishing").assertIsDisplayed()
        screenshot("11-publishing")
        compose.onNodeWithTag("recap-publish").performClick()
        compose.onNodeWithText("保存快照并发布").performClick()
        compose.waitUntil(15_000) {
            compose.onAllNodesWithText("撤回").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onAllNodesWithText("预览留档")[0].performClick()
        waitForTag("recap-book-0")
        compose.onNodeWithText("发布留档").assertIsDisplayed()
        compose.onNodeWithTag("recap-manage").assertDoesNotExist()
        compose.onNodeWithTag("recap-book-1").assertDoesNotExist()
        compose.onNodeWithTag("recap-close").performClick()
        compose.waitUntil(15_000) {
            compose.onAllNodesWithText("撤回").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onAllNodesWithText("撤回")[0].performClick()
        compose.onNodeWithText("确认撤回").performClick()
        compose.waitUntil(15_000) {
            compose.onAllNodesWithText("已撤回 · 第", substring = true).fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithContentDescription("返回回顾书架").performClick()
        compose.onNodeWithTag("recap-screen").assertIsDisplayed()
        compose.onNodeWithTag("recap-close").performClick()
        compose.onNodeWithTag("home-screen").assertIsDisplayed()
    }
    @Test fun teacherSaveRecomputesAndZeroRemainsValid() {
        login("teacher", "teacher123")
        val model = model(); val data = model.state.data!!; val exam = data.exams.last(); val student = data.students.first()
        val values = exam.subjects.associate { it.key to if (it.key == "wl") "0" else "80" }
        compose.onNodeWithTag("nav-1").performClick()
        compose.runOnIdle {
            model.beginScoreEdit(exam, student)
            model.editScore("yw", "87.25")
        }
        compose.activityRule.scenario.recreate()
        compose.onNodeWithTag("score-editor").assertIsDisplayed()
        compose.onNodeWithTag("score-yw").assertTextContains("87.25")
        compose.runOnIdle {
            values.forEach { (key, value) -> model.editScore(key, value) }
            model.saveScores()
        }
        compose.waitUntil(30_000) { !model.state.loading }
        compose.runOnIdle {
            assertNull(model.state.scoreDraft)
            assertFalse(model.state.scoreRefreshRequired)
            assertNull(model.state.error)
            val record = model.state.data!!.students.first { it.id == student.id }.records[exam.id]!!
            assertEquals(0.0, record.subs["wl"]!!.value!!, .001)
            assertEquals(400.0, record.completeTotal(exam)!!, .001)
            assertNotNull(record.total.classRank)
        }
        compose.runOnIdle {
            model.beginScoreEdit(exam, model.state.data!!.students.first { it.id == student.id })
            model.editScore("wl", "101")
            model.saveScores()
        }
        compose.runOnIdle { assertTrue(model.state.error!!.contains("物理")) }
    }
}

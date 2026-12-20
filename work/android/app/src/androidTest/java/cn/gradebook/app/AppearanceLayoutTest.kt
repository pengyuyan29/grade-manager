package cn.gradebook.app

import android.graphics.Bitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import cn.gradebook.app.data.SessionStore
import java.io.File
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AppearanceLayoutTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()
    private fun model() = ViewModelProvider(compose.activity)[GradeViewModel::class.java]
    private val layout get() = InstrumentationRegistry.getArguments().getString("layout", "compact")!!
    private fun start(teacher: Boolean = false) {
        compose.runOnIdle {
            model().changeServer("http://10.0.2.2:34831")
            model().updateTheme("light")
            model().updateMotion(false)
            model().updateTransparency(false)
            model().dismissGuide()
        }
        compose.waitUntil(30_000) { model().state.captchaReady && !model().state.loading }
        compose.onNodeWithTag("login-username").performTextInput(if (teacher) "teacher" else "student")
        compose.onNodeWithTag("login-password").performTextInput(if (teacher) "teacher123" else "student123")
        compose.onNodeWithTag("login-password").performImeAction()
        compose.waitUntil(30_000) { model().state.data != null && !model().state.loading }
    }
    private fun shot(name: String) {
        compose.mainClock.advanceTimeBy(700)
        compose.waitForIdle()
        val folder = File(InstrumentationRegistry.getInstrumentation().targetContext.getExternalFilesDir(null), "screenshots").apply { mkdirs() }
        // captureToImage 会同步 Compose 绘制，避免软件渲染器截到上一帧。
        val target = when {
            compose.onAllNodesWithTag("theme-settings").fetchSemanticsNodes().isNotEmpty() -> compose.onNodeWithTag("theme-settings")
            compose.onAllNodesWithTag("student-detail").fetchSemanticsNodes().isNotEmpty() -> compose.onNodeWithTag("student-detail")
            else -> compose.onRoot()
        }
        val bitmap = target.captureToImage().asAndroidBitmap()
        File(folder, "$layout-$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        bitmap.recycle()
    }
    @Test fun navigationAndResponsivePages() {
        start()
        compose.onNodeWithTag(if (layout == "compact") "navigation-bar" else "navigation-rail").assertIsDisplayed()
        if (layout.startsWith("expanded")) compose.onNodeWithTag("dual-pane").assertIsDisplayed()
        else compose.onNodeWithTag("dual-pane").assertDoesNotExist()
        listOf("首页", "成绩", "分析", "我的").forEachIndexed { index, label ->
            compose.onNodeWithTag("nav-$index").assertContentDescriptionEquals(label)
                .assert(SemanticsMatcher.keyNotDefined(SemanticsProperties.Text))
        }
        compose.onNodeWithTag("nav-0").assertIsSelected()
        shot("home")
        if (layout == "compact") {
            compose.onNodeWithTag("home-screen").performTouchInput { swipeUp(startY = height * .8f, endY = height * .35f) }
            shot("glass-over-content")
        }
        compose.onNodeWithTag("nav-1").performClick()
        compose.onNodeWithTag("scores-screen").assertIsDisplayed()
        compose.onNodeWithTag("nav-1").assertIsSelected()
        shot("scores")
        compose.onNodeWithTag("nav-2").performClick()
        compose.onNodeWithTag("analysis-screen").assertIsDisplayed()
        shot("analysis")
        // Activity 重建后保留当前页面，横竖屏变化不跳回首页。
        compose.activityRule.scenario.recreate()
        compose.onNodeWithTag("analysis-screen").assertIsDisplayed()
        compose.onNodeWithTag("nav-3").performClick()
        compose.onNodeWithText("外观").performScrollTo().assertIsDisplayed()
        shot("profile")
    }
    @Test fun studyScopeRankAndHeatmapFollowTheSelectedExam() {
        start()
        compose.onNodeWithTag("home-exam").performClick()
        compose.onNode(hasText("九月月考") and hasAnyAncestor(isPopup())).performClick()
        compose.runOnIdle {
            assertEquals("九月月考", model().state.data!!.exams.find { it.id == model().state.examId }!!.name)
            model().selectScoreGroup("science")
        }
        compose.onNodeWithTag("nav-2").performClick()
        compose.onNodeWithText("个人 · 理科趋势").assertIsDisplayed()
        compose.onNodeWithText("全部考试").performClick()
        compose.onNodeWithText("本学期 · 高一上学期").performClick()
        compose.onNodeWithText("年排").performClick()
        shot("rank")
        if (!layout.startsWith("expanded")) {
            compose.onNodeWithTag("analysis-screen").performScrollToNode(hasTestTag("study-heatmap"))
        }
        compose.onNodeWithTag("study-heatmap").assertIsDisplayed()
        shot("heatmap")
        compose.onNodeWithContentDescription("期中考试 数学 ", substring = true).performScrollTo().performClick()
        compose.onNodeWithText("数学 · 期中考试").assertIsDisplayed()
        compose.onNodeWithText("选为本场").performClick()
        compose.runOnIdle {
            assertEquals(model().state.data!!.exams.last().id, model().state.examId)
            assertEquals("science", model().state.scoreGroup)
        }
    }
    @Test fun appearancePreferencesPersist() {
        start()
        compose.onNodeWithTag("nav-3").performClick()
        compose.onNodeWithText("外观").performScrollTo().performClick()
        compose.onNodeWithText("主题配色").assertDoesNotExist()
        compose.onNodeWithTag("mode-dark").performScrollTo().performClick()
        compose.onNodeWithTag("mode-dark").assertIsSelected()
        shot("appearance-dark")
        compose.onNodeWithTag("reduce-transparency").performScrollTo().performClick()
        compose.onNodeWithTag("reduce-transparency").assertIsOn()
        compose.onNodeWithTag("reduce-motion").performScrollTo().performClick()
        compose.onNodeWithTag("reduce-motion").assertIsOn()
        compose.onNodeWithTag("theme-close").performClick()
        compose.activityRule.scenario.recreate()
        val store = SessionStore(InstrumentationRegistry.getInstrumentation().targetContext)
        compose.runOnIdle { assertEquals("dark", store.theme); assertTrue(store.reduceTransparency); assertTrue(store.reduceMotion) }
        compose.onNodeWithTag("nav-0").performClick()
        shot("home-dark")
        compose.runOnIdle { model().updateTransparency(false); model().updateMotion(false); model().updateTheme("light") }
        compose.onNodeWithTag("nav-3").performClick()
        compose.onNodeWithText("外观").performScrollTo().performClick()
        shot("appearance-light")
        compose.onNodeWithTag("mode-system").performScrollTo().performClick()
        compose.onNodeWithTag("mode-system").assertIsSelected()
        compose.runOnIdle { assertEquals("system", store.theme) }
        compose.onNodeWithTag("theme-close").performClick()
    }
    @Test fun teacherSelectionOpensCorrespondingDetails() {
        start(true)
        compose.onNodeWithTag("nav-1").performClick()
        compose.onNodeWithTag("student-search").performScrollTo().performTextInput("2026002")
        compose.onNodeWithTag("student-search").assertTextEquals("2026002").performImeAction()
        compose.waitUntil(5_000) { !compose.activity.window.decorView.rootWindowInsets.isVisible(android.view.WindowInsets.Type.ime()) }
        // 点击搜索结果后，详情必须指向这位学生。
        val name = model().state.data!!.students.first { it.sno == "2026002" }.name
        compose.onNodeWithText(name).performScrollTo().performClick()
        if (!layout.startsWith("expanded")) {
            compose.waitUntil(5_000) { compose.onAllNodesWithTag("student-detail").fetchSemanticsNodes().isNotEmpty() }
            compose.onNodeWithTag("student-detail").performScrollToNode(hasText("个人分析"))
        }
        compose.mainClock.advanceTimeBy(700)
        shot("teacher-detail")
        compose.onNodeWithText("个人分析", useUnmergedTree = true).performScrollTo().performClick()
        compose.onNodeWithTag("analysis-screen").assertIsDisplayed()
        compose.runOnIdle { assertEquals(2, model().state.studentId) }
    }
}

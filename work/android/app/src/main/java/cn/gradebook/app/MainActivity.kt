package cn.gradebook.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.compose.runtime.SideEffect
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.graphics.luminance
import androidx.core.view.WindowCompat
import cn.gradebook.app.ui.GradeApp
import cn.gradebook.app.ui.GradeTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val model: GradeViewModel = viewModel()
            GradeTheme(
                mode = model.theme,
                reduceTransparency = model.reduceTransparency,
                reduceMotion = model.reduceMotion,
                glassOpacity = model.glassOpacity,
                glassBlur = model.glassBlur,
            ) {
                val light = MaterialTheme.colorScheme.background.luminance() > .5f
                SideEffect {
                    WindowCompat.getInsetsController(window, window.decorView).apply {
                        isAppearanceLightStatusBars = light
                        isAppearanceLightNavigationBars = light
                    }
                }
                GradeApp(model)
            }
        }
    }
}

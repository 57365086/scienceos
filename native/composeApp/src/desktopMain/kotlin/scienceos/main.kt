package scienceos

import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.application
import androidx.compose.ui.window.rememberWindowState

fun main() = application {
    println("[ScienceOS] desktop client starting; backend http://127.0.0.1:4173")
    Window(
        onCloseRequest = ::exitApplication,
        title = "ScienceOS",
        state = rememberWindowState(width = 900.dp, height = 640.dp),
    ) {
        App(JvmScienceOsApi())
    }
}

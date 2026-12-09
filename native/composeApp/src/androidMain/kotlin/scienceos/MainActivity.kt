package scienceos

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent

/** Android 入口：复用 commonMain 的 App() 共享 UI + AndroidScienceOsApi 网络实现。 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            App(AndroidScienceOsApi("http://10.0.2.2:4173"))
        }
    }
}

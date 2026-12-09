package scienceos

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent

/**
 * Android 入口（脚手架）。启用 androidTarget() 后即可复用 commonMain 的 App() 与 ScienceOsApi。
 * 注意：Android 网络实现需用 OkHttp/Android 引擎替代 java.net.http（见 desktopMain/ApiJvm.kt）。
 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            // 占位：App(AndroidScienceOsApi("http://10.0.2.2:4173"))
            androidx.compose.material3.Text("ScienceOS Android 客户端（脚手架）")
        }
    }
}

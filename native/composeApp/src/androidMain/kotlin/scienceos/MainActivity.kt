package scienceos

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent

/** Android 入口：自包含模式 —— 使用手机本地数据库，无需外部后端。 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val db = LocalDb(applicationContext)
        setContent {
            App(LocalScienceOsApi(db))
        }
    }
}

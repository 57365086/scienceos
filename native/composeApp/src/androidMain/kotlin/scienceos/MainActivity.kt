package scienceos

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent

/** Android 入口：自包含模式 —— 使用手机本地数据库（课程树 + 番茄时钟），无需外部后端。 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val db = LocalDb(applicationContext)
        val focus = FocusStore(db)
        val api = LocalScienceOsApi(db, focus)
        setContent {
            MainApp(api, api)
        }
    }
}

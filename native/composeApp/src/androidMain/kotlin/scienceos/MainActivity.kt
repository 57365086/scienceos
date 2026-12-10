package scienceos

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent

/** Android 入口：自包含模式 —— 全部数据与逻辑都在手机本地，无需外部后端。 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val db = LocalDb(applicationContext)
        val focus = FocusStore(db)
        val review = ReviewStore(db)
        val graph = GraphStore(db)
        val research = ResearchStore(db)
        val api = LocalScienceOsApi(db, focus, review, graph, research)
        setContent {
            MainApp(api, api, api, api, api, api)
        }
    }
}

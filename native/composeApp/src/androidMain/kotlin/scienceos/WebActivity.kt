package scienceos

import android.annotation.SuppressLint
import android.os.Bundle
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity

/** Web 版入口：本地 HTTP 服务 + WebView 加载 Web 前端（与桌面/服务器同款界面）。 */
class WebActivity : ComponentActivity() {
    private var server: LocalHttpServer? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val db = LocalDb(applicationContext)
        val focus = FocusStore(db)
        val review = ReviewStore(db)
        val graph = GraphStore(db)
        val research = ResearchStore(db)
        val srv = LocalHttpServer(applicationContext, db, focus, review, graph, research)
        srv.start()
        server = srv

        val web = WebView(this)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        }
        web.webViewClient = WebViewClient()
        web.loadUrl("http://127.0.0.1:${srv.port}/")
        setContentView(web)
    }

    override fun onDestroy() {
        server?.stop()
        super.onDestroy()
    }
}

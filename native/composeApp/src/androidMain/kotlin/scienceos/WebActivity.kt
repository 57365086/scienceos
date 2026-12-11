package scienceos

import android.annotation.SuppressLint
import android.os.Bundle
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback

/** Web 版入口：本地 HTTP 服务 + WebView 加载 Web 前端（与桌面/服务器同款界面）。 */
class WebActivity : ComponentActivity() {
    private var server: LocalHttpServer? = null
    private lateinit var web: WebView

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

        web = WebView(this)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            textZoom = 100
            // 关闭 WebView 强制深色，避免把页面已有的深色主题二次压暗导致按钮发黑
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
                forceDark = WebSettings.FORCE_DARK_OFF
            }
            if (android.os.Build.VERSION.SDK_INT >= 33) {
                isAlgorithmicDarkeningAllowed = false
            }
        }
        web.webViewClient = WebViewClient()
        web.loadUrl("http://127.0.0.1:${srv.port}/")
        setContentView(web)

        // Android 返回键：优先回退 WebView 历史，否则退出
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else { isEnabled = false; onBackPressedDispatcher.onBackPressed() }
            }
        })
    }

    override fun onDestroy() {
        server?.stop()
        super.onDestroy()
    }
}

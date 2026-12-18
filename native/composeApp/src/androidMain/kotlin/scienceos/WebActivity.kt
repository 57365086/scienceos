package scienceos

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback

/** Web 版入口：本地 HTTP 服务 + WebView 加载 Web 前端（与桌面/服务器同款界面）。 */
class WebActivity : ComponentActivity() {
    private var server: LocalHttpServer? = null
    private var db: LocalDb? = null
    private lateinit var web: WebView
    private lateinit var notifications: FocusNotifications

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val database = LocalDb(applicationContext)
        db = database
        val focusStore = FocusStore(database)
        notifications = FocusNotifications(applicationContext, focusStore)
        val review = ReviewStore(database)
        val graph = GraphStore(database)
        val research = ResearchStore(database)
        val srv = LocalHttpServer(applicationContext, database, focusStore, review, graph, research)
        srv.start()
        server = srv

        web = WebView(this)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            textZoom = 100
            // 标记原生客户端，供前端区分 Android WebView（通知权限、导出面板等）。
            userAgentString = userAgentString + " ScienceOSAndroid"
            allowFileAccess = false
            allowContentAccess = false
            // 关闭 WebView 强制深色，避免把页面已有的深色主题二次压暗导致按钮发黑
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
                forceDark = WebSettings.FORCE_DARK_OFF
            }
            if (android.os.Build.VERSION.SDK_INT >= 33) {
                isAlgorithmicDarkeningAllowed = false
            }
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri: Uri = request.url
                val scheme = uri.scheme?.lowercase()
                val host = uri.host
                if (host == "127.0.0.1" || host == "localhost") return false
                // 外部链接（如教材官网）交给系统浏览器；仅放行 http/https，其它 scheme 一律拦截。
                if (scheme == "http" || scheme == "https") {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    } catch (_: Exception) {
                    }
                }
                return true
            }
        }
        web.addJavascriptInterface(NativeBridge(), "ScienceOSNative")
        web.loadUrl("http://127.0.0.1:${srv.port}/")
        setContentView(web)

        // 番茄钟通知：常驻通知 + 倒计时；首次启动自动请求 Android 13+ 通知权限。
        notifications.startWatching()
        if (notifications.shouldAutoRequest()) {
            notifications.markAutoRequested()
            notifications.requestPermission(this)
        }

        // Android 返回键：优先回退 WebView 历史，否则退出
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else { isEnabled = false; onBackPressedDispatcher.onBackPressed() }
            }
        })
    }

    override fun onResume() {
        super.onResume()
        if (::notifications.isInitialized) notifications.refreshNow()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == FocusNotifications.REQUEST_CODE) {
            notifications.refreshNow()
        }
    }

    override fun onDestroy() {
        if (::notifications.isInitialized) {
            notifications.stopWatching()
            notifications.cancel()
        }
        server?.stop()
        try { web.destroy() } catch (_: Exception) {}
        try { db?.close() } catch (_: Exception) {}
        super.onDestroy()
    }

    /** 暴露给 WebView 的最小桥接：只处理通知权限，不暴露数据库或文件能力。 */
    private inner class NativeBridge {
        @JavascriptInterface
        fun notificationStatus(): String = notifications.permissionStatus()

        @JavascriptInterface
        fun requestNotificationPermission() {
            runOnUiThread { notifications.requestPermission(this@WebActivity) }
        }

        @JavascriptInterface
        fun openNotificationSettings() {
            runOnUiThread { notifications.openSettings() }
        }

        @JavascriptInterface
        fun refreshFocusNotification() {
            runOnUiThread { notifications.refreshNow() }
        }
    }
}

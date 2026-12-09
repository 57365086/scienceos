package scienceos

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import java.net.HttpURLConnection
import java.net.URL

/**
 * Android 网络实现：HttpURLConnection 直连本地 ScienceOS 后端。
 * 默认 10.0.2.2 是 Android 模拟器访问宿主机 localhost 的地址；
 * 真机请改为宿主机的局域网 IP。
 */
class AndroidScienceOsApi(
    private val baseUrl: String = "http://10.0.2.2:4173",
) : ScienceOsApi {
    private val json = Json { ignoreUnknownKeys = true }

    private suspend fun get(path: String): String = withContext(Dispatchers.IO) {
        val conn = URL("$baseUrl$path").openConnection() as HttpURLConnection
        conn.requestMethod = "GET"
        conn.connectTimeout = 5000
        conn.readTimeout = 10000
        try {
            conn.inputStream.bufferedReader().use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    override suspend fun fetchDashboard(): Dashboard =
        json.decodeFromString(get("/api/dashboard"))

    override suspend fun fetchCourses(): List<Course> =
        json.decodeFromString(get("/api/courses"))
}

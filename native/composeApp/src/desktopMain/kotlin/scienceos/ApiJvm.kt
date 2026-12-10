package scienceos

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import java.net.HttpURLConnection
import java.net.URL

/**
 * JVM 实现：用 HttpURLConnection（java.base，任何 jlink 运行时都包含）直连本地后端。
 * 注意：不用 java.net.http.HttpClient —— 它在精简的 jlink 运行时里可能缺失。
 */
class JvmScienceOsApi(
    private val baseUrl: String = "http://127.0.0.1:4173",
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

    override suspend fun fetchDashboard(): Dashboard = json.decodeFromString(get("/api/dashboard"))

    override suspend fun fetchCourses(): List<Course> = json.decodeFromString(get("/api/courses"))
}

package scienceos

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse

/** JVM 实现：用 java.net.http 直连本地 ScienceOS 后端，kotlinx.serialization 解析 JSON。 */
class JvmScienceOsApi(
    private val baseUrl: String = "http://127.0.0.1:4173",
) : ScienceOsApi {
    private val client: HttpClient = HttpClient.newHttpClient()
    private val json = Json { ignoreUnknownKeys = true }

    private suspend fun get(path: String): String = withContext(Dispatchers.IO) {
        val request = HttpRequest.newBuilder(URI("$baseUrl$path")).GET().build()
        client.send(request, HttpResponse.BodyHandlers.ofString()).body()
    }

    override suspend fun fetchDashboard(): Dashboard =
        json.decodeFromString(get("/api/dashboard"))

    override suspend fun fetchCourses(): List<Course> =
        json.decodeFromString(get("/api/courses"))
}

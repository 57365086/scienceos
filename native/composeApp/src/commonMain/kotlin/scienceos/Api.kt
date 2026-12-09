package scienceos

/** ScienceOS 后端 API 抽象；桌面用 JVM 实现，Android 用对应实现替换。 */
interface ScienceOsApi {
    suspend fun fetchDashboard(): Dashboard
    suspend fun fetchCourses(): List<Course>
}

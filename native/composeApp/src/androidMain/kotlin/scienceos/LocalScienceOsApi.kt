package scienceos

/**
 * 自包含数据源：直接用手机本地 SQLite 实现 ScienceOsApi，无需 HTTP/外部后端。
 */
class LocalScienceOsApi(private val db: LocalDb) : ScienceOsApi {
    override suspend fun fetchDashboard(): Dashboard = Dashboard(
        course_count = db.countCourses(),
        knowledge_point_count = db.countKnowledgePoints(),
        total_completed_tasks = 0,
        streak_days = 0,
        total_focused_seconds = 0
    )

    override suspend fun fetchCourses(): List<Course> = db.listCourses()
}

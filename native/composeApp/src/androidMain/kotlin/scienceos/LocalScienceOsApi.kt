package scienceos

/**
 * 自包含数据源：直接用手机本地 SQLite 实现各接口，无需 HTTP/外部后端。
 */
class LocalScienceOsApi(
    private val db: LocalDb,
    private val focus: FocusStore,
    private val review: ReviewStore,
) : ScienceOsApi, FocusApi, ReviewApi {

    override suspend fun fetchDashboard(): Dashboard = Dashboard(
        course_count = db.countCourses(),
        knowledge_point_count = review.listKnowledgePoints().size,
        total_completed_tasks = 0,
        streak_days = 0,
        total_focused_seconds = 0
    )

    override suspend fun fetchCourses(): List<Course> = db.listCourses()

    override suspend fun activeTask(): FocusTask? = focus.activeTask()

    override suspend fun createTask(title: String, minutes: Int): FocusTask = focus.createTask(title, minutes)

    override suspend fun start(id: String) { focus.start(id) }

    override suspend fun pause(id: String) { focus.pause(id) }

    override suspend fun resume(id: String) { focus.resume(id) }

    override suspend fun complete(id: String) { focus.complete(id) }

    override suspend fun createKnowledgePoint(name: String, definition: String, formula: String): KnowledgePoint =
        review.createKnowledgePoint(name, definition, formula)

    override suspend fun listKnowledgePoints(): List<KnowledgePoint> = review.listKnowledgePoints()

    override suspend fun dueReviews(): List<ReviewItem> = review.dueReviews()

    override suspend fun review(knowledgePointId: String, rating: Int) { review.review(knowledgePointId, rating) }
}

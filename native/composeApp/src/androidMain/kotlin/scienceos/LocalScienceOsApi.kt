package scienceos

/** 自包含数据源：直接用手机本地 SQLite 实现各接口，无需 HTTP/外部后端。 */
class LocalScienceOsApi(
    private val db: LocalDb,
    private val focus: FocusStore,
    private val review: ReviewStore,
    private val graph: GraphStore,
    private val research: ResearchStore,
) : ScienceOsApi, FocusApi, ReviewApi, GraphApi, ResearchApi, TextbookApi {

    override suspend fun fetchDashboard(): Dashboard {
        val totals = db.completedTotals()
        return Dashboard(
            course_count = db.countCourses(),
            knowledge_point_count = db.countAllKnowledgePoints(),
            total_completed_tasks = totals.second,
            streak_days = db.currentStreakDays(),
            total_focused_seconds = totals.first.toInt()
        )
    }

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

    override suspend fun listCourses(): List<Course> = db.listCourses()

    override suspend fun neighbors(courseId: String): List<GraphNeighbor> = graph.neighbors(courseId)

    override suspend fun createProject(title: String, question: String): ResearchProject =
        research.createProject(title, question)

    override suspend fun listProjects(): List<ResearchProject> = research.listProjects()

    override suspend fun projectDetail(id: String): ResearchProjectDetail? = research.projectDetail(id)

    override suspend fun addPaper(projectId: String, title: String, authors: String, year: String, journal: String): ResearchPaper =
        research.addPaper(projectId, title, authors, year, journal)

    override suspend fun addRecord(projectId: String, type: String, title: String, content: String): ResearchRecord =
        research.addRecord(projectId, type, title, content)

    override suspend fun listTextbooks(): List<TextbookInfo> = db.listTextbooks()
}

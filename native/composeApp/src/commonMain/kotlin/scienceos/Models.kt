package scienceos

import kotlinx.serialization.Serializable

/** 课程（与后端 /api/courses 对齐，忽略未知字段以向前兼容）。 */
@Serializable
data class Course(
    val id: String,
    val title: String,
    val academic_level: String? = null,
    val category: String? = null,
    val subject_id: String? = null,
    val review_status: String? = null,
)

/** Dashboard 摘要（与后端 /api/dashboard 对齐的子集）。 */
@Serializable
data class Dashboard(
    val course_count: Int = 0,
    val knowledge_point_count: Int = 0,
    val total_completed_tasks: Int = 0,
    val streak_days: Int = 0,
    val total_focused_seconds: Int = 0,
)

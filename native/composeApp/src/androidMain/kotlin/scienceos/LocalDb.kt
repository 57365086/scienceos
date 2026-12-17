package scienceos

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.UUID

/**
 * 本地数据库（自包含）。
 * 版本迁移采用「增量补齐」策略：升级时只创建缺失的表/列并幂等补齐种子数据，
 * 绝不再 DROP 表，从而保留用户的番茄记录、复习进度、科研项目与设置。
 */
class LocalDb(context: Context) : SQLiteOpenHelper(context, "scienceos.db", null, 10) {

    override fun onCreate(db: SQLiteDatabase) {
        createSchema(db)
        seed(db)
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        createSchema(db)
        if (oldVersion < 8) {
            addColumnIfMissing(db, "courses", "difficulty", "INTEGER")
            addColumnIfMissing(db, "research_projects", "subject_ids_json", "TEXT")
            addColumnIfMissing(db, "research_projects", "knowledge_point_ids_json", "TEXT")
        }
        if (oldVersion < 9) {
            addColumnIfMissing(db, "notifications", "created_at", "INTEGER")
        }
        if (oldVersion < 10) {
            addColumnIfMissing(db, "research_papers", "url", "TEXT")
            addColumnIfMissing(db, "research_papers", "abstract", "TEXT")
        }
        seed(db)
    }

    private fun addColumnIfMissing(db: SQLiteDatabase, table: String, column: String, type: String) {
        var exists = false
        db.rawQuery("PRAGMA table_info($table)", null).use { c ->
            val nameIdx = c.getColumnIndex("name")
            while (c.moveToNext()) {
                if (nameIdx >= 0 && c.getString(nameIdx) == column) {
                    exists = true
                    break
                }
            }
        }
        if (!exists) db.execSQL("ALTER TABLE $table ADD COLUMN $column $type")
    }

    private fun createSchema(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE IF NOT EXISTS subjects (id TEXT PRIMARY KEY, code TEXT, name TEXT, name_en TEXT)")
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS courses (id TEXT PRIMARY KEY, subject_id TEXT, title TEXT, " +
                "academic_level TEXT, category TEXT, kind TEXT, description TEXT, difficulty INTEGER)"
        )
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS focus_tasks (id TEXT PRIMARY KEY, title TEXT NOT NULL, " +
                "planned_duration_seconds INTEGER NOT NULL, actual_duration_seconds INTEGER NOT NULL DEFAULT 0, " +
                "status TEXT NOT NULL DEFAULT 'NOT_STARTED', started_at INTEGER, last_resumed_at INTEGER, " +
                "accumulated_seconds INTEGER NOT NULL DEFAULT 0, interrupt_count INTEGER NOT NULL DEFAULT 0, completed_at INTEGER)"
        )
        db.execSQL("CREATE TABLE IF NOT EXISTS knowledge_points (id TEXT PRIMARY KEY, name TEXT, definition TEXT, formula_latex TEXT)")
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS review_items (id TEXT PRIMARY KEY, knowledge_point_id TEXT UNIQUE, " +
                "stability_days REAL, difficulty REAL, retrievability REAL, last_review INTEGER, " +
                "next_review INTEGER, review_count INTEGER, mastery_json TEXT)"
        )
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS graph_edges (source_type TEXT, source_id TEXT, target_type TEXT, target_id TEXT, relation_type TEXT, explanation TEXT)"
        )
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS research_projects (id TEXT PRIMARY KEY, title TEXT, description TEXT, " +
                "research_question TEXT, hypothesis TEXT, method TEXT, results TEXT, conclusion TEXT, " +
                "status TEXT DEFAULT 'ACTIVE', progress REAL DEFAULT 0, " +
                "subject_ids_json TEXT, knowledge_point_ids_json TEXT)"
        )
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS research_papers (id TEXT PRIMARY KEY, project_id TEXT, title TEXT, " +
                "authors TEXT, year INTEGER, journal TEXT, doi TEXT, url TEXT, abstract TEXT)"
        )
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS flashcards (id TEXT PRIMARY KEY, user_id TEXT, knowledge_point_id TEXT, " +
                "course_id TEXT, front TEXT NOT NULL, back TEXT NOT NULL, tags_json TEXT, " +
                "ease_factor REAL NOT NULL DEFAULT 2.5, interval_days REAL NOT NULL DEFAULT 0, " +
                "repetitions INTEGER NOT NULL DEFAULT 0, lapses INTEGER NOT NULL DEFAULT 0, " +
                "review_count INTEGER NOT NULL DEFAULT 0, due_at TEXT NOT NULL, last_reviewed_at TEXT, " +
                "review_history_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1)"
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_flashcards_due ON flashcards(due_at)")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_flashcards_kp ON flashcards(knowledge_point_id)")
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, user_id TEXT, title TEXT NOT NULL, " +
                "content TEXT NOT NULL, tags_json TEXT, knowledge_point_id TEXT, course_id TEXT, " +
                "created_at TEXT NOT NULL, updated_at TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1)"
        )
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS note_links (id TEXT PRIMARY KEY, source_note_id TEXT NOT NULL, " +
                "target_note_id TEXT, target_title TEXT NOT NULL, created_at TEXT NOT NULL, " +
                "UNIQUE(source_note_id, target_title))"
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes(updated_at)")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_note_links_target ON note_links(target_note_id)")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_note_links_title ON note_links(target_title)")
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS research_records (id TEXT PRIMARY KEY, project_id TEXT, record_type TEXT, " +
                "title TEXT, content TEXT, formula_latex TEXT)"
        )
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS textbooks (title TEXT, author TEXT, access_type TEXT, license TEXT, official_url TEXT, course_title TEXT)"
        )
        db.execSQL("CREATE TABLE IF NOT EXISTS chapters (id TEXT PRIMARY KEY, course_id TEXT, title TEXT, position INTEGER)")
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS course_kps (id TEXT PRIMARY KEY, course_id TEXT, chapter_id TEXT, name TEXT, " +
                "name_en TEXT, difficulty INTEGER, definition TEXT, formula_latex TEXT, common_mistakes TEXT)"
        )
        db.execSQL("CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT)")
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS plan_tasks (id TEXT PRIMARY KEY, task_type TEXT, ref_id TEXT, title TEXT, " +
                "estimated_minutes INTEGER, priority INTEGER, priority_reason TEXT, status TEXT, position INTEGER, plan_date TEXT)"
        )
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, type TEXT, title TEXT, body TEXT, action_type TEXT, status TEXT, created_at INTEGER)"
        )
    }

    private fun tableEmpty(db: SQLiteDatabase, table: String): Boolean =
        db.rawQuery("SELECT COUNT(*) FROM $table", null).use { c -> c.moveToFirst() && c.getInt(0) == 0 }

    private fun seed(db: SQLiteDatabase) {
        db.beginTransaction()
        try {
            for (s in SUBJECTS) {
                db.execSQL("INSERT OR IGNORE INTO subjects (id, code, name, name_en) VALUES (?,?,?,?)", arrayOf<Any?>(s.id, s.code, s.name, s.nameEn))
            }
            for (c in COURSES) {
                db.execSQL(
                    "INSERT OR IGNORE INTO courses (id, subject_id, title, academic_level, category, kind, description) VALUES (?,?,?,?,?,?,?)",
                    arrayOf<Any?>(c.id, c.subjectId, c.title, c.level, c.category, "CURRICULUM", c.description)
                )
            }
            // 以下种子表没有唯一键：仅在为空时导入，避免升级时重复插入。
            if (tableEmpty(db, "graph_edges")) {
                for (e in GRAPH_EDGES) {
                    db.execSQL(
                        "INSERT INTO graph_edges (source_type, source_id, target_type, target_id, relation_type, explanation) VALUES (?,?,?,?,?,?)",
                        arrayOf<Any?>(e.sourceType, e.sourceId, e.targetType, e.targetId, e.relation, e.explanation)
                    )
                }
            }
            if (tableEmpty(db, "textbooks")) {
                for (tb in TEXTBOOK_SEEDS) {
                    db.execSQL(
                        "INSERT INTO textbooks (title, author, access_type, license, official_url, course_title) VALUES (?,?,?,?,?,?)",
                        arrayOf<Any?>(tb.title, tb.author, tb.accessType, tb.license, tb.url, tb.courseTitle)
                    )
                }
            }
            // 课程内容（微积分分类：极限/连续性/微分/积分）
            if (tableEmpty(db, "chapters")) {
                for (cc in CALCULUS_SEEDS) {
                    val courseId = db.rawQuery("SELECT id FROM courses WHERE title = ?", arrayOf(cc.course)).use { c ->
                        if (c.moveToFirst()) c.getString(0) else null
                    } ?: continue
                    var pos = 1
                    for (ch in cc.chapters) {
                        val chapterId = UUID.randomUUID().toString()
                        db.execSQL(
                            "INSERT INTO chapters (id, course_id, title, position) VALUES (?,?,?,?)",
                            arrayOf<Any?>(chapterId, courseId, ch.title, pos)
                        )
                        for (kp in ch.kps) {
                            db.execSQL(
                                "INSERT INTO course_kps (id, course_id, chapter_id, name, name_en, difficulty, definition, formula_latex, common_mistakes) VALUES (?,?,?,?,?,?,?,?,?)",
                                arrayOf<Any?>(UUID.randomUUID().toString(), courseId, chapterId, kp.name, kp.nameEn, kp.difficulty, kp.definition, kp.formulaLatex, kp.commonMistakes)
                            )
                        }
                        pos++
                    }
                }
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun countCourses(): Int = readableDatabase.rawQuery("SELECT COUNT(*) FROM courses", null).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }

    fun countKnowledgePoints(): Int = readableDatabase.rawQuery("SELECT COUNT(*) FROM knowledge_points", null).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }

    /** 课程知识点 + 独立复习知识点（与 Web 端 dashboard 口径一致）。 */
    fun countAllKnowledgePoints(): Int = readableDatabase.rawQuery(
        "SELECT (SELECT COUNT(*) FROM course_kps) + (SELECT COUNT(*) FROM knowledge_points)",
        null
    ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }

    /** 已完成任务的总时长（秒）与数量。 */
    fun completedTotals(): Pair<Long, Int> = readableDatabase.rawQuery(
        "SELECT COALESCE(SUM(actual_duration_seconds), 0), COUNT(*) FROM focus_tasks WHERE status='COMPLETED'",
        null
    ).use { c -> if (c.moveToFirst()) c.getLong(0) to c.getInt(1) else 0L to 0 }

    /** 今天（本地时区）已完成任务的专注秒数。 */
    fun todayCompletedSeconds(): Long {
        val startOfDay = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
        return readableDatabase.rawQuery(
            "SELECT COALESCE(SUM(actual_duration_seconds), 0) FROM focus_tasks WHERE status='COMPLETED' AND completed_at >= ?",
            arrayOf(startOfDay.toString())
        ).use { c -> if (c.moveToFirst()) c.getLong(0) else 0L }
    }

    /** 连续学习天数：从今天（或昨天）向前数有完成记录的本地日期。 */
    fun currentStreakDays(): Int {
        val days = mutableSetOf<String>()
        val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        readableDatabase.rawQuery(
            "SELECT DISTINCT date(completed_at / 1000, 'unixepoch', 'localtime') AS d " +
                "FROM focus_tasks WHERE status='COMPLETED' AND completed_at IS NOT NULL",
            null
        ).use { c ->
            while (c.moveToNext()) {
                val d = c.getString(0)
                if (!d.isNullOrBlank()) days.add(d)
            }
        }
        fun key(offset: Int): String {
            val cal = Calendar.getInstance()
            cal.add(Calendar.DAY_OF_YEAR, offset)
            return fmt.format(cal.time)
        }
        var cursor = when {
            days.contains(key(0)) -> 0
            days.contains(key(-1)) -> -1
            else -> return 0
        }
        var streak = 0
        while (days.contains(key(cursor))) {
            streak++
            cursor--
        }
        return streak
    }

    fun listCourses(): List<Course> {
        val out = mutableListOf<Course>()
        readableDatabase.rawQuery("SELECT id, subject_id, title, academic_level, category FROM courses ORDER BY title", null).use { c ->
            while (c.moveToNext()) {
                out.add(Course(id = c.getString(0), subject_id = c.getString(1), title = c.getString(2), academic_level = c.getString(3), category = c.getString(4), review_status = "DRAFT"))
            }
        }
        return out
    }

    fun listTextbooks(): List<TextbookInfo> {
        val out = mutableListOf<TextbookInfo>()
        readableDatabase.rawQuery(
            "SELECT title, author, access_type, license, official_url, course_title FROM textbooks ORDER BY title",
            null
        ).use { c ->
            while (c.moveToNext()) {
                out.add(TextbookInfo(c.getString(0), c.str(1), c.getString(2), c.str(3), c.str(4), c.str(5)))
            }
        }
        return out
    }

    fun courseTitle(id: String): String? = readableDatabase.rawQuery("SELECT title FROM courses WHERE id = ?", arrayOf(id)).use { c -> if (c.moveToFirst()) c.getString(0) else null }

    fun subjectName(id: String?): String? = if (id == null) null else readableDatabase.rawQuery("SELECT name FROM subjects WHERE id = ?", arrayOf(id)).use { c -> if (c.moveToFirst()) c.getString(0) else null }
}

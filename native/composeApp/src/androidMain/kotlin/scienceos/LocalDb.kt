package scienceos

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

/**
 * Android 本地数据库（自包含：数据与逻辑都在手机里，无需外部后端）。
 * 首次启动时从内置种子（CurriculumSeed.kt）导入课程树。
 */
class LocalDb(context: Context) : SQLiteOpenHelper(context, "scienceos.db", null, 3) {
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE subjects (id TEXT PRIMARY KEY, code TEXT, name TEXT, name_en TEXT)")
        db.execSQL(
            "CREATE TABLE courses (id TEXT PRIMARY KEY, subject_id TEXT, title TEXT, " +
                "academic_level TEXT, category TEXT, kind TEXT, description TEXT)"
        )
        db.execSQL(
            "CREATE TABLE focus_tasks (id TEXT PRIMARY KEY, title TEXT NOT NULL, " +
                "planned_duration_seconds INTEGER NOT NULL, actual_duration_seconds INTEGER NOT NULL DEFAULT 0, " +
                "status TEXT NOT NULL DEFAULT 'NOT_STARTED', started_at INTEGER, last_resumed_at INTEGER, " +
                "accumulated_seconds INTEGER NOT NULL DEFAULT 0, interrupt_count INTEGER NOT NULL DEFAULT 0, " +
                "completed_at INTEGER)"
        )
        db.execSQL(
            "CREATE TABLE knowledge_points (id TEXT PRIMARY KEY, name TEXT, definition TEXT, formula_latex TEXT)"
        )
        db.execSQL(
            "CREATE TABLE review_items (id TEXT PRIMARY KEY, knowledge_point_id TEXT UNIQUE, " +
                "stability_days REAL, difficulty REAL, retrievability REAL, last_review INTEGER, " +
                "next_review INTEGER, review_count INTEGER, mastery_json TEXT)"
        )
        seed(db)
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        db.execSQL("DROP TABLE IF EXISTS review_items")
        db.execSQL("DROP TABLE IF EXISTS knowledge_points")
        db.execSQL("DROP TABLE IF EXISTS focus_tasks")
        db.execSQL("DROP TABLE IF EXISTS courses")
        db.execSQL("DROP TABLE IF EXISTS subjects")
        onCreate(db)
    }

    private fun seed(db: SQLiteDatabase) {
        db.beginTransaction()
        try {
            for (s in SUBJECTS) {
                db.execSQL(
                    "INSERT OR IGNORE INTO subjects (id, code, name, name_en) VALUES (?,?,?,?)",
                    arrayOf<Any?>(s.id, s.code, s.name, s.nameEn)
                )
            }
            for (c in COURSES) {
                db.execSQL(
                    "INSERT OR IGNORE INTO courses (id, subject_id, title, academic_level, category, kind, description) " +
                        "VALUES (?,?,?,?,?,?,?)",
                    arrayOf<Any?>(c.id, c.subjectId, c.title, c.level, c.category, "CURRICULUM", c.description)
                )
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun countCourses(): Int = readableDatabase.rawQuery("SELECT COUNT(*) FROM courses", null).use { c ->
        if (c.moveToFirst()) c.getInt(0) else 0
    }

    fun countKnowledgePoints(): Int = 0

    fun listCourses(): List<Course> {
        val out = mutableListOf<Course>()
        readableDatabase.rawQuery(
            "SELECT id, subject_id, title, academic_level, category FROM courses ORDER BY title",
            null
        ).use { c ->
            while (c.moveToNext()) {
                out.add(
                    Course(
                        id = c.getString(0),
                        subject_id = c.getString(1),
                        title = c.getString(2),
                        academic_level = c.getString(3),
                        category = c.getString(4),
                        review_status = "DRAFT"
                    )
                )
            }
        }
        return out
    }
}

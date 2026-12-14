package scienceos

import android.database.Cursor
import org.json.JSONObject
import java.util.UUID

fun Cursor.str(i: Int): String? = if (isNull(i)) null else getString(i)
fun Cursor.longNull(i: Int): Long? = if (isNull(i)) null else getLong(i)

/** 间隔复习 + 掌握度（自包含，FSRS-lite 指数遗忘曲线）。 */
class ReviewStore(private val db: LocalDb) {

    fun createKnowledgePoint(name: String, definition: String, formula: String): KnowledgePoint {
        val id = UUID.randomUUID().toString()
        db.writableDatabase.execSQL(
            "INSERT INTO knowledge_points (id, name, definition, formula_latex) VALUES (?,?,?,?)",
            arrayOf<Any?>(id, name, definition.ifBlank { null }, formula.ifBlank { null })
        )
        val now = System.currentTimeMillis()
        db.writableDatabase.execSQL(
            "INSERT OR IGNORE INTO review_items (id, knowledge_point_id, stability_days, difficulty, retrievability, next_review, review_count, mastery_json) " +
                "VALUES (?,?,?,?,?,?,?,?)",
            arrayOf<Any?>(UUID.randomUUID().toString(), id, 1.0, 5.0, 1.0, now, 0, "{}")
        )
        return KnowledgePoint(id, name, definition.ifBlank { null }, formula.ifBlank { null })
    }

    fun listKnowledgePoints(): List<KnowledgePoint> {
        val out = mutableListOf<KnowledgePoint>()
        db.readableDatabase.rawQuery(
            "SELECT id, name, definition, formula_latex FROM knowledge_points ORDER BY rowid DESC", null
        ).use { c ->
            while (c.moveToNext()) {
                out.add(KnowledgePoint(c.getString(0), c.getString(1), c.str(2), c.str(3)))
            }
        }
        return out
    }

    fun addReview(knowledgePointId: String) {
        val exists = db.readableDatabase.rawQuery("SELECT id FROM review_items WHERE knowledge_point_id = ?", arrayOf(knowledgePointId)).use { it.moveToFirst() }
        if (exists) return
        val now = System.currentTimeMillis()
        db.writableDatabase.execSQL(
            "INSERT OR IGNORE INTO review_items (id, knowledge_point_id, stability_days, difficulty, retrievability, next_review, review_count, mastery_json) VALUES (?,?,?,?,?,?,?,?)",
            arrayOf<Any?>(UUID.randomUUID().toString(), knowledgePointId, 1.0, 5.0, 1.0, now, 0, "{}")
        )
    }

    fun dueReviews(): List<ReviewItem> {
        val now = System.currentTimeMillis()
        val out = mutableListOf<ReviewItem>()
        db.readableDatabase.rawQuery(
            "SELECT r.id, r.knowledge_point_id, r.stability_days, r.difficulty, r.review_count, r.next_review, r.mastery_json, " +
                "COALESCE(ck.name, kp.name), COALESCE(ck.definition, kp.definition), COALESCE(ck.formula_latex, kp.formula_latex), r.last_review " +
                "FROM review_items r " +
                "LEFT JOIN course_kps ck ON ck.id = r.knowledge_point_id " +
                "LEFT JOIN knowledge_points kp ON kp.id = r.knowledge_point_id " +
                "WHERE r.next_review IS NULL OR r.next_review <= ? ORDER BY r.retrievability ASC",
            arrayOf(now.toString())
        ).use { c ->
            while (c.moveToNext()) {
                out.add(
                    ReviewItem(
                        id = c.getString(0),
                        knowledgePointId = c.getString(1),
                        name = c.str(7) ?: c.getString(1),
                        definition = c.str(8),
                        formulaLatex = c.str(9),
                        stabilityDays = c.getDouble(2),
                        difficulty = c.getDouble(3),
                        reviewCount = c.getInt(4),
                        nextReview = c.longNull(5),
                        masteryOverall = masteryOverall(c.str(6)),
                        lastReview = c.longNull(10)
                    )
                )
            }
        }
        return out
    }

    fun review(knowledgePointId: String, rating: Int) {
        val now = System.currentTimeMillis()
        val item = db.readableDatabase.rawQuery(
            "SELECT * FROM review_items WHERE knowledge_point_id = ?", arrayOf(knowledgePointId)
        ).use { c -> if (c.moveToFirst()) copyCursor(c) else null } ?: return

        val stability = item.stability
        val difficulty = item.difficulty
        val reviewCount = item.reviewCount
        val lastReview = item.lastReview
        val masteryJson = item.masteryJson

        val elapsedDays = if (lastReview != null) ((now - lastReview) / 86400000.0).coerceAtLeast(0.0) else 0.0
        val r = if (lastReview != null) Math.exp(-elapsedDays / stability.coerceAtLeast(0.1)) else 1.0

        val newDifficulty = when (rating) {
            1 -> (difficulty + 1.5).coerceIn(1.0, 10.0)
            2 -> (difficulty + 0.5).coerceIn(1.0, 10.0)
            4 -> (difficulty - 1.0).coerceIn(1.0, 10.0)
            else -> difficulty
        }

        val newStability = when {
            reviewCount == 0 -> when (rating) { 1 -> 0.5; 2 -> 1.0; 3 -> 3.0; else -> 5.0 }
            rating == 1 -> (stability * 0.5).coerceAtLeast(0.5)
            rating == 2 -> stability * 1.2
            rating == 3 -> stability * (2.0 + 1.0 / newDifficulty)
            else -> stability * 3.0
        }.coerceIn(0.1, 365.0)

        val nextReview = now + (newStability * 86400000.0).toLong()

        val m = try { JSONObject(masteryJson) } catch (e: Exception) { JSONObject() }
        val recall = (m.optDouble("recall", 0.0) + (rating - 2.5) * 0.12).coerceIn(0.0, 1.0)
        val retention = (m.optDouble("retention", 0.0) + (rating - 2.5) * 0.08).coerceIn(0.0, 1.0)
        val understanding = (m.optDouble("understanding", 0.0) + (if (rating >= 3) 0.08 else if (rating == 2) 0.0 else -0.05)).coerceIn(0.0, 1.0)
        val m2 = JSONObject().put("recall", recall).put("retention", retention).put("understanding", understanding)

        db.writableDatabase.execSQL(
            "UPDATE review_items SET stability_days=?, difficulty=?, retrievability=?, last_review=?, next_review=?, review_count=?, mastery_json=? WHERE knowledge_point_id=?",
            arrayOf<Any?>(newStability, newDifficulty, r, now, nextReview, reviewCount + 1, m2.toString(), knowledgePointId)
        )
    }

    private data class Row(val stability: Double, val difficulty: Double, val reviewCount: Int, val lastReview: Long?, val masteryJson: String)

    private fun copyCursor(c: Cursor): Row = Row(
        stability = c.getDouble(c.getColumnIndexOrThrow("stability_days")),
        difficulty = c.getDouble(c.getColumnIndexOrThrow("difficulty")),
        reviewCount = c.getInt(c.getColumnIndexOrThrow("review_count")),
        lastReview = c.longNull(c.getColumnIndexOrThrow("last_review")),
        masteryJson = c.str(c.getColumnIndexOrThrow("mastery_json")) ?: "{}"
    )

    private fun masteryOverall(json: String?): Double {
        val m = try { JSONObject(json ?: "{}") } catch (e: Exception) { JSONObject() }
        val keys = listOf("understanding", "recall", "computation", "derivation", "application", "transfer", "retention")
        var sum = 0.0
        for (k in keys) sum += m.optDouble(k, 0.0)
        return sum / keys.size
    }
}

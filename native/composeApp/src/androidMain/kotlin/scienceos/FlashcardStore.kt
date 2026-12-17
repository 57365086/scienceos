package scienceos

import android.database.Cursor
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.util.UUID

/** SM-2 flashcards (Anki/Mochi-inspired), stored locally alongside the web backend. */
class FlashcardStore(private val db: LocalDb) {

    private data class Row(
        val id: String,
        val knowledgePointId: String?,
        val courseId: String?,
        val front: String,
        val back: String,
        val tagsJson: String?,
        val easeFactor: Double,
        val intervalDays: Double,
        val repetitions: Int,
        val lapses: Int,
        val reviewCount: Int,
        val dueAt: String,
        val lastReviewedAt: String?,
        val reviewHistoryJson: String?,
        val createdAt: String,
        val updatedAt: String,
        val version: Int,
    )

    private data class KpInfo(val name: String, val definition: String?, val formulaLatex: String?, val courseId: String?)

    private fun kpInfo(id: String): KpInfo? {
        db.readableDatabase.rawQuery(
            "SELECT name, definition, formula_latex, course_id FROM course_kps WHERE id = ?",
            arrayOf(id)
        ).use { c ->
            if (c.moveToFirst()) return KpInfo(c.getString(0), c.str(1), c.str(2), c.str(3))
        }
        db.readableDatabase.rawQuery(
            "SELECT name, definition, formula_latex FROM knowledge_points WHERE id = ?",
            arrayOf(id)
        ).use { c ->
            if (c.moveToFirst()) return KpInfo(c.getString(0), c.str(1), c.str(2), null)
        }
        return null
    }

    private fun courseExists(id: String): Boolean = db.readableDatabase.rawQuery(
        "SELECT 1 FROM courses WHERE id = ?", arrayOf(id)
    ).use { it.moveToFirst() }

    private fun readRow(c: Cursor): Row = Row(
        id = c.getString(c.getColumnIndexOrThrow("id")),
        knowledgePointId = c.str(c.getColumnIndexOrThrow("knowledge_point_id")),
        courseId = c.str(c.getColumnIndexOrThrow("course_id")),
        front = c.getString(c.getColumnIndexOrThrow("front")),
        back = c.getString(c.getColumnIndexOrThrow("back")),
        tagsJson = c.str(c.getColumnIndexOrThrow("tags_json")),
        easeFactor = c.getDouble(c.getColumnIndexOrThrow("ease_factor")),
        intervalDays = c.getDouble(c.getColumnIndexOrThrow("interval_days")),
        repetitions = c.getInt(c.getColumnIndexOrThrow("repetitions")),
        lapses = c.getInt(c.getColumnIndexOrThrow("lapses")),
        reviewCount = c.getInt(c.getColumnIndexOrThrow("review_count")),
        dueAt = c.getString(c.getColumnIndexOrThrow("due_at")),
        lastReviewedAt = c.str(c.getColumnIndexOrThrow("last_reviewed_at")),
        reviewHistoryJson = c.str(c.getColumnIndexOrThrow("review_history_json")),
        createdAt = c.getString(c.getColumnIndexOrThrow("created_at")),
        updatedAt = c.getString(c.getColumnIndexOrThrow("updated_at")),
        version = c.getInt(c.getColumnIndexOrThrow("version")),
    )

    private fun getRow(id: String): Row? = db.readableDatabase.rawQuery(
        "SELECT * FROM flashcards WHERE id = ?", arrayOf(id)
    ).use { c -> if (c.moveToFirst()) readRow(c) else null }

    private fun toView(row: Row, nowIso: String = isoFromMillis(System.currentTimeMillis())): JsonObject {
        val kp = row.knowledgePointId?.let { kpInfo(it) }
        return buildJsonObject {
            put("id", row.id)
            put("user_id", "user-default")
            put("knowledge_point_id", row.knowledgePointId?.let { JsonPrimitive(it) } ?: JsonNull)
            put("course_id", row.courseId?.let { JsonPrimitive(it) } ?: JsonNull)
            put("front", row.front)
            put("back", row.back)
            put("tags_json", row.tagsJson?.let { JsonPrimitive(it) } ?: JsonNull)
            put("ease_factor", row.easeFactor)
            put("interval_days", row.intervalDays)
            put("repetitions", row.repetitions)
            put("lapses", row.lapses)
            put("review_count", row.reviewCount)
            put("due_at", row.dueAt)
            put("last_reviewed_at", row.lastReviewedAt?.let { JsonPrimitive(it) } ?: JsonNull)
            put("review_history_json", row.reviewHistoryJson?.let { JsonPrimitive(it) } ?: JsonNull)
            put("created_at", row.createdAt)
            put("updated_at", row.updatedAt)
            put("version", row.version)
            put("tags", buildJsonArray { decodeStringList(row.tagsJson).forEach { add(it) } })
            put("knowledge_point_name", kp?.name?.let { JsonPrimitive(it) } ?: JsonNull)
            put("is_due", row.dueAt <= nowIso)
        }
    }

    fun list(): JsonArray {
        val now = isoFromMillis(System.currentTimeMillis())
        val arr = buildJsonArray {
            db.readableDatabase.rawQuery(
                "SELECT * FROM flashcards ORDER BY due_at ASC, created_at ASC", null
            ).use { c ->
                while (c.moveToNext()) add(toView(readRow(c), now))
            }
        }
        return arr
    }

    fun listDue(): JsonArray {
        val now = isoFromMillis(System.currentTimeMillis())
        val arr = buildJsonArray {
            db.readableDatabase.rawQuery(
                "SELECT * FROM flashcards WHERE due_at <= ? ORDER BY due_at ASC, created_at ASC",
                arrayOf(now)
            ).use { c ->
                while (c.moveToNext()) add(toView(readRow(c), now))
            }
        }
        return arr
    }

    private fun parseIdField(body: JsonObject, key: String): String? {
        if (!body.containsKey(key)) return null
        val raw = body.optStringField(key)?.trim()
        return if (raw.isNullOrEmpty()) null else raw
    }

    private fun insertCard(
        front: String,
        back: String,
        tags: List<String>,
        knowledgePointId: String?,
        courseId: String?,
    ): Row {
        val now = isoFromMillis(System.currentTimeMillis())
        val id = UUID.randomUUID().toString()
        db.writableDatabase.execSQL(
            "INSERT INTO flashcards " +
                "(id, user_id, knowledge_point_id, course_id, front, back, tags_json, ease_factor, interval_days, " +
                "repetitions, lapses, review_count, due_at, last_reviewed_at, review_history_json, " +
                "created_at, updated_at, version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)",
            arrayOf<Any?>(
                id, "user-default", knowledgePointId, courseId, front, back,
                if (tags.isEmpty()) null else encodeStringList(tags),
                2.5, 0.0, 0, 0, 0, now, null, "[]", now, now
            )
        )
        return getRow(id)!!
    }

    fun create(body: JsonObject): JsonObject {
        val front = body.stringOrNull("front")?.trim()
        if (front.isNullOrEmpty()) throw ApiProblem(400, "front is required")
        val back = body.stringOrNull("back")?.trim()
        if (back.isNullOrEmpty()) throw ApiProblem(400, "back is required")
        val kpId = parseIdField(body, "knowledge_point_id")
        val kp = kpId?.let { kpInfo(it) ?: throw ApiProblem(404, "knowledge point $it not found") }
        val explicitCourse = parseIdField(body, "course_id")
        if (explicitCourse != null && !courseExists(explicitCourse)) {
            throw ApiProblem(404, "course $explicitCourse not found")
        }
        val courseId = explicitCourse ?: kp?.courseId
        val tags = body.tagsField() ?: emptyList()
        return toView(insertCard(front, back, tags, kpId, courseId))
    }

    fun fromKnowledgePoint(kpId: String): JsonObject {
        val kp = kpInfo(kpId) ?: throw ApiProblem(404, "knowledge point $kpId not found")
        val parts = mutableListOf<String>()
        if (!kp.definition.isNullOrBlank()) parts.add(kp.definition)
        if (!kp.formulaLatex.isNullOrBlank()) parts.add("\$\$${kp.formulaLatex}\$\$")
        val back = if (parts.isEmpty()) kp.name else parts.joinToString("\n\n")
        val row = insertCard(kp.name, back, listOf("知识点"), kpId, kp.courseId)
        return toView(row)
    }

    fun update(id: String, body: JsonObject): JsonObject {
        val existing = getRow(id) ?: throw ApiProblem(404, "card not found")
        val sets = mutableListOf<String>()
        val args = mutableListOf<Any?>()

        if (body.containsKey("front")) {
            val front = body.stringOrNull("front")?.trim()
            if (front.isNullOrEmpty()) throw ApiProblem(400, "front must be a non-empty string")
            sets.add("front = ?"); args.add(front)
        }
        if (body.containsKey("back")) {
            val back = body.stringOrNull("back")?.trim()
            if (back.isNullOrEmpty()) throw ApiProblem(400, "back must be a non-empty string")
            sets.add("back = ?"); args.add(back)
        }
        body.tagsField()?.let { tags ->
            sets.add("tags_json = ?")
            args.add(if (tags.isEmpty()) null else encodeStringList(tags))
        }

        var nextKp = existing.knowledgePointId
        var kpChanged = false
        var nextKpInfo: KpInfo? = null
        if (body.containsKey("knowledge_point_id")) {
            val raw = body.optStringField("knowledge_point_id")?.trim()
            nextKp = if (raw.isNullOrEmpty()) null else raw
            if (nextKp != null) {
                nextKpInfo = kpInfo(nextKp) ?: throw ApiProblem(404, "knowledge point $nextKp not found")
            }
            sets.add("knowledge_point_id = ?"); args.add(nextKp)
            kpChanged = true
        }

        var courseChanged = false
        if (body.containsKey("course_id")) {
            val raw = body.optStringField("course_id")?.trim()
            val cid = if (raw.isNullOrEmpty()) null else raw
            if (cid != null && !courseExists(cid)) throw ApiProblem(404, "course $cid not found")
            sets.add("course_id = ?"); args.add(cid)
            courseChanged = true
        }
        if (kpChanged && !courseChanged && nextKp != null) {
            val info = nextKpInfo ?: kpInfo(nextKp)
            sets.add("course_id = ?"); args.add(info?.courseId)
        }

        if (sets.isEmpty()) return toView(existing)
        val now = isoFromMillis(System.currentTimeMillis())
        sets.add("updated_at = ?"); args.add(now)
        sets.add("version = version + 1")
        args.add(id)
        db.writableDatabase.execSQL("UPDATE flashcards SET ${sets.joinToString(", ")} WHERE id = ?", args.toTypedArray())
        return toView(getRow(id)!!)
    }

    fun delete(id: String): Boolean = db.writableDatabase.delete("flashcards", "id = ?", arrayOf(id)) > 0

    private data class Schedule(
        val easeFactor: Double,
        val intervalDays: Double,
        val repetitions: Int,
        val lapses: Int,
        val dueAt: String,
    )

    private fun round2(v: Double): Double = Math.round(v * 100.0) / 100.0

    private fun scheduleSm2(row: Row, rating: Int, nowMs: Long): Schedule {
        var ease = row.easeFactor
        var interval = row.intervalDays
        var repetitions = row.repetitions
        var lapses = row.lapses
        val dueMs: Long

        if (rating == 1) {
            repetitions = 0
            lapses += 1
            interval = 0.0
            ease = Math.max(1.3, ease - 0.2)
            dueMs = nowMs + 10 * 60 * 1000L
        } else {
            if (rating == 2) {
                ease = Math.max(1.3, ease - 0.15)
                interval = when (repetitions) {
                    0 -> 1.0
                    1 -> 2.0
                    else -> Math.max(1.0, interval * 1.2)
                }
            } else if (rating == 4) {
                interval = when (repetitions) {
                    0 -> 3.0
                    1 -> 6.0
                    else -> Math.max(1.0, interval * ease * 1.3)
                }
                ease = Math.min(3.0, ease + 0.15)
            } else {
                interval = when (repetitions) {
                    0 -> 1.0
                    1 -> 3.0
                    else -> Math.max(1.0, interval * ease)
                }
            }
            repetitions += 1
            interval = Math.max(1.0, Math.min(3650.0, interval))
            dueMs = nowMs + (interval * 86400000.0).toLong()
        }

        return Schedule(
            easeFactor = round2(ease),
            intervalDays = round2(interval),
            repetitions = repetitions,
            lapses = lapses,
            dueAt = isoFromMillis(dueMs),
        )
    }

    fun review(id: String, rating: Int): JsonObject {
        if (rating !in 1..4) throw ApiProblem(400, "rating must be 1..4")
        val row = getRow(id) ?: throw ApiProblem(404, "card not found")
        val nowMs = System.currentTimeMillis()
        val nowIso = isoFromMillis(nowMs)
        val next = scheduleSm2(row, rating, nowMs)

        val history = mutableListOf<kotlinx.serialization.json.JsonElement>()
        try {
            val parsed = Json.parseToJsonElement(row.reviewHistoryJson ?: "[]")
            if (parsed is JsonArray) history.addAll(parsed)
        } catch (_: Exception) {
            // Keep a fresh history when the previous value is unreadable.
        }
        history.add(buildJsonObject {
            put("rating", rating)
            put("at", nowIso)
            put("interval_before", row.intervalDays)
            put("interval_after", next.intervalDays)
            put("ease_after", next.easeFactor)
            put("repetitions_after", next.repetitions)
            put("due_at", next.dueAt)
        })

        db.writableDatabase.execSQL(
            "UPDATE flashcards SET ease_factor = ?, interval_days = ?, repetitions = ?, lapses = ?, " +
                "due_at = ?, last_reviewed_at = ?, review_count = ?, review_history_json = ?, " +
                "updated_at = ?, version = version + 1 WHERE id = ?",
            arrayOf<Any?>(
                next.easeFactor, next.intervalDays, next.repetitions, next.lapses,
                next.dueAt, nowIso, row.reviewCount + 1, JsonArray(history).toString(), nowIso, id
            )
        )
        return toView(getRow(id)!!, nowIso)
    }
}

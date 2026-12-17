package scienceos

import android.database.Cursor
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.util.UUID

/** Markdown notes with [[wiki links]] and backlinks (Obsidian/Logseq/Joplin/HedgeDoc-inspired). */
class NoteStore(private val db: LocalDb) {

    private data class Row(
        val id: String,
        val title: String,
        val content: String,
        val tagsJson: String?,
        val knowledgePointId: String?,
        val courseId: String?,
        val createdAt: String,
        val updatedAt: String,
        val version: Int,
        val backlinkCount: Int = 0,
        val linkCount: Int = 0,
    )

    private data class KpInfo(val name: String, val courseId: String?)

    private val wikiLinkRegex = Regex("\\[\\[([^\\[\\]\\n|]+)(?:\\|[^\\[\\]\\n]*)?\\]\\]")

    private fun kpInfo(id: String): KpInfo? {
        db.readableDatabase.rawQuery(
            "SELECT name, course_id FROM course_kps WHERE id = ?", arrayOf(id)
        ).use { c -> if (c.moveToFirst()) return KpInfo(c.getString(0), c.str(1)) }
        db.readableDatabase.rawQuery(
            "SELECT name FROM knowledge_points WHERE id = ?", arrayOf(id)
        ).use { c -> if (c.moveToFirst()) return KpInfo(c.getString(0), null) }
        return null
    }

    private fun courseExists(id: String): Boolean = db.readableDatabase.rawQuery(
        "SELECT 1 FROM courses WHERE id = ?", arrayOf(id)
    ).use { it.moveToFirst() }

    private fun readRow(c: Cursor): Row = Row(
        id = c.getString(c.getColumnIndexOrThrow("id")),
        title = c.getString(c.getColumnIndexOrThrow("title")),
        content = c.getString(c.getColumnIndexOrThrow("content")),
        tagsJson = c.str(c.getColumnIndexOrThrow("tags_json")),
        knowledgePointId = c.str(c.getColumnIndexOrThrow("knowledge_point_id")),
        courseId = c.str(c.getColumnIndexOrThrow("course_id")),
        createdAt = c.getString(c.getColumnIndexOrThrow("created_at")),
        updatedAt = c.getString(c.getColumnIndexOrThrow("updated_at")),
        version = c.getInt(c.getColumnIndexOrThrow("version")),
        backlinkCount = c.getInt(c.getColumnIndexOrThrow("backlink_count")),
        linkCount = c.getInt(c.getColumnIndexOrThrow("link_count")),
    )

    private fun getRow(id: String): Row? = db.readableDatabase.rawQuery(
        "SELECT n.*, " +
            "(SELECT COUNT(*) FROM note_links l WHERE l.target_note_id = n.id) AS backlink_count, " +
            "(SELECT COUNT(*) FROM note_links l WHERE l.source_note_id = n.id) AS link_count " +
            "FROM notes n WHERE n.id = ?",
        arrayOf(id)
    ).use { c -> if (c.moveToFirst()) readRow(c) else null }

    private fun titleExists(title: String, excludeId: String? = null): Boolean {
        val sql = if (excludeId == null) {
            "SELECT 1 FROM notes WHERE LOWER(title) = LOWER(?) LIMIT 1"
        } else {
            "SELECT 1 FROM notes WHERE LOWER(title) = LOWER(?) AND id != ? LIMIT 1"
        }
        val args = if (excludeId == null) arrayOf(title) else arrayOf(title, excludeId)
        return db.readableDatabase.rawQuery(sql, args).use { it.moveToFirst() }
    }

    fun extractWikiLinks(content: String): List<String> {
        val out = mutableListOf<String>()
        val seen = mutableSetOf<String>()
        for (m in wikiLinkRegex.findAll(content)) {
            val title = m.groupValues[1].trim()
            val key = title.lowercase()
            if (title.isEmpty() || seen.contains(key)) continue
            seen.add(key)
            out.add(title)
        }
        return out
    }

    /** Recompute resolved links: wiki-link text matches a note title case-insensitively. */
    private fun syncLinks() {
        val notes = mutableListOf<Triple<String, String, String>>()
        db.readableDatabase.rawQuery("SELECT id, title, content FROM notes", null).use { c ->
            while (c.moveToNext()) notes.add(Triple(c.getString(0), c.getString(1), c.getString(2)))
        }
        val byTitle = mutableMapOf<String, String>()
        for ((id, title, _) in notes) byTitle[title.trim().lowercase()] = id
        val w = db.writableDatabase
        w.beginTransaction()
        try {
            w.execSQL("DELETE FROM note_links")
            val now = isoFromMillis(System.currentTimeMillis())
            for ((id, _, content) in notes) {
                for (title in extractWikiLinks(content)) {
                    val targetId = byTitle[title.lowercase()]
                    w.execSQL(
                        "INSERT OR IGNORE INTO note_links (id, source_note_id, target_note_id, target_title, created_at) " +
                            "VALUES (?,?,?,?,?)",
                        arrayOf<Any?>(UUID.randomUUID().toString(), id, targetId, title, now)
                    )
                }
            }
            w.setTransactionSuccessful()
        } finally {
            w.endTransaction()
        }
    }

    private fun listItemJson(row: Row): JsonObject {
        val kp = row.knowledgePointId?.let { kpInfo(it) }
        return buildJsonObject {
            put("id", row.id)
            put("user_id", "user-default")
            put("title", row.title)
            put("content", row.content)
            put("tags_json", row.tagsJson?.let { JsonPrimitive(it) } ?: JsonNull)
            put("knowledge_point_id", row.knowledgePointId?.let { JsonPrimitive(it) } ?: JsonNull)
            put("course_id", row.courseId?.let { JsonPrimitive(it) } ?: JsonNull)
            put("created_at", row.createdAt)
            put("updated_at", row.updatedAt)
            put("version", row.version)
            put("tags", buildJsonArray { decodeStringList(row.tagsJson).forEach { add(it) } })
            put("knowledge_point_name", kp?.name?.let { JsonPrimitive(it) } ?: JsonNull)
            put("backlink_count", row.backlinkCount)
            put("link_count", row.linkCount)
        }
    }

    private fun listRows(kpId: String?): List<Row> {
        val base = "SELECT n.*, " +
            "(SELECT COUNT(*) FROM note_links l WHERE l.target_note_id = n.id) AS backlink_count, " +
            "(SELECT COUNT(*) FROM note_links l WHERE l.source_note_id = n.id) AS link_count " +
            "FROM notes n"
        val sql: String
        val args: Array<String>
        if (kpId != null) {
            sql = "$base WHERE n.knowledge_point_id = ? ORDER BY n.updated_at DESC, n.created_at DESC"
            args = arrayOf(kpId)
        } else {
            sql = "$base ORDER BY n.updated_at DESC, n.created_at DESC"
            args = emptyArray()
        }
        val out = mutableListOf<Row>()
        db.readableDatabase.rawQuery(sql, args).use { c -> while (c.moveToNext()) out.add(readRow(c)) }
        return out
    }

    fun list(kpId: String?): kotlinx.serialization.json.JsonArray =
        buildJsonArray { listRows(kpId).forEach { add(listItemJson(it)) } }

    fun detail(id: String): JsonObject {
        val note = getRow(id) ?: throw ApiProblem(404, "note not found")
        val kp = note.knowledgePointId?.let { kpInfo(it) }
        val outgoing = buildJsonArray {
            db.readableDatabase.rawQuery(
                "SELECT target_title, target_note_id FROM note_links WHERE source_note_id = ? ORDER BY target_title COLLATE NOCASE ASC",
                arrayOf(id)
            ).use { c ->
                while (c.moveToNext()) {
                    val targetId = c.str(1)
                    add(buildJsonObject {
                        put("target_title", c.getString(0))
                        put("target_note_id", targetId?.let { JsonPrimitive(it) } ?: JsonNull)
                        put("resolved", targetId != null)
                    })
                }
            }
        }
        val backlinks = buildJsonArray {
            db.readableDatabase.rawQuery(
                "SELECT n.id AS source_note_id, n.title AS source_title " +
                    "FROM note_links l JOIN notes n ON n.id = l.source_note_id " +
                    "WHERE l.target_note_id = ? ORDER BY n.title COLLATE NOCASE ASC",
                arrayOf(id)
            ).use { c ->
                while (c.moveToNext()) add(buildJsonObject {
                    put("source_note_id", c.getString(0))
                    put("source_title", c.getString(1))
                })
            }
        }
        return buildJsonObject {
            put("id", note.id)
            put("user_id", "user-default")
            put("title", note.title)
            put("content", note.content)
            put("tags_json", note.tagsJson?.let { JsonPrimitive(it) } ?: JsonNull)
            put("knowledge_point_id", note.knowledgePointId?.let { JsonPrimitive(it) } ?: JsonNull)
            put("course_id", note.courseId?.let { JsonPrimitive(it) } ?: JsonNull)
            put("created_at", note.createdAt)
            put("updated_at", note.updatedAt)
            put("version", note.version)
            put("tags", buildJsonArray { decodeStringList(note.tagsJson).forEach { add(it) } })
            put("knowledge_point_name", kp?.name?.let { JsonPrimitive(it) } ?: JsonNull)
            put("outgoing", outgoing)
            put("backlinks", backlinks)
        }
    }

    fun create(body: JsonObject): JsonObject {
        val title = body.stringOrNull("title")?.trim()
        if (title.isNullOrEmpty()) throw ApiProblem(400, "title is required")
        var content = ""
        if (body.containsKey("content")) {
            val el = body["content"]
            if (el !is JsonPrimitive || el is JsonNull || !el.isString) {
                throw ApiProblem(400, "content must be a string")
            }
            content = el.content
        }
        if (titleExists(title)) throw ApiProblem(409, "a note with this title already exists")
        val kpId = if (body.containsKey("knowledge_point_id")) {
            body.optStringField("knowledge_point_id")?.trim()?.takeIf { it.isNotEmpty() }
        } else null
        val kp = kpId?.let { kpInfo(it) ?: throw ApiProblem(404, "knowledge point $it not found") }
        val explicitCourse = if (body.containsKey("course_id")) {
            body.optStringField("course_id")?.trim()?.takeIf { it.isNotEmpty() }
        } else null
        if (explicitCourse != null && !courseExists(explicitCourse)) {
            throw ApiProblem(404, "course $explicitCourse not found")
        }
        val courseId = explicitCourse ?: kp?.courseId
        val tags = body.tagsField() ?: emptyList()
        val now = isoFromMillis(System.currentTimeMillis())
        val id = UUID.randomUUID().toString()
        db.writableDatabase.execSQL(
            "INSERT INTO notes (id, user_id, title, content, tags_json, knowledge_point_id, course_id, created_at, updated_at, version) " +
                "VALUES (?,?,?,?,?,?,?,?,?,1)",
            arrayOf<Any?>(
                id, "user-default", title, content,
                if (tags.isEmpty()) null else encodeStringList(tags),
                kpId, courseId, now, now
            )
        )
        syncLinks()
        return detail(id)
    }

    fun update(id: String, body: JsonObject): JsonObject {
        val existing = getRow(id) ?: throw ApiProblem(404, "note not found")
        val sets = mutableListOf<String>()
        val args = mutableListOf<Any?>()

        if (body.containsKey("title")) {
            val title = body.stringOrNull("title")?.trim()
            if (title.isNullOrEmpty()) throw ApiProblem(400, "title must be a non-empty string")
            if (titleExists(title, id)) throw ApiProblem(409, "a note with this title already exists")
            sets.add("title = ?"); args.add(title)
        }
        if (body.containsKey("content")) {
            val el = body["content"]
            if (el !is JsonPrimitive || el is JsonNull || !el.isString) {
                throw ApiProblem(400, "content must be a string")
            }
            sets.add("content = ?"); args.add(el.content)
        }
        body.tagsField()?.let { tags ->
            sets.add("tags_json = ?")
            args.add(if (tags.isEmpty()) null else encodeStringList(tags))
        }

        var nextKp = existing.knowledgePointId
        var kpChanged = false
        var nextKpInfo: KpInfo? = null
        if (body.containsKey("knowledge_point_id")) {
            nextKp = body.optStringField("knowledge_point_id")?.trim()?.takeIf { it.isNotEmpty() }
            if (nextKp != null) {
                nextKpInfo = kpInfo(nextKp) ?: throw ApiProblem(404, "knowledge point $nextKp not found")
            }
            sets.add("knowledge_point_id = ?"); args.add(nextKp)
            kpChanged = true
        }

        var courseChanged = false
        if (body.containsKey("course_id")) {
            val cid = body.optStringField("course_id")?.trim()?.takeIf { it.isNotEmpty() }
            if (cid != null && !courseExists(cid)) throw ApiProblem(404, "course $cid not found")
            sets.add("course_id = ?"); args.add(cid)
            courseChanged = true
        }
        if (kpChanged && !courseChanged && nextKp != null) {
            val info = nextKpInfo ?: kpInfo(nextKp)
            sets.add("course_id = ?"); args.add(info?.courseId)
        }

        if (sets.isNotEmpty()) {
            val now = isoFromMillis(System.currentTimeMillis())
            sets.add("updated_at = ?"); args.add(now)
            sets.add("version = version + 1")
            args.add(id)
            db.writableDatabase.execSQL("UPDATE notes SET ${sets.joinToString(", ")} WHERE id = ?", args.toTypedArray())
        }
        syncLinks()
        return detail(id)
    }

    fun delete(id: String) {
        getRow(id) ?: throw ApiProblem(404, "note not found")
        db.writableDatabase.execSQL("DELETE FROM notes WHERE id = ?", arrayOf(id))
        syncLinks()
    }

    fun exportAllMarkdown(): String {
        val notes = listRows(null)
        if (notes.isEmpty()) return "# ScienceOS Notes\n\n(no notes)\n"
        val blocks = notes.map { n ->
            val tags = decodeStringList(n.tagsJson)
            val tagsText = tags.joinToString(", ") { jsonQuote(it) }
            listOf(
                "---",
                "title: ${jsonQuote(n.title)}",
                "tags: [$tagsText]",
                "updated_at: ${n.updatedAt}",
                "---",
                "",
                "# ${n.title}",
                "",
                n.content.trim()
            ).joinToString("\n")
        }
        return blocks.joinToString("\n\n") + "\n"
    }

    fun exportOneMarkdown(id: String): String {
        val d = detail(id)
        val title = d.stringOrNull("title") ?: ""
        val content = d.stringOrNull("content") ?: ""
        return "# $title\n\n$content\n"
    }
}

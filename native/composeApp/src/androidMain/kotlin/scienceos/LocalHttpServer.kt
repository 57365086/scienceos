package scienceos

import android.content.Context
import kotlinx.serialization.json.*
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.concurrent.thread

/**
 * 本地 HTTP 服务：把 Web 前端（assets/web）作为静态资源提供，
 * 并用已移植到 Kotlin 的数据层实现 /api 系列接口（与 Node 后端同构的 JSON）。
 * 仅覆盖离线可用的核心模块；AI 导师 / B 站导入 / 提醒等外部依赖接口返回空/降级。
 */
class LocalHttpServer(
    private val context: Context,
    private val db: LocalDb,
    private val focus: FocusStore,
    private val review: ReviewStore,
    private val graph: GraphStore,
    private val research: ResearchStore,
) {
    private var server: ServerSocket? = null
    val port: Int get() = server?.localPort ?: -1

    fun start() {
        if (server != null) return
        server = ServerSocket(0)
        thread(isDaemon = true) { runLoop() }
    }

    fun stop() {
        try { server?.close() } catch (_: Exception) {}
        server = null
    }

    private fun runLoop() {
        while (true) {
            val s = try { server?.accept() } catch (_: Exception) { break } ?: break
            thread(isDaemon = true) { handle(s) }
        }
    }

    private fun isoNow(): String {
        val f = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        f.timeZone = TimeZone.getTimeZone("UTC")
        return f.format(Date())
    }

    private fun handle(socket: Socket) {
        socket.use { s ->
            try {
                val reader = s.getInputStream().bufferedReader()
                val requestLine = reader.readLine() ?: return
                val parts = requestLine.split(' ')
                if (parts.size < 2) return
                val method = parts[0]
                val rawPath = parts[1]
                var contentLength = 0
                while (true) {
                    val line = reader.readLine() ?: break
                    if (line.isEmpty()) break
                    if (line.startsWith("Content-Length:", ignoreCase = true)) {
                        contentLength = line.substringAfter(':').trim().toIntOrNull() ?: 0
                    }
                }
                var body = ""
                if (method == "POST" && contentLength > 0) {
                    val buf = CharArray(contentLength)
                    reader.read(buf)
                    body = buf.concatToString()
                }

                val (status, contentType, bytes) = route(method, rawPath, body)
                val out = s.getOutputStream()
                val reason = if (status == 200) "OK" else if (status == 404) "Not Found" else "Error"
                out.write("HTTP/1.1 $status $reason\r\n".toByteArray())
                out.write("Content-Type: $contentType\r\n".toByteArray())
                out.write("Content-Length: ${bytes.size}\r\n".toByteArray())
                out.write("Connection: close\r\n".toByteArray())
                out.write("Access-Control-Allow-Origin: *\r\n".toByteArray())
                out.write("\r\n".toByteArray())
                out.write(bytes)
                out.flush()
            } catch (_: Exception) {
            }
        }
    }

    // 返回 (status, contentType, body)
    private fun route(method: String, rawPath: String, body: String): Triple<Int, String, ByteArray> {
        val q = rawPath.indexOf('?')
        val path = if (q >= 0) rawPath.substring(0, q) else rawPath
        val query = if (q >= 0) rawPath.substring(q + 1) else ""

        // 静态资源
        if (method == "GET") {
            when (path) {
                "/", "/index.html" -> return asset("web/index.html", "text/html")
                "/app.js" -> return asset("web/app.js", "application/javascript")
                "/styles.css" -> return asset("web/styles.css", "text/css")
            }
            if (path.startsWith("/katex/")) return katexAsset(path.removePrefix("/katex/"))
        }

        if (!path.startsWith("/api/")) return Triple(404, "text/plain", "not found".toByteArray())

        val p = path.removePrefix("/api/")
        return api(method, p, query, body)
    }

    private fun katexAsset(sub: String): Triple<Int, String, ByteArray> {
        val mime = when {
            sub.endsWith(".css") -> "text/css"
            sub.endsWith(".js") -> "application/javascript"
            sub.endsWith(".woff2") -> "font/woff2"
            sub.endsWith(".woff") -> "font/woff"
            sub.endsWith(".ttf") -> "font/ttf"
            else -> "application/octet-stream"
        }
        val name = "web/katex/$sub"
        val binary = sub.endsWith(".woff2") || sub.endsWith(".woff") || sub.endsWith(".ttf")
        return if (binary) assetBytes(name, mime) else asset(name, mime)
    }

    private fun asset(name: String, mime: String): Triple<Int, String, ByteArray> {
        return try {
            val text = context.assets.open(name).bufferedReader(Charsets.UTF_8).use { it.readText() }
            Triple(200, mime, text.toByteArray(Charsets.UTF_8))
        } catch (_: Exception) {
            Triple(404, "text/plain", "asset not found".toByteArray())
        }
    }

    private fun assetBytes(name: String, mime: String): Triple<Int, String, ByteArray> {
        return try {
            Triple(200, mime, context.assets.open(name).use { it.readBytes() })
        } catch (_: Exception) {
            Triple(404, "text/plain", "asset not found".toByteArray())
        }
    }

    private fun json(o: JsonObject): Triple<Int, String, ByteArray> = Triple(200, "application/json", o.toString().toByteArray())
    private fun jsonArr(a: JsonArray): Triple<Int, String, ByteArray> = Triple(200, "application/json", a.toString().toByteArray())
    private fun ok(body: String) = Triple(200, "application/json", body.toByteArray())
    private fun notFound() = Triple(404, "application/json", "{\"error\":\"not found\"}".toByteArray())

    private fun courseJson(id: String, subjectId: String?, title: String, desc: String?, level: String?, category: String?): JsonObject = buildJsonObject {
        val now = isoNow()
        put("id", id); put("subject_id", subjectId ?: ""); put("title", title)
        put("description", desc ?: ""); put("academic_level", level ?: "")
        put("status", "ACTIVE"); put("content_coverage", 0); put("review_status", "DRAFT")
        put("created_at", now); put("updated_at", now); put("version", 1)
        put("category", category ?: ""); put("kind", "CURRICULUM")
        put("objectives", JsonNull); put("prerequisites_json", JsonNull)
        put("estimated_hours", JsonNull); put("difficulty", JsonNull)
    }

    private fun subjectJson(id: String, code: String, name: String, nameEn: String?): JsonObject = buildJsonObject {
        put("id", id); put("code", code); put("name", name); put("name_en", nameEn ?: "")
    }

    private fun listWrapper(arr: List<JsonObject>): JsonObject = buildJsonObject {
        put("value", buildJsonArray { arr.forEach { add(it) } })
        put("Count", arr.size)
    }

    private fun api(method: String, p: String, query: String, body: String): Triple<Int, String, ByteArray> {
        val seg = p.split('/').filter { it.isNotEmpty() }
        val params = parseQuery(query)

        when {
            // ---- health ----
            p == "health" -> return json(buildJsonObject { put("ok", true); put("version", "1.0.0") })

            // ---- dashboard ----
            p == "dashboard" -> return dashboard()

            // ---- subjects ----
            p == "subjects" -> {
                val subs = db.readableDatabase.rawQuery("SELECT id, code, name, name_en FROM subjects ORDER BY code", null).use { c ->
                    val l = mutableListOf<JsonObject>()
                    while (c.moveToNext()) l.add(subjectJson(c.getString(0), c.getString(1), c.getString(2), c.str(3)))
                    l
                }
                return json(listWrapper(subs))
            }

            // ---- courses ----
            p == "courses" -> {
                val where = mutableListOf<String>(); val args = mutableListOf<String>()
                if (params["kind"] == "USER") where.add("kind = 'USER'")
                if (params["subject"] != null) { where.add("subject_id = ?"); args.add(params["subject"]!!) }
                val q = params["q"]
                if (q != null) { where.add("title LIKE ?"); args.add("%$q%") }
                val sql = "SELECT id, subject_id, title, description, academic_level, category FROM courses" +
                    (if (where.isNotEmpty()) " WHERE " + where.joinToString(" AND ") else "") + " ORDER BY title"
                val list = db.readableDatabase.rawQuery(sql, args.toTypedArray()).use { c ->
                    val l = mutableListOf<JsonObject>()
                    while (c.moveToNext()) l.add(courseJson(c.getString(0), c.str(1), c.getString(2), c.str(3), c.str(4), c.str(5)))
                    l
                }
                return json(listWrapper(list))
            }

            // ---- course detail ----
            seg.size == 2 && seg[0] == "courses" -> return courseDetail(seg[1])

            // ---- curriculum tree ----
            p == "curriculum" -> return curriculum()

            // ---- textbooks ----
            p == "textbooks" -> {
                val list = db.readableDatabase.rawQuery("SELECT title, author, access_type, license, official_url, course_title FROM textbooks ORDER BY title", null).use { c ->
                    val l = mutableListOf<JsonObject>()
                    while (c.moveToNext()) l.add(buildJsonObject {
                        put("title", c.getString(0)); put("author", c.str(1)); put("access_type", c.getString(2))
                        put("license", c.str(3)); put("official_url", c.str(4)); put("course_title", c.str(5))
                    })
                    l
                }
                return json(listWrapper(list))
            }

            // ---- graph ----
            p == "graph/overview" -> return graphOverview()
            seg.size == 3 && seg[0] == "graph" && seg[1] == "node" -> return graphNode(seg[2])

            // ---- review ----
            p == "reviews/due" -> return reviewsDue()
            p == "knowledge-points" -> return json(listWrapper(emptyList()))

            // ---- focus ----
            p == "focus-tasks" && method == "GET" -> return focusList()
            p == "focus-tasks" && method == "POST" -> return focusCreate(body)
            p == "focus-tasks/active" -> {
                val t = focus.activeTask()
                return ok(if (t == null) "null" else focusJson(t).toString())
            }
            seg.size == 3 && seg[0] == "focus-tasks" && method == "POST" -> return focusAction(seg[1], seg[2])

            // ---- research ----
            p == "research/projects" && method == "GET" -> return researchList()
            p == "research/projects" && method == "POST" -> return researchCreate(body)
            seg.size == 3 && seg[0] == "research" && seg[1] == "projects" && method == "GET" -> return researchDetail(seg[2])

            // ---- gamification / notifications / planner ----
            p == "gamification/overview" -> return gamification()
            p == "notifications" || p == "planner/today" -> return json(listWrapper(emptyList()))
            p == "ai" -> return json(buildJsonObject {
                put("config", buildJsonObject { put("configured", false) })
                put("usage", buildJsonObject { put("prompt", 0); put("completion", 0) })
            })
            p == "providers" -> return json(buildJsonObject {
                put("value", buildJsonArray { add(buildJsonObject { put("id", "bilibili"); put("name", "哔哩哔哩 Bilibili") }) })
                put("Count", 1)
            })
            p == "imports" -> return json(listWrapper(emptyList()))

            // ---- 其余降级 ----
            else -> return json(listWrapper(emptyList()))
        }
    }

    private fun dashboard(): Triple<Int, String, ByteArray> {
        val courseCount = db.countCourses()
        val kpCount = review.listKnowledgePoints().size
        val o = buildJsonObject {
            put("user", buildJsonObject {
                put("id", "user-default"); put("username", "learner"); put("display_name", "ScienceOS Learner")
            })
            put("today", buildJsonObject { put("focused_seconds", 0); put("completed_tasks", 0); put("xp_earned", 0) })
            put("streak_days", 0); put("total_focused_seconds", 0); put("total_completed_tasks", 0)
            put("course_count", courseCount); put("knowledge_point_count", kpCount)
            put("active_task", JsonNull); put("current_course", JsonNull)
        }
        return json(o)
    }

    private fun courseDetail(id: String): Triple<Int, String, ByteArray> {
        val c = db.readableDatabase.rawQuery("SELECT id, subject_id, title, description, academic_level, category FROM courses WHERE id = ?", arrayOf(id)).use { cur ->
            if (cur.moveToFirst()) cur else null
        } ?: return notFound()
        val title = c.getString(2)
        val subjectId = c.str(1)
        val subj = subjectId?.let {
            db.readableDatabase.rawQuery("SELECT id, code, name, name_en FROM subjects WHERE id = ?", arrayOf(it)).use { cur ->
                if (cur.moveToFirst()) subjectJson(cur.getString(0), cur.getString(1), cur.getString(2), cur.str(3)) else null
            }
        }
        // 先修课程（graph_edges: PREREQUISITE_OF, target = 本课程）
        val prereq = db.readableDatabase.rawQuery(
            "SELECT source_id FROM graph_edges WHERE relation_type='PREREQUISITE_OF' AND target_type='course' AND target_id=?", arrayOf(id)
        ).use { cur ->
            val l = mutableListOf<JsonObject>()
            while (cur.moveToNext()) {
                val sid = cur.getString(0)
                db.readableDatabase.rawQuery("SELECT id, title, subject_id FROM courses WHERE id = ?", arrayOf(sid)).use { c2 ->
                    if (c2.moveToFirst()) {
                        val subjCode = c2.str(2)?.let { db.subjectName(it) }
                        l.add(buildJsonObject {
                            put("id", c2.getString(0)); put("title", c2.getString(1)); put("subject_code", subjCode ?: "")
                        })
                    }
                }
            }
            l
        }
        val textbooks = db.readableDatabase.rawQuery("SELECT title, author, access_type, license, official_url FROM textbooks WHERE course_title = ?", arrayOf(title)).use { cur ->
            val l = mutableListOf<JsonObject>()
            while (cur.moveToNext()) l.add(buildJsonObject {
                put("title", cur.getString(0)); put("author", cur.str(1)); put("access_type", cur.getString(2))
                put("license", cur.str(3)); put("official_url", cur.str(4))
            })
            l
        }
        val chapters = db.readableDatabase.rawQuery("SELECT id, title, position FROM chapters WHERE course_id = ? ORDER BY position", arrayOf(id)).use { cur ->
            val l = mutableListOf<JsonObject>()
            while (cur.moveToNext()) l.add(buildJsonObject {
                put("id", cur.getString(0)); put("title", cur.getString(1)); put("position", cur.getInt(2))
            })
            l
        }
        val kps = db.readableDatabase.rawQuery("SELECT id, chapter_id, name, name_en, difficulty, definition, formula_latex FROM course_kps WHERE course_id = ? ORDER BY rowid", arrayOf(id)).use { cur ->
            val l = mutableListOf<JsonObject>()
            while (cur.moveToNext()) l.add(buildJsonObject {
                put("id", cur.getString(0)); put("chapter_id", cur.str(1) ?: "")
                put("name", cur.getString(2))
                put("name_en", if (cur.isNull(3)) JsonNull else JsonPrimitive(cur.getString(3)))
                put("difficulty", if (cur.isNull(4)) JsonNull else JsonPrimitive(cur.getInt(4)))
                put("definition", if (cur.isNull(5)) JsonNull else JsonPrimitive(cur.getString(5)))
                put("formula_latex", if (cur.isNull(6)) JsonNull else JsonPrimitive(cur.getString(6)))
            })
            l
        }
        val base = courseJson(c.getString(0), subjectId, title, c.str(3), c.str(4), c.str(5))
        val o = buildJsonObject {
            base.forEach { (k, v) -> put(k, v) }
            put("subject", if (subj == null) JsonNull else subj)
            put("chapters", buildJsonArray { chapters.forEach { add(it) } })
            put("knowledge_points", buildJsonArray { kps.forEach { add(it) } })
            put("prerequisites", buildJsonArray { prereq.forEach { add(it) } })
            put("textbooks", buildJsonArray { textbooks.forEach { add(it) } })
        }
        return json(o)
    }

    private fun curriculum(): Triple<Int, String, ByteArray> {
        val subs = db.readableDatabase.rawQuery("SELECT id, code, name, name_en FROM subjects ORDER BY code", null).use { c ->
            val l = mutableListOf<Pair<String, String>>()
            while (c.moveToNext()) l.add(c.getString(0) to c.getString(1))
            l
        }
        val arr = buildJsonArray {
            for ((sid, code) in subs) {
                val name = db.subjectName(sid) ?: ""
                add(buildJsonObject {
                    put("id", sid); put("code", code); put("name", name)
                    put("courses", buildJsonArray {
                        db.readableDatabase.rawQuery("SELECT id, subject_id, title, description, academic_level, category FROM courses WHERE subject_id = ? ORDER BY title", arrayOf(sid)).use { c2 ->
                            while (c2.moveToNext()) add(courseJson(c2.getString(0), c2.str(1), c2.getString(2), c2.str(3), c2.str(4), c2.str(5)))
                        }
                    })
                })
            }
        }
        return jsonArr(arr)
    }

    private fun graphOverview(): Triple<Int, String, ByteArray> {
        val edges = db.readableDatabase.rawQuery("SELECT relation_type, COUNT(*) FROM graph_edges GROUP BY relation_type", null).use { c ->
            val m = mutableMapOf<String, Int>()
            while (c.moveToNext()) m[c.getString(0)] = c.getInt(1)
            m
        }
        val total = edges.values.sum()
        val o = buildJsonObject {
            put("node_counts", buildJsonObject {
                put("subjects", 3); put("courses", db.countCourses()); put("knowledge_points", 0)
            })
            put("edge_counts", buildJsonObject {
                put("total", total)
                put("prerequisite", edges["PREREQUISITE_OF"] ?: 0)
                put("part_of", edges["PART_OF"] ?: 0)
                put("cross_disciplinary", (edges["APPLIED_IN"] ?: 0) + (edges["RELATED_TO"] ?: 0))
            })
            put("cross_disciplinary_edges", buildJsonArray { })
        }
        return json(o)
    }

    private fun graphNode(id: String): Triple<Int, String, ByteArray> {
        val title = db.courseTitle(id) ?: return notFound()
        val neighbors = graph.neighbors(id)
        val o = buildJsonObject {
            put("node", buildJsonObject { put("id", id); put("title", title); put("type", "course") })
            put("neighbors", buildJsonArray {
                neighbors.forEach { n ->
                    add(buildJsonObject {
                        put("name", n.name); put("relation", n.relation); put("direction", n.direction)
                        put("explanation", if (n.explanation == null) JsonNull else JsonPrimitive(n.explanation))
                    })
                }
            })
        }
        return json(o)
    }

    private fun reviewsDue(): Triple<Int, String, ByteArray> {
        val due = review.dueReviews()
        val arr = buildJsonArray {
            due.forEach { r ->
                add(buildJsonObject {
                    put("id", r.id); put("knowledge_point_id", r.knowledgePointId); put("name", r.name)
                    put("definition", if (r.definition == null) JsonNull else JsonPrimitive(r.definition))
                    put("formula_latex", if (r.formulaLatex == null) JsonNull else JsonPrimitive(r.formulaLatex))
                    put("stability_days", r.stabilityDays); put("difficulty", r.difficulty); put("review_count", r.reviewCount)
                    put("mastery_overall", r.masteryOverall)
                })
            }
        }
        return json(buildJsonObject { put("value", arr); put("Count", due.size) })
    }

    private fun focusJson(t: FocusTask): JsonObject = buildJsonObject {
        put("id", t.id); put("title", t.title); put("status", t.status)
        put("planned_duration_seconds", t.plannedDurationSeconds); put("actual_duration_seconds", t.actualDurationSeconds)
        put("accumulated_seconds", t.accumulatedSeconds); put("interrupt_count", t.interruptCount)
        put("started_at", JsonNull); put("last_resumed_at", JsonNull)
    }

    private fun focusList(): Triple<Int, String, ByteArray> {
        // 简化：只返回 active（如有）；列表暂无持久化分页
        val t = focus.activeTask()
        val arr = buildJsonArray { if (t != null) add(focusJson(t)) }
        return json(buildJsonObject { put("value", arr); put("Count", if (t == null) 0 else 1) })
    }

    private fun focusCreate(body: String): Triple<Int, String, ByteArray> {
        val title = extractJson(body, "title") ?: "专注"
        val minutes = extractJson(body, "planned_minutes")?.toIntOrNull()
            ?: extractJson(body, "planned_duration_seconds")?.toIntOrNull()?.div(60) ?: 25
        val t = focus.createTask(title, minutes)
        return json(focusJson(t))
    }

    private fun focusAction(id: String, action: String): Triple<Int, String, ByteArray> {
        when (action) {
            "start" -> focus.start(id)
            "pause" -> focus.pause(id)
            "resume" -> focus.resume(id)
            "complete", "interrupt", "abandon" -> focus.complete(id)
        }
        val t = focus.activeTask() ?: focus.getTask(id)
        return ok(if (t == null) "null" else focusJson(t).toString())
    }

    private fun researchList(): Triple<Int, String, ByteArray> {
        val projects = research.listProjects()
        val arr = buildJsonArray {
            projects.forEach { p -> add(buildJsonObject {
                put("id", p.id); put("title", p.title); put("status", p.status); put("progress", p.progress)
                put("research_question", JsonNull)
            }) }
        }
        return json(buildJsonObject { put("value", arr); put("Count", projects.size) })
    }

    private fun researchCreate(body: String): Triple<Int, String, ByteArray> {
        val title = extractJson(body, "title") ?: "项目"
        val q = extractJson(body, "research_question") ?: ""
        val p = research.createProject(title, q)
        return json(buildJsonObject { put("id", p.id); put("title", p.title); put("status", p.status) })
    }

    private fun researchDetail(id: String): Triple<Int, String, ByteArray> {
        val d = research.projectDetail(id) ?: return notFound()
        return json(buildJsonObject {
            put("id", d.project.id); put("title", d.project.title); put("status", d.project.status)
            put("papers", buildJsonArray { d.papers.forEach { p -> add(buildJsonObject { put("id", p.id); put("title", p.title) }) } })
            put("records", buildJsonArray { d.records.forEach { r -> add(buildJsonObject { put("id", r.id); put("title", r.title) }) } })
        })
    }

    private fun gamification(): Triple<Int, String, ByteArray> {
        return json(buildJsonObject {
            put("stats", buildJsonObject {
                put("xp_total", 0); put("level", 1); put("streak_current", 0); put("streak_best", 0)
                put("daily_goal_minutes", 30); put("gamification_enabled", 1)
            })
            put("progress_to_next_level", buildJsonObject { put("current_xp", 0); put("next_level_xp", 100); put("percent", 0) })
            put("subject_stats", buildJsonArray { })
            put("achievements", buildJsonObject { put("unlocked", buildJsonArray { }) })
        })
    }

    private fun parseQuery(q: String): Map<String, String> {
        val m = mutableMapOf<String, String>()
        if (q.isEmpty()) return m
        for (pair in q.split('&')) {
            val i = pair.indexOf('=')
            if (i < 0) continue
            val k = URLDecoder.decode(pair.substring(0, i), "UTF-8")
            val v = URLDecoder.decode(pair.substring(i + 1), "UTF-8")
            m[k] = v
        }
        return m
    }

    private fun extractJson(body: String, key: String): String? {
        val idx = body.indexOf("\"$key\"")
        if (idx < 0) return null
        val colon = body.indexOf(':', idx)
        if (colon < 0) return null
        var i = colon + 1
        while (i < body.length && body[i].isWhitespace()) i++
        if (i < body.length && body[i] == '"') {
            val end = body.indexOf('"', i + 1)
            return if (end < 0) null else body.substring(i + 1, end)
        }
        // 数字
        val start = i
        while (i < body.length && (body[i].isDigit() || body[i] == '.' || body[i] == '-')) i++
        return if (i > start) body.substring(start, i) else null
    }
}

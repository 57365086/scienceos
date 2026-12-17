package scienceos

import android.content.Context
import android.util.Log
import kotlinx.serialization.json.*
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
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
    private val cards = FlashcardStore(db)
    private val notes = NoteStore(db)
    private var server: ServerSocket? = null
    private var executor: ExecutorService? = null
    val port: Int get() = server?.localPort ?: -1

    fun start() {
        if (server != null) return
        // 只绑定回环地址，避免局域网内其它设备访问本机 API（数据无鉴权）。
        // 注意：Android 上 InetAddress.getLoopbackAddress() 返回 IPv6 的 ::1，
        // 而 WebView 加载的是 http://127.0.0.1:<port>/（IPv4），会导致 ERR_CONNECTION_REFUSED。
        // 因此这里显式绑定 IPv4 回环地址，与 WebActivity 的 URL 保持一致。
        server = ServerSocket(0, 50, InetAddress.getByAddress(byteArrayOf(127, 0, 0, 1)))
        executor = Executors.newFixedThreadPool(8) { r -> Thread(r, "scienceos-http").apply { isDaemon = true } }
        thread(isDaemon = true) { runLoop() }
    }

    fun stop() {
        try { server?.close() } catch (_: Exception) {}
        server = null
        executor?.shutdownNow()
        executor = null
    }

    private fun runLoop() {
        while (true) {
            val s = try { server?.accept() } catch (_: Exception) { break } ?: break
            val pool = executor
            if (pool == null) {
                try { s.close() } catch (_: Exception) {}
                break
            }
            try {
                pool.execute { handle(s) }
            } catch (_: Exception) {
                try { s.close() } catch (_: Exception) {}
            }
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
                s.soTimeout = 15000
                val input = s.getInputStream()
                val headerText = readHeaders(input) ?: return
                val lines = headerText.split("\r\n")
                val requestLine = lines.firstOrNull() ?: return
                val parts = requestLine.split(' ')
                if (parts.size < 2) return
                val method = parts[0]
                val rawPath = parts[1]

                var contentLength = 0
                var hostHeader = ""
                var originHeader = ""
                for (line in lines.drop(1)) {
                    when {
                        line.startsWith("Content-Length:", ignoreCase = true) ->
                            contentLength = line.substringAfter(':').trim().toIntOrNull() ?: 0
                        line.startsWith("Host:", ignoreCase = true) ->
                            hostHeader = line.substringAfter(':').trim()
                        line.startsWith("Origin:", ignoreCase = true) ->
                            originHeader = line.substringAfter(':').trim()
                    }
                }
                // Host 校验（防 DNS rebinding）：只接受本机主机名。
                if (hostHeader.isNotEmpty() && !hostHeader.startsWith("127.0.0.1") && !hostHeader.startsWith("localhost")) {
                    writeResponse(s, 403, "application/json", "{\"error\":\"forbidden\"}".toByteArray())
                    return
                }
                // 跨站写请求拦截（防 CSRF）：Origin 存在且非本机页面时拒绝。
                if ((method == "POST" || method == "PATCH") && originHeader.isNotEmpty() &&
                    !originHeader.startsWith("http://127.0.0.1:") && !originHeader.startsWith("http://localhost:")
                ) {
                    writeResponse(s, 403, "application/json", "{\"error\":\"forbidden\"}".toByteArray())
                    return
                }
                if (contentLength < 0 || contentLength > MAX_BODY_BYTES) {
                    writeResponse(s, 413, "application/json", "{\"error\":\"payload too large\"}".toByteArray())
                    return
                }
                // 按字节精确读取 body（Content-Length 是字节数），再按 UTF-8 解码。
                val bodyBytes = if (contentLength > 0) readFully(input, contentLength) else ByteArray(0)
                val body = String(bodyBytes, Charsets.UTF_8)

                val result = try {
                    route(method, rawPath, body)
                } catch (e: ApiProblem) {
                    val payload = buildJsonObject { put("error", e.message ?: "request failed") }.toString().toByteArray()
                    Triple(e.status, "application/json", payload)
                } catch (e: Exception) {
                    Log.e(TAG, "request failed: $method $rawPath", e)
                    Triple(500, "application/json", "{\"error\":\"internal server error\"}".toByteArray())
                }
                writeResponse(s, result.first, result.second, result.third)
            } catch (e: Exception) {
                Log.w(TAG, "connection failed: ${e.message}")
            }
        }
    }

    /** 读取请求行 + 头部，直到空行（\r\n\r\n）；超过上限返回 null。 */
    private fun readHeaders(input: InputStream): String? {
        val out = ByteArrayOutputStream()
        var state = 0
        while (true) {
            val b = input.read()
            if (b < 0) return null
            out.write(b)
            if (out.size() > MAX_HEADER_BYTES) return null
            state = when {
                b == '\r'.code -> if (state == 2) 3 else 1
                b == '\n'.code -> if (state == 1) 2 else if (state == 3) 4 else 0
                else -> 0
            }
            if (state == 4) break
        }
        return String(out.toByteArray(), Charsets.UTF_8)
    }

    private fun readFully(input: InputStream, length: Int): ByteArray {
        val buf = ByteArray(length)
        var off = 0
        while (off < length) {
            val n = input.read(buf, off, length - off)
            if (n < 0) break
            off += n
        }
        return if (off == length) buf else buf.copyOf(off)
    }

    private fun writeResponse(s: Socket, status: Int, contentType: String, bytes: ByteArray) {
        val reason = when (status) {
            200 -> "OK"
            201 -> "Created"
            204 -> "No Content"
            400 -> "Bad Request"
            403 -> "Forbidden"
            404 -> "Not Found"
            409 -> "Conflict"
            413 -> "Payload Too Large"
            500 -> "Internal Server Error"
            502 -> "Bad Gateway"
            else -> "Error"
        }
        val out = s.getOutputStream()
        out.write("HTTP/1.1 $status $reason\r\n".toByteArray())
        out.write("Content-Type: $contentType\r\n".toByteArray())
        out.write("Content-Length: ${bytes.size}\r\n".toByteArray())
        out.write("Connection: close\r\n".toByteArray())
        out.write("\r\n".toByteArray())
        out.write(bytes)
        out.flush()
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
        val decoded = try { URLDecoder.decode(sub, "UTF-8") } catch (_: Exception) { return notFound() }
        // 白名单校验：只允许字母数字、/、.、-、_，拒绝目录穿越与绝对路径。
        if (decoded.isEmpty() || decoded.contains("..") || decoded.startsWith("/") ||
            decoded.contains("\\") || decoded.any { it == '\u0000' || it.isWhitespace() }
        ) return notFound()
        if (!decoded.all { it.isLetterOrDigit() || it == '/' || it == '.' || it == '-' || it == '_' }) return notFound()
        val mime = when {
            decoded.endsWith(".css") -> "text/css"
            decoded.endsWith(".js") -> "application/javascript"
            decoded.endsWith(".woff2") -> "font/woff2"
            decoded.endsWith(".woff") -> "font/woff"
            decoded.endsWith(".ttf") -> "font/ttf"
            else -> "application/octet-stream"
        }
        val name = "web/katex/$decoded"
        val binary = decoded.endsWith(".woff2") || decoded.endsWith(".woff") || decoded.endsWith(".ttf")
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
    private fun created(o: JsonObject): Triple<Int, String, ByteArray> = Triple(201, "application/json", o.toString().toByteArray())
    private fun jsonArr(a: JsonArray): Triple<Int, String, ByteArray> = Triple(200, "application/json", a.toString().toByteArray())
    private fun ok(body: String) = Triple(200, "application/json", body.toByteArray())
    private fun noContent() = Triple(204, "application/json", ByteArray(0))
    private fun markdown(text: String) = Triple(200, "text/markdown; charset=utf-8", text.toByteArray(Charsets.UTF_8))
    private fun notFound() = Triple(404, "application/json", "{\"error\":\"not found\"}".toByteArray())
    private fun badRequest(message: String) = Triple(400, "application/json", "{\"error\":\"${message.replace("\"", "'")}\"}".toByteArray())
    private fun conflict(message: String) = Triple(409, "application/json", "{\"error\":\"${message.replace("\"", "'")}\"}".toByteArray())

    private fun courseJson(id: String, subjectId: String?, title: String, desc: String?, level: String?, category: String?, difficulty: Int? = null): JsonObject = buildJsonObject {
        val now = isoNow()
        put("id", id); put("subject_id", subjectId ?: ""); put("title", title)
        put("description", desc ?: ""); put("academic_level", level ?: "")
        put("status", "ACTIVE"); put("content_coverage", 0); put("review_status", "DRAFT")
        put("created_at", now); put("updated_at", now); put("version", 1)
        put("category", category ?: ""); put("kind", "CURRICULUM")
        put("objectives", JsonNull); put("prerequisites_json", JsonNull)
        put("estimated_hours", JsonNull)
        put("difficulty", if (difficulty == null) JsonNull else JsonPrimitive(difficulty))
    }

    private fun subjectJson(id: String, code: String, name: String, nameEn: String?): JsonObject = buildJsonObject {
        put("id", id); put("code", code); put("name", name); put("name_en", nameEn ?: "")
    }

    private fun arr(list: List<JsonObject>): JsonArray = buildJsonArray { list.forEach { add(it) } }

    private fun api(method: String, p: String, query: String, body: String): Triple<Int, String, ByteArray> {
        val seg = p.split('/').filter { it.isNotEmpty() }
        val params = parseQuery(query)

        when {
            // ---- health ----
            p == "health" -> return json(buildJsonObject { put("ok", true); put("version", "1.0.0") })

            // ---- dashboard ----
            p == "dashboard" -> return dashboard()

            // ---- search ----
            p == "search" -> return search(params["q"] ?: "")

            // ---- subjects ----
            p == "subjects" -> {
                val subs = db.readableDatabase.rawQuery("SELECT id, code, name, name_en FROM subjects ORDER BY code", null).use { c ->
                    val l = mutableListOf<JsonObject>()
                    while (c.moveToNext()) l.add(subjectJson(c.getString(0), c.getString(1), c.getString(2), c.str(3)))
                    l
                }
                return jsonArr(arr(subs))
            }

            // ---- courses ----
            p == "courses" -> {
                val where = mutableListOf<String>(); val args = mutableListOf<String>()
                if (params["kind"] == "USER") where.add("kind = 'USER'")
                if (params["subject"] != null) { where.add("subject_id = ?"); args.add(params["subject"]!!) }
                val q = params["q"]
                if (q != null) { where.add("title LIKE ?"); args.add("%$q%") }
                val sql = "SELECT id, subject_id, title, description, academic_level, category, difficulty FROM courses" +
                    (if (where.isNotEmpty()) " WHERE " + where.joinToString(" AND ") else "") + " ORDER BY title"
                val list = db.readableDatabase.rawQuery(sql, args.toTypedArray()).use { c ->
                    val l = mutableListOf<JsonObject>()
                    while (c.moveToNext()) l.add(courseJson(c.getString(0), c.str(1), c.getString(2), c.str(3), c.str(4), c.str(5), if (c.isNull(6)) null else c.getInt(6)))
                    l
                }
                return jsonArr(arr(list))
            }
            p == "courses" && method == "POST" -> return createCourse(body)
            seg.size == 3 && seg[0] == "courses" && seg[2] == "chapters" && method == "POST" -> return addChapter(seg[1], body)
            seg.size == 3 && seg[0] == "courses" && seg[2] == "knowledge-points" && method == "POST" -> return addKp(seg[1], body)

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
                return jsonArr(arr(list))
            }

            // ---- graph ----
            p == "graph/overview" -> return graphOverview()
            seg.size == 3 && seg[0] == "graph" && seg[1] == "node" -> return graphNode(seg[2])

            // ---- review ----
            p == "reviews/due" -> return reviewsDue()
            p == "reviews" && method == "POST" -> return addReview(body)
            seg.size == 3 && seg[0] == "reviews" && seg[2] == "review" && method == "POST" -> return rateReview(seg[1], body)
            p == "knowledge-points" -> return knowledgePointList()
            seg.size == 2 && seg[0] == "knowledge-points" -> return knowledgePointDetail(seg[1])

            // ---- flashcards (SM-2) ----
            p == "cards" && method == "GET" -> return jsonArr(cards.list())
            p == "cards/due" && method == "GET" -> return jsonArr(cards.listDue())
            p == "cards" && method == "POST" -> return cardCreate(body)
            seg.size == 3 && seg[0] == "cards" && seg[1] == "from-kp" && method == "POST" -> return created(cards.fromKnowledgePoint(seg[2]))
            seg.size == 3 && seg[0] == "cards" && seg[2] == "review" && method == "POST" -> return cardReview(seg[1], body)
            seg.size == 2 && seg[0] == "cards" && method == "PATCH" -> return cardUpdate(seg[1], body)
            seg.size == 2 && seg[0] == "cards" && method == "DELETE" -> return if (cards.delete(seg[1])) noContent() else notFound()

            // ---- markdown notes + wiki links ----
            p == "notes" && method == "GET" -> return jsonArr(notes.list(params["knowledge_point_id"]?.trim()?.takeIf { it.isNotEmpty() }))
            p == "notes/export/markdown" && method == "GET" -> return markdown(notes.exportAllMarkdown())
            p == "notes" && method == "POST" -> return noteCreate(body)
            seg.size == 3 && seg[0] == "notes" && seg[2] == "markdown" && method == "GET" -> return markdown(notes.exportOneMarkdown(seg[1]))
            seg.size == 2 && seg[0] == "notes" && method == "GET" -> return json(notes.detail(seg[1]))
            seg.size == 2 && seg[0] == "notes" && method == "PATCH" -> return noteUpdate(seg[1], body)
            seg.size == 2 && seg[0] == "notes" && method == "DELETE" -> {
                notes.delete(seg[1])
                return noContent()
            }

            // ---- focus ----
            p == "focus-tasks" && method == "GET" -> return focusList()
            p == "focus-tasks" && method == "POST" -> return focusCreate(body)
            p == "focus-tasks/active" -> {
                val t = focus.activeTask()
                return ok(if (t == null) "null" else focusJson(t).toString())
            }
            seg.size == 3 && seg[0] == "focus-tasks" && method == "GET" -> {
                val t = focus.getTask(seg[1])
                return ok(if (t == null) "null" else focusJson(t).toString())
            }
            seg.size == 3 && seg[0] == "focus-tasks" && method == "POST" -> return focusAction(seg[1], seg[2])

            // ---- research ----
            p == "research/biblio" && method == "GET" -> {
                val (count, bibtex) = research.bibtexLibrary()
                return json(buildJsonObject { put("count", count); put("bibtex", bibtex) })
            }
            p == "research/openalex" && method == "GET" -> return json(openAlexJson(research.lookupOpenAlex(params["doi"] ?: "")))
            p == "research/projects" && method == "GET" -> return researchList()
            p == "research/projects" && method == "POST" -> return researchCreate(body)
            seg.size == 4 && seg[0] == "research" && seg[1] == "projects" && seg[3] == "openalex" && method == "POST" ->
                return researchAddPaperOpenAlex(seg[2], body)
            seg.size == 4 && seg[0] == "research" && seg[1] == "projects" && seg[3] == "papers" && method == "POST" ->
                return researchAddPaper(seg[2], body)
            seg.size == 4 && seg[0] == "research" && seg[1] == "projects" && seg[3] == "records" && method == "POST" ->
                return researchAddRecord(seg[2], body)
            seg.size == 4 && seg[0] == "research" && seg[1] == "papers" && seg[3] == "bibtex" && method == "GET" -> {
                val bibtex = research.paperBibtex(seg[2]) ?: return notFound()
                return json(buildJsonObject { put("bibtex", bibtex) })
            }
            seg.size == 3 && seg[0] == "research" && seg[1] == "projects" && method == "GET" -> return researchDetail(seg[2])

            // ---- gamification / notifications / planner ----
            p == "gamification/overview" -> return gamification()
            p == "gamification/settings" && method == "PATCH" -> return updateGamification(body)
            p == "gamification/streak-freeze" && method == "POST" -> return gamification()
            p == "notifications" -> return notificationsList()
            p == "notifications/due" -> return generateNotifications()
            seg.size == 2 && seg[0] == "notifications" && method == "PATCH" -> return updateNotification(seg[1], body)
            p == "planner/today" -> return planToday()
            p == "planner/generate" && method == "POST" -> return generatePlan(body)
            seg.size == 3 && seg[0] == "planner" && seg[1] == "tasks" && method == "POST" -> return planComplete(seg[2])
            p == "ai" -> return json(buildJsonObject {
                put("config", buildJsonObject { put("configured", false) })
                put("usage", buildJsonObject { put("prompt", 0); put("completion", 0) })
            })
            p == "providers" -> return jsonArr(buildJsonArray {
                add(buildJsonObject { put("id", "bilibili"); put("name", "哔哩哔哩 Bilibili") })
            })
            p == "imports" -> return jsonArr(buildJsonArray { })

            // ---- 其余降级 ----
            else -> return jsonArr(buildJsonArray { })
        }
    }

    private fun dashboard(): Triple<Int, String, ByteArray> {
        val courseCount = db.countCourses()
        val kpCount = db.readableDatabase.rawQuery(
            "SELECT (SELECT COUNT(*) FROM course_kps) + (SELECT COUNT(*) FROM knowledge_points)",
            null
        ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
        val startOfDay = java.util.Calendar.getInstance().apply {
            set(java.util.Calendar.HOUR_OF_DAY, 0)
            set(java.util.Calendar.MINUTE, 0)
            set(java.util.Calendar.SECOND, 0)
            set(java.util.Calendar.MILLISECOND, 0)
        }.timeInMillis
        val totals = db.readableDatabase.rawQuery(
            "SELECT COALESCE(SUM(actual_duration_seconds), 0), COUNT(*) FROM focus_tasks WHERE status='COMPLETED'",
            null
        ).use { c -> if (c.moveToFirst()) c.getLong(0) to c.getInt(1) else 0L to 0 }
        val today = db.readableDatabase.rawQuery(
            "SELECT COALESCE(SUM(actual_duration_seconds), 0), COUNT(*) FROM focus_tasks WHERE status='COMPLETED' AND completed_at >= ?",
            arrayOf(startOfDay.toString())
        ).use { c -> if (c.moveToFirst()) c.getLong(0) to c.getInt(1) else 0L to 0 }
        val active = focus.activeTask()
        val progress = db.readableDatabase.rawQuery(
            "SELECT c.id, c.title, " +
                "(SELECT COUNT(*) FROM chapters ch WHERE ch.course_id = c.id) AS chs, " +
                "(SELECT COUNT(*) FROM course_kps kp WHERE kp.course_id = c.id) AS kps " +
                "FROM courses c WHERE c.id IN (SELECT course_id FROM chapters) OR c.id IN (SELECT course_id FROM course_kps)",
            null
        ).use { c ->
            val l = mutableListOf<JsonObject>()
            while (c.moveToNext()) l.add(buildJsonObject {
                put("course_id", c.getString(0)); put("title", c.getString(1))
                put("chapters", c.getInt(2)); put("knowledge_points", c.getInt(3))
            })
            l
        }
        val o = buildJsonObject {
            put("user", buildJsonObject {
                put("id", "user-default"); put("username", "learner"); put("display_name", "ScienceOS Learner")
            })
            put("today", buildJsonObject { put("focused_seconds", today.first); put("completed_tasks", today.second); put("xp_earned", 0) })
            put("streak_days", 0); put("total_focused_seconds", totals.first); put("total_completed_tasks", totals.second)
            put("course_count", courseCount); put("knowledge_point_count", kpCount)
            if (active != null) put("active_task", focusJson(active)) else put("active_task", JsonNull)
            put("current_course", JsonNull)
            put("recent_events", buildJsonArray { })
            put("course_progress", arr(progress))
        }
        return json(o)
    }

    private fun courseDetail(id: String): Triple<Int, String, ByteArray> {
        val c = db.readableDatabase.rawQuery("SELECT id, subject_id, title, description, academic_level, category, difficulty FROM courses WHERE id = ?", arrayOf(id)).use { cur ->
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
        val base = courseJson(c.getString(0), subjectId, title, c.str(3), c.str(4), c.str(5), if (c.isNull(6)) null else c.getInt(6))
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
            val l = mutableListOf<Pair<String, JsonObject>>()
            while (c.moveToNext()) l.add(c.getString(0) to subjectJson(c.getString(0), c.getString(1), c.getString(2), c.str(3)))
            l
        }
        val arr = buildJsonArray {
            for ((sid, subj) in subs) {
                val cats = db.readableDatabase.rawQuery(
                    "SELECT DISTINCT category, academic_level FROM courses WHERE subject_id = ? ORDER BY category",
                    arrayOf(sid)
                ).use { c ->
                    val l = mutableListOf<Pair<String, String>>()
                    while (c.moveToNext()) l.add((c.str(0) ?: "") to (c.str(1) ?: ""))
                    l
                }
                add(buildJsonObject {
                    put("subject", subj)
                    put("categories", buildJsonArray {
                        for ((cat, level) in cats) {
                            add(buildJsonObject {
                                put("category", cat); put("academic_level", level)
                                put("courses", buildJsonArray {
                                    db.readableDatabase.rawQuery(
                                        "SELECT id, subject_id, title, description, academic_level, category, difficulty FROM courses WHERE subject_id = ? AND category = ? ORDER BY title",
                                        arrayOf(sid, cat)
                                    ).use { c2 ->
                                        while (c2.moveToNext()) add(courseJson(c2.getString(0), c2.str(1), c2.getString(2), c2.str(3), c2.str(4), c2.str(5), if (c2.isNull(6)) null else c2.getInt(6)))
                                    }
                                })
                            })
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
        val course = db.readableDatabase.rawQuery("SELECT subject_id, title, academic_level FROM courses WHERE id = ?", arrayOf(id)).use { c ->
            if (c.moveToFirst()) c else null
        } ?: return notFound()
        val title = course.getString(1)
        val subjectId = course.str(0)
        val node = buildJsonObject {
            put("name", title); put("type", "course"); put("id", id)
            put("subject_name", db.subjectName(subjectId) ?: "")
            put("academic_level", course.str(2) ?: "")
        }
        val neighbors = db.readableDatabase.rawQuery(
            "SELECT source_type, source_id, target_type, target_id, relation_type, explanation FROM graph_edges " +
                "WHERE (source_type='course' AND source_id=?) OR (target_type='course' AND target_id=?)",
            arrayOf(id, id)
        ).use { cur ->
            val l = mutableListOf<JsonObject>()
            while (cur.moveToNext()) {
                val srcType = cur.getString(0); val srcId = cur.getString(1)
                val tgtType = cur.getString(2); val tgtId = cur.getString(3)
                val rel = cur.getString(4); val exp = cur.str(5)
                val isSource = srcId == id
                val nType = if (isSource) tgtType else srcType
                val nId = if (isSource) tgtId else srcId
                val nName = if (nType == "course") (db.courseTitle(nId) ?: nId) else (db.subjectName(nId) ?: nId)
                val nCode = if (nType == "course") {
                    db.readableDatabase.rawQuery("SELECT s.code FROM subjects s JOIN courses c ON c.subject_id = s.id WHERE c.id = ?", arrayOf(nId)).use { c2 -> if (c2.moveToFirst()) c2.getString(0) else null }
                } else {
                    db.readableDatabase.rawQuery("SELECT code FROM subjects WHERE id = ?", arrayOf(nId)).use { c2 -> if (c2.moveToFirst()) c2.getString(0) else null }
                }
                l.add(buildJsonObject {
                    put("direction", if (isSource) "out" else "in")
                    put("edge", buildJsonObject {
                        put("relation_type", rel)
                        put("explanation", if (exp == null) JsonNull else JsonPrimitive(exp))
                    })
                    put("neighbor", buildJsonObject {
                        put("type", nType); put("id", nId); put("name", nName)
                        put("subject_code", if (nCode == null) JsonNull else JsonPrimitive(nCode))
                    })
                })
            }
            l
        }
        return json(buildJsonObject { put("node", node); put("neighbors", buildJsonArray { neighbors.forEach { add(it) } }) })
    }

    private fun reviewsDue(): Triple<Int, String, ByteArray> {
        val due = review.dueReviews()
        val now = System.currentTimeMillis()
        val arr = buildJsonArray {
            due.forEach { r ->
                val retrievability = if (r.lastReview == null) 1.0 else {
                    val elapsedDays = ((now - r.lastReview) / 86400000.0).coerceAtLeast(0.0)
                    Math.exp(-elapsedDays / r.stabilityDays.coerceAtLeast(0.1)).coerceIn(0.0, 1.0)
                }
                add(buildJsonObject {
                    put("knowledge_point_id", r.knowledgePointId)
                    put("knowledge_point_name", r.name)
                    put("current_retrievability", retrievability)
                    put("mastery", buildJsonObject { put("overall", r.masteryOverall) })
                })
            }
        }
        return jsonArr(arr)
    }

    private fun focusJson(t: FocusTask): JsonObject = buildJsonObject {
        val now = System.currentTimeMillis()
        val elapsed = if (t.status == "IN_PROGRESS" && t.lastResumedAt != null) {
            ((now - t.lastResumedAt) / 1000L).toInt().coerceAtLeast(0)
        } else 0
        val remaining = (t.plannedDurationSeconds - t.accumulatedSeconds - elapsed).coerceAtLeast(0)
        put("id", t.id); put("title", t.title); put("status", t.status)
        put("task_type", "READING")
        put("planned_duration_seconds", t.plannedDurationSeconds); put("actual_duration_seconds", t.actualDurationSeconds)
        put("accumulated_seconds", t.accumulatedSeconds); put("interrupt_count", t.interruptCount)
        put("elapsed_seconds", t.accumulatedSeconds + elapsed)
        put("remaining_seconds", remaining)
        put("started_at", t.startedAt?.let { JsonPrimitive(it) } ?: JsonNull)
        put("last_resumed_at", t.lastResumedAt?.let { JsonPrimitive(it) } ?: JsonNull)
    }

    private fun focusList(): Triple<Int, String, ByteArray> {
        val arr = buildJsonArray { focus.listTasks().forEach { add(focusJson(it)) } }
        return jsonArr(arr)
    }

    private fun focusCreate(body: String): Triple<Int, String, ByteArray> {
        val title = extractJson(body, "title") ?: "专注"
        val seconds = extractJson(body, "planned_duration_seconds")?.toIntOrNull()
        val t = if (seconds != null) {
            focus.createTaskSeconds(title, seconds)
        } else {
            val minutes = extractJson(body, "planned_minutes")?.toIntOrNull() ?: 25
            focus.createTask(title, minutes)
        }
        return json(focusJson(t))
    }

    private fun focusAction(id: String, action: String): Triple<Int, String, ByteArray> {
        val changed = when (action) {
            "start" -> focus.start(id)
            "pause" -> focus.pause(id)
            "resume" -> focus.resume(id)
            "complete" -> focus.complete(id)
            "interrupt" -> focus.interrupt(id)
            "abandon" -> focus.abandon(id)
            else -> return badRequest("unknown focus action: $action")
        }
        val t = focus.getTask(id) ?: return notFound()
        if (!changed) return conflict("cannot $action a ${t.status} task")
        return ok(focusJson(t).toString())
    }

    private fun researchList(): Triple<Int, String, ByteArray> {
        val projects = research.listProjects()
        val arr = buildJsonArray {
            projects.forEach { p -> add(buildJsonObject {
                put("id", p.id); put("title", p.title); put("status", p.status); put("progress", p.progress)
                put("research_question", JsonNull)
            }) }
        }
        return jsonArr(arr)
    }

    private fun researchCreate(body: String): Triple<Int, String, ByteArray> {
        val title = extractJson(body, "title") ?: "项目"
        val q = extractJson(body, "research_question") ?: ""
        val subjectIds = extractJsonArray(body, "subject_ids")
        val kpIds = extractJsonArray(body, "knowledge_point_ids")
        val p = research.createProject(title, q)
        if (subjectIds.isNotEmpty() || kpIds.isNotEmpty()) {
            val sj = buildJsonArray { subjectIds.forEach { add(it) } }.toString()
            val kj = buildJsonArray { kpIds.forEach { add(it) } }.toString()
            db.writableDatabase.execSQL(
                "UPDATE research_projects SET subject_ids_json = ?, knowledge_point_ids_json = ? WHERE id = ?",
                arrayOf<Any?>(sj, kj, p.id)
            )
        }
        return json(buildJsonObject { put("id", p.id); put("title", p.title); put("status", p.status) })
    }

    private fun parseStringList(text: String?): List<String> {
        if (text.isNullOrBlank()) return emptyList()
        return try {
            val el = Json.parseToJsonElement(text)
            if (el !is JsonArray) emptyList()
            else el.mapNotNull { if (it is JsonPrimitive && it !is JsonNull) it.content else null }
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun researchDetail(id: String): Triple<Int, String, ByteArray> {
        val p = db.readableDatabase.rawQuery(
            "SELECT id, title, description, research_question, hypothesis, method, results, conclusion, status, progress, subject_ids_json, knowledge_point_ids_json FROM research_projects WHERE id = ?",
            arrayOf(id)
        ).use { c -> if (c.moveToFirst()) c else null } ?: return notFound()
        val papers = db.readableDatabase.rawQuery("SELECT id, title, authors, year, journal, doi, url, abstract FROM research_papers WHERE project_id = ? ORDER BY rowid DESC", arrayOf(id)).use { c ->
            val l = mutableListOf<JsonObject>()
            while (c.moveToNext()) l.add(buildJsonObject {
                put("id", c.getString(0)); put("title", c.getString(1))
                put("project_id", id)
                put("authors", if (c.isNull(2)) JsonNull else JsonPrimitive(c.getString(2)))
                put("year", if (c.isNull(3)) JsonNull else JsonPrimitive(c.getInt(3)))
                put("journal", if (c.isNull(4)) JsonNull else JsonPrimitive(c.getString(4)))
                put("doi", if (c.isNull(5)) JsonNull else JsonPrimitive(c.getString(5)))
                put("url", if (c.isNull(6)) JsonNull else JsonPrimitive(c.getString(6)))
                put("abstract", if (c.isNull(7)) JsonNull else JsonPrimitive(c.getString(7)))
                put("reading_status", "TODO")
            })
            l
        }
        val records = db.readableDatabase.rawQuery("SELECT id, record_type, title, content, formula_latex FROM research_records WHERE project_id = ? ORDER BY rowid DESC", arrayOf(id)).use { c ->
            val l = mutableListOf<JsonObject>()
            while (c.moveToNext()) l.add(buildJsonObject {
                put("id", c.getString(0)); put("record_type", c.getString(1)); put("title", c.getString(2))
                put("project_id", id)
                put("content", if (c.isNull(3)) JsonNull else JsonPrimitive(c.getString(3)))
                put("formula_latex", if (c.isNull(4)) JsonNull else JsonPrimitive(c.getString(4)))
            })
            l
        }
        val subjectsJson = parseStringList(p.str(10)).mapNotNull { sid ->
            val name = db.readableDatabase.rawQuery("SELECT name FROM subjects WHERE id = ?", arrayOf(sid)).use { c -> if (c.moveToFirst()) c.getString(0) else null }
                ?: return@mapNotNull null
            buildJsonObject { put("id", sid); put("name", name) }
        }
        val kpsJson = parseStringList(p.str(11)).mapNotNull { kid ->
            val name = db.readableDatabase.rawQuery("SELECT name FROM course_kps WHERE id = ?", arrayOf(kid)).use { c -> if (c.moveToFirst()) c.getString(0) else null }
                ?: db.readableDatabase.rawQuery("SELECT name FROM knowledge_points WHERE id = ?", arrayOf(kid)).use { c -> if (c.moveToFirst()) c.getString(0) else null }
                ?: return@mapNotNull null
            buildJsonObject { put("id", kid); put("name", name) }
        }
        return json(buildJsonObject {
            put("id", p.getString(0)); put("title", p.getString(1))
            put("description", if (p.isNull(2)) JsonNull else JsonPrimitive(p.getString(2)))
            put("research_question", if (p.isNull(3)) JsonNull else JsonPrimitive(p.getString(3)))
            put("hypothesis", if (p.isNull(4)) JsonNull else JsonPrimitive(p.getString(4)))
            put("method", if (p.isNull(5)) JsonNull else JsonPrimitive(p.getString(5)))
            put("results", if (p.isNull(6)) JsonNull else JsonPrimitive(p.getString(6)))
            put("conclusion", if (p.isNull(7)) JsonNull else JsonPrimitive(p.getString(7)))
            put("status", p.getString(8)); put("progress", p.getDouble(9))
            put("subjects", buildJsonArray { subjectsJson.forEach { add(it) } })
            put("knowledge_points", buildJsonArray { kpsJson.forEach { add(it) } })
            put("papers", buildJsonArray { papers.forEach { add(it) } })
            put("records", buildJsonArray { records.forEach { add(it) } })
        })
    }

    private fun gamification(): Triple<Int, String, ByteArray> {
        val goal = getSetting("daily_goal_minutes")?.toIntOrNull() ?: 30
        val enabled = getSetting("gamification_enabled")?.toIntOrNull() ?: 1
        return json(buildJsonObject {
            put("stats", buildJsonObject {
                put("xp_total", 0); put("level", 1); put("streak_current", 0); put("streak_best", 0)
                put("daily_goal_minutes", goal); put("gamification_enabled", enabled)
            })
            put("progress_to_next_level", buildJsonObject { put("current_xp", 0); put("next_level_xp", 100); put("percent", 0) })
            put("subject_stats", buildJsonArray { })
            put("heatmap", buildJsonObject { })
            put("achievements", buildJsonObject {
                put("unlocked", buildJsonArray { })
                put("locked", buildJsonArray { })
            })
            put("weekly_challenge", buildJsonObject { put("percent", 0); put("earned_xp", 0); put("target_xp", 0) })
            put("monthly_challenge", buildJsonObject { put("percent", 0); put("earned_xp", 0); put("target_xp", 0) })
        })
    }

    private fun search(q: String): Triple<Int, String, ByteArray> {
        if (q.isBlank()) return json(buildJsonObject {
            put("courses", buildJsonArray { }); put("knowledge_points", buildJsonArray { })
        })
        val like = "%$q%"
        val courses = db.readableDatabase.rawQuery(
            "SELECT id, subject_id, title, description, academic_level, category, difficulty FROM courses WHERE title LIKE ? ORDER BY title LIMIT 20",
            arrayOf(like)
        ).use { c ->
            val l = mutableListOf<JsonObject>()
            while (c.moveToNext()) l.add(courseJson(c.getString(0), c.str(1), c.getString(2), c.str(3), c.str(4), c.str(5), if (c.isNull(6)) null else c.getInt(6)))
            l
        }
        val kps = db.readableDatabase.rawQuery(
            "SELECT id, course_id, name, name_en, difficulty, definition, formula_latex FROM course_kps WHERE name LIKE ? ORDER BY name LIMIT 20",
            arrayOf(like)
        ).use { c ->
            val l = mutableListOf<JsonObject>()
            while (c.moveToNext()) l.add(buildJsonObject {
                put("id", c.getString(0)); put("course_id", c.str(1) ?: ""); put("name", c.getString(2))
                put("name_en", if (c.isNull(3)) JsonNull else JsonPrimitive(c.getString(3)))
                put("definition", if (c.isNull(5)) JsonNull else JsonPrimitive(c.getString(5)))
                put("formula_latex", if (c.isNull(6)) JsonNull else JsonPrimitive(c.getString(6)))
            })
            l
        }
        return json(buildJsonObject { put("courses", arr(courses)); put("knowledge_points", arr(kps)) })
    }

    private fun createCourse(body: String): Triple<Int, String, ByteArray> {
        val title = extractJson(body, "title") ?: "未命名课程"
        val subjectId = extractJson(body, "subject")?.let { code ->
            db.readableDatabase.rawQuery("SELECT id FROM subjects WHERE code = ?", arrayOf(code)).use { c -> if (c.moveToFirst()) c.getString(0) else null }
        }
        val level = extractJson(body, "academic_level")
        val desc = extractJson(body, "description")
        val difficulty = extractJson(body, "difficulty")?.toIntOrNull()?.coerceIn(1, 5)
        val id = UUID.randomUUID().toString()
        db.writableDatabase.execSQL(
            "INSERT INTO courses (id, subject_id, title, academic_level, category, kind, description, difficulty) VALUES (?,?,?,?,?,?,?,?)",
            arrayOf<Any?>(id, subjectId, title, level, null, "USER", desc, difficulty)
        )
        return json(courseJson(id, subjectId, title, desc, level, null, difficulty))
    }

    private fun addChapter(courseId: String, body: String): Triple<Int, String, ByteArray> {
        val title = extractJson(body, "title") ?: "章节"
        val pos = db.readableDatabase.rawQuery("SELECT COALESCE(MAX(position),0)+1 FROM chapters WHERE course_id = ?", arrayOf(courseId)).use { c -> if (c.moveToFirst()) c.getInt(0) else 1 }
        val id = UUID.randomUUID().toString()
        db.writableDatabase.execSQL("INSERT INTO chapters (id, course_id, title, position) VALUES (?,?,?,?)", arrayOf<Any?>(id, courseId, title, pos))
        return json(buildJsonObject { put("id", id); put("course_id", courseId); put("title", title); put("position", pos) })
    }

    private fun addKp(courseId: String, body: String): Triple<Int, String, ByteArray> {
        val name = extractJson(body, "name") ?: "知识点"
        val chapterId = extractJson(body, "chapter_id")
        val difficulty = extractJson(body, "difficulty")?.toIntOrNull()
        val definition = extractJson(body, "definition")
        val formula = extractJson(body, "formula_latex")
        val id = UUID.randomUUID().toString()
        db.writableDatabase.execSQL(
            "INSERT INTO course_kps (id, course_id, chapter_id, name, name_en, difficulty, definition, formula_latex, common_mistakes) VALUES (?,?,?,?,?,?,?,?,?)",
            arrayOf<Any?>(id, courseId, chapterId, name, null, difficulty, definition, formula, null)
        )
        return json(buildJsonObject { put("id", id); put("course_id", courseId); put("name", name) })
    }

    private fun knowledgePointList(): Triple<Int, String, ByteArray> {
        val kps = db.readableDatabase.rawQuery(
            "SELECT id, course_id, name, name_en, difficulty, definition, formula_latex FROM course_kps ORDER BY name",
            null
        ).use { c ->
            val l = mutableListOf<JsonObject>()
            while (c.moveToNext()) l.add(buildJsonObject {
                put("id", c.getString(0)); put("course_id", c.str(1) ?: ""); put("name", c.getString(2))
                put("name_en", if (c.isNull(3)) JsonNull else JsonPrimitive(c.getString(3)))
                put("difficulty", if (c.isNull(4)) JsonNull else JsonPrimitive(c.getInt(4)))
                put("definition", if (c.isNull(5)) JsonNull else JsonPrimitive(c.getString(5)))
                put("formula_latex", if (c.isNull(6)) JsonNull else JsonPrimitive(c.getString(6)))
            })
            l
        }
        return jsonArr(arr(kps))
    }

    private fun knowledgePointDetail(id: String): Triple<Int, String, ByteArray> {
        val kp = db.readableDatabase.rawQuery(
            "SELECT id, course_id, chapter_id, name, name_en, difficulty, definition, formula_latex, common_mistakes FROM course_kps WHERE id = ?",
            arrayOf(id)
        ).use { c -> if (c.moveToFirst()) c else null } ?: return notFound()
        return json(buildJsonObject {
            put("id", kp.getString(0)); put("course_id", kp.str(1) ?: ""); put("chapter_id", kp.str(2) ?: "")
            put("name", kp.getString(3))
            put("name_en", if (kp.isNull(4)) JsonNull else JsonPrimitive(kp.getString(4)))
            put("difficulty", if (kp.isNull(5)) JsonNull else JsonPrimitive(kp.getInt(5)))
            put("definition", if (kp.isNull(6)) JsonNull else JsonPrimitive(kp.getString(6)))
            put("formula_latex", if (kp.isNull(7)) JsonNull else JsonPrimitive(kp.getString(7)))
            put("common_mistakes", if (kp.isNull(8)) JsonNull else JsonPrimitive(kp.getString(8)))
            put("academic_level", JsonNull); put("review_status", "DRAFT"); put("content_version", 1)
            put("rigorous_definition", JsonNull); put("conditions", JsonNull)
            put("physics_meaning", JsonNull); put("chemistry_meaning", JsonNull); put("dimension", JsonNull)
            put("derivation", JsonNull); put("proof", JsonNull); put("example", JsonNull)
            put("exercise", JsonNull); put("application", JsonNull)
            put("variables_json", JsonNull); put("units_json", JsonNull); put("references_json", JsonNull); put("textbooks_json", JsonNull)
        })
    }

    private fun knowledgePointExists(id: String): Boolean = db.readableDatabase.rawQuery(
        "SELECT 1 FROM course_kps WHERE id = ? UNION ALL SELECT 1 FROM knowledge_points WHERE id = ? LIMIT 1",
        arrayOf(id, id)
    ).use { it.moveToFirst() }

    private fun addReview(body: String): Triple<Int, String, ByteArray> {
        val kpId = extractJson(body, "knowledge_point_id") ?: return badRequest("knowledge_point_id is required")
        if (!knowledgePointExists(kpId)) return notFound()
        review.addReview(kpId)
        return json(buildJsonObject { put("ok", true) })
    }

    private fun rateReview(kpId: String, body: String): Triple<Int, String, ByteArray> {
        val rating = extractJson(body, "rating")?.toIntOrNull() ?: 3
        if (rating !in 1..4) return badRequest("rating must be 1..4")
        if (!knowledgePointExists(kpId)) return notFound()
        review.addReview(kpId)
        review.review(kpId, rating)
        return json(buildJsonObject { put("ok", true) })
    }

    private fun getSetting(key: String): String? = db.readableDatabase.rawQuery("SELECT value FROM app_settings WHERE key = ?", arrayOf(key)).use { c -> if (c.moveToFirst()) c.getString(0) else null }

    private fun setSetting(key: String, value: String) {
        db.writableDatabase.execSQL("INSERT OR REPLACE INTO app_settings (key, value) VALUES (?,?)", arrayOf<Any?>(key, value))
    }

    private fun updateGamification(body: String): Triple<Int, String, ByteArray> {
        extractJson(body, "daily_goal_minutes")?.let { setSetting("daily_goal_minutes", it) }
        extractJson(body, "gamification_enabled")?.let { setSetting("gamification_enabled", if (it == "true") "1" else "0") }
        return gamification()
    }

    private fun planTasksJson(): List<JsonObject> = db.readableDatabase.rawQuery(
        "SELECT id, task_type, ref_id, title, estimated_minutes, priority, priority_reason, status, position FROM plan_tasks ORDER BY position",
        null
    ).use { c ->
        val l = mutableListOf<JsonObject>()
        while (c.moveToNext()) l.add(buildJsonObject {
            put("id", c.getString(0)); put("task_type", c.getString(1)); put("ref_id", c.str(2) ?: "")
            put("title", c.getString(3)); put("estimated_minutes", c.getInt(4)); put("priority", c.getInt(5))
            put("priority_reason", c.str(6) ?: ""); put("status", c.getString(7)); put("position", c.getInt(8))
        })
        l
    }

    private fun planToday(): Triple<Int, String, ByteArray> = json(buildJsonObject {
        put("id", ""); put("plan_date", "today"); put("available_minutes", 60); put("status", "ACTIVE")
        put("tasks", buildJsonArray { planTasksJson().forEach { add(it) } })
    })

    private fun generatePlan(body: String): Triple<Int, String, ByteArray> {
        val minutes = extractJson(body, "available_minutes")?.toIntOrNull() ?: 60
        val targetId = extractJson(body, "target_course_id")
        db.writableDatabase.execSQL("DELETE FROM plan_tasks")
        val courseIds = mutableListOf<String>()
        if (targetId != null) {
            courseIds.add(targetId)
            db.readableDatabase.rawQuery("SELECT source_id FROM graph_edges WHERE relation_type='PREREQUISITE_OF' AND target_type='course' AND target_id=? LIMIT 4", arrayOf(targetId)).use { c ->
                while (c.moveToNext()) courseIds.add(c.getString(0))
            }
        } else {
            db.readableDatabase.rawQuery("SELECT id FROM courses WHERE category='微积分' LIMIT 4", null).use { c ->
                while (c.moveToNext()) courseIds.add(c.getString(0))
            }
        }
        val perTask = if (courseIds.isEmpty()) minutes else (minutes / courseIds.size).coerceAtLeast(5)
        var pos = 1
        for (cid in courseIds.take(6)) {
            val title = db.courseTitle(cid) ?: continue
            db.writableDatabase.execSQL(
                "INSERT INTO plan_tasks (id, task_type, ref_id, title, estimated_minutes, priority, priority_reason, status, position, plan_date) VALUES (?,?,?,?,?,?,?,?,?,?)",
                arrayOf<Any?>(UUID.randomUUID().toString(), "LEARN", cid, "学习：$title", perTask, pos, "先修路径", "PENDING", pos, "today")
            )
            pos++
        }
        return planToday()
    }

    private fun planComplete(id: String): Triple<Int, String, ByteArray> {
        val status = db.readableDatabase.rawQuery(
            "SELECT status FROM plan_tasks WHERE id = ?", arrayOf(id)
        ).use { c -> if (c.moveToFirst()) c.getString(0) else null } ?: return notFound()
        if (status != "PENDING") return conflict("task is already $status")
        db.writableDatabase.execSQL("UPDATE plan_tasks SET status = 'DONE' WHERE id = ?", arrayOf<Any?>(id))
        return planToday()
    }

    private fun notificationsList(): Triple<Int, String, ByteArray> {
        val list = db.readableDatabase.rawQuery("SELECT id, type, title, body, action_type, status FROM notifications ORDER BY rowid DESC LIMIT 20", null).use { c ->
            val l = mutableListOf<JsonObject>()
            while (c.moveToNext()) l.add(buildJsonObject {
                put("id", c.getString(0)); put("type", c.getString(1)); put("title", c.getString(2))
                put("body", if (c.isNull(3)) JsonNull else JsonPrimitive(c.getString(3)))
                put("action_type", if (c.isNull(4)) JsonNull else JsonPrimitive(c.getString(4)))
                put("status", c.getString(5))
            })
            l
        }
        return jsonArr(arr(list))
    }

    private fun generateNotifications(): Triple<Int, String, ByteArray> {
        val goal = getSetting("daily_goal_minutes")?.toIntOrNull() ?: 30
        val focusedMin = (db.todayCompletedSeconds() / 60).toInt()
        val today = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(java.util.Date())
        val exists = db.readableDatabase.rawQuery(
            "SELECT id FROM notifications WHERE type = 'daily' " +
                "AND date(created_at / 1000, 'unixepoch', 'localtime') = ? LIMIT 1",
            arrayOf(today)
        ).use { it.moveToFirst() }
        if (!exists && focusedMin < goal) {
            val id = UUID.randomUUID().toString()
            db.writableDatabase.execSQL(
                "INSERT INTO notifications (id, type, title, body, action_type, status, created_at) VALUES (?,?,?,?,?,?,?)",
                arrayOf<Any?>(id, "daily", "每日学习提醒", "今日已专注 $focusedMin 分钟，目标 $goal 分钟。", "START_NOW", "UNREAD", System.currentTimeMillis())
            )
        }
        return notificationsList()
    }

    private fun updateNotification(id: String, body: String): Triple<Int, String, ByteArray> {
        val status = extractJson(body, "status") ?: "READ"
        if (status != "READ" && status != "UNREAD") return badRequest("status must be READ or UNREAD")
        val exists = db.readableDatabase.rawQuery("SELECT id FROM notifications WHERE id = ?", arrayOf(id)).use { it.moveToFirst() }
        if (!exists) return notFound()
        db.writableDatabase.execSQL("UPDATE notifications SET status = ? WHERE id = ?", arrayOf<Any?>(status, id))
        return json(buildJsonObject { put("id", id); put("status", status) })
    }

    // ---------- web feature helpers: cards / notes / OpenAlex / BibTeX ----------

    private fun bodyObject(body: String): JsonObject = jsonObjectOf(body) ?: buildJsonObject { }

    private fun cardCreate(body: String): Triple<Int, String, ByteArray> =
        created(cards.create(bodyObject(body)))

    private fun cardUpdate(id: String, body: String): Triple<Int, String, ByteArray> =
        json(cards.update(id, bodyObject(body)))

    private fun cardReview(id: String, body: String): Triple<Int, String, ByteArray> {
        val el = bodyObject(body)["rating"]
        val rating = (el as? JsonPrimitive)?.takeIf { it !is JsonNull }?.content?.toIntOrNull()
            ?: throw ApiProblem(400, "rating must be 1..4")
        return json(cards.review(id, rating))
    }

    private fun noteCreate(body: String): Triple<Int, String, ByteArray> =
        created(notes.create(bodyObject(body)))

    private fun noteUpdate(id: String, body: String): Triple<Int, String, ByteArray> =
        json(notes.update(id, bodyObject(body)))

    private fun nullableStringJson(value: String?): JsonElement =
        if (value == null) JsonNull else JsonPrimitive(value)

    private fun nullableIntJson(value: Int?): JsonElement =
        if (value == null) JsonNull else JsonPrimitive(value)

    private fun openAlexJson(meta: OpenAlexMeta): JsonObject = buildJsonObject {
        put("title", meta.title)
        put("authors", nullableStringJson(meta.authors))
        put("year", nullableIntJson(meta.year))
        put("journal", nullableStringJson(meta.journal))
        put("doi", nullableStringJson(meta.doi))
        put("url", nullableStringJson(meta.url))
        put("abstract", nullableStringJson(meta.abstract))
        put("openalex_id", nullableStringJson(meta.openalexId))
        put("cited_by_count", nullableIntJson(meta.citedByCount))
    }

    private fun paperJson(projectId: String, p: ResearchPaper, url: String?, abstract: String?): JsonObject = buildJsonObject {
        put("id", p.id)
        put("project_id", projectId)
        put("title", p.title)
        put("authors", nullableStringJson(p.authors))
        put("year", nullableIntJson(p.year))
        put("journal", nullableStringJson(p.journal))
        put("doi", nullableStringJson(p.doi))
        put("url", nullableStringJson(url))
        put("abstract", nullableStringJson(abstract))
        put("reading_status", "TODO")
    }

    private fun researchAddPaper(projectId: String, body: String): Triple<Int, String, ByteArray> {
        if (!research.projectExists(projectId)) return notFound()
        val obj = bodyObject(body)
        val title = obj.stringOrNull("title")?.trim()
        if (title.isNullOrEmpty()) throw ApiProblem(400, "title is required")
        val authors = obj.optStringField("authors")
        val yearEl = obj["year"]
        val year = if (yearEl == null || yearEl is JsonNull) null
        else (yearEl as? JsonPrimitive)?.content?.trim()?.takeIf { it.isNotEmpty() }
        val journal = obj.optStringField("journal")
        val doi = obj.optStringField("doi")
        val url = obj.optStringField("url")
        val abstract = obj.optStringField("abstract")
        val p = research.addPaperFull(projectId, title, authors, year, journal, doi, url, abstract)
        return created(paperJson(projectId, p, url, abstract))
    }

    private fun researchAddPaperOpenAlex(projectId: String, body: String): Triple<Int, String, ByteArray> {
        if (!research.projectExists(projectId)) return notFound()
        val obj = bodyObject(body)
        val meta = research.lookupOpenAlex(obj.stringOrNull("doi") ?: "")
        val p = research.addPaperFull(
            projectId, meta.title, meta.authors, meta.year?.toString(), meta.journal,
            meta.doi, meta.url, meta.abstract
        )
        return created(paperJson(projectId, p, meta.url, meta.abstract))
    }

    private fun researchAddRecord(projectId: String, body: String): Triple<Int, String, ByteArray> {
        if (!research.projectExists(projectId)) return notFound()
        val obj = bodyObject(body)
        val title = obj.stringOrNull("title")?.trim()
        if (title.isNullOrEmpty()) throw ApiProblem(400, "title is required")
        val type = obj.stringOrNull("record_type")?.trim()?.takeIf { it.isNotEmpty() } ?: "NOTE"
        val content = obj.optStringField("content") ?: ""
        val formula = obj.optStringField("formula_latex") ?: ""
        val r = research.addRecord(projectId, type, title, content, formula)
        return created(buildJsonObject {
            put("id", r.id)
            put("project_id", projectId)
            put("record_type", r.recordType)
            put("title", r.title)
            put("content", nullableStringJson(r.content))
            put("formula_latex", nullableStringJson(r.formulaLatex))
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

    private fun jsonObjectOf(body: String): JsonObject? {
        if (body.isBlank()) return null
        return try {
            Json.parseToJsonElement(body).jsonObject
        } catch (_: Exception) {
            null
        }
    }

    private fun extractJson(body: String, key: String): String? {
        val el = jsonObjectOf(body)?.get(key) ?: return null
        return when {
            el is JsonNull -> null
            el is JsonPrimitive -> el.content
            else -> null
        }
    }

    private fun extractJsonArray(body: String, key: String): List<String> {
        val el = jsonObjectOf(body)?.get(key) ?: return emptyList()
        if (el !is JsonArray) return emptyList()
        return el.mapNotNull { if (it is JsonPrimitive && it !is JsonNull) it.content else null }
    }

    companion object {
        private const val TAG = "ScienceOS"
        private const val MAX_HEADER_BYTES = 16 * 1024
        private const val MAX_BODY_BYTES = 1024 * 1024
    }
}

package scienceos

import android.database.Cursor
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.Locale
import java.util.UUID

data class OpenAlexMeta(
    val title: String,
    val authors: String?,
    val year: Int?,
    val journal: String?,
    val doi: String?,
    val url: String?,
    val abstract: String?,
    val openalexId: String?,
    val citedByCount: Int?,
)

/** 科研工作台存储（自包含 CRUD + OpenAlex DOI 元数据 + BibTeX 导出）。 */
class ResearchStore(private val db: LocalDb) {

    fun createProject(title: String, question: String): ResearchProject {
        val id = UUID.randomUUID().toString()
        db.writableDatabase.execSQL(
            "INSERT INTO research_projects (id, title, research_question) VALUES (?,?,?)",
            arrayOf<Any?>(id, title, question.ifBlank { null })
        )
        return getProject(id)!!
    }

    fun listProjects(): List<ResearchProject> {
        val out = mutableListOf<ResearchProject>()
        db.readableDatabase.rawQuery("SELECT id, title, description, status, progress FROM research_projects ORDER BY rowid DESC", null).use { c ->
            while (c.moveToNext()) out.add(ResearchProject(c.getString(0), c.getString(1), c.str(2), c.getString(3), c.getDouble(4)))
        }
        return out
    }

    fun projectExists(id: String): Boolean = getProject(id) != null

    fun projectDetail(id: String): ResearchProjectDetail? {
        val p = getProject(id) ?: return null
        val papers = mutableListOf<ResearchPaper>()
        db.readableDatabase.rawQuery("SELECT id, title, authors, year, journal, doi FROM research_papers WHERE project_id=?", arrayOf(id)).use { c ->
            while (c.moveToNext()) papers.add(ResearchPaper(c.getString(0), c.getString(1), c.str(2), if (c.isNull(3)) null else c.getInt(3), c.str(4), c.str(5)))
        }
        val records = mutableListOf<ResearchRecord>()
        db.readableDatabase.rawQuery("SELECT id, record_type, title, content, formula_latex FROM research_records WHERE project_id=?", arrayOf(id)).use { c ->
            while (c.moveToNext()) records.add(ResearchRecord(c.getString(0), c.getString(1), c.getString(2), c.str(3), c.str(4)))
        }
        return ResearchProjectDetail(p, papers, records)
    }

    fun addPaper(projectId: String, title: String, authors: String, year: String, journal: String): ResearchPaper =
        addPaperFull(projectId, title, authors, year, journal, null, null, null)

    fun addPaperFull(
        projectId: String,
        title: String,
        authors: String?,
        year: String?,
        journal: String?,
        doi: String?,
        url: String?,
        abstract: String?,
    ): ResearchPaper {
        val id = UUID.randomUUID().toString()
        val y = year?.trim()?.toIntOrNull()
        val clean = { s: String? -> s?.trim()?.takeIf { it.isNotEmpty() } }
        db.writableDatabase.execSQL(
            "INSERT INTO research_papers (id, project_id, title, authors, year, journal, doi, url, abstract) VALUES (?,?,?,?,?,?,?,?,?)",
            arrayOf<Any?>(id, projectId, title.trim(), clean(authors), y, clean(journal), clean(doi), clean(url), clean(abstract))
        )
        return ResearchPaper(id, title.trim(), clean(authors), y, clean(journal), clean(doi))
    }

    fun addRecord(projectId: String, type: String, title: String, content: String, formulaLatex: String = ""): ResearchRecord {
        val id = UUID.randomUUID().toString()
        db.writableDatabase.execSQL(
            "INSERT INTO research_records (id, project_id, record_type, title, content, formula_latex) VALUES (?,?,?,?,?,?)",
            arrayOf<Any?>(id, projectId, type, title, content.ifBlank { null }, formulaLatex.ifBlank { null })
        )
        return ResearchRecord(id, type, title, content.ifBlank { null }, formulaLatex.ifBlank { null })
    }

    // ---------- BibTeX ----------

    private data class BibPaper(
        val id: String,
        val title: String,
        val authors: String?,
        val year: Int?,
        val journal: String?,
        val doi: String?,
        val url: String?,
    )

    private fun readBib(c: Cursor): BibPaper = BibPaper(
        id = c.getString(0),
        title = c.getString(1),
        authors = c.str(2),
        year = if (c.isNull(3)) null else c.getInt(3),
        journal = c.str(4),
        doi = c.str(5),
        url = c.str(6),
    )

    private fun getBibPaper(id: String): BibPaper? = db.readableDatabase.rawQuery(
        "SELECT id, title, authors, year, journal, doi, url FROM research_papers WHERE id = ?", arrayOf(id)
    ).use { c -> if (c.moveToFirst()) readBib(c) else null }

    private fun allBibPapers(): List<BibPaper> {
        val out = mutableListOf<BibPaper>()
        db.readableDatabase.rawQuery(
            "SELECT id, title, authors, year, journal, doi, url FROM research_papers ORDER BY year DESC, rowid DESC", null
        ).use { c -> while (c.moveToNext()) out.add(readBib(c)) }
        return out
    }

    private fun sanitizeKey(s: String): String =
        s.trim().replace(Regex("[^\\p{L}\\p{N}]"), "").lowercase(Locale.ROOT).take(20)

    private fun firstAuthorSurname(authors: String?): String {
        if (authors.isNullOrBlank()) return "unknown"
        val first = authors.split(Regex(",| and |;|&"))[0]
            .replace(Regex("\\bet al\\.?", RegexOption.IGNORE_CASE), "")
            .trim()
        val parts = first.split(Regex("\\s+")).filter { it.isNotEmpty() }
        if (parts.isEmpty()) return "unknown"
        return sanitizeKey(parts.last()).ifEmpty { "unknown" }
    }

    private fun bibtexEntry(paper: BibPaper, keySuffix: String = ""): String {
        val baseKey = firstAuthorSurname(paper.authors) + (paper.year?.toString() ?: "")
        val key = (baseKey.ifEmpty { sanitizeKey(paper.title) }.ifEmpty { "ref${paper.id.take(8)}" }) + keySuffix
        val fields = mutableListOf<String>()
        paper.authors?.let { fields.add("  author = {$it}") }
        if (paper.title.isNotBlank()) fields.add("  title = {${paper.title}}")
        paper.journal?.let { fields.add("  journal = {$it}") }
        paper.year?.let { fields.add("  year = {$it}") }
        paper.doi?.let { fields.add("  doi = {$it}") }
        paper.url?.let { fields.add("  url = {$it}") }
        return "@article{$key,\n${fields.joinToString(",\n")}\n}"
    }

    fun paperBibtex(id: String): String? = getBibPaper(id)?.let { bibtexEntry(it) }

    fun bibtexLibrary(): Pair<Int, String> {
        val papers = allBibPapers()
        val used = mutableMapOf<String, Int>()
        val entries = papers.map { paper ->
            val baseKey = firstAuthorSurname(paper.authors) + (paper.year?.toString() ?: "")
            val seen = used[baseKey] ?: 0
            used[baseKey] = seen + 1
            val suffix = if (seen > 0) ('a' + ((seen - 1) % 26)).toString() + (if (seen > 26) (seen / 26).toString() else "") else ""
            bibtexEntry(paper, suffix)
        }
        return papers.size to entries.joinToString("\n\n")
    }

    // ---------- OpenAlex ----------

    private fun normalizeDoi(input: String): String {
        var doi = input.trim()
        if (doi.isEmpty()) throw ApiProblem(400, "doi is required")
        doi = doi.replace(Regex("^https?://(?:dx\\.)?doi\\.org/", RegexOption.IGNORE_CASE), "")
        doi = doi.replace(Regex("^doi:\\s*", RegexOption.IGNORE_CASE), "")
        doi = doi.replace(Regex("[?#].*$"), "").trim()
        if (!Regex("^10\\.\\d{4,9}/\\S+$").matches(doi)) throw ApiProblem(400, "invalid DOI format")
        return doi
    }

    private fun reconstructAbstract(el: kotlinx.serialization.json.JsonElement?): String? {
        val obj = el as? JsonObject ?: return null
        var maxPos = -1
        for ((_, positionsEl) in obj) {
            val arr = positionsEl as? JsonArray ?: continue
            for (p in arr) {
                val n = (p as? JsonPrimitive)?.content?.toIntOrNull() ?: continue
                if (n >= 0 && n > maxPos) maxPos = n
            }
        }
        if (maxPos < 0) return null
        val words = arrayOfNulls<String>(maxPos + 1)
        for ((word, positionsEl) in obj) {
            val arr = positionsEl as? JsonArray ?: continue
            for (p in arr) {
                val n = (p as? JsonPrimitive)?.content?.toIntOrNull() ?: continue
                if (n in 0..maxPos) words[n] = word
            }
        }
        return words.filterNotNull().joinToString(" ").trim().ifEmpty { null }
    }

    fun lookupOpenAlex(input: String): OpenAlexMeta {
        val doi = normalizeDoi(input)
        val envBase = System.getenv("SCIENCEOS_OPENALEX_BASE_URL")?.trim()?.takeIf { it.isNotEmpty() }
        val base = (envBase ?: "https://api.openalex.org").trimEnd('/')
        val encodedDoi = doi.split("/").joinToString("/") { URLEncoder.encode(it, "UTF-8").replace("+", "%20") }
        val url = "$base/works/doi:$encodedDoi"
        val timeout = (System.getenv("SCIENCEOS_OPENALEX_TIMEOUT_MS")?.toIntOrNull() ?: 10000).coerceAtLeast(500)

        val conn = try {
            URL(url).openConnection() as HttpURLConnection
        } catch (e: Exception) {
            throw ApiProblem(502, "OpenAlex request failed: ${e.message}")
        }
        conn.requestMethod = "GET"
        conn.connectTimeout = timeout
        conn.readTimeout = timeout
        conn.instanceFollowRedirects = true
        conn.setRequestProperty("Accept", "application/json")
        conn.setRequestProperty("User-Agent", "ScienceOS/1.0 (open-source literature metadata lookup; mailto:scienceos@example.invalid)")

        try {
            val code = try {
                conn.responseCode
            } catch (e: Exception) {
                throw ApiProblem(502, "OpenAlex request failed: ${e.message}")
            }
            if (code == 404) throw ApiProblem(404, "OpenAlex work not found for this DOI")
            if (code !in 200..299) throw ApiProblem(502, "OpenAlex returned HTTP $code")
            val text = try {
                conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            } catch (e: Exception) {
                throw ApiProblem(502, "OpenAlex request failed: ${e.message}")
            }
            val work = try {
                Json.parseToJsonElement(text) as? JsonObject
            } catch (_: Exception) {
                throw ApiProblem(502, "OpenAlex returned invalid JSON")
            } ?: throw ApiProblem(502, "OpenAlex returned invalid JSON")
            val title = work.stringOrNull("display_name")?.trim()
            if (title.isNullOrEmpty()) throw ApiProblem(502, "OpenAlex response is missing work title")

            val authors = mutableListOf<String>()
            (work["authorships"] as? JsonArray)?.forEach { item ->
                val author = ((item as? JsonObject)?.get("author") as? JsonObject)?.stringOrNull("display_name")?.trim()
                if (!author.isNullOrEmpty() && !authors.contains(author)) authors.add(author)
            }
            val primary = work["primary_location"] as? JsonObject
            val journal = ((primary?.get("source") as? JsonObject)?.stringOrNull("display_name"))?.trim()?.takeIf { it.isNotEmpty() }
            val landing = primary?.stringOrNull("landing_page_url")?.trim()?.takeIf { it.isNotEmpty() }

            var resultDoi = doi
            val workDoi = work.stringOrNull("doi")?.trim()
            if (!workDoi.isNullOrEmpty()) {
                resultDoi = workDoi.replace(Regex("^https?://(?:dx\\.)?doi\\.org/", RegexOption.IGNORE_CASE), "")
            }
            val doiUrl = if (resultDoi.isNotEmpty()) "https://doi.org/$resultDoi" else null

            val year = (work["publication_year"] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.content?.toIntOrNull()
            val cited = (work["cited_by_count"] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.content?.toIntOrNull()
            return OpenAlexMeta(
                title = title,
                authors = if (authors.isEmpty()) null else authors.joinToString(", "),
                year = year,
                journal = journal,
                doi = resultDoi,
                url = doiUrl ?: landing,
                abstract = reconstructAbstract(work["abstract_inverted_index"]),
                openalexId = work.stringOrNull("id"),
                citedByCount = cited,
            )
        } finally {
            conn.disconnect()
        }
    }

    private fun getProject(id: String): ResearchProject? = db.readableDatabase.rawQuery(
        "SELECT id, title, description, status, progress FROM research_projects WHERE id=?", arrayOf(id)
    ).use { c -> if (c.moveToFirst()) ResearchProject(c.getString(0), c.getString(1), c.str(2), c.getString(3), c.getDouble(4)) else null }
}

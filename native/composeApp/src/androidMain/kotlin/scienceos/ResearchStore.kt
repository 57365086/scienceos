package scienceos

import java.util.UUID

/** 科研工作台存储（自包含 CRUD）。 */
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

    fun addPaper(projectId: String, title: String, authors: String, year: String, journal: String): ResearchPaper {
        val id = UUID.randomUUID().toString()
        val y = year.toIntOrNull()
        db.writableDatabase.execSQL(
            "INSERT INTO research_papers (id, project_id, title, authors, year, journal) VALUES (?,?,?,?,?,?)",
            arrayOf<Any?>(id, projectId, title, authors.ifBlank { null }, y, journal.ifBlank { null })
        )
        return ResearchPaper(id, title, authors.ifBlank { null }, y, journal.ifBlank { null }, null)
    }

    fun addRecord(projectId: String, type: String, title: String, content: String): ResearchRecord {
        val id = UUID.randomUUID().toString()
        db.writableDatabase.execSQL(
            "INSERT INTO research_records (id, project_id, record_type, title, content) VALUES (?,?,?,?,?)",
            arrayOf<Any?>(id, projectId, type, title, content.ifBlank { null })
        )
        return ResearchRecord(id, type, title, content.ifBlank { null }, null)
    }

    private fun getProject(id: String): ResearchProject? = db.readableDatabase.rawQuery(
        "SELECT id, title, description, status, progress FROM research_projects WHERE id=?", arrayOf(id)
    ).use { c -> if (c.moveToFirst()) ResearchProject(c.getString(0), c.getString(1), c.str(2), c.getString(3), c.getDouble(4)) else null }
}

package scienceos

/** 知识图谱查询（自包含，读本地 graph_edges 表）。 */
class GraphStore(private val db: LocalDb) {

    fun neighbors(courseId: String): List<GraphNeighbor> {
        val out = mutableListOf<GraphNeighbor>()
        db.readableDatabase.rawQuery(
            "SELECT source_id, target_id, relation_type, explanation FROM graph_edges " +
                "WHERE (source_type='course' AND source_id=?) OR (target_type='course' AND target_id=?)",
            arrayOf(courseId, courseId)
        ).use { c ->
            while (c.moveToNext()) {
                val src = c.getString(0)
                val tgt = c.getString(1)
                val rel = c.getString(2)
                val exp = if (c.isNull(3)) null else c.getString(3)
                val isSource = src == courseId
                val neighborId = if (isSource) tgt else src
                val name = db.courseTitle(neighborId) ?: db.subjectName(neighborId) ?: neighborId
                out.add(GraphNeighbor(name = name, relation = rel, direction = if (isSource) "out" else "in", explanation = exp))
            }
        }
        return out
    }
}

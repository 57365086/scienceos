package scienceos

import android.database.Cursor
import java.util.UUID

/** 番茄任务状态机（自包含，镜像后端 focus 服务的核心逻辑）。 */
class FocusStore(private val db: LocalDb) {

    fun createTask(title: String, minutes: Int): FocusTask =
        createTaskSeconds(title, minutes.coerceAtLeast(1) * 60)

    fun createTaskSeconds(title: String, plannedSeconds: Int): FocusTask {
        val planned = plannedSeconds.coerceAtLeast(1)
        val id = UUID.randomUUID().toString()
        db.writableDatabase.execSQL(
            "INSERT INTO focus_tasks (id, title, planned_duration_seconds, status) VALUES (?,?,?,?)",
            arrayOf<Any?>(id, title, planned, "NOT_STARTED")
        )
        return getTask(id)!!
    }

    fun activeTask(): FocusTask? = db.readableDatabase.rawQuery(
        "SELECT * FROM focus_tasks WHERE status IN ('IN_PROGRESS','PAUSED','INTERRUPTED') ORDER BY rowid DESC LIMIT 1",
        null
    ).use { c -> if (c.moveToFirst()) map(c) else null }

    fun getTask(id: String): FocusTask? = db.readableDatabase.rawQuery(
        "SELECT * FROM focus_tasks WHERE id = ?", arrayOf(id)
    ).use { c -> if (c.moveToFirst()) map(c) else null }

    /** 最近的任务（含已完成/已放弃），用于「任务记录」列表。 */
    fun listTasks(limit: Int = 100): List<FocusTask> = db.readableDatabase.rawQuery(
        "SELECT * FROM focus_tasks ORDER BY rowid DESC LIMIT ?", arrayOf(limit.toString())
    ).use { c ->
        val out = mutableListOf<FocusTask>()
        while (c.moveToNext()) out.add(map(c))
        out
    }

    fun start(id: String): Boolean {
        val now = System.currentTimeMillis()
        val t = getTask(id) ?: return false
        if (t.status != "NOT_STARTED") return false
        db.writableDatabase.execSQL(
            "UPDATE focus_tasks SET status='IN_PROGRESS', started_at=?, last_resumed_at=?, accumulated_seconds=0 WHERE id=?",
            arrayOf<Any?>(now, now, id)
        )
        return true
    }

    fun pause(id: String): Boolean {
        val now = System.currentTimeMillis()
        val t = getTask(id) ?: return false
        if (t.status != "IN_PROGRESS") return false
        val acc = accumulate(t, now)
        db.writableDatabase.execSQL(
            "UPDATE focus_tasks SET status='PAUSED', accumulated_seconds=?, last_resumed_at=NULL WHERE id=?",
            arrayOf<Any?>(acc, id)
        )
        return true
    }

    fun resume(id: String): Boolean {
        val t = getTask(id) ?: return false
        if (t.status != "PAUSED" && t.status != "INTERRUPTED") return false
        db.writableDatabase.execSQL(
            "UPDATE focus_tasks SET status='IN_PROGRESS', last_resumed_at=? WHERE id=?",
            arrayOf<Any?>(System.currentTimeMillis(), id)
        )
        return true
    }

    fun complete(id: String): Boolean {
        val now = System.currentTimeMillis()
        val t = getTask(id) ?: return false
        if (t.status != "IN_PROGRESS" && t.status != "PAUSED" && t.status != "INTERRUPTED") return false
        val acc = accumulate(t, now)
        db.writableDatabase.execSQL(
            "UPDATE focus_tasks SET status='COMPLETED', actual_duration_seconds=?, accumulated_seconds=?, completed_at=?, last_resumed_at=NULL WHERE id=?",
            arrayOf<Any?>(acc, acc, now, id)
        )
        return true
    }

    /** 中断（可继续）：累计已专注时长并计入中断次数，状态置为 INTERRUPTED。 */
    fun interrupt(id: String): Boolean {
        val now = System.currentTimeMillis()
        val t = getTask(id) ?: return false
        if (t.status != "IN_PROGRESS") return false
        val acc = accumulate(t, now)
        db.writableDatabase.execSQL(
            "UPDATE focus_tasks SET status='INTERRUPTED', accumulated_seconds=?, interrupt_count=interrupt_count+1, last_resumed_at=NULL WHERE id=?",
            arrayOf<Any?>(acc, id)
        )
        return true
    }

    /** 放弃（结束）：记录已有时长后彻底放弃；completed_at 保持 NULL（未完成）。 */
    fun abandon(id: String): Boolean {
        val now = System.currentTimeMillis()
        val t = getTask(id) ?: return false
        if (t.status == "COMPLETED" || t.status == "ABANDONED") return false
        val acc = accumulate(t, now)
        db.writableDatabase.execSQL(
            "UPDATE focus_tasks SET status='ABANDONED', actual_duration_seconds=?, accumulated_seconds=?, last_resumed_at=NULL, completed_at=NULL WHERE id=?",
            arrayOf<Any?>(acc, acc, id)
        )
        return true
    }

    private fun accumulate(t: FocusTask, now: Long): Int {
        return t.accumulatedSeconds + if (t.status == "IN_PROGRESS" && t.lastResumedAt != null) {
            ((now - t.lastResumedAt) / 1000L).toInt()
        } else 0
    }

    private fun map(c: Cursor): FocusTask = FocusTask(
        id = c.getString(c.getColumnIndexOrThrow("id")),
        title = c.getString(c.getColumnIndexOrThrow("title")),
        plannedDurationSeconds = c.getInt(c.getColumnIndexOrThrow("planned_duration_seconds")),
        actualDurationSeconds = c.getInt(c.getColumnIndexOrThrow("actual_duration_seconds")),
        status = c.getString(c.getColumnIndexOrThrow("status")),
        accumulatedSeconds = c.getInt(c.getColumnIndexOrThrow("accumulated_seconds")),
        lastResumedAt = if (c.isNull(c.getColumnIndexOrThrow("last_resumed_at"))) null
            else c.getLong(c.getColumnIndexOrThrow("last_resumed_at")),
        startedAt = if (c.isNull(c.getColumnIndexOrThrow("started_at"))) null
            else c.getLong(c.getColumnIndexOrThrow("started_at")),
        interruptCount = c.getInt(c.getColumnIndexOrThrow("interrupt_count"))
    )
}

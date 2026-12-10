package scienceos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** 番茄任务（自包含本地模型）。 */
data class FocusTask(
    val id: String,
    val title: String,
    val plannedDurationSeconds: Int,
    val actualDurationSeconds: Int,
    val status: String, // NOT_STARTED | IN_PROGRESS | PAUSED | INTERRUPTED | COMPLETED | ABANDONED
    val accumulatedSeconds: Int,
    val lastResumedAt: Long?, // epoch millis
    val startedAt: Long?,
    val interruptCount: Int,
)

interface FocusApi {
    suspend fun activeTask(): FocusTask?
    suspend fun createTask(title: String, minutes: Int): FocusTask
    suspend fun start(id: String)
    suspend fun pause(id: String)
    suspend fun resume(id: String)
    suspend fun complete(id: String)
}

private fun remainingSeconds(task: FocusTask, now: Long): Int {
    val acc = task.accumulatedSeconds +
        if (task.status == "IN_PROGRESS" && task.lastResumedAt != null) {
            ((now - task.lastResumedAt) / 1000L).toInt()
        } else 0
    return (task.plannedDurationSeconds - acc).coerceAtLeast(0)
}

private fun fmt(sec: Int): String {
    val m = sec / 60
    val s = sec % 60
    return "%02d:%02d".format(m, s)
}

@Composable
fun FocusScreen(api: FocusApi) {
    var task by remember { mutableStateOf<FocusTask?>(null) }
    var now by remember { mutableStateOf(System.currentTimeMillis()) }
    var title by remember { mutableStateOf("") }
    var minutes by remember { mutableStateOf("25") }
    val scope = rememberCoroutineScope()

    LaunchedEffect(Unit) {
        task = api.activeTask()
        while (true) {
            delay(1000)
            now = System.currentTimeMillis()
        }
    }

    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Text("专注 · 番茄时钟", style = MaterialTheme.typography.titleLarge)
        Spacer(Modifier.height(12.dp))

        val t = task
        if (t != null) {
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(t.title, style = MaterialTheme.typography.titleMedium)
                    Text(fmt(remainingSeconds(t, now)), style = MaterialTheme.typography.displayMedium)
                    Text("状态：${statusZh(t.status)}", style = MaterialTheme.typography.bodySmall)
                    Spacer(Modifier.height(12.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (t.status == "NOT_STARTED" || t.status == "PAUSED" || t.status == "INTERRUPTED") {
                            Button(onClick = {
                                scope.launch {
                                    if (t.status == "NOT_STARTED") api.start(t.id) else api.resume(t.id)
                                    task = api.activeTask()
                                }
                            }) { Text("开始/继续") }
                        }
                        if (t.status == "IN_PROGRESS") {
                            OutlinedButton(onClick = { scope.launch { api.pause(t.id); task = api.activeTask() } }) { Text("暂停") }
                            Button(onClick = { scope.launch { api.complete(t.id); task = api.activeTask() } }) { Text("完成") }
                        }
                        if (t.status == "PAUSED" || t.status == "INTERRUPTED") {
                            Button(onClick = { scope.launch { api.complete(t.id); task = api.activeTask() } }) { Text("标记完成") }
                        }
                    }
                }
            }
            Spacer(Modifier.height(16.dp))
        }

        Text("新建任务", style = MaterialTheme.typography.titleMedium)
        OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("任务名") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(value = minutes, onValueChange = { minutes = it }, label = { Text("时长（分钟）") }, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(8.dp))
        Button(onClick = {
            val m = minutes.toIntOrNull() ?: 25
            scope.launch { api.createTask(title.ifBlank { "专注" }, m); task = api.activeTask() }
            title = ""
        }) { Text("创建任务") }
    }
}

private fun statusZh(s: String): String = when (s) {
    "NOT_STARTED" -> "未开始"
    "IN_PROGRESS" -> "专注中"
    "PAUSED" -> "已暂停"
    "INTERRUPTED" -> "已中断"
    "COMPLETED" -> "已完成"
    "ABANDONED" -> "已放弃"
    else -> s
}

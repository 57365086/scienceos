package scienceos

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

data class GraphNeighbor(
    val name: String,
    val relation: String,
    val direction: String,
    val explanation: String?,
)

interface GraphApi {
    suspend fun listCourses(): List<Course>
    suspend fun neighbors(courseId: String): List<GraphNeighbor>
}

private fun relationZh(r: String): String = when (r) {
    "PREREQUISITE_OF" -> "先修"
    "PART_OF" -> "属于"
    "APPLIED_IN" -> "应用于"
    "RELATED_TO" -> "相关"
    "USES_METHOD" -> "使用方法"
    else -> r
}

@Composable
fun GraphScreen(api: GraphApi) {
    var courses by remember { mutableStateOf<List<Course>>(emptyList()) }
    var query by remember { mutableStateOf("") }
    var selected by remember { mutableStateOf<Course?>(null) }
    var neighbors by remember { mutableStateOf<List<GraphNeighbor>>(emptyList()) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(Unit) { courses = api.listCourses() }

    val filtered = if (query.isBlank()) courses.take(30) else courses.filter { it.title.contains(query) }.take(30)

    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Text("知识图谱", style = MaterialTheme.typography.titleLarge)
        OutlinedTextField(value = query, onValueChange = { query = it }, label = { Text("搜索课程，如：量子力学") }, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(8.dp))

        selected?.let { s ->
            Text("「${s.title}」的关联", style = MaterialTheme.typography.titleMedium)
            Spacer(Modifier.height(4.dp))
            if (neighbors.isEmpty()) Text("无关联。", style = MaterialTheme.typography.bodySmall)
            neighbors.forEach { n ->
                Card(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
                    Column(Modifier.padding(10.dp)) {
                        val arrow = if (n.direction == "out") "→" else "←"
                        Text("$arrow ${relationZh(n.relation)}：${n.name}", style = MaterialTheme.typography.bodyLarge)
                        if (!n.explanation.isNullOrBlank()) Text(n.explanation, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            Spacer(Modifier.height(8.dp))
        }

        Text("课程（${filtered.size}）", style = MaterialTheme.typography.titleMedium)
        LazyColumn(Modifier.fillMaxSize()) {
            items(filtered, key = { it.id }) { c ->
                Row(
                    Modifier.fillMaxWidth().clickable {
                        selected = c
                        scope.launch { neighbors = api.neighbors(c.id) }
                    }.padding(10.dp)
                ) {
                    Text(c.title)
                }
            }
        }
    }
}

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
import androidx.compose.material3.Button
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

data class ResearchProject(
    val id: String,
    val title: String,
    val description: String?,
    val status: String,
    val progress: Double,
)

data class ResearchPaper(
    val id: String,
    val title: String,
    val authors: String?,
    val year: Int?,
    val journal: String?,
    val doi: String?,
)

data class ResearchRecord(
    val id: String,
    val recordType: String,
    val title: String,
    val content: String?,
    val formulaLatex: String?,
)

data class ResearchProjectDetail(
    val project: ResearchProject,
    val papers: List<ResearchPaper>,
    val records: List<ResearchRecord>,
)

interface ResearchApi {
    suspend fun createProject(title: String, question: String): ResearchProject
    suspend fun listProjects(): List<ResearchProject>
    suspend fun projectDetail(id: String): ResearchProjectDetail?
    suspend fun addPaper(projectId: String, title: String, authors: String, year: String, journal: String): ResearchPaper
    suspend fun addRecord(projectId: String, type: String, title: String, content: String): ResearchRecord
}

@Composable
fun ResearchScreen(api: ResearchApi) {
    var projects by remember { mutableStateOf<List<ResearchProject>>(emptyList()) }
    var detail by remember { mutableStateOf<ResearchProjectDetail?>(null) }
    var title by remember { mutableStateOf("") }
    var question by remember { mutableStateOf("") }
    var paperTitle by remember { mutableStateOf("") }
    var recordTitle by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    suspend fun reload() { projects = api.listProjects() }
    LaunchedEffect(Unit) { reload() }

    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Text("科研工作台", style = MaterialTheme.typography.titleLarge)
        Spacer(Modifier.height(8.dp))

        Text("新建项目", style = MaterialTheme.typography.titleMedium)
        OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("项目名") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(value = question, onValueChange = { question = it }, label = { Text("研究问题") }, modifier = Modifier.fillMaxWidth())
        Button(onClick = {
            scope.launch { api.createProject(title.ifBlank { "项目" }, question); title = ""; question = ""; reload() }
        }) { Text("创建项目") }
        Spacer(Modifier.height(12.dp))

        detail?.let { d ->
            Text("「${d.project.title}」", style = MaterialTheme.typography.titleMedium)
            Text("文献 ${d.papers.size} · 记录 ${d.records.size}", style = MaterialTheme.typography.bodySmall)
            d.papers.forEach { p ->
                Card(Modifier.fillMaxWidth().padding(vertical = 3.dp)) { Column(Modifier.padding(10.dp)) {
                    Text(p.title, style = MaterialTheme.typography.bodyLarge)
                    Text("${p.authors ?: ""} ${p.year ?: ""} ${p.journal ?: ""}", style = MaterialTheme.typography.bodySmall)
                } }
            }
            d.records.forEach { r ->
                Card(Modifier.fillMaxWidth().padding(vertical = 3.dp)) { Column(Modifier.padding(10.dp)) {
                    Text("[${r.recordType}] ${r.title}", style = MaterialTheme.typography.bodyLarge)
                    if (!r.content.isNullOrBlank()) Text(r.content, style = MaterialTheme.typography.bodySmall)
                } }
            }
            OutlinedTextField(value = paperTitle, onValueChange = { paperTitle = it }, label = { Text("添加文献标题") }, modifier = Modifier.fillMaxWidth())
            Button(onClick = { scope.launch { api.addPaper(d.project.id, paperTitle.ifBlank { "文献" }, "", "", ""); paperTitle = ""; detail = api.projectDetail(d.project.id) } }) { Text("加文献") }
            OutlinedTextField(value = recordTitle, onValueChange = { recordTitle = it }, label = { Text("添加笔记") }, modifier = Modifier.fillMaxWidth())
            Button(onClick = { scope.launch { api.addRecord(d.project.id, "NOTE", recordTitle.ifBlank { "笔记" }, ""); recordTitle = ""; detail = api.projectDetail(d.project.id) } }) { Text("加笔记") }
            Spacer(Modifier.height(8.dp))
        }

        Text("项目（${projects.size}）", style = MaterialTheme.typography.titleMedium)
        LazyColumn(Modifier.fillMaxSize()) {
            items(projects, key = { it.id }) { p ->
                Row(Modifier.fillMaxWidth().clickable { scope.launch { detail = api.projectDetail(p.id) } }.padding(10.dp)) {
                    Text(p.title)
                }
            }
        }
    }
}

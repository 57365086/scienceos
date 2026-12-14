package scienceos

import androidx.compose.foundation.layout.Arrangement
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

data class KnowledgePoint(
    val id: String,
    val name: String,
    val definition: String?,
    val formulaLatex: String?,
)

data class ReviewItem(
    val id: String,
    val knowledgePointId: String,
    val name: String,
    val definition: String?,
    val formulaLatex: String?,
    val stabilityDays: Double,
    val difficulty: Double,
    val reviewCount: Int,
    val nextReview: Long?,
    val masteryOverall: Double,
    val lastReview: Long? = null,
)

interface ReviewApi {
    suspend fun createKnowledgePoint(name: String, definition: String, formula: String): KnowledgePoint
    suspend fun listKnowledgePoints(): List<KnowledgePoint>
    suspend fun dueReviews(): List<ReviewItem>
    suspend fun review(knowledgePointId: String, rating: Int)
}

@Composable
fun ReviewScreen(api: ReviewApi) {
    var name by remember { mutableStateOf("") }
    var definition by remember { mutableStateOf("") }
    var formula by remember { mutableStateOf("") }
    var due by remember { mutableStateOf<List<ReviewItem>>(emptyList()) }
    var points by remember { mutableStateOf<List<KnowledgePoint>>(emptyList()) }
    val scope = rememberCoroutineScope()

    suspend fun reload() {
        due = api.dueReviews()
        points = api.listKnowledgePoints()
    }

    LaunchedEffect(Unit) { reload() }

    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Text("复习 · 间隔记忆", style = MaterialTheme.typography.titleLarge)
        Spacer(Modifier.height(12.dp))

        Text("新建知识点", style = MaterialTheme.typography.titleMedium)
        OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("名称") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(value = definition, onValueChange = { definition = it }, label = { Text("定义") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(value = formula, onValueChange = { formula = it }, label = { Text("公式（LaTeX）") }, modifier = Modifier.fillMaxWidth())
        Button(onClick = {
            scope.launch {
                api.createKnowledgePoint(name.ifBlank { "知识点" }, definition, formula)
                name = ""; definition = ""; formula = ""
                reload()
            }
        }) { Text("加入复习") }
        Spacer(Modifier.height(16.dp))

        Text("到期复习（${due.size}）", style = MaterialTheme.typography.titleMedium)
        LazyColumn(Modifier.fillMaxSize()) {
            items(due, key = { it.id }) { r ->
                Card(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                    Column(Modifier.padding(12.dp)) {
                        Text(r.name, style = MaterialTheme.typography.titleMedium)
                        if (!r.definition.isNullOrBlank()) Text(r.definition, style = MaterialTheme.typography.bodySmall)
                        Text(
                            "掌握度 ${(r.masteryOverall * 100).toInt()}% · 稳定性 ${r.stabilityDays}天 · 难度 ${"%.1f".format(r.difficulty)}",
                            style = MaterialTheme.typography.bodySmall
                        )
                        Spacer(Modifier.height(8.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { scope.launch { api.review(r.knowledgePointId, 1); reload() } }) { Text("忘记") }
                            Button(onClick = { scope.launch { api.review(r.knowledgePointId, 2); reload() } }) { Text("模糊") }
                            Button(onClick = { scope.launch { api.review(r.knowledgePointId, 3); reload() } }) { Text("记得") }
                            Button(onClick = { scope.launch { api.review(r.knowledgePointId, 4); reload() } }) { Text("轻松") }
                        }
                    }
                }
            }
        }
    }
}

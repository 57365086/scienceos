package scienceos

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

data class TextbookInfo(
    val title: String,
    val author: String?,
    val accessType: String,
    val license: String?,
    val url: String?,
    val courseTitle: String?,
)

interface TextbookApi {
    suspend fun listTextbooks(): List<TextbookInfo>
}

private fun accessZh(a: String): String = when (a) {
    "OPEN" -> "开放下载"
    "FREE_ONLINE" -> "免费在线"
    "PAID" -> "付费"
    "BIBLIO_ONLY" -> "仅书目"
    else -> a
}

@Composable
fun TextbookScreen(api: TextbookApi) {
    var textbooks by remember { mutableStateOf<List<TextbookInfo>>(emptyList()) }
    LaunchedEffect(Unit) { textbooks = api.listTextbooks() }

    // 按书名去重，展示每本教材关联的课程
    val grouped = textbooks.groupBy { it.title }.map { (title, list) -> title to list }

    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Text("教材库（合法开放资源）", style = MaterialTheme.typography.titleLarge)
        Spacer(Modifier.height(8.dp))
        Text("共 ${grouped.size} 本 · ${textbooks.size} 条课程关联", style = MaterialTheme.typography.bodySmall)
        Spacer(Modifier.height(8.dp))
        LazyColumn(Modifier.fillMaxSize()) {
            items(grouped) { (title, list) ->
                val t = list.first()
                Card(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                    Column(Modifier.padding(12.dp)) {
                        Text(t.title, style = MaterialTheme.typography.titleMedium)
                        Text(
                            "${t.author ?: ""} · ${accessZh(t.accessType)} · ${t.license ?: ""}",
                            style = MaterialTheme.typography.bodySmall
                        )
                        Text("关联：${list.mapNotNull { it.courseTitle }.distinct().joinToString("、")}", style = MaterialTheme.typography.bodySmall)
                        if (!t.url.isNullOrBlank()) Text(t.url, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
    }
}

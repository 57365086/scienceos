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
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@Composable
fun HomeScreen(api: ScienceOsApi) {
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var dashboard by remember { mutableStateOf<Dashboard?>(null) }
    var courses by remember { mutableStateOf<List<Course>>(emptyList()) }

    LaunchedEffect(Unit) {
        loading = true
        try {
            dashboard = api.fetchDashboard()
            courses = api.fetchCourses()
            error = null
        } catch (e: Exception) {
            error = e.message ?: e.toString()
        } finally {
            loading = false
        }
    }

    Surface(modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize().padding(20.dp)) {
            Text("ScienceOS", style = MaterialTheme.typography.headlineMedium)
            Spacer(Modifier.height(8.dp))

            when {
                loading -> {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        CircularProgressIndicator()
                        Text("加载中…")
                    }
                }
                error != null -> {
                    Text("错误：$error", color = MaterialTheme.colorScheme.error)
                }
                else -> {
                    val d = dashboard
                    Text(
                        "课程 ${d?.course_count ?: 0} · 知识点 ${d?.knowledge_point_count ?: 0} · " +
                            "连续学习 ${d?.streak_days ?: 0} 天 · 累计专注 ${(d?.total_focused_seconds ?: 0) / 60} 分钟"
                    )
                    Spacer(Modifier.height(16.dp))
                    LazyColumn(modifier = Modifier.fillMaxSize()) {
                        items(courses, key = { it.id }) { c ->
                            Card(modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                                Column(modifier = Modifier.padding(12.dp)) {
                                    Text(c.title, style = MaterialTheme.typography.titleMedium)
                                    Text(
                                        "${c.academic_level ?: "—"} · ${c.category ?: ""} · ${c.review_status ?: ""}",
                                        style = MaterialTheme.typography.bodySmall
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun App(api: ScienceOsApi) {
    MaterialTheme { HomeScreen(api) }
}

@Composable
fun MainApp(api: ScienceOsApi, focusApi: FocusApi, reviewApi: ReviewApi, graphApi: GraphApi, researchApi: ResearchApi, textbookApi: TextbookApi) {
    MaterialTheme {
        var screen by remember { mutableStateOf("home") }
        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth().padding(12.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Button(onClick = { screen = "home" }) { Text(if (screen == "home") "● 首页" else "首页") }
                Button(onClick = { screen = "focus" }) { Text(if (screen == "focus") "● 专注" else "专注") }
                Button(onClick = { screen = "review" }) { Text(if (screen == "review") "● 复习" else "复习") }
                Button(onClick = { screen = "graph" }) { Text(if (screen == "graph") "● 图谱" else "图谱") }
                Button(onClick = { screen = "research" }) { Text(if (screen == "research") "● 科研" else "科研") }
                Button(onClick = { screen = "textbook" }) { Text(if (screen == "textbook") "● 教材" else "教材") }
            }
            when (screen) {
                "focus" -> FocusScreen(focusApi)
                "review" -> ReviewScreen(reviewApi)
                "graph" -> GraphScreen(graphApi)
                "research" -> ResearchScreen(researchApi)
                "textbook" -> TextbookScreen(textbookApi)
                else -> HomeScreen(api)
            }
        }
    }
}

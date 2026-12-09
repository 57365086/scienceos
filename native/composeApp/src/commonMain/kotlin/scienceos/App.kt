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
fun App(api: ScienceOsApi) {
    MaterialTheme {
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
                Text("ScienceOS 原生客户端", style = MaterialTheme.typography.headlineMedium)
                Spacer(Modifier.height(8.dp))

                when {
                    loading -> {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            CircularProgressIndicator()
                            Text("正在连接 ScienceOS 服务…")
                        }
                    }
                    error != null -> {
                        Text("无法连接后端：$error", color = MaterialTheme.colorScheme.error)
                        Spacer(Modifier.height(4.dp))
                        Text("请确保 ScienceOS 服务运行于 http://127.0.0.1:4173", style = MaterialTheme.typography.bodySmall)
                    }
                    else -> {
                        val d = dashboard
                        Text(
                            "课程 ${d?.course_count ?: 0} · 知识点 ${d?.knowledge_point_count ?: 0} · " +
                                "连续学习 ${d?.streak_days ?: 0} 天 · 累计专注 ${
                                    ((d?.total_focused_seconds ?: 0) / 60)
                                } 分钟"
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
}

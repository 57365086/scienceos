package scienceos

import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/**
 * 桌面版启动时自动拉起内置 Node 后端（node.exe + dist + node_modules）。
 * 若后端已在运行（如开发时 npm start），则直接复用，不重复启动。
 */
object BackendLauncher {
    private const val BASE = "http://127.0.0.1:4173"
    private var process: Process? = null

    fun isHealthy(): Boolean = try {
        val c = URL("$BASE/api/health").openConnection() as HttpURLConnection
        c.connectTimeout = 1500
        c.readTimeout = 1500
        c.requestMethod = "GET"
        c.responseCode == 200
    } catch (_: Exception) {
        false
    }

    private fun findBackendDir(): File? {
        val roots = mutableListOf<File>()
        roots += File(System.getProperty("user.dir"))
        try {
            val codeLoc = BackendLauncher::class.java.protectionDomain?.codeSource?.location
            if (codeLoc != null) roots += File(codeLoc.toURI()).parentFile ?: File(".")
        } catch (_: Exception) { /* ignore */ }

        for (root in roots.distinct()) {
            val candidates = listOf(root, File(root, ".."), File(root, "../.."), File(root, "../../.."))
            for (c in candidates) {
                val dir = File(c, "backend")
                if (File(dir, "node.exe").exists() && File(dir, "dist/server.js").exists()) {
                    return dir.canonicalFile
                }
            }
        }
        return null
    }

    fun startIfNeeded() {
        if (isHealthy()) return
        val dir = findBackendDir() ?: return
        val node = File(dir, "node.exe")
        val server = File(dir, "dist/server.js")
        try {
            val pb = ProcessBuilder(node.absolutePath, server.absolutePath)
            pb.directory(dir)
            pb.environment()["SCIENCEOS_DB"] = File(dir, "data/scienceos.db").absolutePath
            pb.environment()["SCIENCEOS_STATIC"] = File(dir, "public").absolutePath
            pb.redirectErrorStream(true)
            process = pb.start()
            val deadline = System.currentTimeMillis() + 20_000
            while (System.currentTimeMillis() < deadline) {
                if (isHealthy()) {
                    println("[ScienceOS] embedded backend ready")
                    return
                }
                Thread.sleep(300)
            }
            println("[ScienceOS] embedded backend did not become ready in time")
        } catch (e: Exception) {
            println("[ScienceOS] failed to start embedded backend: ${e.message}")
        }
    }

    fun stop() {
        process?.destroy()
        process = null
    }
}

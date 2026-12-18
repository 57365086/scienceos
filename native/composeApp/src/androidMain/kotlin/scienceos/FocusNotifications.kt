package scienceos

import android.Manifest
import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/**
 * 番茄钟通知：把当前进行中的专注任务显示为常驻通知（倒计时由系统 Chronometer 驱动），
 * 并在 Android 13+ 请求 POST_NOTIFICATIONS 运行时权限。
 *
 * 采用「每秒读取本地 FocusStore + 仅在状态变化时更新通知」的方式，避免依赖 WebView 的
 * JS 定时器（后台会被节流），也避免每秒重发通知造成闪烁。
 */
class FocusNotifications(
    private val context: Context,
    private val focus: FocusStore,
) {
    companion object {
        private const val CHANNEL_ONGOING = "scienceos_focus"
        private const val CHANNEL_DONE = "scienceos_focus_done"
        private const val NOTIFICATION_ID = 4101
        const val REQUEST_CODE = 4102
        private const val PREFS = "scienceos_native"
        private const val KEY_PROMPTED = "notification_prompted"
    }

    private val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    private val handler = Handler(Looper.getMainLooper())
    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private var lastSignature: String? = null
    private var watching = false

    private val ticker = object : Runnable {
        override fun run() {
            refreshNow()
            if (watching) handler.postDelayed(this, 1000L)
        }
    }

    init {
        createChannels()
    }

    private fun createChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val ongoing = NotificationChannel(
            CHANNEL_ONGOING,
            "番茄钟",
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = "显示正在进行的番茄钟与剩余时间"
            setShowBadge(false)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        val done = NotificationChannel(
            CHANNEL_DONE,
            "番茄钟完成提醒",
            NotificationManager.IMPORTANCE_DEFAULT,
        ).apply {
            description = "番茄钟倒计时结束时提醒"
            setShowBadge(true)
        }
        manager.createNotificationChannel(ongoing)
        manager.createNotificationChannel(done)
    }

    fun hasPermission(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED

    /** granted / denied，供 WebView 设置页展示。 */
    fun permissionStatus(): String = if (hasPermission()) "granted" else "denied"

    /** 首次启动自动请求一次；用户拒绝后不再自动弹窗，可在设置页手动再次请求。 */
    fun shouldAutoRequest(): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !hasPermission() && !prefs.getBoolean(KEY_PROMPTED, false)

    fun markAutoRequested() {
        prefs.edit().putBoolean(KEY_PROMPTED, true).apply()
    }

    fun requestPermission(activity: Activity): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return false
        if (hasPermission()) return false
        try {
            activity.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQUEST_CODE)
            return true
        } catch (_: Exception) {
            return false
        }
    }

    fun startWatching() {
        if (watching) return
        watching = true
        handler.post(ticker)
    }

    fun stopWatching() {
        watching = false
        handler.removeCallbacks(ticker)
    }

    /** 立即按数据库中的当前任务刷新通知（权限被授予、页面回到前台时调用）。 */
    fun refreshNow() {
        val task = try {
            focus.activeTask()
        } catch (_: Exception) {
            null
        }
        sync(task)
    }

    fun sync(task: FocusTask?) {
        if (task == null || task.status !in ACTIVE_STATUSES) {
            cancel()
            return
        }
        if (!hasPermission()) return
        val signature = signatureOf(task)
        if (signature == lastSignature) return
        lastSignature = signature
        try {
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, buildNotification(task))
        } catch (_: SecurityException) {
            // 权限在系统设置中被撤销时静默降级。
        } catch (_: Exception) {
            // 通知失败不应影响番茄钟本身。
        }
    }

    fun cancel() {
        lastSignature = null
        try {
            NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
        } catch (_: Exception) {
        }
    }

    fun openSettings() {
        try {
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            } else {
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
                    .setData(Uri.parse("package:${context.packageName}"))
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
        } catch (_: Exception) {
        }
    }

    private fun signatureOf(task: FocusTask): String {
        val remaining = remainingSeconds(task)
        return listOf(
            task.id,
            task.status,
            task.plannedDurationSeconds,
            task.interruptCount,
            remaining <= 0,
            if (task.status == "IN_PROGRESS") 0 else remaining,
        ).joinToString("|")
    }

    private fun remainingSeconds(task: FocusTask): Int {
        val now = System.currentTimeMillis()
        val elapsed = task.accumulatedSeconds +
            if (task.status == "IN_PROGRESS" && task.lastResumedAt != null) {
                ((now - task.lastResumedAt) / 1000L).toInt().coerceAtLeast(0)
            } else 0
        return (task.plannedDurationSeconds - elapsed).coerceAtLeast(0)
    }

    private fun fmt(seconds: Int): String {
        val s = seconds.coerceAtLeast(0)
        val h = s / 3600
        val m = (s % 3600) / 60
        val sec = s % 60
        return if (h > 0) "%d:%02d:%02d".format(h, m, sec) else "%02d:%02d".format(m, sec)
    }

    private fun contentIntent(): PendingIntent {
        val intent = Intent(context, WebActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("from_notification", true)
        }
        return PendingIntent.getActivity(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun buildNotification(task: FocusTask): Notification {
        val now = System.currentTimeMillis()
        val remaining = remainingSeconds(task)
        val finished = task.status == "IN_PROGRESS" && remaining <= 0
        val channel = if (finished) CHANNEL_DONE else CHANNEL_ONGOING
        val title = task.title.trim().ifEmpty { "番茄钟" }

        val builder = NotificationCompat.Builder(context, channel)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentIntent(contentIntent())
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(if (finished) NotificationCompat.PRIORITY_DEFAULT else NotificationCompat.PRIORITY_LOW)
            .setOnlyAlertOnce(true)
            .setAutoCancel(finished)

        when (task.status) {
            "IN_PROGRESS" -> {
                if (finished) {
                    builder
                        .setContentText("时间到 · 计划 ${fmt(task.plannedDurationSeconds)}，回到应用确认完成。")
                        .setOngoing(false)
                } else {
                    builder
                        .setContentText("专注中 · 已中断 ${task.interruptCount} 次 · 计划 ${fmt(task.plannedDurationSeconds)}")
                        .setWhen(now + remaining * 1000L)
                        .setShowWhen(true)
                        .setUsesChronometer(true)
                        .setChronometerCountDown(true)
                        .setProgress(task.plannedDurationSeconds, task.plannedDurationSeconds - remaining, false)
                        .setOngoing(true)
                }
            }
            "PAUSED" -> builder
                .setContentText("已暂停 · 剩余 ${fmt(remaining)} · 计划 ${fmt(task.plannedDurationSeconds)}")
                .setOngoing(true)
            "INTERRUPTED" -> builder
                .setContentText("已中断 · 剩余 ${fmt(remaining)} · 已中断 ${task.interruptCount} 次")
                .setOngoing(true)
        }
        return builder.build()
    }

    private val ACTIVE_STATUSES = setOf("IN_PROGRESS", "PAUSED", "INTERRUPTED")
}

# ScienceOS 原生客户端（Kotlin Multiplatform + Compose Multiplatform）

本目录是 ScienceOS 的 **Android/Desktop 原生客户端**，通过 HTTP 连接本地 ScienceOS 后端
（Node/Express，默认 `http://127.0.0.1:4173`）。

## 结构

```
composeApp/
  build.gradle.kts                    # KMP 模块（jvm("desktop") 已启用，androidTarget 待启用）
  src/commonMain/kotlin/scienceos/    # 共享代码：Compose UI + 序列化模型 + API 抽象
  src/desktopMain/kotlin/scienceos/   # 桌面：JVM API 实现 + main 入口
  src/androidMain/                    # Android 脚手架（Activity + Manifest）
```

## 构建（Desktop，JVM 目标）—— 已在本机验证 ✅

```bash
# 先启动后端：npm start（项目根目录）
# 本机工具链（便携，已安装到 ~/.scienceos/tools）：
$JAVA_HOME=$env:USERPROFILE\.scienceos\tools\jdk
$GRADLE="$env:USERPROFILE\.scienceos\tools\gradle\bin\gradle.bat"

cd native
& $GRADLE :composeApp:desktopJar          # 编译（已验证 BUILD SUCCESSFUL）
& $GRADLE :composeApp:run                  # 直接运行桌面客户端（已验证：启动并连接后端）
```

### 已知问题（如实）

- **Maven Central 直连超时**：`repo.maven.apache.org` 不可达，已改用 `repo1.maven.org` + 阿里云镜像
  （见 `settings.gradle.kts`）。
- **`createDistributable`（jpackage 打包）失败**：本工作区路径含非 ASCII 字符（`新建文件夹`），
  JDK 的 jlink/jpackage 在此类路径下静默失败（退出码 1、无 stderr）。这是 JDK 工具链限制，非本项目代码问题。
  如需产出分发目录/安装包，请将 `native/` 复制到纯 ASCII 路径（如 `C:\ScienceOS\native`）后执行
  `gradle :composeApp:createDistributable`。日常运行用 `gradle :composeApp:run` 即可。

## Android 目标 —— 已构建 APK ✅

Android SDK 已便携安装到 `~/.scienceos/tools/android-sdk`（platforms;android-34 + build-tools;34.0.0，
许可证已接受）。Android 端实际包含两套入口：
- `WebActivity`（Launcher）：启动本地 `LocalHttpServer`（仅绑定 `127.0.0.1`，随机端口）并加载打包在
  `assets/web/` 的 Web 前端（构建时由 `syncWebAssets` 从仓库根 `public/` 复制到
  `build/generated/webAssets/web`），数据全部落在本地 SQLite（`LocalDb`，版本 10）。
- `FocusNotifications`：番茄钟常驻通知（任务名 + 系统倒计时 + 计划时长/中断次数），暂停/中断/完成同步更新；
  Android 13+ 首次启动自动请求 `POST_NOTIFICATIONS`，设置页提供「请求通知权限 / 系统通知设置」。
- `LocalHttpServer` + 各 Store：离线实现课程/复习/专注/计划/科研/记忆卡片 SM-2/Markdown 笔记与双向链接/
  BibTeX 导出，以及联网的 OpenAlex DOI 元数据查询；未实现的外部依赖接口按原设计降级为空数组。
- `MainActivity` / 共享 Compose UI 仍作为 Desktop(JVM) 与 Android 共用的实验性原生界面保留。

同步 Web 资产：`gradle` 的 `merge*Assets` / lint 任务会通过 `syncWebAssets` 从仓库根目录 `public/` 复制到
`composeApp/build/generated/webAssets/web/` 并声明为 assets 源集（`build.gradle.kts`），保证 APK 内路径为
`assets/web/*`；不在源码树中保留重复副本；在 `native/` 目录内单独构建时保证 `../public` 存在。

```bash
# 构建（在纯 ASCII 路径 C:\ScienceOS\native，避免 AAPT2 非 ASCII 路径问题）
$env:ANDROID_HOME="$env:USERPROFILE\.scienceos\tools\android-sdk"
$env:JAVA_HOME="$env:USERPROFILE\.scienceos\tools\jdk"
& "$env:USERPROFILE\.scienceos\tools\gradle\bin\gradle.bat" :composeApp:assembleRelease
# 产物：composeApp/build/outputs/apk/release/composeApp-release.apk
```

Release 构建会读取 `native/keystore.properties`（从 `~/.scienceos/keystore.properties` 复制，指向
`~/.scienceos/tools/scienceos-release.keystore`）；构建完成后删除该临时副本与 ASCII 构建目录。

> 说明：本机无 Android 模拟器/可用真机，APK **已成功构建并校验签名但未在设备上运行验证**。

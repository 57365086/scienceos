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
许可证已接受）。`composeApp` 已启用 `androidTarget()`，Android 端复用共享 UI（`App()`）+ `AndroidScienceOsApi`
（HttpURLConnection 直连后端，模拟器用 `http://10.0.2.2:4173`，真机改为宿主机局域网 IP）。

```bash
# 构建（在纯 ASCII 路径，避免 AAPT2 非 ASCII 路径问题）
$env:ANDROID_HOME="$env:USERPROFILE\.scienceos\tools\android-sdk"
$env:JAVA_HOME="$env:USERPROFILE\.scienceos\tools\jdk"
& "$env:USERPROFILE\.scienceos\tools\gradle\bin\gradle.bat" :composeApp:assembleDebug
# 产物：composeApp/build/outputs/apk/debug/composeApp-debug.apk
```

> 说明：本机无 Android 模拟器/真机，APK **已成功构建但未在设备上运行验证**。

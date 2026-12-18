import org.jetbrains.compose.desktop.application.dsl.TargetFormat
import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import java.io.File
import java.io.FileInputStream
import java.util.Properties

plugins {
    kotlin("multiplatform")
    id("org.jetbrains.compose")
    kotlin("plugin.serialization")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.android.application")
}

kotlin {
    androidTarget {
        compilerOptions {
            jvmTarget.set(JvmTarget.JVM_17)
        }
    }

    jvm("desktop")

    sourceSets {
        val commonMain by getting
        commonMain.dependencies {
            implementation(compose.runtime)
            implementation(compose.foundation)
            implementation(compose.material3)
            implementation(compose.ui)
            implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
            implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.8.1")
        }
        val androidMain by getting
        androidMain.dependencies {
            implementation("androidx.activity:activity-compose:1.9.2")
        }
        val desktopMain by getting
        desktopMain.dependencies {
            implementation(compose.desktop.currentOs)
        }
    }
}

// Release 签名配置（从 keystore.properties 读取；文件缺失时回退为未签名，便于 CI）。
val keystorePropsFile = rootProject.file("keystore.properties")
val keystoreProps = Properties().apply {
    if (keystorePropsFile.exists()) FileInputStream(keystorePropsFile).use { load(it) }
}

android {
    namespace = "com.scienceos.app"
    compileSdk = 34

    sourceSets {
        getByName("main") {
            assets.srcDirs("src/androidMain/assets")
        }
    }
    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }

    defaultConfig {
        applicationId = "com.scienceos.app"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0"
    }

    signingConfigs {
        if (keystoreProps.isNotEmpty()) {
            create("release") {
                storeFile = file(keystoreProps.getProperty("storeFile"))
                storePassword = keystoreProps.getProperty("storePassword")
                keyAlias = keystoreProps.getProperty("keyAlias")
                keyPassword = keystoreProps.getProperty("keyPassword")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildTypes {
        getByName("release") {
            isMinifyEnabled = false
            if (keystoreProps.isNotEmpty()) signingConfig = signingConfigs.getByName("release")
        }
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

compose.desktop {
    application {
        mainClass = "scienceos.MainKt"
        nativeDistributions {
            targetFormats(TargetFormat.Exe, TargetFormat.Msi, TargetFormat.Dmg, TargetFormat.Deb)
            packageName = "ScienceOS"
            packageVersion = "1.0.0"
        }
    }
}

// 把仓库根目录的 Web 前端（public/）同步进 Android 生成资产目录（build/generated/webAssets），
// 避免两处手动维护漂移；生成目录同时声明为 assets 源集，Gradle 自动建立任务依赖。
val webPublicDir = rootProject.file("../public")
val webPublicOk = File(webPublicDir, "app.js").exists()
val generatedWebAssetsDir = layout.buildDirectory.dir("generated/webAssets")
val syncWebAssetsTask = tasks.register<Copy>("syncWebAssets") {
    if (webPublicOk) {
        from(webPublicDir)
        // 保持 APK 内路径为 assets/web/*，与 LocalHttpServer 的静态资源路径一致。
        into(generatedWebAssetsDir.map { it.dir("web") })
    }
}

android.sourceSets.getByName("main").assets.srcDir(generatedWebAssetsDir)
tasks.configureEach {
    if ((name.startsWith("merge") && name.endsWith("Assets")) || name.contains("LintVital")) {
        dependsOn(syncWebAssetsTask)
    }
}

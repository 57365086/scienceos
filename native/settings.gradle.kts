pluginManagement {
    repositories {
        maven("https://maven.aliyun.com/repository/gradle-plugin")
        maven("https://maven.aliyun.com/repository/google")
        google()
        gradlePluginPortal()
        maven("https://repo1.maven.org/maven2/")
    }
}

dependencyResolutionManagement {
    repositories {
        maven("https://maven.aliyun.com/repository/public")
        maven("https://maven.aliyun.com/repository/google")
        maven("https://repo1.maven.org/maven2/")
        google()
    }
}

rootProject.name = "ScienceOSNative"

include(":composeApp")

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Imzo kaliti GitHub Actions'da yaratiladi (app/imzo.jks). Parol GitHub secret'da.
val imzoFayl = file("imzo.jks")
val imzoParol = System.getenv("IMZO_PAROL") ?: ""

// Ilova ochadigan sayt (server). GitHub'da repo o'zgaruvchisi SERVER_URL bilan almashtiriladi.
val serverUrl = (System.getenv("SERVER_URL")?.takeIf { it.isNotBlank() }
    ?: "https://nest-bolajon.onrender.com").trimEnd('/')
// "java" nomi Gradle'dagi java {} bilan to'qnashadi, shuning uchun oddiy satr bilan
val serverHost = serverUrl.substringAfter("://").substringBefore("/").substringBefore(":")

android {
    namespace = "uz.bolajon"
    compileSdk = 34

    defaultConfig {
        applicationId = "uz.bolajon"
        minSdk = 24
        targetSdk = 34
        // GitHub Actions har yig'ishda raqamni oshiradi -> yangi APK eskisining ustiga o'rnatiladi
        versionCode = (System.getenv("VERSIYA") ?: "1").toInt()
        versionName = "1." + (System.getenv("VERSIYA") ?: "0")
        buildConfigField("String", "SERVER_URL", "\"$serverUrl\"")
        manifestPlaceholders["serverHost"] = serverHost
    }

    buildFeatures {
        buildConfig = true
    }

    signingConfigs {
        create("imzo") {
            if (imzoFayl.exists()) {
                storeFile = imzoFayl
                storePassword = imzoParol
                keyAlias = "bolajon"
                keyPassword = imzoParol
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = if (imzoFayl.exists()) signingConfigs.getByName("imzo") else signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

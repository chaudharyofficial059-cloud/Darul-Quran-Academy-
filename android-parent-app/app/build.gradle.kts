import java.net.URI

plugins {
    id("com.android.application")
}

val parentPortalUrl: String =
    (project.findProperty("PARENT_PORTAL_URL") as String?)?.trim()?.takeIf { it.isNotEmpty() }
        ?: "https://stately-alcove-tdrm3.web.app/parent"

val portalUri = URI(parentPortalUrl)
val portalScheme = portalUri.scheme ?: "https"
val portalHost = portalUri.host ?: "stately-alcove-tdrm3.web.app"
val portalOrigin = "$portalScheme://$portalHost" + if (portalUri.port != -1) ":${portalUri.port}" else ""

android {
    namespace = "com.darulquranacademy.parent"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.darulquranacademy.parent"
        minSdk = 23
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"

        resValue("string", "app_name", "Darul Quran Parent")
        resValue("string", "launch_url", parentPortalUrl)
        resValue("string", "host_name", portalHost)
        resValue("string", "provider_authority", "com.darulquranacademy.parent.fileprovider")
        resValue(
            "string",
            "asset_statements",
            "[{\"relation\":[\"delegate_permission/common.handle_all_urls\"],\"target\":{\"namespace\":\"web\",\"site\":\"$portalOrigin\"}}]"
        )
        manifestPlaceholders["hostName"] = portalHost
    }

    signingConfigs {
        create("release") {
            val keystorePath = (project.findProperty("DQA_KEYSTORE_PATH") as String?)
                ?: System.getenv("DQA_KEYSTORE_PATH")
            val keystorePass = (project.findProperty("DQA_KEYSTORE_PASS") as String?)
                ?: System.getenv("DQA_KEYSTORE_PASS")
            val keyAliasProp = (project.findProperty("DQA_KEY_ALIAS") as String?)
                ?: System.getenv("DQA_KEY_ALIAS")
                ?: "dqa-parent"
            val keyPass = (project.findProperty("DQA_KEY_PASS") as String?)
                ?: System.getenv("DQA_KEY_PASS")
                ?: keystorePass

            if (!keystorePath.isNullOrBlank() && !keystorePass.isNullOrBlank()) {
                storeFile = file(keystorePath)
                storePassword = keystorePass
                keyAlias = keyAliasProp
                keyPassword = keyPass
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            val ksPath = (project.findProperty("DQA_KEYSTORE_PATH") as String?)
                ?: System.getenv("DQA_KEYSTORE_PATH")
            if (!ksPath.isNullOrBlank()) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
        debug {
            applicationIdSuffix = ".debug"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.5.0")
    implementation("androidx.browser:browser:1.8.0")
}

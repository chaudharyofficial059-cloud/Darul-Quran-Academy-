plugins {
    id("com.android.application") version "8.4.2" apply false
}

val dqaBuildRoot = (findProperty("DQA_BUILD_ROOT") as String?)?.trim()?.takeIf { it.isNotEmpty() }
if (dqaBuildRoot != null) {
    allprojects {
        layout.buildDirectory.set(file("$dqaBuildRoot/${project.name}"))
    }
}

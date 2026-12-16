import design.yuai.source.*
import design.yuai.target.compose.YuaiComposeTarget

fun tasks(bytes: ByteArray): YuaiHost {
    var done = false
    fun current() = mapOf("id" to "7", "done" to done,
                          "title" to "Pack the maps")
    val binding = yuaiSource {
        query("current") { current() }
        command("toggle") { args ->
            require(args["id"] == "7")
            done = !done
            current()
        }
    }
    return YuaiHost(bytes, YuaiRoute("/tasks"),
        YuaiComposeTarget.defaultTarget(), mapOf("Tasks" to binding))
}

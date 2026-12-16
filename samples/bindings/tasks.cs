using Yuai.Source;
using Yuai.Target.WinUI;

static YuaiHost Tasks(byte[] bytes)
{
    bool done = false;
    object Current() => new { id = "7", title = "Pack the maps", done };
    var source = new SourceBinding()
        .Query("current", _ => Current())
        .Command("toggle", args => {
            if (args["id"]?.ToString() != "7")
                throw new ArgumentException("Unknown task");
            done = !done;
            return Current();
        });
    return new YuaiHost(bytes, new YuaiRoute("/tasks"),
        WinUiTarget.Default(), new Dictionary<string, SourceBinding> {
            ["Tasks"] = source
        });
}

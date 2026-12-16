from pathlib import Path
from yuai_source import SourceBinding, YuaiHost

task = dict(id="7", title="Pack the maps", done=False)

def toggle(args):
    if args["id"] != task["id"]:
        raise ValueError("Unknown task")
    task["done"] = not task["done"]
    return task.copy()

binding = SourceBinding().query("current", lambda _: task.copy())
binding.command("toggle", toggle)
with YuaiHost(Path("SharedTask.ybc").read_bytes(),
              sources={"Tasks": binding}) as host:
    print(host.tree_snapshot())
    # On activation call host.send_user_event(button_id, "click")

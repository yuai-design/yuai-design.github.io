// Minimal text driver for a tree projection from yuai_vm_tree_json.
export function draw(nodes, send) {
  const actions = [];
  function render(node) {
    if (node.kind === "text") return node.text;
    const content = node.children.map(render);
    if (node.tag === "Button" && node.events.includes("click")) {
      actions.push(() => send({
        type: "user_event", node_id: node.id, event: "click", payload: null,
      }));
      return "[" + actions.length + "] " + content.join("");
    }
    return content.join(node.tag === "Column" ? "\n" : "");
  }
  return { text: nodes.map(render).join("\n"), actions };
}

// Static HTML contains every recipe. Only hide alternatives after installing controls.
(() => {
  const groups = [...document.querySelectorAll("[data-examples]")];
  if (!groups.length) return;
  const key = "yuai.docs.language";
  const choices = [...groups[0].children].map(panel => panel.dataset);
  const valid = id => choices.some(choice => choice.example === id);
  const fragment = () => {
    const id = location.hash.slice(1);
    if (valid(id) && document.getElementById(id)) return id;
  };
  const controls = groups.map(group => {
    const label = document.createElement("label");
    label.className = "language-picker";
    label.append("Host language");
    const select = document.createElement("select");
    for (const choice of choices) select.add(new Option(choice.label, choice.example));
    select.addEventListener("change", () => {
      const id = select.value;
      show(id);
      try { localStorage.setItem(key, id); } catch { /* Private storage may be disabled. */ }
      if (fragment()) history.replaceState(history.state, "", "#" + id);
    });
    label.append(select);
    group.before(label);
    return select;
  });
  function show(id) {
    if (!valid(id)) id = choices[0].example;
    for (const control of controls) control.value = id;
    for (const group of groups) {
      for (const panel of group.children) panel.hidden = panel.dataset.example !== id;
      group.classList.add("enhanced");
    }
  }
  function restore() {
    let stored;
    try { stored = localStorage.getItem(key); } catch { /* Use the first recipe. */ }
    show(fragment() || stored);
  }
  restore();
  addEventListener("hashchange", restore);
  addEventListener("pageshow", restore);
  addEventListener("storage", event => { if (event.key === key) restore(); });
})();

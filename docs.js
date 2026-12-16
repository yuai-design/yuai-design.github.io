// Without JavaScript every recipe stays readable and the inactive control stays hidden.
(() => {
  const pickers = Array.from(document.querySelectorAll("#language-picker, [data-language-picker]"));
  const selects = pickers.map(p => p.querySelector("select")).filter(Boolean);
  if (selects.length === 0) return;
  const firstSelect = selects[0];
  const ids = new Set(Array.from(firstSelect.options, option => option.value));
  const groups = document.querySelectorAll("[data-examples]");
  const links = document.querySelectorAll("a[data-host]");
  const key = "yuai.docs.language";

  // Only recipe anchors select a host. Renderer and chapter anchors are independent.
  function linkedRecipe() {
    const id = location.hash.slice(1);
    if (ids.has(id) && document.getElementById(id)?.dataset.example === id) return id;
  }

  function show(id) {
    const chosen = ids.has(id) ? id : firstSelect.options[0].value;
    for (const select of selects) select.value = chosen;
    for (const link of links) link.classList.toggle("host-match", link.dataset.host === chosen);
    for (const group of groups) {
      for (const panel of group.children) panel.hidden = panel.dataset.example !== chosen;
      group.classList.add("enhanced");
    }
  }

  function restore() {
    let stored;
    try { stored = localStorage.getItem(key); } catch { /* Storage is optional. */ }
    show(linkedRecipe() || stored);
  }

  for (const select of selects) {
    select.addEventListener("change", () => {
      const id = select.value;
      const code = group => group.querySelector("[data-example]:not([hidden]) pre");
      const visible = [...groups].find(group => {
        const el = code(group);
        if (!el) return false;
        const box = el.getBoundingClientRect();
        return box.bottom > 0 && box.top < innerHeight;
      });
      const top = visible && code(visible).getBoundingClientRect().top;
      show(id);
      if (visible) {
        const box = code(visible).getBoundingClientRect();
        window.scrollBy(0, box.top - top);
      }
      try { localStorage.setItem(key, id); } catch { /* Keep the current page usable. */ }
      if (linkedRecipe()) history.replaceState(history.state, "", "#" + id);
    });
  }
  restore();
  for (const picker of pickers) picker.classList.add("ready");
  addEventListener("hashchange", restore);
  addEventListener("pageshow", restore);
  addEventListener("storage", event => {
    if (event.key === key || event.key === null) restore();
  });
})();

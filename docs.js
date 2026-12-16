// Without JavaScript every recipe stays readable and the inactive controls stay hidden.
(() => {
  const picker = document.getElementById("language-picker");
  const select = picker ? picker.querySelector("select") : null;
  const ids = new Set(select ? Array.from(select.options, option => option.value) : []);
  const groups = document.querySelectorAll("[data-examples]");
  const links = document.querySelectorAll("a[data-host]");
  const key = "yuai.docs.language";
  const allTabs = [];

  // Build visible language tabs directly above every multilingual example group.
  for (const group of groups) {
    const panels = Array.from(group.children).filter(el => el.dataset.example);
    if (panels.length < 2) continue;
    const bar = document.createElement("div");
    bar.className = "lang-tabs";
    bar.setAttribute("role", "tablist");
    bar.setAttribute("aria-label", "Host language");
    for (const panel of panels) {
      const id = panel.dataset.example;
      const label = panel.dataset.label || id;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lang-tab";
      btn.setAttribute("role", "tab");
      btn.dataset.lang = id;
      btn.textContent = label;
      btn.addEventListener("click", () => switchTo(id, group));
      bar.appendChild(btn);
      allTabs.push(btn);
    }
    group.prepend(bar);
  }

  // Only recipe anchors select a host. Renderer and chapter anchors are independent.
  function linkedRecipe() {
    const id = location.hash.slice(1);
    if (ids.has(id) && document.getElementById(id)?.dataset.example === id) return id;
  }

  function show(id) {
    const chosen = ids.has(id) ? id : (select ? select.options[0].value : id);
    if (select) select.value = chosen;
    for (const tab of allTabs) {
      const active = tab.dataset.lang === chosen;
      tab.setAttribute("aria-selected", String(active));
      tab.classList.toggle("active", active);
    }
    for (const link of links) link.classList.toggle("host-match", link.dataset.host === chosen);
    for (const group of groups) {
      for (const panel of group.children) {
        if (panel.dataset.example) panel.hidden = panel.dataset.example !== chosen;
      }
      group.classList.add("enhanced");
    }
  }

  function switchTo(id, anchorGroup) {
    const header = picker ? picker.parentElement.getBoundingClientRect().bottom : 0;
    const code = group => group.querySelector("[data-example]:not([hidden]) pre");
    const targetGroup = anchorGroup || [...groups].find(group => {
      const el = code(group);
      if (!el) return false;
      const box = el.getBoundingClientRect();
      return box.bottom > header && box.top < innerHeight;
    });
    const top = targetGroup && code(targetGroup)?.getBoundingClientRect().top;
    show(id);
    if (targetGroup && top != null) {
      const el = code(targetGroup);
      if (el) {
        const box = el.getBoundingClientRect();
        const anchor = top + box.height <= header ? header : top;
        window.scrollBy(0, box.top - anchor);
      }
    }
    try { localStorage.setItem(key, id); } catch { /* Keep the current page usable. */ }
    if (linkedRecipe()) history.replaceState(history.state, "", "#" + id);
  }

  function restore() {
    let stored;
    try { stored = localStorage.getItem(key); } catch { /* Storage is optional. */ }
    show(linkedRecipe() || stored);
  }

  if (select) {
    select.addEventListener("change", () => switchTo(select.value));
  }
  restore();
  if (picker) picker.classList.add("ready");
  addEventListener("hashchange", restore);
  addEventListener("pageshow", restore);
  addEventListener("storage", event => {
    if (event.key === key || event.key === null) restore();
  });
})();

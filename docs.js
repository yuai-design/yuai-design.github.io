// Without JavaScript every recipe stays readable and the inactive control stays hidden.
(() => {
  const picker = document.getElementById("language-picker");
  const select = picker.querySelector("select");
  const ids = new Set(Array.from(select.options, option => option.value));
  const groups = document.querySelectorAll("[data-examples]");
  const links = document.querySelectorAll("a[data-host]");
  const key = "yuai.docs.language";

  // Only recipe anchors select a host. Renderer and chapter anchors are independent.
  function linkedRecipe() {
    const id = location.hash.slice(1);
    if (ids.has(id) && document.getElementById(id)?.dataset.example === id) return id;
  }

  function show(id) {
    select.value = ids.has(id) ? id : select.options[0].value;
    for (const link of links) link.classList.toggle("host-match", link.dataset.host === select.value);
    for (const group of groups) {
      for (const panel of group.children) panel.hidden = panel.dataset.example !== select.value;
      group.classList.add("enhanced");
    }
  }

  function restore() {
    let stored;
    try { stored = localStorage.getItem(key); } catch { /* Storage is optional. */ }
    show(linkedRecipe() || stored);
  }

  select.addEventListener("change", () => {
    const id = select.value;
    // Different setup notes can push the code the reader is looking at off screen.
    const header = picker.parentElement.getBoundingClientRect().bottom;
    const code = group => group.querySelector("[data-example]:not([hidden]) pre");
    const visible = [...groups].find(group => {
      const box = code(group).getBoundingClientRect();
      return box.bottom > header && box.top < innerHeight;
    });
    const top = visible && code(visible).getBoundingClientRect().top;
    show(id);
    if (visible) {
      const box = code(visible).getBoundingClientRect();
      const anchor = top + box.height <= header ? header : top;
      window.scrollBy(0, box.top - anchor);
    }
    try { localStorage.setItem(key, id); } catch { /* Keep the current page usable. */ }
    if (linkedRecipe()) history.replaceState(history.state, "", "#" + id);
  });
  restore();
  picker.classList.add("ready");
  addEventListener("hashchange", restore);
  addEventListener("pageshow", restore);
  addEventListener("storage", event => {
    if (event.key === key || event.key === null) restore();
  });
})();

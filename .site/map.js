(async function () {
  const data = await (await fetch("data.json", { cache: "no-cache" })).json();
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const nbrs = new Map(data.nodes.map((n) => [n.id, new Set()]));
  data.links.forEach((l) => { nbrs.get(l.source).add(l.target); nbrs.get(l.target).add(l.source); });

  const GREY = "#9a9a9a", DIM = "#3a3a3a", HI = "#a882ff";
  let over = null, found = null;
  const on = (id) => (over ? id === over.id || nbrs.get(over.id).has(id) : !found || found.has(id));
  const lid = (x) => (typeof x === "object" ? x.id : x);

  const el = document.getElementById("map");
  const graph = ForceGraph3D({ controlType: "orbit" })(el)
    .graphData({ nodes: data.nodes.map((n) => ({ ...n })), links: data.links.map((l) => ({ ...l })) })
    .backgroundColor("#1e1e1e")
    .showNavInfo(false)
    .enableNodeDrag(false)
    .nodeRelSize(3.5)
    .nodeVal((d) => 1 + nbrs.get(d.id).size * 0.7)
    .nodeResolution(14)
    .nodeOpacity(0.95)
    .nodeColor((d) => ((over && d.id === over.id) || (!over && found && found.has(d.id)) ? HI : on(d.id) ? GREY : DIM))
    .nodeLabel((d) => `<b>${esc(d.title)}</b>${d.summary ? `<span>${esc(d.summary.slice(0, 140))}${d.summary.length > 140 ? "…" : ""}</span>` : ""}`)
    .linkColor((l) => (over && (lid(l.source) === over.id || lid(l.target) === over.id) ? HI : "#5a5a5a"))
    .linkOpacity(0.35)
    .linkWidth((l) => (over && (lid(l.source) === over.id || lid(l.target) === over.id) ? 0.6 : 0))
    .onNodeHover((d) => {
      over = d || null;
      el.style.cursor = d ? "pointer" : null;
      graph.nodeColor(graph.nodeColor()).linkColor(graph.linkColor()).linkWidth(graph.linkWidth());
    })
    .onNodeClick((d) => open(d.id))
    .onBackgroundClick(close);

  graph.cooldownTicks(160).warmupTicks(40);
  graph.d3Force("charge").strength(-40);
  graph.d3Force("link").distance(35);
  let fitted = false;
  const fit = () => { if (!fitted) { fitted = true; graph.zoomToFit(800, 30); } };
  graph.onEngineStop(fit);
  setTimeout(fit, 2500);
  addEventListener("resize", () => graph.width(innerWidth).height(innerHeight));

  // Movement: the view always turns around the centre of the map.
  // Drag or two-finger swipe turns it, pinch (or ctrl + scroll) zooms, nothing slides sideways.
  const controls = graph.controls();
  // Shown inside another page (the preview on the main site): no text, slow spin.
  if (window.self !== window.top) {
    document.body.classList.add("embed");
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.8;
  }
  controls.enablePan = false;
  controls.rotateSpeed = 0.6;
  el.addEventListener("wheel", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const cam = graph.camera(), t = controls.target;
    let x = cam.position.x - t.x, y = cam.position.y - t.y, z = cam.position.z - t.z;
    let r = Math.hypot(x, y, z), theta = Math.atan2(x, z), phi = Math.acos(Math.max(-1, Math.min(1, y / r)));
    if (e.ctrlKey) {
      r = Math.max(40, Math.min(4000, r * Math.exp(e.deltaY * 0.01)));
    } else {
      theta -= e.deltaX * 0.004;
      phi = Math.max(0.15, Math.min(Math.PI - 0.15, phi - e.deltaY * 0.004));
    }
    cam.position.set(t.x + r * Math.sin(phi) * Math.sin(theta), t.y + r * Math.cos(phi), t.z + r * Math.sin(phi) * Math.cos(theta));
    cam.lookAt(t);
    controls.update();
  }, { capture: true, passive: false });

  // Search: matching dots light up; Enter or a click opens one.
  const q = document.getElementById("q"), hits = document.getElementById("hits");
  let list = [], sel = 0;
  const repaint = () => graph.nodeColor(graph.nodeColor()).linkColor(graph.linkColor()).linkWidth(graph.linkWidth());
  function showHits() {
    hits.innerHTML = list.slice(0, 10).map((n, i) => `<li data-id="${n.id}" class="${i === sel ? "on" : ""}">${esc(n.title)}</li>`).join("");
  }
  const clear = document.getElementById("clear");
  // Each word you type must match the start of a word in the note, so "mit" finds "MIT" but not "summit".
  const words = (t) => t.trim().split(/\s+/).filter(Boolean)
    .map((w) => new RegExp("(^|[^\\p{L}\\p{N}])" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "iu"));
  q.addEventListener("input", () => {
    const res = words(q.value);
    clear.hidden = !q.value;
    if (!res.length) { list = []; found = null; }
    else {
      const hay = (n) => [n.title, (n.tags || []).join(" "), n.text || ""].join(" \n ");
      const scored = data.nodes.filter((n) => res.every((r) => r.test(hay(n))))
        .map((n) => ({ n, s: res.every((r) => r.test(n.title)) ? 0 : 1 }));
      scored.sort((a, b) => a.s - b.s || a.n.title.localeCompare(b.n.title));
      list = scored.map((x) => x.n);
      found = new Set(list.map((n) => n.id));
    }
    sel = 0; showHits(); repaint();
  });
  clear.addEventListener("click", () => { q.value = ""; q.dispatchEvent(new Event("input")); q.focus(); });
  q.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { sel = Math.min(sel + 1, Math.min(list.length, 10) - 1); showHits(); e.preventDefault(); }
    if (e.key === "ArrowUp") { sel = Math.max(sel - 1, 0); showHits(); e.preventDefault(); }
    if (e.key === "Enter" && list[sel]) open(list[sel].id);
    if (e.key === "Escape") { q.value = ""; q.dispatchEvent(new Event("input")); q.blur(); }
  });
  hits.addEventListener("click", (e) => { const li = e.target.closest("li"); if (li) open(li.dataset.id); });

  const pop = document.getElementById("pop");
  function open(id) {
    const n = byId.get(id);
    if (!n) return;
    hits.innerHTML = ""; q.blur();
    document.getElementById("title").textContent = n.title;
    let body = n.html;
    if (n.kind === "theme" || n.kind === "category") { const c = body.search(/<h\d|<ul/); if (c >= 0) body = body.slice(0, c); }
    document.getElementById("body").innerHTML = body;
    const near = [...nbrs.get(id)].map((x) => byId.get(x)).sort((a, b) => (b.kind === "theme") - (a.kind === "theme"));
    const tags = (n.tags || []).map((t) => "#" + esc(t)).join(" ");
    document.getElementById("links").innerHTML =
      (near.length ? "Links: " + near.map((m) => `<a data-id="${m.id}">${esc(m.title)}</a>`).join(", ") : "") +
      (tags ? `<div class="tags">${tags}</div>` : "");
    pop.hidden = false;
    document.getElementById("card").scrollTop = 0;
    history.replaceState(null, "", "#" + id);
  }
  function close() { pop.hidden = true; history.replaceState(null, "", location.pathname); }
  pop.addEventListener("click", (e) => {
    if (e.target === pop) return close();
    const a = e.target.closest("[data-id]");
    if (a) { e.preventDefault(); open(a.dataset.id); }
  });
  document.getElementById("x").onclick = close;
  addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  const h = decodeURIComponent(location.hash.slice(1));
  if (h && byId.has(h)) setTimeout(() => open(h), 1500);
  addEventListener("hashchange", () => { const x = decodeURIComponent(location.hash.slice(1)); if (x && byId.has(x) && pop.hidden) open(x); });

  function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }
})();

(async function () {
  const data = await (await fetch("data.json", { cache: "no-cache" })).json();
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const nbrs = new Map(data.nodes.map((n) => [n.id, new Set()]));
  data.links.forEach((l) => { nbrs.get(l.source).add(l.target); nbrs.get(l.target).add(l.source); });

  const GREY = "#9a9a9a", DIM = "#3a3a3a", HI = "#a882ff";
  let over = null;
  const on = (id) => !over || id === over.id || nbrs.get(over.id).has(id);
  const lid = (x) => (typeof x === "object" ? x.id : x);

  const el = document.getElementById("map");
  const graph = ForceGraph3D()(el)
    .graphData({ nodes: data.nodes.map((n) => ({ ...n })), links: data.links.map((l) => ({ ...l })) })
    .backgroundColor("#1e1e1e")
    .showNavInfo(false)
    .nodeRelSize(2.2)
    .nodeVal((d) => 1 + nbrs.get(d.id).size)
    .nodeResolution(14)
    .nodeOpacity(0.95)
    .nodeColor((d) => (over && d.id === over.id ? HI : on(d.id) ? GREY : DIM))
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

  const pop = document.getElementById("pop");
  function open(id) {
    const n = byId.get(id);
    if (!n) return;
    document.getElementById("title").textContent = n.title;
    let body = n.html;
    if (n.kind === "theme" || n.kind === "category") { const c = body.search(/<h\d|<ul/); if (c >= 0) body = body.slice(0, c); }
    if (n.source) body += `<p><a href="${esc(n.source)}" target="_blank" rel="noopener">${esc(n.source.replace(/^https?:\/\/(www\.)?/, "").split("/")[0])} ↗</a></p>`;
    document.getElementById("body").innerHTML = body;
    const near = [...nbrs.get(id)].map((x) => byId.get(x)).sort((a, b) => (b.kind === "theme") - (a.kind === "theme"));
    document.getElementById("links").innerHTML = near.length
      ? "Links: " + near.map((m) => `<a data-id="${m.id}">${esc(m.title)}</a>`).join(", ")
      : "";
    pop.hidden = false;
    document.getElementById("card").scrollTop = 0;
    history.replaceState(null, "", "#" + id);
    const node = graph.graphData().nodes.find((x) => x.id === id);
    if (node && node.x !== undefined) {
      const d = 220, len = Math.hypot(node.x, node.y, node.z) || 1, f = 1 + d / len;
      graph.cameraPosition({ x: node.x * f, y: node.y * f, z: node.z * f }, node, 900);
    }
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

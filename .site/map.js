(async function () {
  const data = await (await fetch("data.json", { cache: "no-cache" })).json();
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const nbrs = new Map(data.nodes.map((n) => [n.id, new Set()]));
  data.links.forEach((l) => { nbrs.get(l.source).add(l.target); nbrs.get(l.target).add(l.source); });
  const r = (d) => 3 + Math.sqrt(nbrs.get(d.id).size) * 1.4;

  const el = document.getElementById("map");
  const nodes = data.nodes.map((n) => ({ ...n }));
  const links = data.links.map((l) => ({ ...l }));

  const svg = d3.select(el).append("svg");
  const g = svg.append("g");
  const line = g.append("g").selectAll("line").data(links).join("line");
  const node = g.append("g").selectAll("circle").data(nodes).join("circle").attr("r", r);
  const label = g.append("g").selectAll("text").data(nodes).join("text")
    .attr("text-anchor", "middle").text((d) => d.title);

  const sim = d3.forceSimulation(nodes)
    .force("link", d3.forceLink(links).id((d) => d.id).distance(40))
    .force("charge", d3.forceManyBody().strength(-60))
    .force("x", d3.forceX().strength(0.05))
    .force("y", d3.forceY().strength(0.05))
    .force("collide", d3.forceCollide().radius((d) => r(d) + 2))
    .on("tick", () => {
      line.attr("x1", (d) => d.source.x).attr("y1", (d) => d.source.y).attr("x2", (d) => d.target.x).attr("y2", (d) => d.target.y);
      node.attr("cx", (d) => d.x).attr("cy", (d) => d.y);
      label.attr("x", (d) => d.x).attr("y", (d) => d.y + r(d) + 11);
    });

  let k = 1, over = null;
  const zoom = d3.zoom().scaleExtent([0.2, 6]).on("zoom", (e) => { g.attr("transform", e.transform); k = e.transform.k; paint(); });
  svg.call(zoom).call(zoom.transform, d3.zoomIdentity.translate(el.clientWidth / 2, el.clientHeight / 2).scale(Math.min(1.4, Math.min(el.clientWidth, el.clientHeight) / 560)));

  function paint() {
    const near = over ? nbrs.get(over.id) : null;
    const on = (d) => !over || d.id === over.id || near.has(d.id);
    node.classed("faded", (d) => !on(d)).classed("hi", (d) => !!over && d.id === over.id);
    line.classed("faded", (l) => !!over && l.source.id !== over.id && l.target.id !== over.id)
      .classed("hi", (l) => !!over && (l.source.id === over.id || l.target.id === over.id));
    label.classed("show", (d) => (over ? on(d) : k > 1.8));
  }

  const tip = document.getElementById("tip");
  node
    .on("mouseenter", (e, d) => {
      over = d; paint();
      tip.innerHTML = `<b>${esc(d.title)}</b>${d.summary ? `<span>${esc(d.summary.slice(0, 140))}${d.summary.length > 140 ? "…" : ""}</span>` : ""}`;
      tip.hidden = false; place(e);
    })
    .on("mousemove", place)
    .on("mouseleave", () => { over = null; paint(); tip.hidden = true; })
    .on("click", (e, d) => { e.stopPropagation(); open(d.id); })
    .call(d3.drag()
      .on("start", (e, d) => { if (!e.active) sim.alphaTarget(0.3).restart(); d.fx = d.x; d.fy = d.y; })
      .on("drag", (e, d) => { d.fx = e.x; d.fy = e.y; })
      .on("end", (e, d) => { if (!e.active) sim.alphaTarget(0); d.fx = null; d.fy = null; }));

  function place(e) {
    const b = tip.getBoundingClientRect();
    let x = e.clientX + 14, y = e.clientY + 14;
    if (x + b.width > innerWidth) x = e.clientX - b.width - 14;
    if (y + b.height > innerHeight) y = e.clientY - b.height - 14;
    tip.style.left = x + "px"; tip.style.top = y + "px";
  }

  const pop = document.getElementById("pop");
  function open(id) {
    const n = byId.get(id);
    if (!n) return;
    tip.hidden = true;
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
  if (h && byId.has(h)) open(h);

  function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }
})();

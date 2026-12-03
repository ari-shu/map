(async function () {
  const data = await (await fetch("data.json", { cache: "no-cache" })).json();
  const SECTION = "#8a9099";
  const themeColor = Object.fromEntries(data.themes.map((t) => [t.name, t.color]));
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const nbrs = new Map(data.nodes.map((n) => [n.id, new Set()]));
  data.links.forEach((l) => { nbrs.get(l.source).add(l.target); nbrs.get(l.target).add(l.source); });

  const colorOf = (n) => (n.kind === "category" ? SECTION : themeColor[n.theme || n.inherited] || SECTION);
  const radius = (n) => ({ theme: 17, category: 10, work: 7.5, reading: 5 })[n.kind] || 6;
  const kindLabel = (n) => ({ theme: "Theme", category: "CV section", work: n.type || "My work", reading: n.type || "Reading" })[n.kind] || n.type || "";
  const themeName = (n) => n.theme || n.inherited || "";

  document.getElementById("intro-text").innerHTML = data.intro
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2").replace(/\[\[([^\]]+)\]\]/g, "$1");

  // ---------- Layout ----------
  const el = document.getElementById("map");
  let W = el.clientWidth, H = el.clientHeight;
  const nodes = data.nodes.map((n) => Object.assign({}, n));
  const links = data.links.map((l) => ({ source: l.source, target: l.target }));
  const themesN = nodes.filter((n) => n.kind === "theme");
  const R = Math.min(W, H) * 0.34;
  themesN.forEach((n, i) => {
    const a = (i / themesN.length) * 2 * Math.PI - Math.PI / 2;
    n.x = Math.cos(a) * R; n.y = Math.sin(a) * R;
  });

  const sim = d3.forceSimulation(nodes)
    .force("link", d3.forceLink(links).id((d) => d.id)
      .distance((l) => (l.source.kind === "theme" || l.target.kind === "theme" ? 70 : 45))
      .strength((l) => (l.source.kind === "category" || l.target.kind === "category" ? 0.15 : 0.5)))
    .force("charge", d3.forceManyBody().strength((d) => (d.kind === "theme" ? -900 : d.kind === "category" ? -300 : -110)))
    .force("collide", d3.forceCollide().radius((d) => radius(d) + 4))
    .force("x", d3.forceX(0).strength(0.04))
    .force("y", d3.forceY(0).strength(0.04))
    .force("ring", d3.forceRadial(R, 0, 0).strength((d) => (d.kind === "theme" ? 0.5 : 0)))
    .stop();
  for (let i = 0; i < 400; i++) sim.tick();

  // ---------- Drawing ----------
  const svg = d3.select(el).append("svg");
  const root = svg.append("g");
  const linkSel = root.append("g").selectAll("line").data(links).join("line").attr("class", "link");
  const order = { reading: 0, work: 1, category: 2, theme: 3 };
  const nodeSel = root.append("g").selectAll("g")
    .data(nodes.slice().sort((a, b) => order[a.kind] - order[b.kind]))
    .join("g")
    .attr("class", (d) => `node ${d.kind}`)
    .attr("tabindex", 0)
    .attr("role", "button")
    .attr("aria-label", (d) => d.title);
  nodeSel.append("circle")
    .attr("r", radius)
    .attr("fill", (d) => (d.kind === "reading" ? "#fff" : colorOf(d)))
    .style("stroke", (d) => (d.kind === "reading" ? colorOf(d) : null));
  nodeSel.append("text")
    .attr("class", (d) => `label${d.kind === "theme" || d.kind === "category" ? " show always" : ""}`)
    .attr("text-anchor", "middle")
    .attr("dy", (d) => -radius(d) - 6)
    .text((d) => (d.title.length > 48 ? d.title.slice(0, 46) + "…" : d.title));

  function draw() {
    linkSel.attr("x1", (d) => d.source.x).attr("y1", (d) => d.source.y)
      .attr("x2", (d) => d.target.x).attr("y2", (d) => d.target.y);
    nodeSel.attr("transform", (d) => `translate(${d.x},${d.y})`);
  }
  draw();
  sim.on("tick", draw);

  // ---------- Zoom ----------
  let k = 1, hovered = null, spotlight = null;
  const zoom = d3.zoom().scaleExtent([0.3, 5]).on("zoom", (e) => {
    root.attr("transform", e.transform);
    k = e.transform.k;
    updateLabels();
  });
  svg.call(zoom).on("dblclick.zoom", null);

  function fit(duration = 0) {
    const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y);
    const [x0, x1, y0, y1] = [d3.min(xs), d3.max(xs), d3.min(ys), d3.max(ys)];
    const pad = 70;
    const s = Math.min((W - pad * 2) / (x1 - x0 || 1), (H - pad * 2) / (y1 - y0 || 1), 1.6);
    const t = d3.zoomIdentity.translate(W / 2 - s * (x0 + x1) / 2, H / 2 - s * (y0 + y1) / 2 + 20).scale(s);
    (duration ? svg.transition().duration(duration) : svg).call(zoom.transform, t);
  }
  function focusOn(n, duration = 600) {
    const s = Math.max(k, 1.6);
    const t = d3.zoomIdentity.translate(W / 2 - s * n.x, H / 2 - s * n.y).scale(s);
    svg.transition().duration(duration).call(zoom.transform, t);
  }
  fit();
  document.getElementById("zoom-in").onclick = () => svg.transition().call(zoom.scaleBy, 1.4);
  document.getElementById("zoom-out").onclick = () => svg.transition().call(zoom.scaleBy, 1 / 1.4);
  document.getElementById("zoom-fit").onclick = () => fit(500);
  window.addEventListener("resize", () => { W = el.clientWidth; H = el.clientHeight; });

  // ---------- Highlight & labels ----------
  function updateLabels() {
    const near = hovered ? nbrs.get(hovered.id) : null;
    nodeSel.select("text").classed("show", (d) =>
      d.kind === "theme" || d.kind === "category" ||
      (hovered && (d.id === hovered.id || near.has(d.id))) ||
      (d.kind === "work" && k >= 1.5) || (d.kind === "reading" && k >= 2.4));
  }
  function inSpot(d, t) {
    return d.kind === "theme" ? d.theme === t : (d.themes || []).includes(t) || d.theme === t || d.inherited === t;
  }
  function applyDim() {
    if (hovered) {
      const near = nbrs.get(hovered.id);
      nodeSel.classed("dim", (d) => d.id !== hovered.id && !near.has(d.id));
      linkSel.classed("dim", (l) => l.source.id !== hovered.id && l.target.id !== hovered.id)
        .classed("hi", (l) => l.source.id === hovered.id || l.target.id === hovered.id);
    } else if (spotlight) {
      nodeSel.classed("dim", (d) => !inSpot(d, spotlight));
      linkSel.classed("dim", (l) => !(inSpot(l.source, spotlight) && inSpot(l.target, spotlight))).classed("hi", false);
    } else {
      nodeSel.classed("dim", false);
      linkSel.classed("dim", false).classed("hi", false);
    }
    updateLabels();
  }

  // ---------- Tooltip ----------
  const tip = document.getElementById("tooltip");
  const touch = matchMedia("(hover: none)").matches;
  if (touch) document.querySelector(".intro .hint").textContent = "Tap a point to open it. Pinch to zoom, drag to move.";
  function showTip(e, d) {
    if (touch) return;
    const tn = themeName(d);
    const dot = `<span class="dot" style="background:${colorOf(d)}"></span>`;
    tip.innerHTML =
      (d.image ? `<img src="assets/${encodeURI(d.image)}" alt="">` : "") +
      `<div class="t-kicker">${dot}${esc(kindLabel(d))}${tn && d.kind !== "theme" ? " · " + esc(tn) : ""}</div>` +
      `<div class="t-title">${esc(d.title)}</div>` +
      (d.summary ? `<div class="t-sum">${esc(d.summary)}</div>` : "");
    tip.hidden = false;
    moveTip(e);
  }
  function moveTip(e) {
    const r = tip.getBoundingClientRect();
    let x = e.clientX + 16, y = e.clientY + 16;
    if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 16;
    if (y + r.height > innerHeight - 8) y = e.clientY - r.height - 16;
    tip.style.left = x + "px"; tip.style.top = y + "px";
  }

  nodeSel
    .on("mouseenter", (e, d) => { hovered = d; applyDim(); showTip(e, d); })
    .on("mousemove", moveTip)
    .on("mouseleave", () => { hovered = null; applyDim(); tip.hidden = true; })
    .on("click", (e, d) => { e.stopPropagation(); open(d.id); })
    .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(d.id); } });

  nodeSel.call(d3.drag()
    .on("start", (e, d) => { if (!e.active) sim.alphaTarget(0.2).restart(); d.fx = d.x; d.fy = d.y; })
    .on("drag", (e, d) => { d.fx = e.x; d.fy = e.y; tip.hidden = true; })
    .on("end", (e, d) => { if (!e.active) sim.alphaTarget(0); d.fx = null; d.fy = null; }));

  // ---------- Legend ----------
  const legend = document.getElementById("legend-themes");
  data.themes.forEach((t) => {
    const li = document.createElement("li");
    li.innerHTML = `<span class="dot" style="background:${t.color}"></span>${esc(t.name)}`;
    li.title = "Highlight this theme on the map";
    li.onclick = () => setSpot(spotlight === t.name ? null : t.name);
    li.dataset.theme = t.name;
    legend.appendChild(li);
  });
  function setSpot(t) {
    spotlight = t;
    legend.querySelectorAll("li").forEach((li) => {
      li.classList.toggle("on", li.dataset.theme === t);
      li.classList.toggle("off", !!t && li.dataset.theme !== t);
    });
    applyDim();
  }
  svg.on("click", () => setSpot(null));
  const lg = document.querySelector(".legend");
  document.getElementById("legend-toggle").onclick = () => {
    lg.classList.toggle("collapsed");
    document.getElementById("legend-toggle").setAttribute("aria-expanded", !lg.classList.contains("collapsed"));
  };
  if (innerWidth < 720) lg.classList.add("collapsed");

  // ---------- Search ----------
  const input = document.getElementById("search"), results = document.getElementById("results");
  let hits = [], active = 0;
  function renderHits() {
    results.innerHTML = hits.map((n, i) =>
      `<li class="${i === active ? "active" : ""}" data-id="${n.id}"><span class="dot" style="background:${colorOf(n)}"></span>${esc(n.title)}<small>${esc(kindLabel(n))}</small></li>`).join("");
  }
  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase();
    hits = q ? data.nodes.filter((n) => n.title.toLowerCase().includes(q) || (n.summary || "").toLowerCase().includes(q)).slice(0, 8) : [];
    active = 0; renderHits();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { active = Math.min(active + 1, hits.length - 1); renderHits(); e.preventDefault(); }
    if (e.key === "ArrowUp") { active = Math.max(active - 1, 0); renderHits(); e.preventDefault(); }
    if (e.key === "Enter" && hits[active]) choose(hits[active].id);
    if (e.key === "Escape") { input.value = ""; hits = []; renderHits(); }
  });
  results.addEventListener("click", (e) => { const li = e.target.closest("li"); if (li) choose(li.dataset.id); });
  function choose(id) { input.value = ""; hits = []; renderHits(); input.blur(); open(id); }

  // ---------- Popup ----------
  const backdrop = document.getElementById("modal-backdrop");
  const modal = document.getElementById("modal");
  let lastFocus = null;

  function chip(n) {
    const c = colorOf(n);
    const mark = n.kind === "reading" ? `<i class="ring" style="border-color:${c}"></i>` : `<span class="dot" style="background:${c}"></span>`;
    return `<button class="chip" data-id="${n.id}">${mark}<span>${esc(n.title)}</span></button>`;
  }
  function open(id, fromHash) {
    const n = byId.get(id);
    if (!n) return;
    const node = nodes.find((x) => x.id === id);
    if (backdrop.hidden) lastFocus = document.activeElement;
    tip.hidden = true;
    const c = colorOf(n);
    modal.querySelector(".modal-bar").style.background = c;
    const tn = themeName(n);
    document.getElementById("modal-kicker").textContent = kindLabel(n) + (tn && n.kind !== "theme" ? " · " + tn : "");
    document.getElementById("modal-title").textContent = n.title;

    let body = n.html;
    if (n.kind === "theme" || n.kind === "category") {
      const cut = body.search(/<h\d|<ul/);
      body = cut >= 0 ? body.slice(0, cut) : body;
    }
    if (n.kind === "theme") body += `<button class="spot" data-spot="${esc(n.title)}">Highlight this theme on the map →</button>`;
    document.getElementById("modal-body").innerHTML = body;
    const src = document.getElementById("modal-source");
    if (n.source) { src.href = n.source; src.hidden = false; } else src.hidden = true;

    const near = [...nbrs.get(id)].map((x) => byId.get(x));
    const themes = near.filter((x) => x.kind === "theme").sort((a, b) => (b.title === themeName(n)) - (a.title === themeName(n)));
    const rank = { work: 0, reading: 1, category: 2 };
    let foot = "";
    if (n.kind === "theme") {
      const work = near.filter((x) => x.kind === "work");
      const reading = near.filter((x) => x.kind === "reading");
      if (work.length) foot += `<h5>My work</h5><div class="chips">${work.map(chip).join("")}</div>`;
      if (reading.length) foot += `<h5>Reading</h5><div class="chips">${reading.map(chip).join("")}</div>`;
    } else {
      const others = near.filter((x) => x.kind !== "theme").sort((a, b) => rank[a.kind] - rank[b.kind]);
      if (themes.length) foot += `<h5>Theme${themes.length > 1 ? "s" : ""}</h5><div class="chips">${themes.map(chip).join("")}</div>`;
      if (others.length) foot += `<h5>Connected to</h5><div class="chips">${others.map(chip).join("")}</div>`;
    }
    const footer = document.getElementById("modal-footer");
    footer.innerHTML = foot;
    footer.hidden = !foot;

    backdrop.hidden = false;
    modal.querySelector(".modal-scroll").scrollTop = 0;
    footer.scrollTop = 0;
    if (!fromHash) history.replaceState(null, "", "#" + id);
    hovered = node; applyDim();
    if (node) focusOn(node);
    document.getElementById("modal-close").focus({ preventScroll: true });
  }
  function close() {
    backdrop.hidden = true;
    hovered = null; applyDim();
    history.replaceState(null, "", location.pathname + location.search);
    if (lastFocus) lastFocus.focus({ preventScroll: true });
  }
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) return close();
    const a = e.target.closest("[data-id]");
    if (a) { e.preventDefault(); open(a.dataset.id); return; }
    const s = e.target.closest("[data-spot]");
    if (s) { close(); setSpot(s.dataset.spot); fit(500); }
  });
  document.getElementById("modal-close").onclick = close;
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !backdrop.hidden) close();
    if (e.key === "/" && document.activeElement !== input) { e.preventDefault(); input.focus(); }
  });

  function fromHash() {
    const id = decodeURIComponent(location.hash.slice(1));
    if (id && byId.has(id)) open(id, true);
  }
  fromHash();
  window.addEventListener("hashchange", fromHash);
  applyDim();

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }
})();

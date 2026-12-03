"""Build the research map from the Obsidian vault.

Reads every note except those marked `publish: false`, turns wikilinks into map connections,
renders each note's text to HTML, and writes a static site to ./public.
Standard library only, so it runs anywhere Python 3 does.
"""
import html
import json
import os
import re
import shutil
import sys

ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".")
OUT = os.path.join(ROOT, "public")
SITE = os.path.join(ROOT, ".site")
SKIP_DIRS = {".git", ".github", ".obsidian", ".site", "templates", "private", "public", "assets", "node_modules", ".trash"}

# Theme pages, in legend order. The colour follows the theme everywhere.
THEMES = [
    ("Future of work", "#257de0"),
    ("Education", "#f47230"),
    ("Social institutions", "#00b894"),
    ("Democracy", "#f2a600"),
    ("Human judgment and oversight", "#ee7fac"),
    ("Alignment and safety", "#008a17"),
    ("Measurement and method", "#6a4ce2"),
    ("Intellectual roots", "#ec4647"),
]
THEME_NAMES = [t for t, _ in THEMES]

# Lines that only list connections. They make the map's links, so the popup
# shows them as chips at the bottom instead of repeating them in the text.
LINK_ONLY = re.compile(r"^\*\*(Themes|Related|Related reading|See also|Context):\*\*", re.I)


def parse_frontmatter(text):
    if not text.startswith("---"):
        return {}, text
    end = text.find("\n---", 3)
    if end == -1:
        return {}, text
    block, body = text[3:end], text[end + 4:]
    data, key = {}, None
    for line in block.splitlines():
        if not line.strip():
            continue
        m = re.match(r"^([A-Za-z_][\w-]*):\s*(.*)$", line)
        if m:
            key, val = m.group(1), m.group(2).strip()
            data[key] = [] if val == "" else val.strip('"').replace('\\"', '"')
        elif key and line.strip().startswith("- "):
            if not isinstance(data.get(key), list):
                data[key] = []
            data[key].append(line.strip()[2:].strip().strip('"'))
    return data, body


def inline(s, ids):
    """Render inline markdown: wikilinks, links, bold, italics."""
    out = []
    pos = 0
    token = re.compile(r"!\[\[([^\]]+)\]\]|\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]|\[([^\]]+)\]\(([^)\s]+)\)")
    for m in token.finditer(s):
        out.append(fmt(html.escape(s[pos:m.start()], quote=False)))
        if m.group(1):
            parts = m.group(1).split("|")
            name = parts[0].strip()
            width = parts[1].strip() if len(parts) > 1 and parts[1].strip().isdigit() else ""
            w = f' width="{width}"' if width else ""
            out.append(f'<img src="assets/{html.escape(name)}" alt=""{w} loading="lazy">')
        elif m.group(2):
            target = m.group(2).strip()
            label = (m.group(3) or target).strip()
            if target in ids:
                out.append(f'<a class="wl" href="#{html.escape(ids[target])}" data-id="{html.escape(ids[target])}">{fmt(html.escape(label, quote=False))}</a>')
            else:
                out.append(fmt(html.escape(label, quote=False)))
        else:
            out.append(f'<a href="{html.escape(m.group(5))}" target="_blank" rel="noopener">{fmt(html.escape(m.group(4), quote=False))}</a>')
        pos = m.end()
    out.append(fmt(html.escape(s[pos:], quote=False)))
    return "".join(out)


def fmt(s):
    s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?!\w)", r"<em>\1</em>", s)
    return s


def render(body, ids):
    """Small markdown renderer covering what the vault uses."""
    body = re.sub(r"%%.*?%%", "", body, flags=re.S)
    lines = [l for l in body.splitlines() if not LINK_ONLY.match(l.strip())]
    html_out, para, items = [], [], []

    def flush():
        if para:
            html_out.append("<p>" + "<br>".join(inline(p, ids) for p in para) + "</p>")
            para.clear()
        if items:
            html_out.append("<ul>" + "".join(f"<li>{inline(i, ids)}</li>" for i in items) + "</ul>")
            items.clear()

    for raw in lines:
        line = raw.rstrip()
        if not line.strip():
            flush()
            continue
        h = re.match(r"^(#{1,6})\s+(.*)$", line)
        if h:
            flush()
            level = min(len(h.group(1)) + 1, 4)
            html_out.append(f"<h{level}>{inline(h.group(2), ids)}</h{level}>")
        elif re.match(r"^\s*[-*]\s+", line):
            if para:
                flush()
            items.append(re.sub(r"^\s*[-*]\s+", "", line))
        else:
            if items:
                flush()
            para.append(line.strip())
    flush()
    return "\n".join(html_out)


def plain(body):
    body = re.sub(r"%%.*?%%", "", body, flags=re.S)
    body = re.sub(r"!\[\[[^\]]+\]\]", "", body)
    body = re.sub(r"\[\[([^\]|]+)\|([^\]]+)\]\]", r"\2", body)
    body = re.sub(r"\[\[([^\]]+)\]\]", r"\1", body)
    body = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", body)
    body = re.sub(r"[*#_`>]", "", body)
    for line in body.splitlines():
        t = line.strip()
        if t and not LINK_ONLY.match(line.strip()) and not re.match(r"^(Authors|Status|Link|Source|When and where|Themes|Related|See also|Context|Thesis):", t):
            return t
    return ""


def slug(name):
    s = re.sub(r"[^\w\s-]", "", name.lower())
    return re.sub(r"[\s_]+", "-", s).strip("-")


def kind_of(rel):
    parts = rel.split(os.sep)
    if parts[0] == "Themes":
        return "theme"
    if parts[0] == "Reading":
        return "category" if len(parts) == 2 else "reading"
    if parts[0] == "CV":
        return "category" if len(parts) == 2 else "work"
    return "other"


def main():
    notes = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS and not d.startswith(".")]
        for f in filenames:
            if not f.endswith(".md"):
                continue
            path = os.path.join(dirpath, f)
            rel = os.path.relpath(path, ROOT)
            with open(path, encoding="utf-8") as fh:
                meta, body = parse_frontmatter(fh.read())
            # Every note is on the map unless it says publish: false.
            if str(meta.get("publish", "")).lower() == "false":
                continue
            if f.startswith("Untitled") and not body.strip():
                continue
            notes.append({"name": f[:-3], "rel": rel, "meta": meta, "body": body})

    home = next((n for n in notes if n["rel"] == "index.md"), None)
    nodes = [n for n in notes if n["rel"] != "index.md"]
    ids, used = {}, set()
    for n in nodes:
        s = slug(n["name"]) or "note"
        while s in used:
            s += "-2"
        used.add(s)
        ids[n["name"]] = s

    link_re = re.compile(r"(?<!!)\[\[([^\]|#]+)")
    edges = set()
    out_nodes = []
    for n in nodes:
        visible = re.sub(r"%%.*?%%", "", n["body"], flags=re.S)  # links inside private comments do not count
        targets = [t.strip() for t in link_re.findall(visible) if t.strip() in ids and t.strip() != n["name"]]
        for t in targets:
            edges.add(tuple(sorted((ids[n["name"]], ids[t]))))
        kind = kind_of(n["rel"])
        if kind == "theme":
            theme = n["name"]
        else:
            theme = next((t for t in targets if t in THEME_NAMES), None)
        themes_linked = [t for t in dict.fromkeys(targets) if t in THEME_NAMES]
        meta = n["meta"]
        img = re.search(r"!\[\[([^\]|]+)", n["body"])
        out_nodes.append({
            "id": ids[n["name"]],
            "title": meta.get("title") or n["name"],
            "kind": kind,
            "type": meta.get("type") or {"theme": "Theme", "category": "Section"}.get(kind, ""),
            "theme": theme,
            "themes": themes_linked if kind != "theme" else [n["name"]],
            "source": meta.get("source") or "",
            "tags": meta.get("tags") if isinstance(meta.get("tags"), list) else ([meta["tags"]] if meta.get("tags") else []),
            "summary": plain(n["body"])[:220],
            "text": html.unescape(re.sub(r"<[^>]+>", " ", render(n["body"], ids))).strip(),
            "html": render(n["body"], ids),
            "image": img.group(1).strip() if img else "",
        })

    # Nodes with no theme of their own take the most common theme of their neighbours.
    by_id = {n["id"]: n for n in out_nodes}
    nbrs = {n["id"]: [] for n in out_nodes}
    for a, b in edges:
        nbrs[a].append(b)
        nbrs[b].append(a)
    for n in out_nodes:
        if not n["theme"] and n["kind"] in ("work", "reading"):
            counts = {}
            for m in nbrs[n["id"]]:
                t = by_id[m]["theme"] if by_id[m]["kind"] != "category" else None
                if t:
                    counts[t] = counts.get(t, 0) + 1
            if counts:
                n["inherited"] = max(counts, key=counts.get)

    intro = ""
    if home:
        intro = next((p.strip() for p in re.sub(r"%%.*?%%", "", home["body"], flags=re.S).split("\n\n") if p.strip() and not p.strip().startswith("**")), "")

    data = {
        "themes": [{"name": t, "color": c, "id": ids.get(t, slug(t))} for t, c in THEMES],
        "intro": intro,
        "nodes": out_nodes,
        "links": [{"source": a, "target": b} for a, b in sorted(edges)],
    }

    if os.path.exists(OUT):
        shutil.rmtree(OUT)
    os.makedirs(os.path.join(OUT, "assets"))
    for f in ("map.js", "map.css", "favicon.png"):
        shutil.copy(os.path.join(SITE, f), os.path.join(OUT, f))
    # Version the script and stylesheet so browsers never mix old and new files.
    import hashlib
    with open(os.path.join(SITE, "index.html"), encoding="utf-8") as fh:
        page = fh.read()
    for f in ("map.js", "map.css"):
        with open(os.path.join(SITE, f), "rb") as fh:
            v = hashlib.sha1(fh.read()).hexdigest()[:8]
        page = page.replace(f'"{f}"', f'"{f}?v={v}"')
    with open(os.path.join(OUT, "index.html"), "w", encoding="utf-8") as fh:
        fh.write(page)
    # Obsidian finds an embedded file by its name anywhere in the vault; do the same.
    files_by_name = {}
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if not d.startswith(".") and d not in ("public", "node_modules")]
        for f in filenames:
            files_by_name.setdefault(f, os.path.join(dirpath, f))
    for n in out_nodes:
        for name in re.findall(r'src="assets/([^"]+)"', n["html"]):
            src = files_by_name.get(html.unescape(name))
            if src:
                shutil.copy(src, os.path.join(OUT, "assets", html.unescape(name)))
    with open(os.path.join(OUT, "data.json"), "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False)
    open(os.path.join(OUT, ".nojekyll"), "w").close()
    print(f"{len(out_nodes)} nodes, {len(edges)} links -> {OUT}")


if __name__ == "__main__":
    main()

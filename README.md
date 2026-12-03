# Research map

Source for [ari-shu.github.io/map](https://ari-shu.github.io/map), built with [Quartz](https://quartz.jzhao.xyz) from an Obsidian vault.

## How it works

- Open this folder as a vault in Obsidian.
- A note appears on the site only when its frontmatter says `publish: true`. Notes with `publish: false` stay off the site, but they are still visible in this public repository.
- Anything in `private/` is never published and never uploaded.
- Text between `%%` signs is a private comment: visible in Obsidian, hidden on the site.
- Every push to `main` rebuilds the site with GitHub Actions, usually within a few minutes.
- New notes: use the templates in `templates/` (Obsidian command: "Templates: Insert template").
- Link each new page to at least one theme page (`Themes/`) so it joins the graph.

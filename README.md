# Research map

Source for [ari-shu.github.io/map](https://ari-shu.github.io/map): an interactive map built from this Obsidian vault.

## How it works

- Open this folder as a vault in Obsidian and edit notes as usual.
- A note appears on the map only when its frontmatter says `publish: true`. Notes with `publish: false` stay off the map, but they are still visible in this public repository.
- Anything in `private/` is never published and never uploaded.
- Text between `%%` signs is a private comment: visible in Obsidian, hidden on the map.
- **Links make the map.** Every `[[wikilink]]` between published notes becomes a line on the map.
- **Themes set the colour.** A note takes the colour of the first theme page (in `Themes/`) it links to.
- Lines starting with `**Themes:**`, `**Related:**`, `**See also:**` or `**Context:**` only make connections: on the map they appear as chips under the entry, not in its text.
- Every push to `main` rebuilds the map with GitHub Actions, usually within a minute or two.
- New notes: use the templates in `templates/` (Obsidian command: "Templates: Insert template").

The map code lives in `.site/` (hidden in Obsidian): `build.py` turns the notes into `data.json`, and `index.html`, `map.js` and `map.css` draw the map. To preview locally: `python3 .site/build.py . && cd public && python3 -m http.server`.

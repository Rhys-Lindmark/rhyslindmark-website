# Dev tools market map

Source for https://ai.rhyslindmark.com/dev-tools-market-map (served from `public/dev-tools-market-map/`).

- `research/research-*.json`: raw output of five research agents, one per stage, every figure with a source URL and date.
- `research/verify-*.json`: two fact-check passes over the 63 headline figures (verdict, corrected value, best source).
- `overrides.json`: curation and fact-check fixes (page copy, segments, which figure each card shows, corrections, source swaps).
- `curate.mjs`: research + overrides → `data.json` (the committed dataset).
- `build.mjs`: `data.json` → `public/dev-tools-market-map/{index.html,index.md,data.json}`.
- `story.json` + `story.mjs`: the scroll walkthrough of one agent-driven change (toy repo, 10 steps, illustrative model calls per step).
- `volume.json` + `volume.mjs`: "how many a day", earlier vs latest daily rate per step, with `like_for_like` flags, `growth_text` where a multiple shouldn't be drawn as a bar, and `est` (Dec 2026 estimate: range + method).
- `lands.json` + `lands.mjs`: "where the volume lands", sourced usage facts per step plus Open AEO first-pick rates read at build time from `aeo-results.json` (the first study, December 2026; the site at /aeo now has newer data in another format), and the decision-model box. `publish: false` hides the section.

To update: edit `overrides.json` (or add research), then

    node scripts/dev-tools-market-map/curate.mjs && node scripts/dev-tools-market-map/build.mjs

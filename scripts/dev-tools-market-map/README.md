# Dev tools market map

Source for https://ai.rhyslindmark.com/dev-tools-market-map (served from `public/dev-tools-market-map/`).

- `research/research-*.json`: raw output of five research agents, one per stage, every figure with a source URL and date.
- `research/verify-*.json`: two fact-check passes over the 63 headline figures (verdict, corrected value, best source).
- `overrides.json`: curation and fact-check fixes (page copy, segments, which figure each card shows, corrections, source swaps).
- `curate.mjs`: research + overrides → `data.json` (the committed dataset).
- `build.mjs`: `data.json` → `public/dev-tools-market-map/{index.html,index.md,data.json}`.

To update: edit `overrides.json` (or add research), then

    node scripts/dev-tools-market-map/curate.mjs && node scripts/dev-tools-market-map/build.mjs

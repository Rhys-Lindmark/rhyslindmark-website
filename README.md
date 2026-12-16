# rhyslindmark.com

Source for [rhyslindmark.com](https://rhyslindmark.com) and [ai.rhyslindmark.com](https://ai.rhyslindmark.com) (the [Auto DevRel hub](https://ai.rhyslindmark.com/auto-devrel) and the [dev tools market map](https://ai.rhyslindmark.com/dev-tools-market-map); [list below](#airhyslindmarkcom-projects-in-this-repo)), built with [Astro](https://astro.build) and deployed on Cloudflare Pages.

## Structure

```
src/
├── pages/            # routes (index, us, work-with-me, resume, music-for-18-pianos, marriage-counseling-with-capitalism)
├── layouts/           # shared page layout
├── assets/images/     # page imagery
└── styles/            # global styles
functions/
└── _middleware.js     # Cloudflare Pages function: verified legacy article redirects
public/                # static assets served as-is (e.g. resume.pdf)
*.md                   # long-form source content pulled into pages (about-me, date-me, us, work-with-me, etc.)
```

Several top-level `*.md` files (`about-me-source.md`, `date-me-source.md`, `us-book-source.md`, `work-with-me.md`, `resume.md`, `music-for-18-pianos-source.md`) hold the long-form writing rendered on their respective pages via `marked`.

## ai.rhyslindmark.com projects in this repo

This repo also serves [ai.rhyslindmark.com](https://ai.rhyslindmark.com). Most projects there have their own repo; these live here:

- **Auto DevRel hub**: [ai.rhyslindmark.com/auto-devrel](https://ai.rhyslindmark.com/auto-devrel). Page: `src/pages/auto-devrel/`; experiment list: `public/auto-devrel/experiments.json`; hit counter (human / agent / crawler, no IPs): `functions/_lib/devrel-log.js`; stats API: `functions/auto-devrel/stats.js`. Each experiment has its own repo (devrel-models, devrel-since, devrel-mcp, devrel-hn-agents).
- **Dev tools market map**: [ai.rhyslindmark.com/dev-tools-market-map](https://ai.rhyslindmark.com/dev-tools-market-map). Research, fact-checks, curation and build script: `scripts/dev-tools-market-map/` (see its README); data: `scripts/dev-tools-market-map/data.json`.

## Development

```sh
npm install
npm run dev       # localhost:4321
```

| Command           | Action                                      |
| ----------------- | -------------------------------------------- |
| `npm run dev`     | Start local dev server                       |
| `npm run build`   | Build production site to `./dist/`           |
| `npm run preview` | Preview the production build locally         |
| `npm run resume:pdf` | Rebuild and print `/resume` to `public/resume.pdf` (needs Chrome) |
| `npm run astro`   | Run any Astro CLI command                    |

## Deployment

Deployed via Cloudflare Pages (`wrangler.toml`). After trying local pages, `functions/_middleware.js` redirects only the verified article slugs in `functions/_legacy/posts.js` to their Substack posts. These redirects apply to GET/HEAD requests on the main domain only. Unknown paths and missing AI routes return local 404s. Verify a destination before adding a legacy slug.

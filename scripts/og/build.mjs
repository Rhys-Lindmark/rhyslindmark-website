// Runs after `astro build`: gives every built page a link card.
//
// 1. Collects data cards (scripts/og/cards.mjs) and a generic card for every
//    other HTML page in dist/, from its <title> and description.
// 2. Renders each to dist/og/<path>.png (1200×630) and adds the missing
//    og:/twitter: tags to the page. A page that sets its own og:image keeps it.
// 3. Writes the old /aeo/c/<slug> share URLs, which redirect to /aeo/<slug>
//    (or the app's #/c/<slug> view until that page exists).
// 4. Renders cards for mounted projects and Function pages, fetched live, and
//    writes dist/og/manifest.json, which functions/_lib/og-cards.js reads to tag
//    those pages at request time.
//
// Usage: node scripts/og/build.mjs            (after astro build)
//        node scripts/og/build.mjs --only /aeo (render a subset, for checking)
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { cardPath, cardTags } from '../../functions/_lib/og-cards.js';
import { shortSubtitle } from './subtitles.mjs';

const ROOT = process.cwd();
const DIST = join(ROOT, 'dist');
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;

const MAIN = 'https://www.rhyslindmark.com';
const AI = 'https://ai.rhyslindmark.com';
// Paths that belong to the main site; everything else in dist/ is an ai.rhyslindmark.com page.
const MAIN_PATHS = ['/', '/work-with-me', '/resume', '/us', '/music-for-18-pianos', '/marriage-counseling-with-capitalism', '/tools', '/posts', '/podcast-transcripts'];
const isMain = (p) => p !== '/tools/sf-hosting' && MAIN_PATHS.some((m) => p === m || (m !== '/' && p.startsWith(`${m}/`)));
// Behind the /jev login, or not pages at all: no card.
const SKIP = (p) => p === '/404' || p.startsWith('/jev-private') || p.startsWith('/vendor/')
	|| (p.startsWith('/jev') && !p.startsWith('/jev/demos/wiki') && !p.startsWith('/jev/demos/tru'));
// Pages not in dist/ (Functions, proxies) whose card is made from the live page: path → origin.
const LIVE_PAGES = { '/exa': 'https://ai.rhyslindmark.com', '/coad': 'https://ai.rhyslindmark.com', '/podcast-transcripts': 'https://www.rhyslindmark.com' };

// Card images this script makes; a page or proxy that already points at one is still ours to draw.
const OURS = /^https:\/\/(www\.|ai\.)?rhyslindmark\.com\/og\//;
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith('.html') ? [join(dir, e.name)] : []);
const decode = (s) => s.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp|mdash|ndash|middot|rsquo|lsquo|ldquo|rdquo);/gi, (m, c) => {
	if (c[0] === '#') return String.fromCodePoint(c[1].toLowerCase() === 'x' ? parseInt(c.slice(2), 16) : Number(c.slice(1)));
	return { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', mdash: '—', ndash: '–', middot: '·', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' }[c.toLowerCase()];
});

// What a page's <head> already says.
export function readHead(html) {
	// <head> is optional in HTML: without one, read everything before <body>.
	const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? html.split(/<body\b/i)[0];
	const has = new Set();
	const meta = {};
	for (const [tag] of head.matchAll(/<meta\b[^>]*>/gi)) {
		const name = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
		if (!name) continue;
		has.add(name);
		const content = tag.match(/\bcontent\s*=\s*"([^"]*)"/i)?.[1] ?? tag.match(/\bcontent\s*=\s*'([^']*)'/i)?.[1];
		if (content !== undefined) meta[name] = decode(content).trim();
	}
	const title = decode(head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').replace(/\s+/g, ' ').trim();
	const canonical = head.match(/<link\b[^>]*rel=["']canonical["'][^>]*>/i)?.[0].match(/href=["']([^"']+)["']/i)?.[1];
	return { has, meta, title, canonical, hasHead: /<\/head>/i.test(html) };
}

// Title parts that only name the site or series: they move to the corner of the card.
const SERIES = /^(Rhys Lindmark|Rhysbot|AI ?\/? ?2026|ai\.rhyslindmark\.com)$/i;
function splitTitle(t) {
	const parts = t.split(/\s+[·—–|]\s+|\s+[·—–|]$|^[·—–|]\s+/).map((x) => x.trim()).filter(Boolean);
	const series = parts.filter((x) => SERIES.test(x));
	const rest = parts.filter((x) => !SERIES.test(x));
	// "AI Bubble Observatory — Markets, buildout & evidence": a long subtitle part is dropped.
	const joined = rest.join(': ');
	return { title: (joined.length > 40 ? rest[0] : joined) || parts[0] || '', kicker: series.find((x) => !/Rhys Lindmark|rhyslindmark/i.test(x)) };
}
// Up to `max` characters, ending on a full sentence when one fits, else at a comma, else at a word with "…".
function clip(text, max) {
	if (!text) return text;
	text = text.replace(/\s+/g, ' ').trim();
	if (text.length <= max) return text;
	const sentences = text.match(/[^.!?]+[.!?]+(\s|$)/g) || [];
	let out = '';
	for (const x of sentences) { if ((out + x).trim().length > max) break; out += x; }
	if (out.trim().length >= max * 0.4) return out.trim();
	// No sentence fits: end at the last comma that keeps most of it ("a, b, c, d…" → "a, b, c.").
	const comma = text.slice(0, max).lastIndexOf(', ');
	if (comma >= max * 0.5) return `${text.slice(0, comma)}.`;
	const cut = text.slice(0, max - 1);
	return `${cut.slice(0, cut.lastIndexOf(' ') > max * 0.6 ? cut.lastIndexOf(' ') : cut.length).replace(/[,;:.\s—–-]+$/, '')}…`;
}
// Per-page fixes where the page's own title or description makes a poor card.
const OVERRIDES = {
	'/tools': { title: 'Tools by Rhys Lindmark' },
};

function pageOrigin(path, canonical) {
	if (canonical && /^https:\/\/(www\.|ai\.)?rhyslindmark\.com\//.test(canonical)) return new URL(canonical).origin.replace('//rhyslindmark.com', '//www.rhyslindmark.com');
	return isMain(path) ? MAIN : AI;
}
function pageURL(path, canonical) {
	if (canonical && /^https:\/\/(www\.|ai\.)?rhyslindmark\.com\//.test(canonical)) return canonical;
	if (path === '/ai') return `${AI}/`;
	return `${pageOrigin(path)}${path}`;
}
function markFor(origin, path) {
	const host = origin.replace('https://', '').replace(/^www\./, '');
	if (path === '/ai' && host.startsWith('ai.')) return host;
	return path === '/' ? host : `${host}${path}`;
}
function genericCard(path, origin, head, repeated = new Set()) {
	const { title: rawTitle, kicker } = splitTitle(head.meta['og:title'] || head.title || 'Rhys Lindmark');
	const title = clip(rawTitle, 80);
	let description = head.meta['og:description'] || head.meta.description || '';
	// Drop a description that just repeats the title, or one many pages share.
	if (description.toLowerCase().startsWith(title.toLowerCase())) description = description.slice(title.length).replace(/^[\s.:—–-]+/, '');
	if (repeated.has(description) || description === 'Rhys Lindmark') description = '';
	const card = {
		type: 'generic',
		mark: markFor(origin, path),
		kicker,
		title,
		// One short hook line (scripts/og/subtitles.mjs), or the description's first sentence if it is short.
		subtitle: shortSubtitle(path, description),
		alt: description ? `${title}: ${description}` : title,
	};
	return { ...card, ...OVERRIDES[path] };
}

const keyFor = (path) => (path === '/' ? 'home' : path.slice(1));
async function writeCard(path, card, origin) {
	const png = await renderCard(card, path);
	const file = join(DIST, 'og', `${keyFor(path)}.png`);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, png);
	// The hash changes when the card does, so a new post never gets a card X cached earlier.
	const v = createHash('sha1').update(png).digest('hex').slice(0, 8);
	return { img: `${origin}/og/${keyFor(path)}.png?v=${v}`, alt: card.alt || card.title, bytes: png.length };
}

function inject(html, tags) {
	return html.replace(/<\/head>/i, () => `${tags}\n</head>`);
}

let renderCard, aeoCards, ossBotCards, siteCards;
async function main() {
	// Imported here so a checkout without `npm install` (no satori) skips cards instead of failing the build.
	({ renderCard } = await import('./template.mjs'));
	({ aeoCards, ossBotCards, siteCards } = await import('./cards.mjs'));
	// A data source that fails (moved file, renamed field, network) falls back to
	// generic cards; it must never fail the site build.
	const data = {};
	for (const [name, source] of [['site', () => siteCards(ROOT)], ['aeo', () => aeoCards(ROOT)], ['oss-bot', ossBotCards]]) {
		try { Object.assign(data, await source()); } catch (e) { console.warn(`og: ${name} cards unavailable (${e.message}); generic cards instead`); }
	}

	const manifest = {};
	const report = [];
	const want = (p) => !only || p === only || p.startsWith(`${only}/`) || p.startsWith('_');

	// AEO category cards are rendered whether or not their page exists yet, so the
	// URL scheme /og/aeo/<slug>.png is always there for the AEO app to point at.
	const rendered = {};
	for (const [path, spec] of Object.entries(data)) {
		if (!path.startsWith('/aeo/') || !want(path)) continue;
		rendered[path] = await writeCard(path, spec, AI);
		manifest[path] = { img: rendered[path].img, alt: rendered[path].alt };
	}

	// 1–2. Every built page.
	const pages = walk(DIST).map((file) => ({ file, path: cardPath(`/${relative(DIST, file)}`) })).filter(({ path }) => !SKIP(path) && want(path));
	for (const page of pages) page.html = readFileSync(page.file, 'utf8');
	const counts = {};
	for (const { html } of pages) { const d = readHead(html).meta.description; if (d) counts[d] = (counts[d] || 0) + 1; }
	const repeated = new Set(Object.keys(counts).filter((d) => counts[d] > 3));
	for (const { file, path, html } of pages) {
		const head = readHead(html);
		if (!head.hasHead) { report.push([path, 'no </head>, skipped']); continue; }
		const origin = pageOrigin(path, head.canonical);
		const url = pageURL(path, head.canonical);
		const title = head.meta['og:title'] || head.title || 'Rhys Lindmark';
		const description = head.meta['og:description'] || head.meta.description;
		let card = null;
		let image = head.meta['og:image'] || head.meta['twitter:image'];
		// A page may point at its card's URL itself (/og/<path>.png): still draw the card.
		const ours = image && OURS.test(image);
		if (!image || ours) {
			card = rendered[path] || await writeCard(path, data[path] || genericCard(path, origin, head, repeated), origin);
			if (!image) image = card.img;
			manifest[path] = { img: card.img, alt: card.alt };
		}
		const tags = cardTags({ title, description, url, image, alt: card?.alt || head.meta['og:image:alt'] || title, width: card ? 1200 : null, height: card ? 630 : null }, head.has);
		if (tags) writeFileSync(file, inject(html, tags));
		report.push([path, card ? `card ${Math.round(card.bytes / 1024)} KB` : 'own image']);
	}

	// 3. /aeo/c/<slug>, the first share URLs: the right tags for crawlers, then the
	// category's page (/aeo/<slug>) once the app has one, else its #/c/<slug> view.
	for (const [path, spec] of Object.entries(data)) {
		if (!path.startsWith('/aeo/') || !want(path)) continue;
		const slug = path.slice('/aeo/'.length);
		const card = rendered[path];
		const hasPage = [join(DIST, 'aeo', slug, 'index.html'), join(DIST, 'aeo', `${slug}.html`)].some((f) => existsSync(f));
		const app = hasPage ? `/aeo/${slug}` : `/aeo/#/c/${slug}`;
		const url = hasPage ? `${AI}/aeo/${slug}` : `${AI}/aeo/c/${slug}`;
		const tags = cardTags({ title: spec.pageTitle, description: spec.description, url, image: card.img, alt: card.alt });
		const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${spec.pageTitle.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</title>
<meta name="description" content="${spec.description.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}">
<link rel="canonical" href="${url}">
${tags}
<script>location.replace(${JSON.stringify(app)} + location.search);</script>
</head>
<body><p><a href="${app}">${spec.pageTitle.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</a></p></body>
</html>
`;
		// /aeo/c/<slug>.html is served at /aeo/c/<slug> with no redirect.
		mkdirSync(join(DIST, 'aeo', 'c'), { recursive: true });
		writeFileSync(join(DIST, 'aeo', 'c', `${slug}.html`), page);
		report.push([`/aeo/c/${slug}`, `share page → ${app}`]);
	}

	// 4. Mounted projects and Function pages: cards from live data or the live page.
	const middleware = readFileSync(join(ROOT, 'functions', '_middleware.js'), 'utf8');
	const block = middleware.match(/const AI_SITES = \{([\s\S]*?)\n\};/)?.[1] ?? '';
	const mounts = [...block.matchAll(/^\s*'(\/[^']+)':/gm)].map((m) => m[1]);
	const live = { ...Object.fromEntries(mounts.map((m) => [m, AI])), ...LIVE_PAGES };
	await Promise.all(Object.entries(live).filter(([path]) => want(path)).map(async ([path, origin]) => {
		let spec = data[path];
		if (!spec) {
			try {
				const res = await fetch(`${origin}${path}`, { headers: { 'user-agent': 'Twitterbot/1.0', accept: 'text/html' }, signal: AbortSignal.timeout(15000) });
				const head = readHead(await res.text());
				if (!res.ok) throw new Error(String(res.status));
				// Tags our own middleware added (/og/ images) don't count as the page's own.
				const own = head.meta['og:image'] || head.meta['twitter:image'];
				if (own && !OURS.test(own)) { report.push([path, 'mounted, own image']); return; }
				spec = genericCard(path, origin, head);
			} catch (e) { report.push([path, `mounted, fetch failed (${e.message}); default card`]); return; }
		}
		const card = await writeCard(path, spec, origin);
		// mount: pages under this path fall back to this card.
		manifest[path] = { img: card.img, alt: card.alt, mount: true };
		report.push([path, `mounted, card ${Math.round(card.bytes / 1024)} KB`]);
	}));

	// Defaults for any page with no card of its own.
	manifest._ai = await writeCard('/_default-ai', { type: 'generic', mark: 'ai.rhyslindmark.com', title: 'AI projects by Rhys Lindmark', subtitle: 'Open experiments, trackers and tools for AI builders.', alt: 'AI projects by Rhys Lindmark' }, AI).then(({ img, alt }) => ({ img, alt }));
	manifest._main = await writeCard('/_default', { type: 'generic', mark: 'rhyslindmark.com', title: 'Rhys Lindmark', subtitle: 'Essays, projects and tools.', alt: 'Rhys Lindmark' }, MAIN).then(({ img, alt }) => ({ img, alt }));

	writeFileSync(join(DIST, 'og', 'manifest.json'), `${JSON.stringify(manifest, null, '\t')}\n`);
	const cards = Object.keys(manifest).length;
	console.log(`og: ${cards} cards, ${report.length} pages`);
	if (process.argv.includes('--verbose')) for (const [p, r] of report.sort()) console.log(`  ${p}  ${r}`);
}

// Cards are a nice-to-have: if anything here breaks, warn and let the deploy go out.
try { await main(); } catch (e) { console.error(`og: card build failed, deploying without new cards: ${e.stack || e}`); }

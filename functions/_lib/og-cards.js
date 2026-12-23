// Link cards (og:/twitter: tags) for every page on rhyslindmark.com and ai.rhyslindmark.com.
//
// Static pages get their tags at build time (scripts/og/build.mjs writes the PNGs
// to /og/ and the tags into each built HTML file). This file covers the rest at
// request time: pages rendered by Functions and mounted projects (AI_SITES) that
// lack an og:image get one from /og/manifest.json, or the site's default card.
// A page that sets its own og:image keeps it.

export const SITE_NAME = 'Rhys Lindmark';
// Crawlers that fetch a page to draw its link preview (X, Facebook/WhatsApp, Slack, LinkedIn, Discord, Telegram, iMessage...).
export const UNFURL_BOTS = /Twitterbot|facebookexternalhit|Facebot|Slackbot|LinkedInBot|Discordbot|TelegramBot|WhatsApp|redditbot|Applebot|Pinterestbot|Embedly|Iframely|Mastodon|Bluesky|Cardyb/i;
export const HOSTS = new Set(['www.rhyslindmark.com', 'rhyslindmark.com', 'ai.rhyslindmark.com']);

// Text read from a page's own tags is already escaped (&#x27;, &amp;), so an entity is left as it is.
function attr(value) {
	return String(value).replace(/&(?!(?:[a-z]+|#\d+|#x[\da-f]+);)/gi, '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

// The tags a page is missing, as HTML. `has` holds the og:/twitter: names already on the page.
export function cardTags({ title, description, url, image, alt, width = 1200, height = 630 }, has = new Set()) {
	const fields = [
		['og:type', 'website'],
		['og:site_name', SITE_NAME],
		['og:title', title],
		['og:description', description],
		['og:url', url],
		['og:image', image],
		['og:image:width', image && width ? String(width) : null],
		['og:image:height', image && height ? String(height) : null],
		['og:image:alt', alt || title],
		['twitter:card', 'summary_large_image'],
		['twitter:title', title],
		['twitter:description', description],
		['twitter:image', image],
		['twitter:image:alt', alt || title],
	];
	return fields
		.filter(([name, value]) => value && !has.has(name))
		.map(([name, value]) => `<meta ${name.startsWith('og:') ? 'property' : 'name'}="${name}" content="${attr(value)}">`)
		.join('\n');
}

// "/aeo/" and "/aeo/index.html" and "/aeo" are the same page; so are "/x.html" and "/x".
export function cardPath(pathname) {
	let p = pathname.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
	if (p.length > 1) p = p.replace(/\/+$/, '');
	return p || '/';
}

let manifestCache = null;
async function loadManifest(env, url) {
	if (manifestCache && Date.now() - manifestCache.at < 300_000) return manifestCache.data;
	let data = {};
	try {
		const res = await env.ASSETS.fetch(new URL('/og/manifest.json', url));
		if (res.ok) data = await res.json();
	} catch {}
	manifestCache = { at: Date.now(), data };
	return data;
}

export function pickCard(manifest, url) {
	let path = cardPath(url.pathname);
	if (url.hostname === 'ai.rhyslindmark.com' && path === '/') path = '/ai';
	if (manifest[path]) return manifest[path];
	// A page inside a mounted project falls back to the project's card.
	const mount = Object.keys(manifest).filter((k) => manifest[k].mount && path.startsWith(`${k}/`)).sort((a, b) => b.length - a.length)[0];
	if (mount) return manifest[mount];
	return manifest[url.hostname === 'ai.rhyslindmark.com' ? '_ai' : '_main'] || null;
}

export function wantsCardTags(request, response, url) {
	return request.method === 'GET'
		&& response.status === 200
		&& HOSTS.has(url.hostname)
		&& (response.headers.get('content-type') || '').includes('text/html');
}

// Streams the page through HTMLRewriter and adds the missing tags just before </head>.
export async function withCardTags(context, response, url) {
	if (typeof HTMLRewriter === 'undefined') return response;
	const manifest = await loadManifest(context.env, url);
	const seen = { has: new Set(), title: '', description: '', ogTitle: '', ogDescription: '', canonical: '' };
	return new HTMLRewriter()
		.on('meta', {
			element(el) {
				const name = (el.getAttribute('property') || el.getAttribute('name') || '').toLowerCase();
				if (!name) return;
				seen.has.add(name);
				const content = el.getAttribute('content') || '';
				if (name === 'description') seen.description = content;
				if (name === 'og:title') seen.ogTitle = content;
				if (name === 'og:description') seen.ogDescription = content;
			},
		})
		.on('title', { text(t) { seen.title += t.text; } })
		.on('link[rel="canonical"]', { element(el) { seen.canonical = el.getAttribute('href') || ''; } })
		.on('head', {
			element(el) {
				el.onEndTag((end) => {
					const ownImage = seen.has.has('og:image') || seen.has.has('twitter:image');
					const card = ownImage ? null : pickCard(manifest, url);
					if (!ownImage && !card) return;
					const title = seen.ogTitle || seen.title.trim() || SITE_NAME;
					const description = seen.ogDescription || seen.description || undefined;
					const canonical = /^https:\/\/(www\.|ai\.)?rhyslindmark\.com\//.test(seen.canonical) ? seen.canonical : `${url.origin}${url.pathname}`;
					const image = card ? new URL(card.img, 'https://www.rhyslindmark.com').href : undefined;
					// With its own image, a page only gets the large-card switch and the text tags.
					const tags = cardTags({ title, description, url: canonical, image, alt: card ? card.alt : undefined, width: card ? 1200 : null, height: card ? 630 : null }, seen.has);
					if (tags) end.before(`${tags}\n`, { html: true });
				});
			},
		})
		.transform(response);
}

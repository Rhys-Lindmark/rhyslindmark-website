// Serve local pages first. Only explicitly verified legacy article paths on the
// main site may redirect to Substack; unknown URLs keep their local 404.
import { LEGACY_POST_SLUGS } from './_legacy/posts.js';
import { poppyDiscovery } from './_lib/poppy-discovery.js';
import { jevGate, serveJevPage, shortToDocs, isPrivatePath, privateGate, handleJevLogin } from './_lib/jev-view.js';
import { withJevTheme } from './_lib/jev-theme.js';
import { logHit } from './_lib/devrel-log.js';
import { UNFURL_BOTS, wantsCardTags, withCardTags } from './_lib/og-cards.js';

const AI_SITES = {
	'/tools/lean-coffee': 'https://lean-coffee-together.rhyslindmark.chatgpt.site',
	'/byow': 'https://byow.rhyslindmark.chatgpt.site',
	'/domestication': 'https://visualizing-reality.rhyslindmark.chatgpt.site',
	'/givebetter': 'https://givebetter.rhyslindmark.workers.dev',
	'/music': 'https://songs-for-self.rhyslindmark.workers.dev',
	'/games': 'https://ai-games-accelerator.rhyslindmark.chatgpt.site',
	'/claims': 'https://ai-claims-accelerator.rhyslindmark.chatgpt.site',
	'/bubble': 'https://ai-bubble-observatory.rhyslindmark.chatgpt.site',
	'/aeo': 'https://open-aeo.rhyslindmark.workers.dev', // github.com/swyxio/open-aeo
	'/python': 'https://python-guide.rhyslindmark.workers.dev', // github.com/Rhys-Lindmark/python-guide
	'/oss-bot': 'https://oss-bot.rhyslindmark.workers.dev', // every PR the OSS Bot opened; bot/ in github.com/Rhys-Lindmark/oss-bot
	'/ai-dev-survey-2027': 'https://agent-dev-survey.rhyslindmark.workers.dev', // github.com/Rhys-Lindmark/agent-dev-survey
	'/agent-native': 'https://agent-native-lang.rhyslindmark.workers.dev', // github.com/Rhys-Lindmark/agent-native-lang
	// Auto DevRel experiments live under /auto-devrel/ (one repo + Worker each; see AGENTS.md and ~/Documents/Code/auto-devrel).
	'/auto-devrel/models': 'https://devrel-models.rhyslindmark.workers.dev',
	'/auto-devrel/since': 'https://devrel-since.rhyslindmark.workers.dev',
	'/auto-devrel/mcp': 'https://devrel-mcp.rhyslindmark.workers.dev',
	'/auto-devrel/hn-agents': 'https://devrel-hn-agents.rhyslindmark.workers.dev',
	'/auto-devrel/status': 'https://devrel-status.rhyslindmark.workers.dev',
};
// Mounted projects that serve a markdown twin at /index.md, reachable as /<slug>.md.
const DEVREL_PROJECTS = new Set(['/auto-devrel/models', '/auto-devrel/since', '/auto-devrel/mcp', '/auto-devrel/hn-agents', '/auto-devrel/status', '/python', '/ai-dev-survey-2027', '/agent-native']);

// Auto DevRel's first URLs (2026-12-14/15), before everything moved under /auto-devrel/.
// 308 keeps the method, so an MCP client POSTing to /mcp follows it.
const LEGACY_DEVREL = ['/models', '/since', '/mcp'];
export function legacyDevrelRedirect(url) {
	if (url.hostname !== 'ai.rhyslindmark.com') return null;
	const p = url.pathname;
	let to = null;
	let status = 308;
	// The Auto DevRel hub folded into /devrel-bot on 2026-12-16 (one identity). Its
	// tools keep their /auto-devrel/<slug> URLs, so the MCP endpoint never moves.
	if (['/devrel', '/devrel/', '/auto-devrel', '/auto-devrel/'].includes(p)) { to = '/devrel-bot'; status = 301; }
	else if (p === '/devrel.md' || p === '/auto-devrel.md') { to = '/devrel-bot.md'; status = 301; }
	else if (LEGACY_DEVREL.some((s) => p === s || p === `${s}.md` || p.startsWith(`${s}/`))) to = `/auto-devrel${p}`;
	if (!to) return null;
	const next = new URL(url);
	next.pathname = to;
	return Response.redirect(next.toString(), status);
}

// Tru (/jev/demos/tru), Wiki Odds for any web page: public like Wiki Odds, so
// a link can be shared. Its own files, plus the shared demo stylesheet it
// uses; /jev/minimal.css and tokens.css are already outside the login.
// Its API is /api/jev/tru, which asks for the human check.
const TRU = '/jev/demos/tru';
const TRU_FILES = new Set(['tru.js', 'tru.css']);
export const TRU_PUBLIC_ASSETS = new Set(['/jev/demos/kit/kit.css']);
const TRU_CSP = "default-src 'none'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-src https://challenges.cloudflare.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
export async function serveTru(context, url) {
	if (!['GET', 'HEAD'].includes(context.request.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
	if (url.pathname === TRU) { url.pathname = `${TRU}/`; return Response.redirect(url.toString(), 308); }
	const rest = url.pathname.slice(TRU.length + 1);
	const file = TRU_FILES.has(rest) || TRU_PUBLIC_ASSETS.has(url.pathname);
	if (!file && rest !== '' && rest !== 'index.html') return new Response('Not found', { status: 404 });
	const asset = new URL(url);
	asset.search = '';
	asset.pathname = file ? url.pathname : `${TRU}/`;
	const upstream = await context.env.ASSETS.fetch(new Request(asset, context.request));
	const response = new Response(upstream.body, upstream);
	if (!file) {
		response.headers.set('Content-Security-Policy', TRU_CSP);
		response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
	}
	response.headers.set('X-Content-Type-Options', 'nosniff');
	return response;
}

// Wiki Odds: its own files are served as they are; any other path under it is
// an article title (/jev/demos/wiki/Ada_Lovelace), answered by the app's page.
const WIKI_ODDS = '/jev/demos/wiki';
const WIKI_ODDS_FILES = new Set(['app.js', 'split.js', 'style.css', 'pool.json', 'og.png']);
// Recorded every-sentence answers for the Random pool, one file per article.
const WIKI_ODDS_SENTENCES = /^sentences\/[a-z0-9]{1,13}\.json$/;
const WIKI_ODDS_CSP = "default-src 'none'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://*.wikimedia.org https://en.wikipedia.org; media-src https://*.wikimedia.org; connect-src 'self' https://en.wikipedia.org; frame-src https://challenges.cloudflare.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
export async function serveWikiOdds(context, url) {
	if (!['GET', 'HEAD'].includes(context.request.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
	const rest = url.pathname.slice(WIKI_ODDS.length + 1);
	const file = WIKI_ODDS_FILES.has(rest) || WIKI_ODDS_SENTENCES.test(rest);
	const asset = new URL(url);
	asset.search = '';
	asset.pathname = file ? url.pathname : `${WIKI_ODDS}/`;
	const upstream = await context.env.ASSETS.fetch(new Request(asset, context.request));
	const response = new Response(upstream.body, upstream);
	if (!file) {
		response.headers.set('Content-Security-Policy', WIKI_ODDS_CSP);
		response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
	}
	response.headers.set('X-Content-Type-Options', 'nosniff');
	return response;
}

const SENSITIVE_UPSTREAM_HEADERS = [
	'authorization',
	'cookie',
	'proxy-authorization',
	'cf-connecting-ip',
	'x-forwarded-for',
	'x-real-ip',
];

function isClaimsRequestAPI(url, prefix) {
	if (prefix !== '/claims') return false;
	const upstreamPath = url.pathname.slice(prefix.length) || '/';
	return upstreamPath === '/api/v1/analysis-requests' || /^\/api\/v1\/analysis-requests\/req_[0-9a-f]{64}$/.test(upstreamPath);
}

function isBYOWBuildAPI(url, prefix) {
	return prefix === '/byow' && url.pathname === '/byow/api/build';
}

// GiveBetter's read-only MCP server speaks JSON-RPC over POST, with CORS preflight.
function isGiveBetterMCP(url, prefix) {
	return prefix === '/givebetter' && url.pathname === '/givebetter/api/mcp';
}

// The Auto DevRel MCP server (devrel-mcp): JSON-RPC over POST at /auto-devrel/mcp itself.
function isDevrelMCP(url, prefix) {
	return prefix === '/auto-devrel/mcp' && /^\/auto-devrel\/mcp\/?$/.test(url.pathname);
}

function isCoffeeAPI(url, prefix) {
	return prefix === '/tools/lean-coffee' && /^\/tools\/lean-coffee\/api\/rooms(?:\/[a-f0-9]{16})?$/.test(url.pathname);
}

function proxyMethodAllowed(request, url, prefix) {
	if (request.method === 'GET' || request.method === 'HEAD') return true;
	if (isCoffeeAPI(url, prefix)) return request.method === 'POST';
	if (isBYOWBuildAPI(url, prefix)) return request.method === 'POST';
	if (isGiveBetterMCP(url, prefix) || isDevrelMCP(url, prefix)) return request.method === 'POST' || request.method === 'OPTIONS';
	if (!isClaimsRequestAPI(url, prefix)) return false;
	if (request.method === 'OPTIONS') return true;
	return request.method === 'POST' && url.pathname === `${prefix}/api/v1/analysis-requests`;
}

export function buildUpstreamURL(url, prefix, origin) {
	const upstreamPath = url.pathname.slice(prefix.length) || '/';
	const upstreamURL = new URL(origin);
	const upstreamOrigin = upstreamURL.origin;
	const upstreamBasePath = upstreamURL.pathname.replace(/\/$/, '');
	upstreamURL.pathname = `${upstreamBasePath}${upstreamPath}` || '/';
	upstreamURL.search = url.search;
	if (upstreamURL.origin !== upstreamOrigin) throw new Error('invalid upstream origin');
	return upstreamURL;
}

export function buildUpstreamRequest(request, url, prefix, origin) {
	if (!proxyMethodAllowed(request, url, prefix)) return null;
	const headers = new Headers(request.headers);
	for (const name of SENSITIVE_UPSTREAM_HEADERS) headers.delete(name);
	// Link-preview bots need the HTML page (with its card tags), even from projects
	// that answer markdown to clients that don't ask for HTML.
	if (request.method === 'GET' && UNFURL_BOTS.test(headers.get('user-agent') || '')) headers.set('accept', 'text/html');
	if (prefix === '/tools/lean-coffee' && headers.has('origin')) {
		if (headers.get('origin') !== url.origin) return null;
		headers.set('origin', new URL(origin).origin);
	}
	const init = {
		method: request.method,
		headers,
		redirect: 'manual',
	};
	if (!['GET', 'HEAD'].includes(request.method)) {
		init.body = request.body;
		init.duplex = 'half';
	}
	return new Request(buildUpstreamURL(url, prefix, origin), init);
}

async function proxyAISite(request, url, prefix, origin) {
	const upstreamRequest = buildUpstreamRequest(request, url, prefix, origin);
	if (!upstreamRequest) {
		return new Response('Method not allowed', {
			status: 405,
			headers: { allow: isClaimsRequestAPI(url, prefix) || isGiveBetterMCP(url, prefix) || isDevrelMCP(url, prefix) ?'GET, HEAD, POST, OPTIONS' : isBYOWBuildAPI(url, prefix) || isCoffeeAPI(url, prefix) ? 'GET, HEAD, POST' : 'GET, HEAD' },
		});
	}
	const response = await fetch(upstreamRequest);
	const headers = new Headers(response.headers);

	headers.delete('set-cookie');

	const location = headers.get('location');
	if (location) {
		const resolved = new URL(location, origin);
		if (resolved.origin === origin) {
			headers.set(
				'location',
				`https://ai.rhyslindmark.com${prefix}${resolved.pathname}${resolved.search}${resolved.hash}`,
			);
		}
	}

	const contentType = headers.get('content-type') || '';
	const isText =
		contentType.startsWith('text/') ||
		contentType.includes('javascript') ||
		contentType.includes('json');

	// Meeting JSON contains user text; only rewrite the HTML application shell.
	if (!isText || (prefix === '/tools/lean-coffee' && !contentType.includes('text/html'))) {
		return new Response(response.body, {
			status: response.status,
			statusText: response.statusText,
			headers,
		});
	}

	let body = await response.text();
	body = body
		.replaceAll(origin, `https://ai.rhyslindmark.com${prefix}`)
		.replaceAll('href="/', `href="${prefix}/`)
		.replaceAll('src="/_next/', `src="${prefix}/_next/`)
		.replaceAll('"/_next/', `"${prefix}/_next/`)
		.replaceAll('"/data/', `"${prefix}/data/`);

	if (prefix === '/tools/lean-coffee') {
		body = body
			.replaceAll("'/api/", "'/tools/lean-coffee/api/")
			.replaceAll("location.origin+'/?room='", "location.origin+'/tools/lean-coffee?room='")
			.replaceAll("location.href='/'", "location.href='/tools/lean-coffee'");
	}

	// Bubble clients refresh dated evidence through same-origin API endpoints.
	if (prefix === '/bubble') {
		body = body
			.replaceAll('"/api/', '"/bubble/api/').replaceAll("'/api/", "'/bubble/api/")
			.replaceAll('`/api/', '`/bubble/api/').replaceAll('`/appendix', '`/bubble/appendix')
			.replaceAll('"_next/static/', '"bubble/_next/static/').replaceAll('`_next/static/', '`bubble/_next/static/')
			.replaceAll('"/appendix', '"/bubble/appendix').replaceAll("'/appendix", "'/bubble/appendix")
			.replaceAll("'/_next/", "'/bubble/_next/").replaceAll('url(/_next/', 'url(/bubble/_next/');
		const preload = headers.get('link');
		if (preload) headers.set('link', preload.replaceAll('</', '</bubble/'));
	}

	headers.delete('content-length');
	headers.delete('content-encoding');

	return new Response(body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

const ARTICLE_PATH = '/posts/ai2026-pt1/';
const ARTICLE_ORIGIN = 'https://www.rhyslindmark.com';

export function articleSlide(url) {
	if (url.pathname !== ARTICLE_PATH && url.pathname !== ARTICLE_PATH.slice(0, -1)) return null;
	const value = url.searchParams.get('slide');
	if (!/^\d{1,2}$/.test(value || '')) return null;
	const number = Number(value);
	return number >= 1 && number <= 47 && number !== 24 ? number : null;
}

function htmlText(value) {
	let text = '';
	let inTag = false;
	for (const character of value) {
		if (character === '<') {
			inTag = true;
			text += ' ';
		} else if (character === '>' && inTag) {
			inTag = false;
		} else if (!inTag) {
			text += character;
		}
	}
	return text.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (entity, code) => {
		if (code[0] === '#') {
			const number = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
			return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : entity;
		}
		return { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' }[code.toLowerCase()];
	}).replace(/\s+/g, ' ').trim();
}
function escapeAttribute(value) {
	return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function withSlideMetadata(html, slide) {
	if (!Number.isInteger(slide) || slide < 1 || slide > 47 || slide === 24) return html;
	const passage = html.match(new RegExp(`<([a-z][a-z0-9]*)\\b[^>]*\\bdata-passage=["']${slide}["'][^>]*>([\\s\\S]*?)<\\/\\1>`, 'i'));
	if (!passage) return html;
	// Reading sections may put data-passage on a container: use its heading only.
	const content = passage[2].match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1] || passage[2];
	const description = htmlText(content).slice(0, 350);
	const title = `AI 2026 · Slide ${slide} — Rhys Lindmark`;
	const url = `${ARTICLE_ORIGIN}${ARTICLE_PATH}?slide=${slide}`;
	const image = `${ARTICLE_ORIGIN}${ARTICLE_PATH}share/${String(slide).padStart(2, '0')}.jpg`;
	const fields = {
		'og:type': 'article', 'og:site_name': 'Rhys Lindmark', 'og:title': title,
		'og:description': description, 'og:url': url, 'og:image': image,
		'og:image:alt': description, 'twitter:card': 'summary_large_image',
		'twitter:title': title, 'twitter:description': description, 'twitter:image': image,
		'twitter:image:alt': description,
	};
	const tags = Object.entries(fields).map(([name, value]) => `<meta ${name.startsWith('og:') ? 'property' : 'name'}="${name}" content="${escapeAttribute(value)}">`).join('');
	return html.replace(/<head\b[^>]*>[\s\S]*?<\/head>/i, head => {
		const cleaned = head.replace(/<meta\b[^>]*>/gi, tag => /\b(?:name|property)\s*=\s*["'](?:og:|twitter:)[^"']*["']/i.test(tag) ? '' : tag);
		return cleaned.replace(/<\/head>/i, () => `${tags}</head>`);
	});
}

// Podcast Transcripts (github.com/Rhys-Lindmark/podcast-transcripts) is a static
// site its own repo rebuilds daily and deploys to GitHub Pages, which serves it
// at the same path, so the proxy passes paths through unchanged.
const PODCASTS = '/podcast-transcripts';
const PODCASTS_ORIGIN = 'https://rhys-lindmark.github.io';
export async function proxyPodcasts(request, url) {
	if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
	const upstream = await fetch(`${PODCASTS_ORIGIN}${url.pathname}${url.search}`, { method: request.method, redirect: 'manual' });
	const headers = new Headers(upstream.headers);
	headers.delete('set-cookie');
	const location = headers.get('location');
	if (location) {
		const resolved = new URL(location, PODCASTS_ORIGIN);
		if (resolved.hostname === new URL(PODCASTS_ORIGIN).hostname) headers.set('location', `${url.origin}${resolved.pathname}${resolved.search}`);
	}
	if (upstream.ok) headers.set('Cache-Control', 'public, max-age=600');
	return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers });
}

// Every request to ai.rhyslindmark.com, mounted projects included, is counted
// for the /auto-devrel scoreboard after the response is sent (see _lib/devrel-log.js).
export async function onRequest(context) {
	let response = await handle(context);
	// Link cards: any HTML page still missing og:image gets one (see _lib/og-cards.js).
	const pageURL = new URL(context.request.url);
	if (wantsCardTags(context.request, response, pageURL)) response = await withCardTags(context, response, pageURL);
	if (context.env?.DEVREL_DB && typeof context.waitUntil === 'function') {
		context.waitUntil(logHit(context.env, context.request, new URL(context.request.url), response.status));
	}
	return response;
}

async function handle(context) {
	const url = new URL(context.request.url);

	// Move the hosting guide without redirecting its shared scripts or data.
	if (['www.rhyslindmark.com', 'rhyslindmark.com'].includes(url.hostname)
		&& ['/tools/sf-hosting', '/tools/sf-hosting/'].includes(url.pathname)) {
		url.hostname = 'ai.rhyslindmark.com';
		return Response.redirect(url.toString(), 301);
	}

	if (url.hostname === 'www.ai.rhyslindmark.com') {
		url.hostname = 'ai.rhyslindmark.com';
		return Response.redirect(url.toString(), 308);
	}

	if (['www.rhyslindmark.com', 'rhyslindmark.com'].includes(url.hostname)
		&& (url.pathname === PODCASTS || url.pathname.startsWith(`${PODCASTS}/`))) {
		return proxyPodcasts(context.request, url);
	}

	// The /jev login form and logout sit outside both gates.
	if (/^\/jev\/log(in|out)\/?$/.test(url.pathname)) return handleJevLogin(context.request, context.env);

	// Rhys's own pages (/jev-private, /jev/rehearse, the session-prep docs) need his login.
	if (isPrivatePath(url.pathname)) {
		const denied = await privateGate(context.request, context.env);
		if (denied) return denied;
	}

	// Wiki Odds (/jev/demos/wiki) is public so a link to it can be shared;
	// the rest of /jev stays behind the login. Its API is /api/jev/wiki.
	if (url.pathname === WIKI_ODDS || url.pathname.startsWith(`${WIKI_ODDS}/`)) return serveWikiOdds(context, url);
	if (url.pathname === TRU || url.pathname.startsWith(`${TRU}/`) || TRU_PUBLIC_ASSETS.has(url.pathname)) return serveTru(context, url);

	// /jev/* sits behind one shared login on every host (see _lib/jev-view.js).
	// /api/jev is outside it: it skips Turnstile for a logged-in viewer and asks everyone else.
	if (url.pathname === '/jev' || url.pathname.startsWith('/jev/')) {
		const denied = await jevGate(context.request, context.env);
		if (denied) return denied;
		// The private repo's files, at /jev/docs/* or a hub card's short URL (/jev/feedback/ ...).
		if (url.pathname === '/jev/docs' || url.pathname.startsWith('/jev/docs/') || shortToDocs(url.pathname)) {
			if (!['GET', 'HEAD'].includes(context.request.method)) {
				return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
			}
			return serveJevPage(context.request, context.env);
		}
	}

	if (url.pathname === '/.well-known/poppy.json' && url.hostname === 'ai.rhyslindmark.com') {
		if (!['GET', 'HEAD'].includes(context.request.method)) {
			return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
		}
		const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300' };
		return context.request.method === 'HEAD' ? new Response(null, { headers }) : Response.json(poppyDiscovery, { headers });
	}

	if (url.hostname === 'ai.rhyslindmark.com') {
		const path = url.pathname.replace(/\/$/, '') || '/';

		const moved = legacyDevrelRedirect(url);
		if (moved) return moved;

		if (path === '/warp' && ['GET', 'HEAD'].includes(context.request.method)) {
			return Response.redirect('https://platform.warp.dev/q3JLYzeswNuT47rYZz0Qyj/dashboard', 302);
		}

		// Serve the app and report at their canonical URLs.
		if (['/jev', '/jev/model-router', '/jobbot', '/jobbot/evals'].includes(path) && ['GET', 'HEAD'].includes(context.request.method)) {
			const canonicalPath = path === '/jobbot/evals' ? `${path}/` : path;
			if (url.pathname !== canonicalPath) {
				url.pathname = canonicalPath;
				return Response.redirect(url.toString(), 308);
			}
			url.pathname = `${path}/`;
			const asset = await context.env.ASSETS.fetch(new Request(url, context.request));
			if (path === '/jev' || path === '/jev/model-router') return withJevTheme(asset, context.request, path);
			const response = new Response(asset.body, asset);
			response.headers.set('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
			response.headers.set('Referrer-Policy', 'no-referrer');
			response.headers.set('X-Content-Type-Options', 'nosniff');
			response.headers.set('X-Robots-Tag', 'noindex');
			return response;
		}

		// /oss merged into /oss-bot (2026-12-16). Agents may have saved /oss/tasks.json
		// or /oss/agents.md, so known files keep their name; everything else lands on the page.
		if (path === '/oss' || path.startsWith('/oss/')) {
			const rest = path.slice('/oss'.length).replace(/^\/+|\/+$/g, '');
			const files = ['agents.md', 'llms.txt', 'tasks.json', 'repos.json', 'ledger.json', 'prs.json'];
			url.pathname = files.includes(rest) ? `/oss-bot/${rest}` : '/oss-bot';
			return Response.redirect(url.toString(), 301);
		}

		if (path === '/donate' || path.startsWith('/donate/')) {
			url.pathname = `/givebetter${url.pathname.slice('/donate'.length)}`;
			return Response.redirect(url.toString(), 308);
		}

		for (const [prefix, origin] of Object.entries(AI_SITES)) {
			if (path === prefix || path.startsWith(`${prefix}/`)) {
				return proxyAISite(context.request, url, prefix, origin);
			}
			// Agents ask for a page's markdown twin at /<slug>.md; projects serve it at /index.md.
			if (path === `${prefix}.md` && DEVREL_PROJECTS.has(prefix)) {
				url.pathname = `${prefix}/index.md`;
				return proxyAISite(context.request, url, prefix, origin);
			}
		}

		if (path === '/') {
			url.pathname = '/ai/';
			return context.env.ASSETS.fetch(url);
		}
	}

	if (url.pathname === '/jev' || url.pathname.startsWith('/jev/') || url.pathname === '/jev-private' || url.pathname.startsWith('/jev-private/')) {
		return withJevTheme(await context.next(), context.request, url.pathname);
	}

	const response = await context.next();
	const slide = articleSlide(url);
	if (slide && context.request.method === 'GET' && response.status === 200 && (response.headers.get('content-type') || '').includes('text/html')) {
		const html = await response.text();
		const headers = new Headers(response.headers);
		for (const name of ['content-length', 'content-encoding', 'etag']) headers.delete(name);
		return new Response(withSlideMetadata(html, slide), { status: response.status, statusText: response.statusText, headers });
	}

	if (response.status === 404
		&& ['GET', 'HEAD'].includes(context.request.method)
		&& ['rhyslindmark.com', 'www.rhyslindmark.com'].includes(url.hostname)) {
		const slug = url.pathname.match(/^\/([^/]+)\/?$/)?.[1];
		if (LEGACY_POST_SLUGS.has(slug)) {
			const destination = new URL(`https://rhyslindmark.substack.com/p/${slug}`);
			destination.search = url.search;
			return Response.redirect(destination.toString(), 301);
		}
	}

	return response;
}

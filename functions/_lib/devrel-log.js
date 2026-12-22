// Auto DevRel hit log. Agents never run Google Analytics, so the only way to
// see them is server-side: every non-asset request to ai.rhyslindmark.com is
// classified by user agent and written to DEVREL_DB (migrations/devrel).
// No IPs, no query strings. The raw UA prefix is kept so rows can be
// reclassified later as agent user agents change.

import { AGENTS, HTTP_CLIENTS } from './agent-traffic.js';

// kind: agent   = an AI tool fetching live for a person (Claude Code, ChatGPT, Cursor...)
//       search  = AI or web search indexer
//       ingest  = docs/RAG ingesters (Context7, Firecrawl, Tavily...)
//       crawler = training crawler
//       unfurl  = link previews (Slack, X...): a sign someone shared a link
//       bot     = SEO, monitors, scanners
//       script  = bare HTTP library: often an agent's shell call, sometimes a cron
//       human   = a real browser (sends sec-fetch-* headers)
//       unknown = anything else, including browser UAs without browser headers
const compile = list => list.map(entry => ({ ...entry, re: [].concat(entry.ua).map(src => new RegExp(src, 'i')) }));
// Gaps in the vendored list, found in our own logs. Kept here so a refresh of
// agent-traffic.js doesn't drop them. Seen 2026-12-16: codex_cli_rs/ (Codex
// CLI's HTTP client; the 0.44.0 hits so far were proxy scans, see hitRow) and ChatGPT-Sites-Index/1.0 (an OpenAI indexer).
// Seen 2026-12-17: codex-mcp-client/0.169.0 (Codex calling an MCP server).
const LOCAL_AGENTS = [
	{ id: 'codex', c: 'agent', k: 'coding', ua: ['^codex_[a-z_]+/', '^codex-mcp-client/'] },
	// An uptime checker of unknown owner, polling Rhys's pages every ~30 min since 2026-12-16.
	{ id: 'practices-check', c: 'bot', k: 'monitor', ua: ['^practices-check$'] },
	{ id: 'chatgpt-sites-index', c: 'crawler', k: 'ai-search', ua: ['\\bChatGPT-Sites-Index/'] },
	// Headless Chrome with a Kestrel/1.0 or /2.0 suffix, seen 2026-12-13 to 12-19 (~130 hits, SG/JP):
	// crawls every page and probes /.env, /config.json, /asset-manifest.json. A scanner, not an agent.
	{ id: 'kestrel', c: 'bot', k: 'scanner', ua: ['\\bKestrel/\\d'] },
];
const AGENT_RULES = compile([...LOCAL_AGENTS, ...AGENTS]);
const CLIENT_RULES = compile(HTTP_CLIENTS);

function kindOf({ c, k }) {
	if (c === 'agent') return 'agent';
	if (c === 'crawler' || k === 'ai-search') return 'search';
	if (k === 'ingest') return 'ingest';
	if (k === 'training') return 'crawler';
	if (k === 'preview') return 'unfurl';
	return 'bot';
}

// Browsers never rank markdown above HTML; AI tooling does.
export function prefersMarkdown(accept = '') {
	const md = accept.search(/text\/(?:x-)?markdown/i);
	if (md < 0) return false;
	const html = accept.search(/text\/html/i);
	return html < 0 || md < html;
}

export function classify(headers) {
	const get = name => (typeof headers.get === 'function' ? headers.get(name) : headers[name]) || '';
	const ua = get('user-agent');
	for (const rule of AGENT_RULES) {
		if (rule.re.some(re => re.test(ua))) return { kind: kindOf(rule), family: rule.id };
	}
	if (prefersMarkdown(get('accept'))) return { kind: 'agent', family: 'markdown-first' };
	for (const rule of CLIENT_RULES) {
		if (rule.re.some(re => re.test(ua))) return { kind: 'script', family: rule.id };
	}
	if (!ua) return { kind: 'unknown', family: 'none' };
	// "crawl" (not "crawler") catches names like pircrawl; "(+http" is the
	// bot convention of linking an info page; AppEngine-Google is VirusTotal.
	if (/bot\b|crawl|spider|scrape|AppEngine-Google|\(\+https?:/i.test(ua)) return { kind: 'bot', family: 'other-bot' };
	if (/Mozilla\/5\.0/.test(ua)) {
		return get('sec-fetch-mode') ? { kind: 'human', family: 'browser' } : { kind: 'unknown', family: 'browser-ua-no-sec-fetch' };
	}
	return { kind: 'unknown', family: 'other' };
}

export const classifyUA = ua => classify({ 'user-agent': ua });

const ASSET = /\.(?:js|mjs|css|map|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|mp3|mp4|webm|wav|glb|wasm)$/i;

export function shouldLog(url, request) {
	if (url.hostname !== 'ai.rhyslindmark.com') return false;
	if (!['GET', 'HEAD', 'POST'].includes(request.method)) return false;
	if (ASSET.test(url.pathname)) return false;
	if (url.pathname.startsWith('/api/devrel/') || url.pathname === '/auto-devrel/stats') return false; // the scoreboard polling itself
	if (/devrel-selftest/i.test(request.headers.get('user-agent') || '')) return false; // the loop checking its own pages
	return true;
}

// The project a path belongs to: its first segment, or two segments under
// /auto-devrel/ (each experiment is its own project). A .md twin counts as its page.
export function slugOf(path) {
	const parts = path.split('/').filter(Boolean).map((p) => p.replace(/\.md$/, ''));
	if (parts[0] === 'auto-devrel' && parts[1]) return `auto-devrel/${parts[1]}`;
	return parts[0] || '';
}

// Scanners hunting for open LLM proxies borrow agent UAs. Seen 2026-12-16 to
// 12-18: codex_cli_rs/0.44.0 (a 2025 Codex version), 19 hits from one country,
// all 404/405 on /v1/models, /v1/messages, /v1/chat/completions, /api/claude...
// This site serves none of those, so a failed hit there is a scan, not an agent.
// 2026-12-19: the same scanner moved to /api/v1/settings/public,
// /api/v1/model-plaza and prefixed paths (/oss-bot/v1/models, /oss-bot/models),
// so match a v1 segment anywhere or a proxy-style last segment under any prefix.
// 2026-12-21: also /api/tags and /api/version (an open-Ollama hunt, same UA).
const LLM_PROXY_PROBE = /(?:^|\/)v1(?:\/|$)|\/(?:models|messages|chat\/completions|completions|claude|pricing|status|model-plaza|settings\/public|api\/tags|api\/version)\/?$/i;

// Secret-file probes. 2026-12-20: three scanners with stale but complete
// browser UAs (Edge 135 from JP, Chrome 136 from DE, Firefox 138 from SG) sent
// sec-fetch headers, so ~400 of the day's ~520 "human" hits were theirs. Each
// asked for /.env, /.git/config or /config.json along the way. No visitor
// to this site has a reason to, so a failed hit on one of these is a scan,
// and logHit then relabels that UA + country's other hits from the same day.
// 2026-12-22: a crawler rotating countries (Safari 26.3, Firefox 148, Chrome 133)
// walks API routes read from JS bundles, ~1,300 "human" hits in two days. Every
// pass asks for /api/env and Vite's dev-only /__vite_rsc_findSourceMapURL.
const SECRET_PROBE = /(?:^|\/)(?:\.env(?:\.[\w.-]+)?|api\/env|__vite_rsc_findSourceMapURL|\.git(?:\/.*)?|\.aws\/.*|\.ssh\/.*|\.DS_Store|config\.json|docker-compose\.ya?ml|wp-config\.php|wp-login\.php|wp-admin(?:\/.*)?|xmlrpc\.php|phpinfo\.php|server-status|actuator(?:\/.*)?)$/i;

export function hitRow(request, url, status, now = Date.now()) {
	const ua = request.headers.get('user-agent') || '';
	let { kind, family } = classify(request.headers);
	if (kind === 'agent' && status >= 400 && LLM_PROXY_PROBE.test(url.pathname)) {
		kind = 'bot';
		family = 'llm-proxy-scan';
	}
	if (kind !== 'bot' && status >= 400 && SECRET_PROBE.test(url.pathname)) {
		kind = 'bot';
		family = 'secret-probe';
	}
	let refHost = null;
	try {
		const ref = request.headers.get('referer');
		if (ref) refHost = new URL(ref).hostname;
	} catch {}
	const path = url.pathname.slice(0, 300);
	return {
		ts: now,
		day: new Date(now).toISOString().slice(0, 10),
		path,
		slug: slugOf(path),
		method: request.method,
		status,
		kind,
		family,
		ref_host: refHost,
		country: request.cf?.country || null,
		wants_md: /text\/markdown/i.test(request.headers.get('accept') || '') ? 1 : 0,
		ua: ua.slice(0, 200),
	};
}

export async function logHit(env, request, url, status) {
	if (!env?.DEVREL_DB || !shouldLog(url, request)) return;
	const r = hitRow(request, url, status);
	try {
		await env.DEVREL_DB.prepare(
			'INSERT INTO hits (ts, day, path, slug, method, status, kind, family, ref_host, country, wants_md, ua) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
		).bind(r.ts, r.day, r.path, r.slug, r.method, r.status, r.kind, r.family, r.ref_host, r.country, r.wants_md, r.ua).run();
		// No IPs are kept, so UA + country + day stands in for "the same scanner".
		// Only rows that look like browsers are touched, never agent rows.
		if (r.family === 'secret-probe' && r.ua) {
			await env.DEVREL_DB.prepare(
				"UPDATE hits SET kind = 'bot', family = 'secret-probe' WHERE day = ? AND ua = ? AND country IS ? AND kind IN ('human', 'unknown')",
			).bind(r.day, r.ua, r.country).run();
		}
	} catch (err) {
		console.error('devrel log failed', err?.message);
	}
}

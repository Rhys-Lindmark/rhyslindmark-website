// GET /auto-devrel/stats?days=7 : the Auto DevRel scoreboard's numbers.
// (Also served at /api/devrel/stats, its first URL, which the daily loop used.)
// Public on purpose: the experiment is run in the open. Rows hold no IPs or
// query strings (see functions/_lib/devrel-log.js).
import { STATS_SQL, summarize } from '../_lib/devrel-stats.js';

// Cloudflare doesn't cache a Function's response because of its Cache-Control
// header, so without the Cache API every load scanned D1 again.
const CACHE_SECONDS = 600;

export async function onRequestGet({ request, env, waitUntil }) {
	if (!env.DEVREL_DB) return Response.json({ error: 'DEVREL_DB not bound' }, { status: 503 });
	const url = new URL(request.url);
	const days = Math.min(Math.max(parseInt(url.searchParams.get('days') || '7', 10) || 7, 1), 90);

	// Keyed on the parsed days only, so extra query params can't skip the cache.
	const cache = typeof caches !== 'undefined' ? caches.default : null;
	const key = new Request(`${url.origin}/auto-devrel/stats?days=${days}`);
	const hit = await cache?.match(key);
	if (hit) return hit;

	const since = Date.now() - days * 86400000;
	const [rows, first] = await env.DEVREL_DB.batch([
		env.DEVREL_DB.prepare(STATS_SQL).bind(since),
		env.DEVREL_DB.prepare('SELECT MIN(ts) ts FROM hits'),
	]);
	const firstTs = first.results[0]?.ts;
	const response = Response.json(
		{ days, since: new Date(since).toISOString(), logging_since: firstTs ? new Date(firstTs).toISOString() : null, ...summarize(rows.results) },
		{ headers: { 'Cache-Control': `public, max-age=${CACHE_SECONDS}`, 'Access-Control-Allow-Origin': '*' } },
	);
	if (cache) waitUntil(cache.put(key, response.clone()));
	return response;
}

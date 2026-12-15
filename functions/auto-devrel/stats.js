// GET /auto-devrel/stats?days=7 : the Auto DevRel scoreboard's numbers.
// (Also served at /api/devrel/stats, its first URL, which the daily loop used.)
// Public on purpose: the experiment is run in the open. Rows hold no IPs or
// query strings (see functions/_lib/devrel-log.js).
export async function onRequestGet({ request, env }) {
	if (!env.DEVREL_DB) return Response.json({ error: 'DEVREL_DB not bound' }, { status: 503 });
	const url = new URL(request.url);
	const days = Math.min(Math.max(parseInt(url.searchParams.get('days') || '7', 10) || 7, 1), 90);
	const since = Date.now() - days * 86400000;
	const db = env.DEVREL_DB;
	const q = (sql, ...args) => db.prepare(sql).bind(...args).all().then(r => r.results);

	const [byKind, bySlug, agentFamilies, daily, referrers, mdShare, firstHit] = await Promise.all([
		q('SELECT kind, COUNT(*) n FROM hits WHERE ts >= ? GROUP BY kind ORDER BY n DESC', since),
		q(`SELECT slug,
			SUM(kind = 'human') human, SUM(kind = 'agent') agent, SUM(kind = 'script') script,
			SUM(kind IN ('search','ingest','crawler')) indexers, COUNT(*) total
			FROM hits WHERE ts >= ? GROUP BY slug ORDER BY (SUM(kind = 'human') + SUM(kind = 'agent')) DESC LIMIT 60`, since),
		q("SELECT family, COUNT(*) n FROM hits WHERE ts >= ? AND kind = 'agent' GROUP BY family ORDER BY n DESC LIMIT 20", since),
		q(`SELECT day, SUM(kind = 'human') human, SUM(kind = 'agent') agent, SUM(kind = 'script') script, COUNT(*) total
			FROM hits WHERE ts >= ? GROUP BY day ORDER BY day`, since),
		q(`SELECT ref_host, COUNT(*) n FROM hits WHERE ts >= ? AND kind = 'human' AND ref_host IS NOT NULL
			AND ref_host NOT LIKE '%rhyslindmark.com' GROUP BY ref_host ORDER BY n DESC LIMIT 15`, since),
		q('SELECT SUM(wants_md) md, COUNT(*) n FROM hits WHERE ts >= ? AND kind IN (\'agent\', \'script\')', since),
		q('SELECT MIN(ts) ts FROM hits'),
	]);

	return Response.json(
		{ days, since: new Date(since).toISOString(), logging_since: firstHit[0]?.ts ? new Date(firstHit[0].ts).toISOString() : null, byKind, bySlug, agentFamilies, daily, referrers, markdown: mdShare[0] },
		{ headers: { 'Cache-Control': 'public, max-age=60', 'Access-Control-Allow-Origin': '*' } },
	);
}

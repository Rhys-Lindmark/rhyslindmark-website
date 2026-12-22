// The scoreboard's numbers from one scan of `hits`. D1 bills every row a query
// reads (5M a day on the free plan), and this used to be six scans per load.
export const STATS_SQL = `SELECT day, slug, kind, family, ref_host, COUNT(*) n, SUM(wants_md) md
	FROM hits WHERE ts >= ? GROUP BY day, slug, kind, family, ref_host`;

const INDEXERS = new Set(['search', 'ingest', 'crawler']);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function summarize(rows) {
	const kinds = new Map(), slugs = new Map(), families = new Map(), days = new Map(), refs = new Map();
	const add = (map, key, n) => map.set(key, (map.get(key) || 0) + n);
	const bucket = (map, key, init) => map.get(key) || map.set(key, init).get(key);
	const markdown = { md: null, n: 0 };

	for (const { day, slug, kind, family, ref_host, n, md } of rows) {
		add(kinds, kind, n);
		const s = bucket(slugs, slug, { slug, human: 0, agent: 0, script: 0, indexers: 0, total: 0 });
		const d = bucket(days, day, { day, human: 0, agent: 0, script: 0, total: 0 });
		s.total += n;
		d.total += n;
		if (kind === 'human' || kind === 'agent' || kind === 'script') {
			s[kind] += n;
			d[kind] += n;
		}
		if (INDEXERS.has(kind)) s.indexers += n;
		if (kind === 'agent') add(families, family, n);
		if (kind === 'human' && ref_host !== null && !/rhyslindmark\.com$/i.test(ref_host)) add(refs, ref_host, n);
		if (kind === 'agent' || kind === 'script') {
			markdown.md = (markdown.md || 0) + md;
			markdown.n += n;
		}
	}

	const top = (map, name, limit) => [...map].map(([key, n]) => ({ [name]: key, n })).sort((a, b) => b.n - a.n || cmp(a[name], b[name])).slice(0, limit);
	return {
		byKind: top(kinds, 'kind'),
		bySlug: [...slugs.values()].sort((a, b) => b.human + b.agent - (a.human + a.agent) || cmp(a.slug, b.slug)).slice(0, 60),
		agentFamilies: top(families, 'family', 20),
		daily: [...days.values()].sort((a, b) => cmp(a.day, b.day)),
		referrers: top(refs, 'ref_host', 15),
		markdown,
	};
}

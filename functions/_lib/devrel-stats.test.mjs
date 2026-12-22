import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { STATS_SQL, summarize } from './devrel-stats.js';
import { onRequestGet } from '../auto-devrel/stats.js';

const migration = (f) => readFileSync(new URL(`../../migrations/devrel/${f}`, import.meta.url), 'utf8');
const pick = (list, i) => list[i % list.length];

function seeded(count = 3000) {
	const db = new DatabaseSync(':memory:');
	db.exec(migration('0001_hits.sql') + migration('0002_hits_day_ua.sql'));
	const ins = db.prepare('INSERT INTO hits (ts, day, path, slug, method, status, kind, family, ref_host, country, wants_md, ua) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
	let x = 7;
	const rnd = () => (x = (x * 48271) % 2147483647);
	for (let i = 0; i < count; i++) {
		const ts = Date.now() - (rnd() % (12 * 86400000));
		const slug = `s${rnd() % 40}`;
		ins.run(ts, new Date(ts).toISOString().slice(0, 10), `/${slug}`, slug, 'GET', 200, pick(['human', 'agent', 'script', 'search', 'ingest', 'crawler', 'bot', 'unknown'], rnd()), `f${rnd() % 9}`, pick([null, 'x.com', 'news.ycombinator.com', 'ai.rhyslindmark.com', 'rhyslindmark.com'], rnd()), 'US', rnd() % 2, `ua${rnd() % 50}`);
	}
	return db;
}

const plain = (rows) => rows.map((r) => ({ ...r }));

// The six queries this replaced, with a tie-break added so order is comparable.
function oldStats(db, since) {
	const q = (sql) => plain(db.prepare(sql).all(since));
	return {
		byKind: q('SELECT kind, COUNT(*) n FROM hits WHERE ts >= ? GROUP BY kind ORDER BY n DESC, kind'),
		bySlug: q(`SELECT slug, SUM(kind = 'human') human, SUM(kind = 'agent') agent, SUM(kind = 'script') script,
			SUM(kind IN ('search','ingest','crawler')) indexers, COUNT(*) total
			FROM hits WHERE ts >= ? GROUP BY slug ORDER BY (SUM(kind = 'human') + SUM(kind = 'agent')) DESC, slug LIMIT 60`),
		agentFamilies: q("SELECT family, COUNT(*) n FROM hits WHERE ts >= ? AND kind = 'agent' GROUP BY family ORDER BY n DESC, family LIMIT 20"),
		daily: q(`SELECT day, SUM(kind = 'human') human, SUM(kind = 'agent') agent, SUM(kind = 'script') script, COUNT(*) total
			FROM hits WHERE ts >= ? GROUP BY day ORDER BY day`),
		referrers: q(`SELECT ref_host, COUNT(*) n FROM hits WHERE ts >= ? AND kind = 'human' AND ref_host IS NOT NULL
			AND ref_host NOT LIKE '%rhyslindmark.com' GROUP BY ref_host ORDER BY n DESC, ref_host LIMIT 15`),
		markdown: q("SELECT SUM(wants_md) md, COUNT(*) n FROM hits WHERE ts >= ? AND kind IN ('agent', 'script')")[0],
	};
}

test('one scan gives the same numbers as the six queries it replaced', () => {
	const db = seeded();
	for (const since of [Date.now() - 7 * 86400000, 0, Date.now() + 1000]) {
		assert.deepEqual(summarize(plain(db.prepare(STATS_SQL).all(since))), oldStats(db, since));
	}
});

test('the relabel and backfill lookups use the (day, ua) index', () => {
	const plan = seeded(10).prepare("EXPLAIN QUERY PLAN UPDATE hits SET kind = 'bot' WHERE day = ? AND ua = ? AND country IS ? AND kind IN ('human', 'unknown')").all('d', 'u', 'c');
	assert.match(plan.map((r) => r.detail).join(), /hits_day_ua \(day=\? AND ua=\?\)/);
});

test('repeat loads come from the cache, whatever the extra query params', async () => {
	const db = seeded(100);
	let batches = 0;
	const DEVREL_DB = {
		prepare: (sql) => ({ sql, args: [], bind(...args) { return { sql, args }; } }),
		batch: async (stmts) => { batches++; return stmts.map((s) => ({ results: plain(db.prepare(s.sql).all(...s.args)) })); },
	};
	const store = new Map();
	const real = globalThis.caches;
	Object.defineProperty(globalThis, 'caches', { configurable: true, value: { default: { match: async (k) => store.get(k.url)?.clone(), put: async (k, r) => void store.set(k.url, r) } } });
	try {
		const load = async (qs) => {
			const pending = [];
			const res = await onRequestGet({ request: new Request(`https://ai.rhyslindmark.com/auto-devrel/stats${qs}`), env: { DEVREL_DB }, waitUntil: (p) => pending.push(p) });
			await Promise.all(pending);
			return res.json();
		};
		const first = await load('?days=7');
		assert.deepEqual(Object.keys(first), ['days', 'since', 'logging_since', 'byKind', 'bySlug', 'agentFamilies', 'daily', 'referrers', 'markdown']);
		assert.deepEqual(await load(''), first);
		assert.deepEqual(await load('?days=7&x=1'), first);
		assert.equal(batches, 1);
		await load('?days=1');
		assert.equal(batches, 2);
	} finally {
		Object.defineProperty(globalThis, 'caches', { configurable: true, value: real });
	}
});

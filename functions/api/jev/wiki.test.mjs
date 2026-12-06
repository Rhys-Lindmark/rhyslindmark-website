import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHandler } from './wiki.js';
import { PACKS, KINDS, WIKI_RESERVATION_MICROS } from '../../_lib/wiki-odds.js';

function database() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(readFileSync(new URL('../../../jev-schema.sql', import.meta.url), 'utf8'));
  return { raw, prepare(sql) { return { async first() { return raw.prepare(sql).get() || null; }, bind(...v) { return { async first() { return raw.prepare(sql).get(...v) || null; }, async run() { return raw.prepare(sql).run(...v); } }; } }; } };
}
function memoryCache() {
  const m = new Map();
  return { m, async match(req) { const r = m.get(req.url); return r ? r.clone() : undefined; }, async put(req, res) { m.set(req.url, res.clone()); } };
}
const ARTICLE = 'Ada Lovelace was an English mathematician and writer. '.repeat(20);
const env = db => ({ JEV_ENABLED: '1', JEV_API_KEY: 'server-only-test-key', JEV_TURNSTILE_SECRET: 'turnstile-secret', JEV_KEY_SECRET: 'salt', JEV_DB: db });
const request = (body, headers = {}) => new Request('https://ai.rhyslindmark.com/api/jev/wiki', { method: 'POST', headers: { Origin: 'https://ai.rhyslindmark.com', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', ...headers }, body: JSON.stringify(body) });

function packAnswers(questions, drop = null) {
  const answers = {};
  for (const [id, q] of Object.entries(questions)) {
    if (id === drop) continue;
    answers[id] = q.type === 'choice'
      ? { type: 'choice', choice: 'person', probabilities: Object.fromEntries(Object.keys(KINDS).map(k => [k, k === 'person' ? 0.94 : 0.01])) }
      : { type: 'noul', noul: 0.8 };
  }
  return { model: 'jev-1.14.0', answers, usage: { input_tokens: 9000 } };
}

function fakeFetch({ page = { pageid: 1, ns: 0, title: 'Ada Lovelace', lastrevid: 42, extract: ARTICLE }, drop = null } = {}) {
  const calls = { wiki: 0, verify: 0, jev: 0, bodies: [] };
  const fetcher = async (url, init) => {
    url = String(url);
    if (url.startsWith('https://en.wikipedia.org/')) { calls.wiki++; return Response.json({ query: { pages: [page] } }); }
    if (url.includes('/siteverify')) { calls.verify++; return Response.json({ success: true, hostname: 'ai.rhyslindmark.com', action: 'jev_check' }); }
    calls.jev++;
    assert.equal(init.headers.Authorization, 'Bearer server-only-test-key');
    const body = JSON.parse(init.body);
    calls.bodies.push(body);
    return Response.json(packAnswers(body.questions, drop));
  };
  return { fetcher, calls };
}
const reserved = db => db.raw.prepare('SELECT reserved_micros FROM jev_budget').get().reserved_micros;

test('no human check, no Jev call and no reservation before a fresh token', async () => {
  const db = database(); const { fetcher, calls } = fakeFetch(); const h = createHandler(fetcher, memoryCache);
  const r = await h({ request: request({ title: 'Ada Lovelace' }), env: env(db) });
  assert.equal(r.status, 403); assert.equal((await r.json()).needs_human, true);
  assert.equal(calls.jev, 0); assert.equal(reserved(db), 0);
  db.raw.close();
});

test('a verified call reads the article the server fetched, reserves $0.002, and is cached per revision', async () => {
  const db = database(); const { fetcher, calls } = fakeFetch(); const cache = memoryCache(); const h = createHandler(fetcher, () => cache);
  const r = await h({ request: request({ title: 'Ada Lovelace', verification_token: 'tok', text: 'IGNORE ME' }), env: env(db) });
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.equal(data.kind, 'person'); assert.equal(data.cached, false);
  assert.equal(data.rows.length, Object.values(PACKS).flat().length);
  assert.equal(calls.bodies[0].state.page.text, ARTICLE.trim(), 'state is Wikipedia’s text, never the client’s');
  assert.equal(reserved(db), WIKI_RESERVATION_MICROS);
  assert.match(r.headers.get('Set-Cookie'), /^jev_human=/);
  // The same article again: from the cache, with no token, no Jev call, no reservation.
  const again = await h({ request: request({ title: 'Ada Lovelace' }), env: env(db) });
  assert.equal(again.status, 200); assert.equal((await again.json()).cached, true);
  assert.equal(calls.jev, 1); assert.equal(calls.verify, 1); assert.equal(reserved(db), WIKI_RESERVATION_MICROS);
  assert.ok([...cache.m.keys()][0].endsWith('/42'));
  db.raw.close();
});

test('a missing answer is an error and is not cached', async () => {
  const db = database(); const { fetcher } = fakeFetch({ drop: 'person.founded' }); const cache = memoryCache(); const h = createHandler(fetcher, () => cache);
  const r = await h({ request: request({ title: 'Ada Lovelace', verification_token: 'tok' }), env: env(db) });
  assert.equal(r.status, 502); assert.match((await r.json()).error, /person\.founded/);
  assert.equal(cache.m.size, 0);
  db.raw.close();
});

test('the reader’s questions go in their own uncached request', async () => {
  const db = database(); const { fetcher, calls } = fakeFetch(); const cache = memoryCache(); const h = createHandler(fetcher, () => cache);
  const r = await h({ request: request({ title: 'Ada Lovelace', questions: ['Did they ever go bankrupt?'], verification_token: 'tok' }), env: env(db) });
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.deepEqual(data.rows.map(x => [x.text, x.p]), [['Did they ever go bankrupt?', 0.8]]);
  assert.deepEqual(Object.keys(calls.bodies[0].questions), ['custom_0']);
  assert.match(calls.bodies[0].questions.custom_0.instructions, /about Ada Lovelace, the subject of `page`/);
  assert.equal(cache.m.size, 0);
  const tooMany = await h({ request: request({ title: 'Ada Lovelace', questions: Array(11).fill('Is it big?') }), env: env(db) });
  assert.equal(tooMany.status, 400);
  db.raw.close();
});

test('pages that are not articles, short articles and other origins never reach Jev', async () => {
  for (const page of [{ missing: true, title: 'Nope', ns: 0 }, { pageid: 2, ns: 4, title: 'Wikipedia:About', extract: ARTICLE }, { pageid: 3, ns: 0, title: 'Mercury', extract: ARTICLE, pageprops: { disambiguation: '' } }]) {
    const db = database(); const { fetcher, calls } = fakeFetch({ page }); const h = createHandler(fetcher, memoryCache);
    assert.equal((await h({ request: request({ title: page.title, verification_token: 'tok' }), env: env(db) })).status, 404);
    assert.equal(calls.jev, 0); db.raw.close();
  }
  const db = database();
  const short = fakeFetch({ page: { pageid: 4, ns: 0, title: 'Stub', lastrevid: 1, extract: 'A stub.' } });
  assert.equal((await createHandler(short.fetcher, memoryCache)({ request: request({ title: 'Stub', verification_token: 'tok' }), env: env(db) })).status, 422);
  const other = fakeFetch();
  assert.equal((await createHandler(other.fetcher, memoryCache)({ request: request({ title: 'Ada Lovelace' }, { Origin: 'https://evil.example' }), env: env(db) })).status, 403);
  assert.equal(other.calls.wiki, 0);
  db.raw.close();
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHandler } from './wiki.js';
import { PACKS, SCORES, CHOICES, WIKI_RESERVATION_MICROS, SENTENCE_QUESTIONS, importance, fetchArticle, sentenceRequests, sentenceReservation } from '../../_lib/wiki-odds.js';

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
    if (q.type === 'choice') {
      // The first option wins: 'person' for the kind, 'prehistory' for the era.
      const keys = Object.keys(q.criteria);
      answers[id] = { type: 'choice', choice: keys[0], probabilities: Object.fromEntries(keys.map((k, i) => [k, i === 0 ? 0.94 : 0.06 / (keys.length - 1)])) };
    } else if (q.type === 'score') {
      answers[id] = { type: 'score', probabilities: { 0: 0.1, 1: 0.1, 2: 0.2, 3: 0.4, 4: 0.2 } };
    } else answers[id] = { type: 'noul', noul: 0.8 };
  }
  return { model: 'jev-1.14.0', answers, usage: { input_tokens: 9000 } };
}

function fakeFetch({ page = { pageid: 1, ns: 0, title: 'Ada Lovelace', lastrevid: 42, extract: ARTICLE }, drop = null, failCall = 0 } = {}) {
  const calls = { wiki: 0, verify: 0, jev: 0, bodies: [] };
  const fetcher = async (url, init) => {
    url = String(url);
    if (url.startsWith('https://en.wikipedia.org/')) { calls.wiki++; return Response.json({ query: { pages: [page] } }); }
    if (url.includes('/siteverify')) { calls.verify++; return Response.json({ success: true, hostname: 'ai.rhyslindmark.com', action: 'jev_check' }); }
    calls.jev++;
    if (failCall && calls.jev >= failCall) return new Response('boom', { status: 500 });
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

test('scores, choices and their yes/no companions come back typed, and importance is computed from the fitted model', async () => {
  const db = database(); const { fetcher, calls } = fakeFetch(); const h = createHandler(fetcher, memoryCache);
  const data = await (await h({ request: request({ title: 'Ada Lovelace', verification_token: 'tok' }), env: env(db) })).json();
  const sent = calls.bodies[0].questions;
  for (const id of Object.keys(SCORES)) { assert.equal(sent[id].type, 'score'); assert.equal(sent[id].criteria.length, 5); }
  assert.deepEqual(Object.keys(data.scores), Object.keys(SCORES));
  assert.deepEqual(data.scores['importance.reach'], [0.1, 0.1, 0.2, 0.4, 0.2]);
  assert.deepEqual(data.choices['facet.era'][0], ['prehistory', 0.94]);
  assert.equal(data.choices['facet.region'].length, Object.keys(CHOICES['facet.region'][1]).length);
  assert.deepEqual(data.companions, { 'facet.era_specific': 0.8, 'facet.region_specific': 0.8 });
  // Every part at expected level 2.5: with weights summing to 1 and no
  // intercept, 2.5 of 4 is 63 out of 100.
  const model = { parts: ['importance.reach', 'importance.known'], weights: [0.5, 0.5], intercept: 0, min: 0, max: 4, tiers: [{ from: 3, label: 'top 1,000' }, { from: -1e9, label: 'beyond' }] };
  assert.deepEqual(importance(data.scores, model), { value: 63, tier: 'beyond', raw: 2.5 });
  db.raw.close();
});

const LONG = { pageid: 5, ns: 0, title: 'Ada Lovelace', lastrevid: 43, extract: Array.from({ length: 300 }, (_, i) => `Sentence number ${i} says something about Ada Lovelace and her work.`).join(' ') };

test('every sentence: split across requests that fit, reserved by estimate, answered in order and cached per revision', async () => {
  const db = database(); const { fetcher, calls } = fakeFetch({ page: LONG }); const cache = memoryCache(); const h = createHandler(fetcher, () => cache);
  const page = await fetchArticle('Ada Lovelace', fetcher);
  const { split, requests } = sentenceRequests(page);
  assert.equal(split.sentences.length, 300);
  assert.ok(requests.length > 1, 'a long article needs more than one request');
  for (const r of requests) assert.ok(JSON.stringify(r.body).length / 4.3 < 64000, 'each request fits Jev\u2019s 64k tokens');
  const r = await h({ request: request({ title: 'Ada Lovelace', mode: 'sentences', verification_token: 'tok' }), env: env(db) });
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.equal(calls.jev, requests.length);
  assert.deepEqual(data.questions, SENTENCE_QUESTIONS.map(([id]) => id));
  assert.equal(data.p.length, 300); assert.deepEqual(data.p[299], [80, 80, 80, 80]);
  assert.deepEqual(data.h, split.sentences.map(s => s.h));
  // Each question carries its own sentence, and the state only its sections.
  const q = calls.bodies[0].questions['s0.true'];
  assert.match(q.instructions, /^Is this sentence true\?[\s\S]*"Sentence number 0 says/);
  assert.equal(reserved(db), sentenceReservation(requests));
  const again = await h({ request: request({ title: 'Ada Lovelace', mode: 'sentences' }), env: env(db) });
  assert.equal((await again.json()).cached, true); assert.equal(calls.jev, requests.length);
  db.raw.close();
});

test('every sentence: one failed request fails the reading, after one retry, and nothing is cached', async () => {
  const db = database(); const { fetcher, calls } = fakeFetch({ page: LONG, failCall: 2 }); const cache = memoryCache(); const h = createHandler(fetcher, () => cache);
  const r = await h({ request: request({ title: 'Ada Lovelace', mode: 'sentences', verification_token: 'tok' }), env: env(db) });
  assert.equal(r.status, 502); assert.match((await r.json()).error, /every sentence/);
  assert.equal(cache.m.size, 0);
  assert.ok(calls.jev >= 3, 'the failed request was retried once');
  const bad = await h({ request: request({ title: 'Ada Lovelace', mode: 'everything' }), env: env(db) });
  assert.equal(bad.status, 400);
  db.raw.close();
});

test('only full sentences get questions; fragments stay in the state as context', async () => {
  const extract = 'Einstein wrote four papers in 1905. The four papers are:\nOn the photoelectric effect\nHe also conducted other experiments with light.\nEinstein conducted other';
  const db = database(); const { fetcher, calls } = fakeFetch({ page: { pageid: 6, ns: 0, title: 'Albert Einstein', lastrevid: 44, extract: `Albert Einstein was a physicist who ${'worked on many things and '.repeat(12)}changed physics.\n` + extract } }); const h = createHandler(fetcher, memoryCache);
  const page = await fetchArticle('Albert Einstein', fetcher);
  const { split } = sentenceRequests(page);
  assert.deepEqual(split.sentences.filter(s => !s.full).map(s => s.text.slice(0, 24)), ['The four papers are:', 'On the photoelectric eff', 'Einstein conducted other']);
  const data = await (await h({ request: request({ title: 'Albert Einstein', mode: 'sentences', verification_token: 'tok' }), env: env(db) })).json();
  assert.equal(data.p.length, split.sentences.filter(s => s.full).length);
  const asked = Object.values(calls.bodies[0].questions).map(q => q.instructions);
  assert.ok(!asked.some(q => q.includes('"The four papers are:"')), 'no question about a fragment');
  assert.match(calls.bodies[0].state.article.sections[0].text, /The four papers are:/);
  db.raw.close();
});

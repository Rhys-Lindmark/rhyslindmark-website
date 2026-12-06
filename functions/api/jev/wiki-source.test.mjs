// Source check (/api/jev/wiki, mode 'source'): find a sentence's footnotes in
// Wikipedia's HTML, fetch the cited pages, ask Jev about each.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHandler } from './wiki.js';
import { WIKI_RESERVATION_MICROS, MAX_SOURCES, articleProse, locateSentence, citesFor, referenceLinks, sourcePassages } from '../../_lib/wiki-odds.js';

function database() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(readFileSync(new URL('../../../jev-schema.sql', import.meta.url), 'utf8'));
  return { raw, prepare(sql) { return { async first() { return raw.prepare(sql).get() || null; }, bind(...v) { return { async first() { return raw.prepare(sql).get(...v) || null; }, async run() { return raw.prepare(sql).run(...v); } }; } }; } };
}
function memoryCache() {
  const m = new Map();
  return { m, async match(req) { const r = m.get(req.url); return r ? r.clone() : undefined; }, async put(req, res) { m.set(req.url, res.clone()); } };
}
const env = db => ({ JEV_ENABLED: '1', JEV_API_KEY: 'server-only-test-key', JEV_TURNSTILE_SECRET: 'turnstile-secret', JEV_KEY_SECRET: 'salt', JEV_DB: db });
const request = body => new Request('https://ai.rhyslindmark.com/api/jev/wiki', { method: 'POST', headers: { Origin: 'https://ai.rhyslindmark.com', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1' }, body: JSON.stringify(body) });
const reserved = db => db.raw.prepare('SELECT reserved_micros FROM jev_budget').get().reserved_micros;

// Parsoid-shaped HTML: footnote markers, a data-mw attribute with a ">" in
// it, an infobox, and a reference list with an original and an archived link.
const SENT_A = 'Pickleball was invented in 1965 on Bainbridge Island.';
const SENT_B = 'It became the official state sport of Washington in 2022.';
const SENT_C = 'Many players say the game is easy to learn.';
const SENT_D = 'The court is the same size as a doubles badminton court.';
const note = (id, n) => `<sup about="#mwt${n}" class="mw-ref reference" id="cite_ref-${id}" data-mw='{"name":"ref","attrs":{"note":"a > b"}}'><a href="./Pickleball#cite_note-${id}"><span class="mw-reflink-text">[${n}]</span></a></sup>`;
const HTML = `<html><body><section><table class="infobox"><tr><td>Highest governing body ${note('x', 9)}</td></tr></table>
<p>${SENT_A}${note('a', 1)} ${SENT_B}${note('b', 2)}${note('c', 3)}</p>
<p>${SENT_C} ${SENT_D}${note('book', 4)}</p>
<ol class="mw-references references">
<li about="#cite_note-a" id="cite_note-a" data-mw-footnote-number="1"><span class="mw-cite-backlink"><a href="./Pickleball#cite_ref-a"><span class="mw-linkback-text">↑ </span></a></span> <span id="mw-reference-text-cite_note-a" class="mw-reference-text reference-text"><cite>"History of the game". <a rel="mw:ExtLink nofollow" href="https://usapickleball.org/history">USA Pickleball</a>.</cite></span></li>
<li about="#cite_note-b" id="cite_note-b" data-mw-footnote-number="2"><span class="mw-cite-backlink"><a href="./Pickleball#cite_ref-b">1</a> <a href="./Pickleball#cite_ref-b2">2</a></span> <span id="mw-reference-text-cite_note-b" class="mw-reference-text reference-text">"State sport named". <a rel="mw:ExtLink nofollow" href="https://news.example/state-sport">News</a>. <a rel="mw:ExtLink nofollow" href="https://web.archive.org/web/2022/https://news.example/state-sport">Archived</a>.</span></li>
<li about="#cite_note-c" id="cite_note-c" data-mw-footnote-number="3"><span id="mw-reference-text-cite_note-c" class="mw-reference-text reference-text">"Blocked site". <a rel="mw:ExtLink nofollow" href="https://blocked.example/a">Blocked</a>.</span></li>
<li about="#cite_note-book" id="cite_note-book" data-mw-footnote-number="4"><span id="mw-reference-text-cite_note-book" class="mw-reference-text reference-text">Smith, J. (2010). <i>The Book of Pickleball</i>. p. 12.</span></li>
</ol></section></body></html>`;
const PAGE = { pageid: 7, ns: 0, title: 'Pickleball', lastrevid: 99, extract: `${SENT_A} ${SENT_B}\n${SENT_C} ${SENT_D}\n` + 'Pickleball is a paddle sport played by many people around the world. '.repeat(8) };
const filler = 'Some unrelated text about paddles, nets and balls on a sunny day. '.repeat(12);

function fakeFetch({ jevFails = false, verdict = 'supports' } = {}) {
  const calls = { parsoid: 0, sources: [], jev: 0, bodies: [] };
  const fetcher = async (url, init) => {
    url = String(url);
    if (url.startsWith('https://en.wikipedia.org/api/rest_v1/page/html/')) { calls.parsoid++; return new Response(HTML, { headers: { 'Content-Type': 'text/html' } }); }
    if (url.startsWith('https://en.wikipedia.org/')) return Response.json({ query: { pages: [PAGE] } });
    if (url.includes('/siteverify')) return Response.json({ success: true, hostname: 'ai.rhyslindmark.com', action: 'jev_check' });
    if (url === 'https://api.typesafe.ai/v1/systemone') {
      calls.jev++;
      if (jevFails) return new Response('boom', { status: 500 });
      assert.equal(init.headers.Authorization, 'Bearer server-only-test-key');
      const body = JSON.parse(init.body); calls.bodies.push(body);
      const probs = { supports: 0.05, contradicts: 0.05, says_nothing: 0.05, [verdict]: 0.9 };
      return Response.json({ answers: { relation: { type: 'choice', choice: verdict, probabilities: probs } }, usage: { input_tokens: 2000 } });
    }
    calls.sources.push(url);
    if (url.startsWith('https://blocked.example/') || url === 'https://news.example/state-sport') return new Response('no', { status: 403 });
    const text = url.includes('archive.org') ? 'Washington named pickleball its official state sport in 2022, the governor said.' : 'The game was invented in 1965 on Bainbridge Island by three fathers.';
    return new Response(`<html><head><title>Source</title></head><body><article><p>${text}</p><p>${filler}</p></article></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  };
  return { fetcher, calls };
}

test('prose and footnotes: skips the infobox, keeps markers in place, reads labels and links', () => {
  const prose = articleProse(HTML);
  assert.ok(!prose.text.includes('governing body'), 'infobox left out');
  assert.ok(prose.text.includes(`${SENT_A} ${SENT_B}`), 'footnote markers leave no text behind');
  assert.deepEqual(prose.refs.map(r => r.id), ['cite_note-a', 'cite_note-b', 'cite_note-c', 'cite_note-book']);
  const cites = s => citesFor(prose, locateSentence(prose, s));
  assert.deepEqual(cites(SENT_A), ['cite_note-a']);
  assert.deepEqual(cites(SENT_B), ['cite_note-b', 'cite_note-c'], 'a cluster of footnotes counts together');
  assert.deepEqual(cites(SENT_C), ['cite_note-book'], 'a footnote later in the paragraph covers the sentences before it');
  const b = referenceLinks(HTML, 'cite_note-b');
  assert.equal(b.n, 2);
  assert.equal(b.label, '"State sport named". News. Archived.', 'no backlink numbers in the label');
  assert.equal(b.original, 'https://news.example/state-sport');
  assert.match(b.archive, /^https:\/\/web\.archive\.org\//);
  assert.equal(referenceLinks(HTML, 'cite_note-a').label, '"History of the game". USA Pickleball.');
  assert.equal(referenceLinks(HTML, 'cite_note-book').original, null);
});

test('long sources are cut to the passages that share words with the sentence', () => {
  const text = 'x'.repeat(5000) + ' Washington named pickleball its state sport in 2022. ' + 'y'.repeat(5000);
  const cut = sourcePassages(text, SENT_B, 3000);
  assert.ok(cut.length <= 3100);
  assert.match(cut, /state sport in 2022/);
});

test('source check: fetches the cited page, falls back to the archive, asks Jev, caches', async () => {
  const db = database(); const { fetcher, calls } = fakeFetch(); const cache = memoryCache(); const h = createHandler(fetcher, () => cache);
  const r = await h({ request: request({ title: 'Pickleball', mode: 'source', sentence: SENT_B, verification_token: 'tok' }), env: env(db) });
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.equal(data.cited, true);
  assert.equal(data.sources.length, MAX_SOURCES);
  const [b, c] = data.sources;
  assert.equal(b.status, 'checked'); assert.equal(b.verdict, 'supports'); assert.equal(b.p, 90);
  assert.equal(b.archived, true, 'the original refused, the archive was read');
  assert.equal(b.domain, 'news.example');
  assert.match(b.excerpt, /state sport in 2022/);
  assert.equal(c.status, 'unreadable'); assert.match(c.reason, /blocks automated readers/);
  assert.equal(calls.jev, 1, 'no Jev call for a page that could not be read');
  assert.equal(calls.bodies[0].state.claim.sentence, SENT_B);
  assert.match(calls.bodies[0].state.claim.paragraph, /Bainbridge Island/);
  assert.equal(reserved(db), WIKI_RESERVATION_MICROS * MAX_SOURCES);
  const again = await (await h({ request: request({ title: 'Pickleball', mode: 'source', sentence: SENT_B }), env: env(db) })).json();
  assert.equal(again.cached, true); assert.equal(calls.jev, 1);
  db.raw.close();
});

test('source check: uncited and link-less sentences answer before the human check, at no cost', async () => {
  const db = database(); const { fetcher, calls } = fakeFetch(); const h = createHandler(fetcher, memoryCache);
  const book = await (await h({ request: request({ title: 'Pickleball', mode: 'source', sentence: SENT_C }), env: env(db) })).json();
  assert.equal(book.cited, true);
  assert.deepEqual(book.sources.map(s => [s.n, s.status]), [[4, 'no_link']]);
  assert.match(book.sources[0].label, /The Book of Pickleball/);
  const missing = await h({ request: request({ title: 'Pickleball', mode: 'source', sentence: 'Pickleball is played on the moon by astronauts.' }), env: env(db) });
  assert.equal(missing.status, 404);
  const fragment = await h({ request: request({ title: 'Pickleball', mode: 'source', sentence: 'the official state sport' }), env: env(db) });
  assert.equal(fragment.status, 400);
  assert.equal(calls.jev, 0); assert.deepEqual(calls.sources, []); assert.equal(reserved(db), 0);
  db.raw.close();
});

test('source check: a failed Jev call is an error, not a verdict, and is not cached', async () => {
  const db = database(); const { fetcher } = fakeFetch({ jevFails: true }); const cache = memoryCache(); const h = createHandler(fetcher, () => cache);
  const r = await h({ request: request({ title: 'Pickleball', mode: 'source', sentence: SENT_A, verification_token: 'tok' }), env: env(db) });
  assert.equal(r.status, 502); assert.match((await r.json()).error, /check the sources/);
  assert.equal(cache.m.size, 0);
  db.raw.close();
});

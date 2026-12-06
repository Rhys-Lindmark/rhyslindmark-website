// Record Jev's answers for the Wiki Odds Random pool, so a first visit to
// /jev/demos/wiki is instant and free. Uses the same code as /api/jev/wiki.
//
//   TYPESAFE_API_KEY=... node scripts/wiki-odds/record.mjs [limit]
//
// Titles: scripts/wiki-odds/vital-level-3.json, Wikipedia's ~1,000 Level 3
// Vital articles. Writes public/jev/demos/wiki/pool.json, resuming where it
// left off. Re-record everything when QUESTIONS_VERSION changes.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import {
  ENDPOINT, MODEL, QUESTIONS_VERSION, KINDS, PACKS, SCORES, CHOICES, COMPANIONS, IMPORTANCE_MODEL, MIN_TEXT,
  fetchArticle, packRequest, readPackAnswers,
} from '../../functions/_lib/wiki-odds.js';

const KEY = process.env.TYPESAFE_API_KEY;
if (!KEY) throw new Error('Set TYPESAFE_API_KEY');
const OUT = new URL('../../public/jev/demos/wiki/pool.json', import.meta.url);
const titles = JSON.parse(readFileSync(new URL('vital-level-3.json', import.meta.url), 'utf8'));
const limit = Number(process.argv[2]) || titles.length;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const r3 = x => Math.round(x * 1000) / 1000;

const questions = Object.entries(PACKS).flatMap(([pack, items]) => items.map(([id, q]) => [id, pack, q]));
let pool = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
// The page rebuilds the API's answer shape from these lists, so they travel
// with the probabilities. The importance model too, so the page computes
// importance exactly as the server does.
const header = {
  version: QUESTIONS_VERSION, model: MODEL, kinds: Object.keys(KINDS), questions,
  scores: Object.entries(SCORES).map(([id, [q, levels]]) => [id, q, levels]),
  choices: Object.entries(CHOICES).map(([id, [q, options]]) => [id, q, Object.keys(options)]),
  companions: Object.entries(COMPANIONS).map(([id, [q]]) => [id, q]),
  importance: IMPORTANCE_MODEL,
};
if (!pool || pool.version !== QUESTIONS_VERSION || pool.model !== MODEL) pool = { articles: {} };
Object.assign(pool, header);
const done = new Set(pool.done || Object.keys(pool.articles));
const save = () => writeFileSync(OUT, JSON.stringify({ ...pool, done: undefined }));

let spent = 0, n = 0;
for (const title of titles.slice(0, limit)) {
  if (done.has(title)) continue;
  let page;
  for (let attempt = 0; ; attempt++) {
    try { page = await fetchArticle(title); break; }
    catch (e) {
      if (attempt >= 4) { console.log(`skip ${title}: ${e.message}`); break; }
      await sleep(5000 * 2 ** attempt); // Wikipedia asks clients to back off on 429
    }
  }
  done.add(title);
  if (!page || page.text.length < MIN_TEXT) { await sleep(1000); continue; }
  const body = packRequest(page);
  const r = await fetch(ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) { console.log(`Jev HTTP ${r.status} on ${title}; stopping`); break; }
  const out = readPackAnswers(page, await r.json());
  const probs = Object.fromEntries(out.rows.map(x => [x.id, x.p]));
  pool.articles[page.title] = {
    r: page.revid, c: body.state.page.text.length, t: out.usage.tokens,
    k: pool.kinds.map(k => r3(Object.fromEntries(out.kinds)[k])),
    p: questions.map(([id, pack]) => r3(probs[`${pack}.${id}`])),
    s: Object.keys(SCORES).map(id => out.scores[id].map(r3)),
    ch: Object.entries(CHOICES).map(([id, [, options]]) => { const m = Object.fromEntries(out.choices[id]); return Object.keys(options).map(k => r3(m[k])); }),
    cp: Object.keys(COMPANIONS).map(id => r3(out.companions[id])),
  };
  spent += out.usage.cost; n++;
  if (n % 10 === 0) { save(); console.log(`${Object.keys(pool.articles).length} recorded, $${spent.toFixed(4)} this run`); }
  await sleep(1000);
}
save();
console.log(`done: ${Object.keys(pool.articles).length} articles in the pool, $${spent.toFixed(4)} this run`);

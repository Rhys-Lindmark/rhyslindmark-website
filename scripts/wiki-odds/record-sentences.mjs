// Record Jev's every-sentence answers for articles in the Wiki Odds Random
// pool, so opening them costs nothing. Uses the same code as /api/jev/wiki.
//
//   TYPESAFE_API_KEY=... node scripts/wiki-odds/record-sentences.mjs [how many]
//
// Goes through scripts/wiki-odds/vital-level-3.json in order (default: the
// first 300) and writes public/jev/demos/wiki/sentences/<hash>.json per
// article, plus sentences/index.json listing the titles recorded. Resumable.
// About $0.01 an article. Re-record when SENTENCES_VERSION changes.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { ENDPOINT, MIN_TEXT, SENTENCES_VERSION, fetchArticle, sentenceRequests, readSentenceAnswers } from '../../functions/_lib/wiki-odds.js';
import { hash } from '../../public/jev/demos/wiki/split.js';

const KEY = process.env.TYPESAFE_API_KEY;
if (!KEY) throw new Error('Set TYPESAFE_API_KEY');
const DIR = new URL('../../public/jev/demos/wiki/sentences/', import.meta.url);
mkdirSync(DIR, { recursive: true });
const INDEX = new URL('index.json', DIR);
const titles = JSON.parse(readFileSync(new URL('vital-level-3.json', import.meta.url), 'utf8'));
const limit = Number(process.argv[2]) || 300;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// index.json holds the pool titles recorded at the current version.
let index = existsSync(INDEX) ? JSON.parse(readFileSync(INDEX, 'utf8')) : [];
const versionOk = t => { try { return JSON.parse(readFileSync(new URL(`${hash(t)}.json`, DIR), 'utf8')).version === SENTENCES_VERSION; } catch { return false; } };
index = index.filter(versionOk);
const done = new Set(index);

async function ask(body, attempt = 0) {
  const r = await fetch(ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (r.ok) return r.json();
  if (attempt < 3 && (r.status === 429 || r.status >= 500)) { await sleep(3000 * 2 ** attempt); return ask(body, attempt + 1); }
  throw new Error(`Jev HTTP ${r.status}`);
}

let spent = 0, n = 0;
for (const title of titles.slice(0, limit)) {
  if (done.has(title)) continue;
  let page = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try { page = await fetchArticle(title); break; } catch { await sleep(5000 * 2 ** attempt); }
  }
  if (!page || page.text.length < MIN_TEXT) { console.log(`skip ${title}`); continue; }
  const { split, requests } = sentenceRequests(page);
  const datas = [];
  for (let i = 0; i < requests.length; i += 4) datas.push(...await Promise.all(requests.slice(i, i + 4).map(r => ask(r.body))));
  const out = readSentenceAnswers(page, split, requests, datas);
  // The page looks files up by the title it shows: Wikipedia's canonical
  // title, which can differ from the list's after a redirect.
  writeFileSync(new URL(`${hash(page.title)}.json`, DIR), JSON.stringify({ title: page.title, revid: out.revid, version: out.version, questions: out.questions, h: out.h, p: out.p, usage: out.usage }));
  if (!done.has(page.title)) index.push(page.title);
  done.add(page.title); done.add(title);
  spent += out.usage.cost; n++;
  if (n % 10 === 0) { writeFileSync(INDEX, JSON.stringify(index)); console.log(`${index.length} recorded, $${spent.toFixed(3)} this run`); }
  await sleep(500);
}
writeFileSync(INDEX, JSON.stringify(index));
console.log(`done: ${index.length} articles with sentences, $${spent.toFixed(3)} this run`);

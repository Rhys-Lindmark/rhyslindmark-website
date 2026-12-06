// Ask Jev Wiki Odds' full question set about a sample of articles whose
// importance Wikipedia's editors have already rated (the Vital articles tiers),
// so fit.mjs can fit and test the importance model.
//
//   TYPESAFE_API_KEY=... node scripts/wiki-odds/importance/label.mjs
//
// Tiers: 4 = Level 1-2 (top ~100), 3 = Level 3 (top ~1,000), 2 = Level 4
// (top ~10,000), 1 = Level 5 (top ~50,000), 0 = not a Vital article. Tier 0 is
// random articles of at least 5 KB of wikitext, so length alone can't give
// the tier away. Writes sample.json once, then answers.json as it goes
// (resumable).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { ENDPOINT, MIN_TEXT, fetchArticle, packRequest, readPackAnswers } from '../../../functions/_lib/wiki-odds.js';

const KEY = process.env.TYPESAFE_API_KEY;
if (!KEY) throw new Error('Set TYPESAFE_API_KEY');
const here = name => new URL(name, import.meta.url);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const UA = 'WikiOdds/0.1 (https://ai.rhyslindmark.com/jev/demos/wiki)';
const PER_TIER = 120;
// A stable pseudo-random order, so the sample is the same on every run.
const rank = t => createHash('sha256').update('wiki-odds-importance:' + t).digest('hex');

async function nonVital(levels, n) {
  const out = [];
  while (out.length < n) {
    const r = await (await fetch('https://en.wikipedia.org/w/api.php?action=query&list=random&rnnamespace=0&rnlimit=50&format=json', { headers: { 'User-Agent': UA } })).json();
    const titles = r.query.random.map(p => p.title).filter(t => !(t in levels));
    const info = await (await fetch(`https://en.wikipedia.org/w/api.php?action=query&prop=info|pageprops&ppprop=disambiguation&format=json&formatversion=2&titles=${encodeURIComponent(titles.join('|'))}`, { headers: { 'User-Agent': UA } })).json();
    for (const p of info.query.pages) if (p.length >= 5000 && !p.pageprops && !p.redirect && out.length < n) out.push(p.title);
    await sleep(1000);
  }
  return out;
}

let sample;
if (existsSync(here('sample.json'))) sample = JSON.parse(readFileSync(here('sample.json'), 'utf8'));
else {
  const levels = JSON.parse(readFileSync(here('vital-levels.json'), 'utf8'));
  const byTier = { 4: [], 3: [], 2: [], 1: [] };
  for (const [t, l] of Object.entries(levels)) byTier[l <= 2 ? 4 : { 3: 3, 4: 2, 5: 1 }[l]].push(t);
  sample = [];
  for (const tier of [4, 3, 2, 1]) {
    const pick = byTier[tier].sort((a, b) => rank(a).localeCompare(rank(b))).slice(0, tier === 4 ? 100 : PER_TIER);
    sample.push(...pick.map(title => ({ title, tier })));
  }
  sample.push(...(await nonVital(levels, PER_TIER)).map(title => ({ title, tier: 0 })));
  writeFileSync(here('sample.json'), JSON.stringify(sample, null, 1));
}

const answers = existsSync(here('answers.json')) ? JSON.parse(readFileSync(here('answers.json'), 'utf8')) : {};
let spent = 0, n = 0;
for (const { title, tier } of sample) {
  if (answers[title]) continue;
  let page = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try { page = await fetchArticle(title); break; } catch { await sleep(5000 * 2 ** attempt); }
  }
  if (!page || page.text.length < MIN_TEXT) { answers[title] = { tier, skipped: true }; continue; }
  const r = await fetch(ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(packRequest(page)) });
  if (!r.ok) { console.log(`Jev HTTP ${r.status} on ${title}; stopping`); break; }
  const out = readPackAnswers(page, await r.json());
  answers[title] = { tier, chars: page.text.length, scores: out.scores, kind: out.kind, tokens: out.usage.tokens };
  spent += out.usage.cost; n++;
  if (n % 20 === 0) { writeFileSync(here('answers.json'), JSON.stringify(answers)); console.log(`${Object.keys(answers).length}/${sample.length}, $${spent.toFixed(4)} this run`); }
  await sleep(800);
}
writeFileSync(here('answers.json'), JSON.stringify(answers));
console.log(`done: ${Object.values(answers).filter(a => !a.skipped).length} answered, ${Object.values(answers).filter(a => a.skipped).length} skipped, $${spent.toFixed(4)} this run`);

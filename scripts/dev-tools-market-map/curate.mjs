// Merges the five research files into data.json, applies curation and fact-check fixes.
// Run: node scripts/dev-tools-market-map/curate.mjs  (reads research/*.json, the raw agent output, and overrides.json)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dir = process.argv[2] || join(here, 'research');
const load = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));

const segFiles = { ai: 'research-ai.json', ci: 'research-ci.json', data: 'research-data.json', hosting: 'research-hosting.json', obs: 'research-obs.json' };
const research = Object.fromEntries(Object.entries(segFiles).map(([k, f]) => [k, load(f)]));
const overrides = JSON.parse(readFileSync(join(here, 'overrides.json'), 'utf8'));

const NON_USAGE = /valuation|funding|seed|series|acquisition|round|spin-out|price cut|moved to|stars|guidance|speedup/i;
function arrFrom(name, metrics, o) {
  if (!o.arr_from) return undefined;
  const m = metrics.find((x) => x.label.toLowerCase().includes(o.arr_from.toLowerCase()));
  if (!m) throw new Error(`arr_from "${o.arr_from}" not found for ${name}`);
  const value = o.arr_value ?? m.value;
  if (typeof value !== 'number') throw new Error(`arr value not numeric for ${name}: ${value}`);
  return { value, display: o.arr_display || m.display, label: o.arr_label || m.label, as_of: m.as_of, source_url: m.source_url, source_type: m.source_type };
}
const companies = [];
const seen = new Set();
const byRaw = {};
for (const [seg, r] of Object.entries(research)) {
  for (const c of r.companies) {
    const o = overrides.companies[c.name] || {};
    seen.add(c.name);
    if (o.drop) continue;
    for (const lab of Object.keys(o.metric_fix || {})) if (!c.metrics.some((m) => m.label === lab)) throw new Error(`metric_fix label not found: ${c.name} / ${lab}`);
    const metrics = c.metrics
      .filter((m, i) => !(o.drop_metrics || []).includes(i))
      .map((m) => ({ ...m, ...(o.metric_fix?.[m.label] || {}) }));
    const hero = o.hero ?? Math.max(0, metrics.findIndex((m) => !NON_USAGE.test(m.label)));
    const second = o.second ?? metrics.findIndex((m, i) => i !== hero && !/^Valuation|valuation \(/i.test(m.label));
    byRaw[c.name] = companies[companies.push({
      name: o.name || c.name, url: c.url, segment: o.segment || seg, subcategory: c.subcategory, one_liner: o.one_liner || c.one_liner,
      status: o.status || c.status, funding_total_usd: c.funding_total_usd, last_valuation_usd: o.last_valuation_usd ?? c.last_valuation_usd, last_round: o.last_round || c.last_round,
      hero, second: second >= 0 ? second : undefined, metrics: [...metrics, ...(o.add_metrics || [])], agent_note: o.agent_note ?? c.agent_note, card: o.card, arr: o.arr || arrFrom(c.name, metrics, o),
    }) - 1];
  }
}
for (const n of Object.keys(overrides.companies)) if (!seen.has(n)) throw new Error(`override for unknown company: ${n}`);
// Order: segment order, then curated order list, then the rest as researched.
const order = overrides.order || [];
companies.sort((a, b) => {
  const s = overrides.segments.findIndex((x) => x.id === a.segment) - overrides.segments.findIndex((x) => x.id === b.segment);
  if (s) return s;
  const ia = order.indexOf(a.name), ib = order.indexOf(b.name);
  return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
});
for (const c of companies) {
  if (c.arr && !c.arr.source_url) throw new Error(`arr without source: ${c.name}`);
  for (const m of c.metrics) if (!m.source_url) throw new Error(`metric without source: ${c.name} ${m.label}`);
}

const headlines = Object.entries(research).flatMap(([seg, r]) => r.segment_headlines
  .filter((h, i) => !(overrides.drop_headlines?.[seg] || []).includes(i))
  .map((h) => ({ ...h, segment: seg })))
  .concat(overrides.add_headlines || []);

// Entries can point at a researched metric with "from": [company name, label substring] to inherit its source.
const allRaw = Object.values(research).flatMap((r) => r.companies);
const resolve = (e) => {
  if (!e.from) return e;
  const [cn, lab] = e.from;
  // Prefer the curated company (fact-check fixes applied); fall back to raw research.
  const c = byRaw[cn] || allRaw.find((x) => x.name === cn);
  const m = c?.metrics.find((x) => x.label.toLowerCase().includes(lab.toLowerCase()));
  if (!m) throw new Error(`from not found: ${cn} / ${lab}`);
  const { from, ...rest } = e;
  return { as_of: m.as_of, source_url: m.source_url, source_type: m.source_type, ...rest };
};
const segments = overrides.segments.map((s) => ({ ...s, flow_metric: resolve(s.flow_metric) }));
const data = { ...overrides.page, segments, hero_stats: overrides.hero_stats.map(resolve), agent_share: overrides.agent_share.map(resolve), companies, headlines };
// Swap weaker sources for the primary ones the fact-check found, everywhere they appear.
let out = JSON.stringify(data, null, 2);
for (const [from, to] of Object.entries(overrides.url_swap || {})) out = out.split(JSON.stringify(from)).join(JSON.stringify(to));
writeFileSync(join(here, 'data.json'), out + '\n');
console.log(`data.json: ${companies.length} companies, ${companies.reduce((n, c) => n + c.metrics.length, 0)} metrics, ${headlines.length} headlines`);

// Builds ai.rhyslindmark.com/dev-tools-market-map from data.json.
// Writes public/dev-tools-market-map/{index.html,index.md,data.json}.
// Run: node scripts/dev-tools-market-map/build.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderStory } from './story.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const out = join(root, 'public', 'dev-tools-market-map');
const data = JSON.parse(readFileSync(join(here, 'data.json'), 'utf8'));
const story = JSON.parse(readFileSync(join(here, 'story.json'), 'utf8'));

// Cards and bar labels show the bare figure; parentheticals stay in the dialog and table.
const short = (d) => String(d ?? '').replace(/\s*\([^)]*\)/g, '').trim() || String(d ?? '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const segById = Object.fromEntries(data.segments.map((s, i) => [s.id, { ...s, slot: i + 1 }]));
const money = (v) => v == null ? '' : v >= 1e9 ? `$${+(v / 1e9).toFixed(v >= 1e10 ? 0 : 1)}B` : v >= 1e6 ? `$${Math.round(v / 1e6)}M` : `$${Math.round(v / 1e3)}K`;
const statusKind = (s = '') => /^public/i.test(s) ? 'public' : /^acquired|^merged/i.test(s) ? 'acquired' : /product of|part of/i.test(s) ? 'product' : /nonprofit/i.test(s) ? 'nonprofit' : 'private';
const pillText = (s = '') => {
  const k = statusKind(s);
  if (k === 'public') return 'Public';
  if (k === 'nonprofit') return 'Nonprofit';
  if (k === 'acquired') return `Acq. · ${(s.match(/acquired by ([A-Za-z0-9.\- ]+?)(?:\s*\(|;|,|\/|$)/i)?.[1] || '').trim()}`;
  if (k === 'product') return (s.match(/(?:product|part) of ([A-Za-z0-9.]+)/i)?.[1] || '');
  return 'Private';
};
const srcLabel = { company: 'Company', press: 'Press', filing: 'Filing', estimate: 'Estimate' };

const storyParts = renderStory(story, { esc, slot: (id) => segById[id].slot });
const companies = data.companies.map((c) => ({ ...c, id: slug(c.name), seg: segById[c.segment] }));
for (const c of companies) if (!c.seg) throw new Error(`Unknown segment ${c.segment} for ${c.name}`);
const metricRows = companies.flatMap((c) => c.metrics.map((m) => ({ c, m })));
const sourceCount = new Set(metricRows.map(({ m }) => m.source_url).concat(data.agent_share.map((a) => a.source_url))).size;

// ---------- pieces ----------
const chartSource = (url, type) => sourceLink(url, type === 'estimate' ? type : null);
const sourceLink = (url, type) => url ? `<a class="src" href="${esc(url)}" rel="noopener" target="_blank">${esc(host(url))}</a>${type ? ` <span class="stype stype-${esc(type)}">${esc(srcLabel[type] || type)}</span>` : ''}` : '';

const heroTiles = data.hero_stats.map((h) => `
      <figure class="tile">
        <div class="tile-value">${esc(h.value)}</div>
        <figcaption><span class="tile-label">${esc(h.label)}</span><span class="tile-sub">${esc(h.sub)} · ${sourceLink(h.source_url)}</span></figcaption>
      </figure>`).join('');

const flow = data.segments.map((s, i) => `
      <li class="stage" style="--seg:var(--s${i + 1})">
        <span class="stage-step">${i + 1}. ${esc(s.verb)}</span>
        <a class="stage-name" href="#seg-${esc(s.id)}">${esc(s.name)}</a>
        <span class="stage-value">${esc(s.flow_metric.display)}</span>
        <span class="stage-label">${esc(s.flow_metric.label)}</span>
        <span class="stage-src">${sourceLink(s.flow_metric.source_url)}</span>
      </li>`).join('');

const agentShare = [...data.agent_share].sort((a, b) => b.pct - a.pct).map((a) => `
        <li class="bar-row" data-tip="${esc(`${a.company}: ${a.pct}% · ${a.label} · ${a.as_of}`)}">
          <span class="bar-label"><b>${esc(a.company)}</b> ${esc(a.label)}</span>
          <span class="bar-track"><span class="bar${a.source_type === 'estimate' ? ' est' : ''}" style="--w:${a.pct}%;--seg:var(--s${segById[a.segment].slot})"></span><span class="bar-value">${esc(a.display || `${a.pct}%`)}</span></span>
          <span class="bar-src">${esc(a.as_of)} · ${chartSource(a.source_url, a.source_type)}</span>
        </li>`).join('');

const statusPill = (c) => `<span class="pill pill-${statusKind(c.status)}" title="${esc(c.status)}">${esc(pillText(c.status))}</span>`;

const lcFirst = (t) => /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
const card = (c) => {
  const hero = c.metrics[c.hero ?? 0];
  const second = c.metrics[c.second ?? 1];
  return `
          <li><button class="card" type="button" data-company="${esc(c.id)}" aria-haspopup="dialog">
            <span class="card-top"><span class="card-name">${esc(c.name)}</span>${statusPill(c)}</span>
            ${hero ? `<span class="card-value">${esc(c.card || short(hero.display))}</span><span class="card-metric">${esc(hero.label)}${hero.as_of ? `, ${esc(hero.as_of)}` : ''}</span>` : `<span class="card-metric">${esc(c.one_liner)}</span>`}
            ${second && second !== hero ? `<span class="card-second">${esc(short(second.display))} · ${esc(lcFirst(short(second.label)))}</span>` : ''}
          </button></li>`;
};

const map = data.segments.map((s, i) => {
  const list = companies.filter((c) => c.segment === s.id);
  return `
      <section class="col" id="seg-${esc(s.id)}" style="--seg:var(--s${i + 1})">
        <header class="col-head">
          <span class="col-step">${i + 1}. ${esc(s.verb)}</span>
          <h3>${esc(s.name)}</h3>
          <p>${esc(s.blurb)}</p>
        </header>
        <ul class="cards">${list.map(card).join('')}
        </ul>
      </section>`;
}).join('');

// ARR chart: one curated figure per company (c.arr), log scale.
const arrRows = companies.filter((c) => c.arr?.value).sort((a, b) => b.arr.value - a.arr.value);
const arrMin = 1e7, arrMax = Math.max(...arrRows.map((c) => c.arr.value), 1e9) * 1.15;
const logPos = (v) => Math.max(0, Math.min(100, (Math.log10(Math.max(v, arrMin)) - Math.log10(arrMin)) / (Math.log10(arrMax) - Math.log10(arrMin)) * 100));
const arrTicks = [1e7, 1e8, 1e9, 1e10].filter((t) => t <= arrMax).map((t) => `<span class="tick" style="--x:${logPos(t)}%">${money(t)}</span>`).join('');
const arrChart = arrRows.map((c) => `
        <li class="bar-row" data-tip="${esc(`${c.name}: ${c.arr.display} · ${c.arr.label || 'ARR'} · ${c.arr.as_of}${c.arr.source_type === 'estimate' ? ' · third-party estimate' : ''}`)}">
          <span class="bar-label"><b>${esc(c.name)}</b></span>
          <span class="bar-track log"><span class="bar${c.arr.source_type === 'estimate' ? ' est' : ''}" style="--w:${logPos(c.arr.value)}%;--seg:var(--s${c.seg.slot})"></span><span class="bar-value">${esc(short(c.arr.display))}</span></span>
          <span class="bar-src">${esc(c.arr.as_of)} · ${chartSource(c.arr.source_url, c.arr.source_type)}</span>
        </li>`).join('');

const legend = data.segments.map((s, i) => `<span class="key"><i style="--seg:var(--s${i + 1})"></i>${esc(s.name)}</span>`).join('');

const table = metricRows.map(({ c, m }) => `
          <tr data-seg="${esc(c.segment)}" data-q="${esc(`${c.name} ${m.label} ${c.subcategory || ''}`.toLowerCase())}">
            <td><button class="linkish" type="button" data-company="${esc(c.id)}">${esc(c.name)}</button></td>
            <td><span class="key"><i style="--seg:var(--s${c.seg.slot})"></i>${esc(c.seg.short || c.seg.name)}</span></td>
            <td>${esc(m.label)}${m.note ? `<span class="note">${esc(m.note)}</span>` : ''}</td>
            <td class="num" data-sort="${esc(m.value ?? '')}">${esc(m.display)}</td>
            <td class="nowrap">${esc(m.as_of)}</td>
            <td>${sourceLink(m.source_url, m.source_type)}</td>
          </tr>`).join('');

const segChips = [`<button type="button" class="chip" aria-pressed="true" data-seg="all">All</button>`]
  .concat(data.segments.map((s, i) => `<button type="button" class="chip" aria-pressed="false" data-seg="${esc(s.id)}"><i style="--seg:var(--s${i + 1})"></i>${esc(s.short || s.name)}</button>`)).join('');

const headlines = data.segments.map((s) => {
  const hs = data.headlines.filter((h) => h.segment === s.id);
  return hs.length ? `<li><b>${esc(s.name)}.</b> ${hs.map((h) => `${esc(h.claim)} ${sourceLink(h.source_url)}`).join(' ')}</li>` : '';
}).join('');

const clientData = {
  segments: data.segments.map((s, i) => ({ id: s.id, name: s.name, slot: i + 1 })),
  companies: companies.map(({ seg, ...c }) => c),
};

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(data.title)}</title>
<meta name="description" content="${esc(data.description)}">
<meta property="og:title" content="${esc(data.title)}">
<meta property="og:description" content="${esc(data.description)}">
<link rel="canonical" href="https://ai.rhyslindmark.com/dev-tools-market-map">
<link rel="alternate" type="text/markdown" href="/dev-tools-market-map/index.md">
<link rel="alternate" type="application/json" href="/dev-tools-market-map/data.json">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap">
<style>
:root{
  color-scheme:light;
  --bg:#fbfaf7; --surface:#ffffff; --ink:#191919; --ink-2:#5f5f5f; --ink-3:#8a8a8a; --line:#e7e4dd; --line-2:#d6d2c8; --track:#f1efea;
  --s1:#257de0; --s2:#f47230; --s3:#00b894; --s4:#f2a600; --s5:#ee7fac;
  --pub:#1757ac; --acq:#8a5a00; --prod:#5f5f5f;
  --good:#1a7f37; --good-fill:#1f883d; --bad:#cf222e; --merge:#8250df; --dm:#6a4ce2; --seg-ci:var(--s2);
  --f-body:"Instrument Sans",system-ui,-apple-system,"Segoe UI",sans-serif;
  --f-mono:"JetBrains Mono",ui-monospace,Menlo,monospace;
}
@media (prefers-color-scheme:dark){
  :root{ color-scheme:dark;
    --bg:#121212; --surface:#191919; --ink:#efefef; --ink-2:#a8a8a8; --ink-3:#7d7d7d; --line:#2b2b2b; --line-2:#3a3a3a; --track:#232323;
    --s1:#338ced; --s2:#e76624; --s3:#00a888; --s4:#d28e05; --s5:#e24d8b;
    --pub:#84b9f3; --acq:#e7b85a; --prod:#a8a8a8;
    --good:#3fb950; --good-fill:#238636; --bad:#f85149; --merge:#8957e5; --dm:#9887ef; }
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 var(--f-body);font-feature-settings:"tnum" 1}
a{color:inherit;text-decoration-color:var(--line-2);text-underline-offset:2px}
a:hover{text-decoration-color:currentColor}
.wrap{max-width:1320px;margin:0 auto;padding:0 24px}
header.top{padding:56px 0 28px;border-bottom:1px solid var(--line)}
.kicker{font:500 12px/1 var(--f-mono);letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2);margin:0 0 18px}
h1{font-size:clamp(32px,4.6vw,56px);line-height:1.04;letter-spacing:-.025em;font-weight:700;margin:0 0 18px;max-width:17ch}
.dek{font-size:18px;color:var(--ink-2);max-width:68ch;margin:0}
.src{font-size:13px;color:var(--ink-2);margin:12px 0 0}.src a{color:inherit}
.dek b{color:var(--ink);font-weight:600}
h2{font-size:24px;letter-spacing:-.01em;margin:0 0 6px}
.sub{color:var(--ink-2);margin:0 0 22px;max-width:75ch}
section.block{padding:44px 0;border-bottom:1px solid var(--line)}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:32px 0 0}
.tile{margin:0;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:18px 18px 16px}
.tile-value{font-size:36px;font-weight:600;letter-spacing:-.02em;line-height:1.05}
.tile-label{display:block;font-weight:600;margin-top:8px}
.tile-sub{display:block;color:var(--ink-2);font-size:13px;margin-top:2px}
.flow{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(5,1fr);gap:0;position:relative}
.stage{position:relative;padding:16px 18px 16px 0;margin-right:18px;border-top:3px solid var(--seg);display:flex;flex-direction:column;gap:2px}
.stage-step{font:500 11px/1.4 var(--f-mono);text-transform:uppercase;letter-spacing:.06em;color:var(--ink-2)}
.stage-name{font-weight:600;text-decoration:none}
.stage-value{font-size:30px;font-weight:600;letter-spacing:-.02em;margin-top:10px;line-height:1.1}
.stage-label{color:var(--ink-2);font-size:13.5px}
.stage-src{font-size:12px;color:var(--ink-3);margin-top:4px}
.src{font:400 12px/1.3 var(--f-mono);color:var(--ink-2)}
.stype{font:500 10px/1 var(--f-mono);text-transform:uppercase;letter-spacing:.05em;padding:2px 5px;border-radius:4px;border:1px solid var(--line-2);color:var(--ink-2);white-space:nowrap}
.stype-estimate{border-style:dashed}
.legend{display:flex;flex-wrap:wrap;gap:6px 16px;margin:0 0 16px;font-size:13px;color:var(--ink-2)}
.key{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.key i,.chip i{display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--seg);flex:none}
.bars{list-style:none;padding:0;margin:0}
.bar-row{display:grid;grid-template-columns:minmax(150px,280px) 1fr minmax(120px,220px);gap:14px;align-items:center;padding:5px 0;border-radius:6px}
.bar-row:hover{background:var(--track)}
.bar-label{font-size:14px;line-height:1.3}
.bar-label b{font-weight:600}
.bar-track{position:relative;height:18px;display:flex;align-items:center}
.bar{display:block;height:16px;width:var(--w);min-width:3px;background:var(--seg);border-radius:0 4px 4px 0}
.bar.est{background:repeating-linear-gradient(135deg,var(--seg) 0 5px,color-mix(in srgb,var(--seg) 45%,var(--surface)) 5px 8px)}
.bar-value{font-weight:600;font-size:14px;margin-left:8px;white-space:nowrap}
.bar-src{font-size:12px;color:var(--ink-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.axis{display:grid;grid-template-columns:minmax(150px,280px) 1fr minmax(120px,220px);gap:14px;margin-top:6px}
.axis-track{position:relative;height:18px;border-top:1px solid var(--line)}
.tick{position:absolute;left:var(--x);transform:translateX(-50%);font:400 11px/1 var(--f-mono);color:var(--ink-3);top:6px}
.chart-note{font-size:13px;color:var(--ink-2);margin-top:14px}
.map{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:14px}
.col{background:var(--surface);border:1px solid var(--line);border-top:3px solid var(--seg);border-radius:10px;padding:14px 12px 12px;min-width:0}
.col-step{font:500 11px/1.4 var(--f-mono);text-transform:uppercase;letter-spacing:.06em;color:var(--ink-2)}
.col h3{font-size:17px;margin:2px 0 4px;letter-spacing:-.01em}
.col p{font-size:13px;color:var(--ink-2);margin:0 0 12px;line-height:1.4}
.cards{list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:8px}
.card{all:unset;box-sizing:border-box;display:flex;flex-direction:column;width:100%;cursor:pointer;padding:10px 11px;border:1px solid var(--line);border-radius:8px;background:var(--bg)}
.card:hover{border-color:var(--line-2);background:var(--surface)}
.card:focus-visible{outline:2px solid var(--s1);outline-offset:2px}
.card-top{display:flex;justify-content:space-between;align-items:flex-start;gap:4px 6px;flex-wrap:wrap}
.card-name{font-weight:600;font-size:14.5px}
.card-value{font-size:20px;font-weight:600;letter-spacing:-.01em;margin-top:6px;line-height:1.15}
.card-metric{font-size:12.5px;color:var(--ink-2);line-height:1.35}
.card-second{font-size:12px;color:var(--ink-3);margin-top:4px;line-height:1.35}
.pill{flex:none;margin-top:2px;font:500 10px/1 var(--f-mono);text-transform:uppercase;letter-spacing:.04em;padding:3px 6px;border-radius:999px;border:1px solid var(--line-2);color:var(--ink-2);white-space:nowrap;max-width:120px;overflow:hidden;text-overflow:ellipsis}
.pill-public{color:var(--pub);border-color:currentColor}
.pill-acquired{color:var(--acq);border-color:currentColor}
.controls{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 14px}
.chip{all:unset;display:inline-flex;align-items:center;gap:6px;font-size:13px;padding:6px 11px;border:1px solid var(--line-2);border-radius:999px;cursor:pointer;background:var(--surface)}
.chip[aria-pressed="true"]{border-color:var(--ink);font-weight:600}
.chip:focus-visible{outline:2px solid var(--s1);outline-offset:2px}
input[type=search]{font:inherit;font-size:14px;padding:6px 12px;border:1px solid var(--line-2);border-radius:999px;background:var(--surface);color:var(--ink);min-width:220px;margin-left:auto}
.tablewrap{overflow-x:auto;border:1px solid var(--line);border-radius:10px;background:var(--surface)}
table{border-collapse:collapse;width:100%;font-size:14px}
th,td{text-align:left;padding:9px 12px;border-bottom:1px solid var(--line);vertical-align:top}
th{font:500 11px/1.3 var(--f-mono);text-transform:uppercase;letter-spacing:.05em;color:var(--ink-2);position:sticky;top:0;background:var(--surface);cursor:pointer;user-select:none;white-space:nowrap}
th[aria-sort]::after{content:" ↓";} th[aria-sort="ascending"]::after{content:" ↑"}
tr:last-child td{border-bottom:0}
td.num{font-weight:600;white-space:nowrap}
.nowrap{white-space:nowrap}
.note{display:block;font-size:12px;color:var(--ink-3);margin-top:2px;line-height:1.35}
.linkish{all:unset;cursor:pointer;font-weight:600;text-decoration:underline;text-decoration-color:var(--line-2);text-underline-offset:2px}
.linkish:hover{text-decoration-color:currentColor}
.takeaways{padding-left:18px;margin:0;max-width:90ch}
.takeaways li{margin:0 0 10px}
.method{font-size:14px;color:var(--ink-2);max-width:80ch}
.method p{margin:0 0 10px}
footer{padding:28px 0 60px;font-size:13px;color:var(--ink-3)}
#tip{position:fixed;pointer-events:none;z-index:20;background:var(--ink);color:var(--bg);font-size:12.5px;padding:6px 9px;border-radius:6px;max-width:320px;opacity:0;transition:opacity .08s}
dialog{border:1px solid var(--line-2);border-radius:12px;padding:0;max-width:640px;width:calc(100% - 32px);background:var(--surface);color:var(--ink)}
dialog::backdrop{background:rgba(0,0,0,.35)}
.dlg{padding:22px 24px 20px;border-top:4px solid var(--seg)}
.dlg h3{font-size:22px;margin:4px 0 4px}
.dlg .meta{color:var(--ink-2);font-size:13px;margin:0 0 12px}
.dlg .facts{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:13px;margin:0 0 14px;color:var(--ink-2)}
.dlg .facts b{color:var(--ink);font-weight:600}
.dlg table{font-size:13.5px}
.dlg .agent{font-size:13.5px;background:var(--track);padding:10px 12px;border-radius:8px;margin:12px 0 0}
.dlg .close{all:unset;cursor:pointer;float:right;font:500 12px/1 var(--f-mono);color:var(--ink-2);padding:6px 8px;border:1px solid var(--line-2);border-radius:6px}
@media (max-width:1100px){.map{grid-template-columns:repeat(3,minmax(0,1fr))}.flow{grid-template-columns:repeat(3,1fr);row-gap:18px}}
@media (max-width:760px){
  .wrap{padding:0 16px}.tiles{grid-template-columns:1fr 1fr}.map{grid-template-columns:1fr}.flow{grid-template-columns:1fr 1fr}
  .bar-row,.axis{grid-template-columns:1fr;gap:4px}.axis>span:first-child,.axis>span:last-child{display:none}.bar-src{white-space:normal}
  input[type=search]{margin-left:0;width:100%}
}
@media (forced-colors:active){.bar,.key i,.chip i{forced-color-adjust:none;border:1px solid CanvasText}}
${storyParts.css}
</style>
</head>
<body>
<header class="top"><div class="wrap">
  <p class="kicker">Market map · updated ${esc(data.updated_display)}</p>
  <h1>${esc(data.headline)}</h1>
  <p class="dek">${data.dek_html}</p>
  <p class="src"><a href="https://github.com/Rhys-Lindmark/rhyslindmark-website/tree/main/scripts/dev-tools-market-map">Source</a> · <a href="https://github.com/Rhys-Lindmark/rhyslindmark-website/blob/main/scripts/dev-tools-market-map/data.json">Data</a></p>
</div></header>

<main>
${storyParts.html}

<section class="block"><div class="wrap">
  <h2>Zoom out: the year in four numbers</h2>
  <div class="tiles">${heroTiles}
  </div>
</div></section>

<section class="block"><div class="wrap">
  <h2>One agent session, five bills</h2>
  <p class="sub">${esc(data.flow_intro)}</p>
  <ol class="flow">${flow}
  </ol>
</div></section>

<section class="block"><div class="wrap">
  <h2>How much of the work is already agents?</h2>
  <p class="sub">${esc(data.agent_share_intro)}</p>
  <div class="legend">${legend}</div>
  <ul class="bars">${agentShare}
  </ul>
</div></section>

<section class="block" id="map"><div class="wrap">
  <h2>The map</h2>
  <p class="sub">${companies.length} companies in five stages. Each card shows the usage figure we could source, not funding. Click a card for every figure and its source.</p>
  <div class="map">${map}
  </div>
</div></section>

<section class="block"><div class="wrap">
  <h2>Revenue run-rate</h2>
  <p class="sub">${esc(data.arr_intro)}</p>
  <div class="legend">${legend}<span class="key"><i style="--seg:var(--ink-3);background:repeating-linear-gradient(135deg,var(--ink-3) 0 3px,transparent 3px 5px)"></i>Third-party estimate</span></div>
  <ul class="bars">${arrChart}
  </ul>
  <div class="axis" aria-hidden="true"><span></span><span class="axis-track">${arrTicks}</span><span></span></div>
  <p class="chart-note">Log scale: each gridline is 10× the one before. Companies report "ARR" differently (some annualize a month, some a quarter, some include usage).</p>
</div></section>

<section class="block" id="data"><div class="wrap">
  <h2>Every figure</h2>
  <p class="sub">${metricRows.length} figures from ${sourceCount} sources. Filter by stage, search, or sort by column. Also available as <a href="/dev-tools-market-map/data.json">JSON</a> and <a href="/dev-tools-market-map/index.md">Markdown</a>.</p>
  <div class="controls">${segChips}<input type="search" id="q" placeholder="Search companies or metrics" aria-label="Search companies or metrics"></div>
  <div class="tablewrap"><table id="tbl">
    <thead><tr><th>Company</th><th>Stage</th><th>Metric</th><th>Value</th><th>As of</th><th>Source</th></tr></thead>
    <tbody>${table}
    </tbody>
  </table></div>
</div></section>

<section class="block"><div class="wrap">
  <h2>Takeaways by stage</h2>
  <ul class="takeaways">${headlines}</ul>
</div></section>

<section class="block"><div class="wrap method">
  <h2>How this was made</h2>
  ${data.method_html}
</div></section>
</main>

<footer><div class="wrap">Compiled ${esc(data.updated_display)} for <a href="https://ai.rhyslindmark.com/">ai.rhyslindmark.com</a>. Corrections welcome: every figure links to its source.</div></footer>

<div id="tip" role="tooltip"></div>
<dialog id="dlg" aria-labelledby="dlg-title"><div class="dlg" id="dlg-body"></div></dialog>
<script type="application/json" id="mm-data">${JSON.stringify(clientData).replace(/</g, '\\u003c')}</script>
<script>
(() => {
  const D = JSON.parse(document.getElementById('mm-data').textContent);
  const byId = Object.fromEntries(D.companies.map(c => [c.id, c]));
  const segs = Object.fromEntries(D.segments.map(s => [s.id, s]));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const host = u => { try { return new URL(u).hostname.replace(/^www\\./, ''); } catch { return ''; } };
  const money = v => v == null ? '' : v >= 1e9 ? '$' + +(v/1e9).toFixed(1) + 'B' : '$' + Math.round(v/1e6) + 'M';
  const types = {company:'Company',press:'Press',filing:'Filing',estimate:'Estimate'};

  // Tooltip on bar rows
  const tip = document.getElementById('tip');
  document.querySelectorAll('[data-tip]').forEach(el => {
    el.addEventListener('mousemove', e => { tip.textContent = el.dataset.tip; tip.style.opacity = 1;
      const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8); tip.style.left = x + 'px'; tip.style.top = (e.clientY + 16) + 'px'; });
    el.addEventListener('mouseleave', () => { tip.style.opacity = 0; });
  });

  // Company dialog
  const dlg = document.getElementById('dlg'), body = document.getElementById('dlg-body');
  const open = id => {
    const c = byId[id]; if (!c) return; const s = segs[c.segment];
    const facts = [c.status && ['Status', c.status], c.last_round && ['Last round', c.last_round], c.funding_total_usd && ['Raised', money(c.funding_total_usd)], c.last_valuation_usd && ['Valuation', money(c.last_valuation_usd)]].filter(Boolean);
    body.style.setProperty('--seg', 'var(--s' + s.slot + ')');
    body.innerHTML = '<button class="close" type="button" aria-label="Close">Close</button>'
      + '<span class="col-step">' + esc(s.name) + (c.subcategory ? ' · ' + esc(c.subcategory) : '') + '</span>'
      + '<h3 id="dlg-title">' + (c.url ? '<a href="' + esc(c.url) + '" target="_blank" rel="noopener">' + esc(c.name) + '</a>' : esc(c.name)) + '</h3>'
      + '<p class="meta">' + esc(c.one_liner) + '</p>'
      + (facts.length ? '<p class="facts">' + facts.map(f => '<span>' + f[0] + ' <b>' + esc(f[1]) + '</b></span>').join('') + '</p>' : '')
      + '<table><thead><tr><th>Metric</th><th>Value</th><th>As of</th><th>Source</th></tr></thead><tbody>'
      + c.metrics.map(m => '<tr><td>' + esc(m.label) + (m.note ? '<span class="note">' + esc(m.note) + '</span>' : '') + '</td><td class="num">' + esc(m.display) + '</td><td class="nowrap">' + esc(m.as_of) + '</td><td>' + (m.source_url ? '<a class="src" target="_blank" rel="noopener" href="' + esc(m.source_url) + '">' + esc(host(m.source_url)) + '</a> <span class="stype stype-' + esc(m.source_type) + '">' + esc(types[m.source_type] || m.source_type || '') + '</span>' : '') + '</td></tr>').join('')
      + '</tbody></table>'
      + (c.agent_note ? '<p class="agent"><b>Agents:</b> ' + esc(c.agent_note) + '</p>' : '');
    body.querySelector('.close').onclick = () => dlg.close();
    dlg.showModal();
  };
  document.addEventListener('click', e => { const b = e.target.closest('[data-company]'); if (b) open(b.dataset.company); });
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

  // Table filter, search, sort
  const rows = [...document.querySelectorAll('#tbl tbody tr')];
  let seg = 'all', q = '';
  const apply = () => rows.forEach(r => { r.hidden = !((seg === 'all' || r.dataset.seg === seg) && (!q || r.dataset.q.includes(q))); });
  document.querySelectorAll('.chip').forEach(ch => ch.addEventListener('click', () => {
    seg = ch.dataset.seg; document.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', x === ch)); apply(); }));
  document.getElementById('q').addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); apply(); });
  const ths = [...document.querySelectorAll('#tbl th')], tbody = document.querySelector('#tbl tbody');
  ths.forEach((th, i) => th.addEventListener('click', () => {
    const asc = th.getAttribute('aria-sort') !== 'ascending';
    ths.forEach(t => t.removeAttribute('aria-sort')); th.setAttribute('aria-sort', asc ? 'ascending' : 'descending');
    const key = r => { const td = r.children[i]; return td.dataset.sort !== undefined && td.dataset.sort !== '' ? +td.dataset.sort : td.textContent.trim().toLowerCase(); };
    rows.sort((a, b) => { const x = key(a), y = key(b); return (x > y ? 1 : x < y ? -1 : 0) * (asc ? 1 : -1); }).forEach(r => tbody.appendChild(r));
  }));
})();
</script>
<script>${storyParts.js}</script>
</body>
</html>
`;

// Markdown twin for agents and readers without JS.
const md = [
  `# ${data.title}`, '',
  `Updated ${data.updated_display}. Canonical page: https://ai.rhyslindmark.com/dev-tools-market-map`, '',
  `Source: https://github.com/Rhys-Lindmark/rhyslindmark-website/tree/main/scripts/dev-tools-market-map · Data: https://github.com/Rhys-Lindmark/rhyslindmark-website/blob/main/scripts/dev-tools-market-map/data.json`, '',
  data.dek_md, '',
  '## One feature, start to finish', '',
  `Toy repo ${story.repo}. Task: ${story.task}`, '',
  ...story.steps.map((st, i) => `${i + 1}. **${st.title}.** ${st.what} Typically: ${st.vendors.join(', ')}. Model calls (illustrative): ${st.calls.frontier} frontier, ${st.calls.decision} small/decision.`), '',
  story.calls_note, '',
  '## Headline numbers', '',
  ...data.hero_stats.map((h) => `- **${h.value}** ${h.label} (${h.sub}). Source: ${h.source_url}`), '',
  '## Share of work done by agents', '',
  ...[...data.agent_share].sort((a, b) => b.pct - a.pct).map((a) => `- ${a.company}: ${a.display || a.pct + '%'} ${a.label} (${a.as_of}). Source: ${a.source_url}`), '',
  ...data.segments.flatMap((s) => [
    `## ${s.name}`, '', s.blurb, '',
    ...companies.filter((c) => c.segment === s.id).flatMap((c) => [
      `### ${c.name}`, '',
      `${c.one_liner}${c.status ? ` Status: ${c.status}.` : ''}${c.last_round ? ` Last round: ${c.last_round}.` : ''}${c.funding_total_usd ? ` Raised: ${money(c.funding_total_usd)}.` : ''}${c.last_valuation_usd ? ` Valuation: ${money(c.last_valuation_usd)}.` : ''}`, '',
      ...c.metrics.map((m) => `- ${m.label}: **${m.display}** (${m.as_of}; ${m.source_type}). ${m.source_url}`),
      ...(c.agent_note ? ['', `Agents: ${c.agent_note}`] : []), '',
    ]),
  ]),
  '## Method', '', data.method_md, '',
].join('\n');

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'index.html'), html);
writeFileSync(join(out, 'index.md'), md);
writeFileSync(join(out, 'data.json'), JSON.stringify(data, null, 2) + '\n');
console.log(`Wrote ${companies.length} companies, ${metricRows.length} metrics, ${sourceCount} sources to ${out}`);

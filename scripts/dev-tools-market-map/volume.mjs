// "Zoom out: how many a day" — one row per measure: year-ago daily rate, latest
// daily rate, and the growth multiple on a log scale. Rows follow the walkthrough's
// step order. Estimates are striped; comparisons that are not like-for-like are
// striped too and say why. Returns { css, html, md }.
export function renderVolume(volume, story, { esc, slot, host }) {
  const stepIdx = Object.fromEntries(story.steps.map((s, i) => [s.id, i]));
  const stepOf = Object.fromEntries(story.steps.map((s) => [s.id, s]));
  const rows = volume.rows
    .map((r, i) => ({ ...r, i, mult: r.ago ? r.now.value / r.ago.value : null }))
    .sort((a, b) => stepIdx[a.step] - stepIdx[b.step] || a.i - b.i);

  const MAX = 50; // log axis runs 1× to 50×
  const pos = (m) => Math.max(2, Math.min(100, (Math.log(m) / Math.log(MAX)) * 100));
  const fmtMult = (m) => (m >= 10 ? Math.round(m) : m.toFixed(1)) + '×';
  const like = rows.filter((r) => r.mult && r.like_for_like).map((r) => r.mult).sort((a, b) => a - b);
  const median = like.length ? (like.length % 2 ? like[(like.length - 1) / 2] : (like[like.length / 2 - 1] + like[like.length / 2]) / 2) : null;

  const link = (p) => p?.source_url ? `<a href="${esc(p.source_url)}" rel="noopener" target="_blank">${esc(host(p.source_url))}</a>` : '';
  const tip = (r) => [
    r.label,
    r.ago ? `Then: ${r.ago.display} a day (${r.ago.as_of}). ${r.ago.note || ''}` : '',
    `Now: ${r.now.display} a day (${r.now.as_of}). ${r.now.note || ''}`,
  ].filter(Boolean).join('\n');

  let lastStep = null;
  const items = rows.map((r) => {
    const head = r.step !== lastStep ? `<li class="vol-step" style="--seg:var(--s${slot(r.seg)})"><span>${esc(stepOf[r.step].verb)}</span> ${esc(stepOf[r.step].title)}</li>` : '';
    lastStep = r.step;
    const striped = !r.like_for_like || r.ago?.source_type === 'estimate';
    const two = r.ago?.source_url && r.ago.source_url !== r.now.source_url;
    const sources = two ? `then ${link(r.ago)} · now ${link(r.now)}` : link(r.now);
    return `${head}
      <li class="vol-row" title="${esc(tip(r))}" style="--seg:var(--s${slot(r.seg)})">
        <span class="vol-label">${esc(r.label)}</span>
        <span class="vol-nums">${r.ago ? `<span class="vol-ago">${esc(r.ago.display)}</span><span class="vol-arrow" aria-hidden="true">→</span>` : ''}<b>${esc(r.now.display)}</b><span class="vol-unit">a day</span></span>
        <span class="vol-track">${r.growth_text
          ? `<span class="vol-rail"><span class="vol-none">${esc(r.growth_text)}</span></span>`
          : r.mult
          ? `<span class="vol-rail"><span class="vol-bar${striped ? ' est' : ''}" style="--w:${pos(r.mult).toFixed(1)}%"></span></span><span class="vol-mult">${fmtMult(r.mult)}</span>`
          : `<span class="vol-rail"><span class="vol-none">no year-ago figure</span></span>`}</span>
        <span class="vol-meta">${esc(r.ago ? `${r.ago.as_of} → ${r.now.as_of}` : r.now.as_of)}${r.window && r.mult ? ` · <span class="${r.like_for_like ? '' : 'vol-warn'}">${esc(r.window)}</span>` : ''} · ${sources}</span>
        ${r.est ? `<span class="vol-est"><span class="vol-tag">Dec 2026 estimate</span> <b>${esc(r.est.display)}</b> a day. ${esc(r.est.method)}</span>` : ''}
      </li>`;
  }).join('');

  const ticks = [1, 2, 5, 10, 20, 50].map((t) => `<span style="left:${t === 1 ? 0 : pos(t)}%">${t}×</span>`).join('');

  const css = `
.vol-sum{font-size:20px;max-width:62ch;margin:0 0 6px;font-weight:500}
.vol-sum b{font-weight:650}
.vol-key{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:12.5px;color:var(--ink-2);margin:14px 0 4px}
.vol-key i{display:inline-block;width:16px;height:8px;border-radius:2px;margin-right:6px;vertical-align:1px;background:var(--ink-3)}
.vol-key i.st{background:repeating-linear-gradient(135deg,var(--ink-3) 0 3px,transparent 3px 5px)}
.vol{list-style:none;margin:0;padding:0}
.vol-axis{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr) minmax(0,1.4fr);gap:16px;position:sticky;top:0;background:var(--bg);z-index:1;padding:8px 0 6px;border-bottom:1px solid var(--line)}
.vol-axis .ax{position:relative;height:14px;margin-right:48px;font:500 11px/14px var(--f-mono);color:var(--ink-3)}
.vol-axis .ax span{position:absolute;transform:translateX(-50%)}.vol-axis .ax span:first-child{transform:none}
.vol-axis .h{font:500 11px/14px var(--f-mono);color:var(--ink-3);text-transform:uppercase;letter-spacing:.06em}
.vol-step{font:500 11px/1.4 var(--f-mono);text-transform:uppercase;letter-spacing:.06em;color:var(--ink-2);padding:20px 0 6px;display:flex;gap:8px;align-items:center}
.vol-step span{color:var(--ink);font-weight:600}
.vol-step::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--seg)}
.vol-row{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr) minmax(0,1.4fr);gap:4px 16px;align-items:center;padding:10px 0;border-top:1px solid var(--line)}
.vol-label{font-weight:600;line-height:1.3}
.vol-nums{font-size:15px;display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}
.vol-nums b{font-size:20px;font-weight:650;letter-spacing:-.01em}
.vol-ago{color:var(--ink-2)}.vol-arrow{color:var(--ink-3)}.vol-unit{color:var(--ink-3);font-size:12.5px}
.vol-track{display:flex;align-items:center;gap:8px}
.vol-rail{position:relative;flex:1;height:18px;background:var(--track);border-radius:4px;display:flex;align-items:center}
.vol-bar{position:absolute;left:0;top:0;bottom:0;width:var(--w);background:var(--seg);border-radius:0 4px 4px 0}
.vol-bar.est{background:repeating-linear-gradient(135deg,var(--seg) 0 5px,color-mix(in srgb,var(--seg) 40%,var(--surface)) 5px 8px)}
.vol-mult{width:40px;flex:none;text-align:right;font-weight:650;font-size:13px}
.vol-none{font-size:12.5px;color:var(--ink-3);padding-left:8px}
.vol-meta{grid-column:1/-1;font-size:12.5px;color:var(--ink-3)}
.vol-meta a{color:inherit}.vol-warn{color:var(--ink-2)}
.vol-est{grid-column:1/-1;font-size:13px;color:var(--ink-2);background:var(--surface);border:1px dashed var(--line-2);border-radius:6px;padding:6px 10px;max-width:90ch}
.vol-est b{color:var(--ink);font-weight:600}
.vol-tag{font:500 10.5px/1 var(--f-mono);text-transform:uppercase;letter-spacing:.06em;color:var(--ink);background:var(--track);border-radius:3px;padding:3px 5px;margin-right:4px}
@media (max-width:760px){
  .vol-axis{grid-template-columns:1fr}.vol-axis .h{display:none}
  .vol-row{grid-template-columns:1fr;gap:6px}
}`;

  const likeRows = rows.filter((r) => r.mult && r.like_for_like).sort((a, b) => a.mult - b.mult);
  const gh = likeRows.filter((r) => /GitHub/.test(r.label)).length;
  const lo = likeRows[0], hi = likeRows[likeRows.length - 1];
  const summary = median
    ? `Across the ${likeRows.length} like-for-like measures (same yardstick, a year apart; ${gh} of them GitHub's), the median is <b>${fmtMult(median)}</b> the year-ago rate, from ${fmtMult(lo.mult)} (${esc(lo.short || lo.label.toLowerCase())}) to ${fmtMult(hi.mult)} (${esc(hi.short || hi.label)}).`
    : '';

  const html = `
<section class="block" id="volume"><div class="wrap">
  <h2>${esc(volume.title)}</h2>
  <p class="vol-sum">${summary}</p>
  <p class="sub">${esc(volume.intro)}</p>
  <div class="vol-key"><span><i></i>Growth, like for like</span><span><i class="st"></i>Not like for like, or the baseline is an estimate (see the grey note)</span><span>Bars: growth multiple, log scale</span></div>
  <div class="vol-axis" aria-hidden="true"><span class="h">Measure</span><span class="h">Earlier → latest</span><span class="ax">${ticks}</span></div>
  <ul class="vol">${items}
  </ul>
</div></section>`;

  const md = [
    `## ${volume.title}`, '',
    summary.replace(/<\/?b>/g, '**'), '',
    volume.intro, '',
    '| Step | Measure | Earlier (per day) | Latest (per day) | Growth | Window | Sources |',
    '|---|---|---|---|---|---|---|',
    ...rows.map((r) => `| ${stepOf[r.step].verb} | ${r.label} | ${r.ago ? `${r.ago.display} (${r.ago.as_of})` : '—'} | ${r.now.display} (${r.now.as_of}) | ${r.growth_text || (r.mult ? fmtMult(r.mult) : '—')} | ${r.window || ''}${r.like_for_like ? '' : ' (not like for like)'} | ${[...new Set([r.ago?.source_url, r.now.source_url].filter(Boolean))].join(' ')} |`),
    '',
    ...rows.filter((r) => r.est).map((r) => `- **${r.label}, Dec 2026 estimate:** ${r.est.display} a day. ${r.est.method}`),
    '',
    ...rows.flatMap((r) => [r.ago?.note && `- ${r.label}, year ago: ${r.ago.note}`, r.now.note && `- ${r.label}, latest: ${r.now.note}`].filter(Boolean)),
    '',
  ].join('\n');

  return { css, html, md };
}

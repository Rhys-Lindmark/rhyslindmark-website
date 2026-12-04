import { DATA } from './data.js?v=rel-2';

const NS = 'http://www.w3.org/2000/svg';
const pct = x => Math.round(100 * x) + '%';
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STYLE = {
  tools:     { stroke: 'var(--jev-ink)', width: 2.5, dash: '' },
  banking77: { stroke: 'var(--jev-rose)', width: 3.5, dash: '' },
  bugs:      { stroke: 'var(--jev-graphite)', width: 2.5, dash: '8 5' },
  irony:     { stroke: 'var(--jev-steel)', width: 2.5, dash: '1 5' },
};
// One line per task, written from the numbers below.
const TAKE = {
  tools: 'The answer is in the request. Jev is 90%+ sure on 94% of them and right on every one of those.',
  banking77: '77 intents, many of them overlapping. 69% land at 90%+ and are right 96% of the time. In the middle it is overconfident: answers at 50–60% are right only 35% of the time.',
  bugs: 'Finding a bug takes careful reading, not a glance. Only 40% land at 90%+ (all right). Elsewhere Jev is underconfident: at 70–80% it is right 87% of the time.',
  irony: 'Subjective, and annotators disagree. Only 26% land at 90%+. Like the bugs, it is underconfident: at 80–90% it was right every time.',
};

const stats = d => {
  const n = d.points.length, hits = d.points.filter(p => p[1]).length;
  const hi = d.points.filter(p => p[0] >= 0.9);
  return { n, acc: hits / n, brier: d.points.reduce((s, [c, h]) => s + (c - h) ** 2, 0) / n,
    hiShare: hi.length / n, hiAcc: hi.length ? hi.filter(p => p[1]).length / hi.length : null };
};
// Accuracy on the k answers Jev is surest about, at every distinct confidence.
function curve(d) {
  const pts = d.points.slice().sort((a, b) => b[0] - a[0]), n = pts.length, out = [];
  let hits = 0;
  pts.forEach((p, i) => { hits += p[1]; if (i === n - 1 || pts[i + 1][0] !== p[0]) out.push([(i + 1) / n, hits / (i + 1)]); });
  return out;
}
const el = (tag, attrs = {}, text) => { const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };
const lineStyle = s => ({ fill: 'none', style: `stroke:${s.stroke}`, 'stroke-width': s.width, 'stroke-dasharray': s.dash, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });

// How often Jev says 10%, 50%, 90%: the raw probabilities, bucketed.
const HIST = {
  tools: { axis: 'Jev’s probability for its top pick', yes: 'top pick right',
    take: 'Says 90%+ on 187 of 200, and never under 50%. With 2–10 tools on offer, one usually clearly fits.' },
  banking77: { axis: 'Jev’s probability for its top pick', yes: 'top pick right',
    take: 'Mostly 90%+ (274 of 400), then a long tail from 20% to 90%. The tail is where intents overlap.' },
  bugs: { axis: 'Jev’s probability that the code has a bug', yes: 'had a bug',
    take: 'Two piles: “surely fine” at 0–30% (96 answers) and “surely buggy” at 90%+ (104), with fewer in between.' },
  irony: { axis: 'Jev’s probability that the tweet is ironic', yes: 'was ironic',
    take: 'Spread across the whole range. Jev rarely goes past 90% (40 of 300) or under 10% (26): irony is a judgment call.' },
};
{
  const host = document.getElementById('rel-hists');
  for (const d of DATA) {
    const h = HIST[d.key], W = 340, L = 14, R = 14, T = 22, HH = 170, B = 44, H = T + HH + B, bw = (W - L - R) / 10;
    const b = Array.from({ length: 10 }, () => ({ n: 0, y: 0 }));
    for (const [p, y] of d.raw) { const k = b[Math.min(9, Math.floor(p * 10))]; k.n++; k.y += y; }
    const max = Math.max(...b.map(x => x.n));
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${d.label}: how many answers Jev gave at each probability, from 0–10% to 90–100%` });
    b.forEach((x, i) => {
      const x0 = L + i * bw + 3, w = bw - 6, base = T + HH;
      if (x.n) {
        const full = HH * x.n / max, dark = full * x.y / x.n;
        const g = el('g');
        g.append(el('rect', { x: x0, y: base - full, width: w, height: full - dark, style: 'fill:var(--jev-silver)' }));
        g.append(el('rect', { x: x0, y: base - dark, width: w, height: dark, style: 'fill:var(--jev-ink)' }));
        g.append(el('title', {}, `Jev said ${i * 10}–${i * 10 + 10}%: ${x.n} answers, ${x.y} ${h.yes} (${pct(x.y / x.n)})`));
        svg.append(g);
        svg.append(el('text', { x: x0 + w / 2, y: base - full - 6, 'text-anchor': 'middle', class: 'rel-count' }, x.n));
      }
    });
    for (let i = 0; i <= 10; i++) {
      svg.append(el('line', { x1: L + i * bw, x2: L + i * bw, y1: T + HH, y2: T + HH + 5, stroke: 'var(--jev-ink)' }));
      svg.append(el('text', { x: L + i * bw, y: T + HH + 18, 'text-anchor': 'middle', class: 'rel-axis' }, i * 10));
    }
    svg.append(el('line', { x1: L, x2: W - R, y1: T + HH, y2: T + HH, stroke: 'var(--jev-ink)' }));
    svg.append(el('text', { x: W / 2, y: H - 6, 'text-anchor': 'middle', class: 'rel-axis' }, `${h.axis} (%)`));
    const panel = document.createElement('div'); panel.className = 'rel-hist';
    panel.innerHTML = `<h3>${esc(d.label)}</h3><span class="rel-k">${esc(d.sub)} · ${d.raw.length} answers</span>`;
    panel.append(svg);
    panel.insertAdjacentHTML('beforeend', `<p>${esc(h.take)}</p>`);
    host.append(panel);
  }
}

// The reliability curve.
{
  const svg = document.getElementById('rel-curve');
  const W = 900, H = 420, L = 64, R = 150, T = 16, B = 50, Y0 = 0.75;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const X = v => L + v * (W - L - R), Y = v => T + (1 - (v - Y0) / (1 - Y0)) * (H - T - B);
  for (let v = 0; v <= 1.0001; v += 0.1) {
    svg.append(el('line', { x1: X(v), x2: X(v), y1: Y(Y0), y2: Y(1), class: 'rel-grid' }));
    svg.append(el('text', { x: X(v), y: Y(Y0) + 20, 'text-anchor': 'middle', class: 'rel-axis' }, pct(v)));
  }
  for (let v = Y0; v <= 1.0001; v += 0.05) {
    svg.append(el('line', { x1: X(0), x2: X(1), y1: Y(v), y2: Y(v), class: 'rel-grid' }));
    svg.append(el('text', { x: X(0) - 10, y: Y(v) + 4, 'text-anchor': 'end', class: 'rel-axis' }, pct(v)));
  }
  svg.append(el('rect', { x: X(0), y: Y(1), width: X(1) - X(0), height: Y(Y0) - Y(1), class: 'rel-frame' }));
  svg.append(el('text', { x: X(0.5), y: H - 6, 'text-anchor': 'middle', class: 'rel-axis strong' }, 'Share of cases Jev handles (surest first)'));
  svg.append(el('text', { x: 14, y: Y((1 + Y0) / 2), 'text-anchor': 'middle', class: 'rel-axis strong', transform: `rotate(-90 14 ${Y((1 + Y0) / 2)})` }, 'Right on those'));
  const ends = [];
  for (const d of DATA) {
    const c = curve(d).filter(p => p[0] >= 0.02);
    const pts = c.map(([x, y]) => `${X(x).toFixed(1)},${Y(Math.max(Y0, y)).toFixed(1)}`).join(' ');
    svg.append(el('polyline', { points: pts, ...lineStyle(STYLE[d.key]) }));
    ends.push({ d, y: Y(c[c.length - 1][1]) });
  }
  ends.sort((a, b) => a.y - b.y).forEach((e, i, a) => { if (i && e.y - a[i - 1].y < 16) e.y = a[i - 1].y + 16; });
  for (const e of ends) svg.append(el('text', { x: X(1) + 10, y: e.y + 4, class: 'rel-axis strong' }, `${e.d.label} ${pct(stats(e.d).acc)}`));
  document.getElementById('rel-legend').innerHTML = DATA.map(d => { const s = STYLE[d.key];
    return `<span><svg width="30" height="10"><line x1="2" y1="5" x2="28" y2="5" style="stroke:${s.stroke}" stroke-width="${s.width}" stroke-dasharray="${s.dash}" stroke-linecap="round"/></svg>${esc(d.label)}</span>`; }).join('');
  document.getElementById('rel-table').innerHTML = '<tr><th>Task</th><th>Examples</th><th>Right, all answers</th><th>Brier</th><th>Jev 90%+ sure on</th><th>Right on those</th></tr>' +
    DATA.map(d => { const s = stats(d);
      return `<tr><td>${esc(d.label)}<span class="note">${esc(d.sub)}</span></td><td>${s.n}</td><td>${pct(s.acc)}</td><td>${s.brier.toFixed(3)}</td><td>${pct(s.hiShare)}</td><td>${s.hiAcc == null ? '–' : (100 * s.hiAcc).toFixed(1) + '%'}</td></tr>`; }).join('');
}

// Calibration and confidence spread, one panel per task.
{
  const host = document.getElementById('rel-panels');
  for (const d of DATA) {
    const W = 310, L = 40, T = 12, S = 246, G = 26, HH = 60, H = T + S + G + HH + 22;
    const X = v => L + v * S, Yc = v => T + (1 - v) * S;
    const bins = Array.from({ length: 10 }, () => ({ n: 0, c: 0, h: 0 }));
    for (const [c, h] of d.points) { const b = bins[Math.min(9, Math.floor(c * 10))]; b.n++; b.c += c; b.h += h; }
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${d.label}: confidence against accuracy, and how many answers land at each confidence` });
    for (let v = 0; v <= 1.0001; v += 0.2) {
      svg.append(el('line', { x1: X(v), x2: X(v), y1: Yc(0), y2: Yc(1), class: 'rel-grid' }));
      svg.append(el('line', { x1: X(0), x2: X(1), y1: Yc(v), y2: Yc(v), class: 'rel-grid' }));
      svg.append(el('text', { x: X(0) - 6, y: Yc(v) + 4, 'text-anchor': 'end', class: 'rel-axis' }, pct(v)));
    }
    svg.append(el('rect', { x: X(0), y: Yc(1), width: S, height: S, class: 'rel-frame' }));
    svg.append(el('line', { x1: X(0), y1: Yc(0), x2: X(1), y2: Yc(1), class: 'rel-diag' }));
    const n = d.points.length, max = Math.max(...bins.map(b => b.n));
    bins.forEach(b => { if (!b.n) return;
      const r = 3 + 11 * Math.sqrt(b.n / n);
      const dot = el('circle', { cx: X(b.c / b.n), cy: Yc(b.h / b.n), r, style: `fill:${STYLE[d.key].stroke}`, stroke: 'var(--jev-paper)', 'stroke-width': 1.5 });
      dot.append(el('title', {}, `${b.n} answers, said ${pct(b.c / b.n)}, right ${pct(b.h / b.n)}`));
      svg.append(dot); });
    const y0 = T + S + G + HH;
    bins.forEach((b, i) => { if (!b.n) return; const h = HH * b.n / max;
      const bar = el('rect', { x: X(i / 10) + 2, y: y0 - h, width: S / 10 - 4, height: h, style: `fill:${STYLE[d.key].stroke}` });
      bar.append(el('title', {}, `${b.n} answers at ${i * 10}–${i * 10 + 10}%`)); svg.append(bar); });
    svg.append(el('line', { x1: X(0), x2: X(1), y1: y0, y2: y0, stroke: 'var(--jev-ink)' }));
    for (let v = 0; v <= 1.0001; v += 0.2) svg.append(el('text', { x: X(v), y: y0 + 16, 'text-anchor': 'middle', class: 'rel-axis' }, pct(v)));
    const s = stats(d);
    const panel = document.createElement('div'); panel.className = 'rel-panel';
    panel.innerHTML = `<h3>${esc(d.label)}</h3><span class="rel-k">Right ${pct(s.acc)} · Brier ${s.brier.toFixed(3)} · ${s.n} examples</span>`;
    panel.append(svg);
    panel.insertAdjacentHTML('beforeend', `<span class="rel-k">Jev’s confidence in its answer</span><p>${esc(TAKE[d.key])}</p>`);
    host.append(panel);
  }
}

// Examples.
document.getElementById('rel-examples').innerHTML = DATA.map(d => `<div><h3>${esc(d.label)}</h3><p class="note">${esc(d.sub)} · ${esc(d.source)}</p><div class="rel-cards">${
  d.examples.map(e => `<div class="rel-card${e.hit ? '' : ' miss'}"><div class="rel-card-top"><span class="rel-k">${esc(e.kind)}</span><span class="rel-conf">${pct(e.conf)}</span></div>${
    e.code ? `<pre>${esc(e.text)}</pre>` : `<p class="rel-text">“${esc(e.text)}”</p>`}<div class="rel-says">Jev: <b>${esc(e.said)}</b><br>Label: <b class="${e.hit ? 'ok' : 'bad'}">${esc(e.truth)}</b></div>${
    e.extra ? `<p class="note">${esc(e.extra)}</p>` : ''}</div>`).join('')}</div></div>`).join('');

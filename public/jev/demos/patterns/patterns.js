// Shared by the Jev Patterns demos: tally each side's calls, and draw the
// anti-pattern vs pattern scoreboard. Jev bills input tokens only.
import { el } from '../kit/kit.js?v=kit-2';

export const PRICE_PER_MTOK = 0.042;
export const fmt = p => p == null ? '' : p >= 0.995 ? '1.00' : p.toFixed(2).replace(/^0/, '');

// A side starts its clock when created; add() each call's answer, done() stops it.
export function side() {
  const t0 = performance.now();
  return {
    calls: 0, tokens: 0, jev: 0, wall: 0,
    add(d) { this.calls++; this.jev += d.elapsed_ms || 0; this.tokens += d.response?.usage?.input_tokens || 0; return d; },
    done() { this.wall = Math.round(performance.now() - t0); return this; },
  };
}

// "2.0× fewer", "34% fewer", "same": how the pattern compares with the anti-pattern.
function compare(a, p, words) {
  if (a === p) return 'same';
  const [hi, lo] = a > p ? [a, p] : [p, a];
  const word = p < a ? words[0] : words[1];
  if (!lo) return `${word}`;
  const r = hi / lo;
  return r >= 1.95 ? `${r.toFixed(r >= 10 ? 0 : 1).replace(/\.0$/, '')}× ${word}` : `${Math.round((1 - lo / hi) * 100)}% ${word}`;
}

// extra rows: [label, antiValue, patternValue, show(v), { better: 'anti'|'pat'|null, delta }]
export function drawScore(node, anti, pat, extra = []) {
  const rows = [
    ['requests', anti?.calls, pat?.calls, v => String(v), { words: ['fewer', 'more'] }],
    ['time', anti?.wall, pat?.wall, v => `${v.toLocaleString()} ms`, { words: ['faster', 'slower'] }],
    ['input tokens', anti?.tokens, pat?.tokens, v => v.toLocaleString(), { words: ['fewer', 'more'] }],
    ['cost per 1M runs', anti && anti.tokens * PRICE_PER_MTOK, pat && pat.tokens * PRICE_PER_MTOK, v => `$${v.toFixed(2)}`, { words: ['cheaper', 'pricier'] }],
    ...extra,
  ];
  const has = v => v != null && !(typeof v === 'number' && Number.isNaN(v));
  const head = el('tr');
  head.append(el('th', '', ''), el('th', 'anti', '✕ anti-pattern'), el('th', 'pat', '✓ pattern'), el('th', '', 'pattern'));
  const body = rows.map(([label, a, p, show, o = {}]) => {
    const both = has(a) && has(p);
    let better = null;
    if (both) better = 'better' in o ? o.better : (p < a ? 'pat' : a < p ? 'anti' : null);
    let delta = '';
    if (both) delta = o.delta ?? (o.words ? compare(a, p, o.words) : '');
    const tr = el('tr');
    tr.append(el('th', '', label), el('td', better === 'anti' ? 'win' : '', has(a) ? show(a) : '—'), el('td', better === 'pat' ? 'win' : '', has(p) ? show(p) : '—'), el('td', 'delta', delta));
    return tr;
  });
  const t = el('table', 'pt-score'), thead = el('thead'), tbody = el('tbody');
  thead.append(head); tbody.append(...body); t.append(thead, tbody);
  node.replaceChildren(t);
}

export function bar(p, cls = '') {
  const b = el('span', 'pt-bar'), f = el('i', cls);
  f.style.width = `${Math.round((p ?? 0) * 100)}%`;
  b.append(f);
  return b;
}

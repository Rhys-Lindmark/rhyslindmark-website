// Shared pieces for the customer demos (/jev/demos/<customer>/).
//   callJev(payload)        one live call to /api/jev/customers; returns Jev's answers
//   showApi(req, res, data) the exact request and response, minus the key
//   createFlow(svg, log, o) the live system diagram: each call animates
//                           Page -> Server -> Jev -> decide (code) -> product
//   loadSketch(el, url)     draws an .excalidraw file, hand-drawn (sketch.js)
export const YES = 0.7, NO = 0.3;
export const band = p => p >= YES ? 'yes' : p <= NO ? 'no' : 'unsure';
export const $ = id => document.getElementById(id);
export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
export const pct = p => `${Math.round(p * 100)}%`;

export async function callJev(payload) {
  const t0 = performance.now();
  let r;
  try {
    r = await fetch('/api/jev/customers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(25000) });
  } catch (e) {
    throw new Error(e.name === 'TimeoutError' ? 'The call timed out. A timeout is an error, not a no.' : 'The server could not be reached.');
  }
  let data;
  try { data = await r.json(); } catch { throw new Error('The server returned an unreadable response.'); }
  if (!r.ok) throw new Error(data.needs_human ? 'Log in to /jev to run this demo.' : (data.error || 'Jev could not answer.'));
  data.rtt = Math.round(performance.now() - t0);
  return data;
}

export function showApi(reqEl, resEl, data) {
  reqEl.textContent = JSON.stringify(data.request, null, 2);
  resEl.textContent = JSON.stringify({ ...data.response, elapsed_ms: data.elapsed_ms }, null, 2);
}

// The errors line under the controls.
export function errorLine(node) {
  return msg => { node.textContent = msg || ''; node.hidden = !msg; };
}

// ---- Live system diagram ---------------------------------------------------
const NS = 'http://www.w3.org/2000/svg';
const W = 1100, H = 262, REQ_Y = 70, RES_Y = 100;
const trunc = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;

export function createFlow(svg, log, o) {
  const NODES = {
    page:   { x: 40,  y: 35,  w: 230, h: 100, title: o.page, sub: o.pageSub },
    server: { x: 430, y: 35,  w: 180, h: 100, title: 'Server', sub: 'adds the API key' },
    jev:    { x: 850, y: 35,  w: 220, h: 100, title: 'Jev', sub: o.jevSub, jev: true },
    action: { x: 430, y: 168, w: 220, h: 80,  title: o.action, sub: o.actionSub },
  };
  const DECIDE = { cx: 155, cy: 208, w: 230, h: 84 };
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const add = (tag, attrs, parent = svg, text) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    parent.append(e); return e;
  };
  const restart = (e, cls) => { e.classList.remove(cls); void e.getBoundingClientRect(); e.classList.add(cls); };
  add('line', { x1: 770, x2: 770, y1: 14, y2: H - 8, class: 'fl-divider' });
  add('text', { x: 758, y: H - 12, class: 'fl-side', 'text-anchor': 'end' }, svg, 'CODE decides');
  add('text', { x: 782, y: H - 12, class: 'fl-side' }, svg, 'JEV judges');
  const defs = add('defs', {});
  const id = `fl-arrow-${Math.random().toString(36).slice(2, 7)}`;
  const m = add('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
  add('path', { d: 'M0,0 L10,5 L0,10 z', class: 'fl-head' }, m);
  const edge = (pts, label, lx, ly) => {
    const g = add('g', { class: 'fl-edge' });
    add('polyline', { points: pts.map(p => p.join(',')).join(' '), 'marker-end': `url(#${id})` }, g);
    const t = add('text', { x: lx, y: ly, 'text-anchor': 'middle', class: 'fl-label' }, g, label);
    return { g, t };
  };
  const E = {
    req1: edge([[270, REQ_Y], [430, REQ_Y]], 'POST /api/jev/customers', 350, REQ_Y - 10),
    req2: edge([[610, REQ_Y], [850, REQ_Y]], '+ key + questions', 730, REQ_Y - 10),
    res1: edge([[850, RES_Y], [610, RES_Y]], 'probabilities', 730, RES_Y + 20),
    res2: edge([[430, RES_Y], [270, RES_Y]], 'answers', 350, RES_Y + 20),
    decide: edge([[155, 135], [155, DECIDE.cy - DECIDE.h / 2]], '', 0, 0),
    act: edge([[DECIDE.cx + DECIDE.w / 2, DECIDE.cy], [430, DECIDE.cy]], 'do it', 350, DECIDE.cy - 10),
  };
  const N = {};
  for (const [key, n] of Object.entries(NODES)) {
    const g = add('g', { class: `fl-node${n.jev ? ' fl-jev' : ''}` });
    add('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 6 }, g);
    const cx = n.x + n.w / 2;
    add('text', { x: cx, y: n.y + 28, 'text-anchor': 'middle', class: 'fl-title' }, g, n.title);
    const sub = add('text', { x: cx, y: n.y + 48, 'text-anchor': 'middle', class: 'fl-sub' }, g, n.sub);
    const live = add('text', { x: cx, y: n.y + n.h - 14, 'text-anchor': 'middle', class: 'fl-live' }, g, '');
    N[key] = { g, sub, live };
  }
  const dg = add('g', { class: 'fl-node fl-decide' });
  const { cx, cy, w, h } = DECIDE;
  add('polygon', { points: `${cx},${cy - h / 2} ${cx + w / 2},${cy} ${cx},${cy + h / 2} ${cx - w / 2},${cy}` }, dg);
  add('text', { x: cx, y: cy - 6, 'text-anchor': 'middle', class: 'fl-title' }, dg, o.decide);
  const dLive = add('text', { x: cx, y: cy + 16, 'text-anchor': 'middle', class: 'fl-live' }, dg, 'code');

  const packet = (pts, cls, ms) => {
    const c = add('circle', { r: 7, class: `fl-dot ${cls}` });
    const total = pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
    let run = 0;
    const frames = pts.map((p, i) => {
      if (i) run += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
      return { transform: `translate(${p[0]}px, ${p[1]}px)`, offset: total ? run / total : 0 };
    });
    const a = c.animate(frames, { duration: ms, easing: 'linear' });
    a.onfinish = a.oncancel = () => c.remove();
  };
  let calls = 0, sent = 0, inflight = 0, entries = [], t0 = performance.now();
  const counts = () => { N.page.live.textContent = `${sent} sent · ${calls} back`; N.server.live.textContent = inflight ? `${inflight} in flight` : (calls ? `${calls} calls` : ''); };
  return {
    sent(label, nq) {
      sent++; inflight++; counts();
      E.req1.t.textContent = `“${trunc(label, 17)}”`;
      E.req2.t.textContent = `+ key + ${nq} Noul${nq === 1 ? '' : 's'}`;
      E.req1.g.classList.add('live'); E.req2.g.classList.add('live');
      N.jev.live.textContent = 'thinking…';
      packet([[270, REQ_Y], [430, REQ_Y], [610, REQ_Y], [850, REQ_Y]], 'req', 360);
    },
    // summary: short text of the answers; decision: what code did; fire: did the product act?
    answered({ label, summary, decision, fire, b = 'yes', ms, rtt, action }) {
      calls++; inflight = Math.max(0, inflight - 1); counts();
      if (!inflight) { E.req1.g.classList.remove('live'); E.req2.g.classList.remove('live'); }
      E.res1.t.textContent = `answered in ${ms} ms`;
      E.res2.t.textContent = `${rtt} ms round trip`;
      N.jev.live.textContent = trunc(summary, 26);
      N.jev.g.dataset.band = b;
      packet([[850, RES_Y], [610, RES_Y], [430, RES_Y], [270, RES_Y], [155, RES_Y + 34], [155, DECIDE.cy - DECIDE.h / 2]], b, 480);
      setTimeout(() => {
        dLive.textContent = trunc(decision, 28);
        dg.dataset.band = fire ? 'fire' : b;
        restart(dg, 'flash');
        if (fire) {
          if (action) N.action.live.textContent = trunc(action, 32);
          packet([[DECIDE.cx + DECIDE.w / 2, DECIDE.cy], [430, DECIDE.cy]], 'fire', 200);
          setTimeout(() => restart(N.action.g, 'flash'), 200);
        }
      }, 480);
      entries.unshift({ t: (performance.now() - t0) / 1000, label, summary, rtt, decision, fire });
      entries = entries.slice(0, 6);
      log.replaceChildren(...entries.map(e => {
        const li = el('li', e.fire ? 'fire' : '');
        li.append(el('span', 'fl-t', `${e.t.toFixed(1)} s`), el('span', 'fl-q', e.label), el('span', 'fl-a', e.summary), el('span', 'fl-ms', `${e.rtt} ms`), el('span', 'fl-d', e.decision));
        return li;
      }));
    },
    failed(msg) {
      inflight = Math.max(0, inflight - 1); counts();
      E.req1.g.classList.remove('live'); E.req2.g.classList.remove('live');
      N.jev.live.textContent = 'error'; N.jev.g.dataset.band = 'error';
      dLive.textContent = 'error ≠ no'; dg.dataset.band = 'error';
      E.res2.t.textContent = trunc(msg, 26);
    },
    reset() {
      calls = sent = inflight = 0; entries = []; t0 = performance.now(); counts();
      log.replaceChildren();
      N.jev.live.textContent = ''; delete N.jev.g.dataset.band;
      N.action.live.textContent = '';
      dLive.textContent = 'code'; delete dg.dataset.band;
    },
  };
}

// Runs async jobs with at most `n` in flight; returns results in order.
export async function pool(items, n, job) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await job(items[i], i); }
  }));
  return out;
}

export { loadSketch } from './sketch.js?v=sketch-1';

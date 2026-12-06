// Live system diagram for the Caretta demo. One SVG, updated on every call:
// a dot carries the request out (Browser → Server → Jev) and the answer back,
// decide(p) shows what code did with it, and the card lights up when code fires.
// Timing labels are real; the dots are slowed down a little so the eye can follow.
const NS = 'http://www.w3.org/2000/svg';
const W = 1100, H = 300;
const REQ_Y = 70, RES_Y = 100;
const NODES = {
  mic:     { x: 20,  y: 45,  w: 120, h: 80, title: 'Mic',     sub: 'off', round: 40 },
  browser: { x: 200, y: 35,  w: 200, h: 100, title: 'Browser', sub: 'speech → text' },
  server:  { x: 560, y: 35,  w: 160, h: 100, title: 'Server',  sub: 'adds the API key' },
  jev:     { x: 880, y: 35,  w: 200, h: 100, title: 'Jev',     sub: 'asking? · clear?', jev: true },
  big:     { x: 880, y: 196, w: 200, h: 80,  title: 'Bigger model', sub: 'DeepSeek Flash · if not sure' },
  card:    { x: 15,  y: 190, w: 160, h: 76,  title: 'Answer card', sub: 'none yet' },
};
const DECIDE = { cx: 345, cy: 228, w: 240, h: 100 };
const trunc = (s, n) => s.length > n ? '…' + s.slice(-(n - 1)) : s;

export function createFlow(svg, log) {
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const add = (tag, attrs, parent = svg, text) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    parent.append(e); return e;
  };
  const restart = (el, cls) => { el.classList.remove(cls); void el.getBoundingClientRect(); el.classList.add(cls); };

  // The code | Jev line.
  add('line', { x1: 800, x2: 800, y1: 14, y2: H - 8, class: 'fl-divider' });
  add('text', { x: 788, y: H - 12, class: 'fl-side', 'text-anchor': 'end' }, svg, 'CODE decides');
  add('text', { x: 812, y: H - 12, class: 'fl-side' }, svg, 'MODELS judge');

  // Edges first, so nodes and dots sit on top.
  const edge = (pts, label, lx, ly, anchor = 'middle', head = true) => {
    const g = add('g', { class: 'fl-edge' });
    add('polyline', { points: pts.map(p => p.join(',')).join(' '), 'marker-end': head ? 'url(#fl-arrow)' : '' }, g);
    const t = add('text', { x: lx, y: ly, 'text-anchor': anchor, class: 'fl-label' }, g, label);
    return { g, t };
  };
  const defs = add('defs', {});
  const m = add('marker', { id: 'fl-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
  add('path', { d: 'M0,0 L10,5 L0,10 z', class: 'fl-head' }, m);

  const E = {
    audio:  edge([[140, 85], [200, 85]], '', 0, 0),
    req1:   edge([[400, REQ_Y], [560, REQ_Y]], 'POST /api/jev', 480, REQ_Y - 10),
    req2:   edge([[720, REQ_Y], [880, REQ_Y]], '+ key + 2 questions', 800, REQ_Y - 10),
    res1:   edge([[880, RES_Y], [720, RES_Y]], 'answers', 800, RES_Y + 20),
    res2:   edge([[560, RES_Y], [400, RES_Y]], 'asking / clear', 480, RES_Y + 20),
    decide: edge([[345, 135], [345, DECIDE.cy - DECIDE.h / 2]], '', 0, 0),
    big:    edge([[680, 135], [680, 236], [880, 236]], 'only if Jev is not sure', 780, 228),
    fire:   edge([[DECIDE.cx - DECIDE.w / 2, DECIDE.cy], [175, DECIDE.cy]], 'fire', 200, DECIDE.cy - 10),
  };

  // Nodes.
  const N = {};
  for (const [key, n] of Object.entries(NODES)) {
    const g = add('g', { class: `fl-node${n.jev ? ' fl-jev' : ''}` });
    add('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: n.round || 6 }, g);
    const cx = n.x + n.w / 2;
    add('text', { x: cx, y: n.y + 28, 'text-anchor': 'middle', class: 'fl-title' }, g, n.title);
    const sub = add('text', { x: cx, y: n.y + 48, 'text-anchor': 'middle', class: 'fl-sub' }, g, n.sub);
    const live = add('text', { x: cx, y: n.y + n.h - 16, 'text-anchor': 'middle', class: 'fl-live' }, g, '');
    N[key] = { g, sub, live };
  }
  const dg = add('g', { class: 'fl-node fl-decide' });
  const { cx, cy, w, h } = DECIDE;
  add('polygon', { points: `${cx},${cy - h / 2} ${cx + w / 2},${cy} ${cx},${cy + h / 2} ${cx - w / 2},${cy}` }, dg);
  add('text', { x: cx, y: cy - 6, 'text-anchor': 'middle', class: 'fl-title' }, dg, 'decide(p)');
  const dLive = add('text', { x: cx, y: cy + 16, 'text-anchor': 'middle', class: 'fl-live' }, dg, 'code');

  // A dot that travels along points (in SVG units), then disappears.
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

  let heard = 0, sent = 0, calls = 0, detected = 0, fetched = 0, entries = [];
  const counts = () => { N.browser.live.textContent = `heard ${heard} · sent ${sent}`; N.server.live.textContent = calls ? `${calls} calls` : ''; };

  return {
    mode(label) { N.mic.sub.textContent = label; N.mic.g.classList.toggle('on', label !== 'off'); },
    heard() { heard++; counts(); restart(E.audio.g, 'flash'); },
    sent(text) {
      sent++; counts();
      E.req1.t.textContent = `“${trunc(text, 18)}”`;
      E.req1.g.classList.add('live'); E.req2.g.classList.add('live');
      N.jev.live.textContent = 'thinking…';
      packet([[400, REQ_Y], [560, REQ_Y], [720, REQ_Y], [880, REQ_Y]], 'req', 360);
    },
    answered({ esc = {}, p, clear, band, ms, rtt, decision, detect, fetch, text, t }) {
      calls++; counts();
      const fire = detect || fetch;
      E.req1.g.classList.remove('live'); E.req2.g.classList.remove('live');
      E.res1.t.textContent = `${p.toFixed(2)} / ${clear.toFixed(2)} · ${ms} ms`;
      E.res2.t.textContent = `${p.toFixed(2)} / ${clear.toFixed(2)} · ${rtt} ms`;
      N.jev.live.textContent = `${p.toFixed(2)} · ${clear.toFixed(2)}`;
      N.jev.g.dataset.band = band;
      // If the server escalated, the answer detours through the bigger model before coming back.
      const escKeys = ['asking', 'clear'].filter(k => esc[k]);
      const detour = escKeys.length ? 520 : 0;
      if (detour) {
        packet([[880, RES_Y], [720, RES_Y]], 'unsure', 120);
        setTimeout(() => packet([[680, 135], [680, 236], [880, 236], [680, 236], [680, 135]], 'esc', 400), 120);
        N.big.live.textContent = escKeys.map(k => esc[k].failed ? `${k}: failed` : `${k}: ${esc[k].answer ? 'yes' : 'no'}`).join(' · ') + ` · ${Math.max(...escKeys.map(k => esc[k].ms))} ms`;
        setTimeout(() => restart(N.big.g, 'flash'), 300);
        E.res2.t.textContent += ' ↑';
      }
      setTimeout(() => packet(detour ? [[560, RES_Y], [400, RES_Y], [345, RES_Y + 36], [345, DECIDE.cy - DECIDE.h / 2]] : [[880, RES_Y], [720, RES_Y], [560, RES_Y], [400, RES_Y], [345, RES_Y + 36], [345, DECIDE.cy - DECIDE.h / 2]], band, detour ? 260 : 420), detour);
      setTimeout(() => {
        dLive.textContent = decision;
        dg.dataset.band = fire ? 'fire' : band;
        restart(dg, 'flash');
        if (fire) {
          if (detect) detected++;
          if (fetch) fetched++;
          N.card.sub.textContent = fetch ? `fetching · ${fetched} of ${detected}` : `getting ready · ${detected}`;
          N.card.live.textContent = `“${trunc(text, 15)}”`;
          packet([[DECIDE.cx - DECIDE.w / 2, DECIDE.cy], [175, DECIDE.cy]], 'fire', 160);
          setTimeout(() => restart(N.card.g, 'flash'), 160);
        }
      }, 420 + detour);
      const escText = escKeys.map(k => esc[k].failed ? `${k} ↑ failed` : `${k} ↑ ${esc[k].answer ? 'yes' : 'no'}`).join(', ');
      entries.unshift({ t, text, p, clear, band, rtt, decision: escText ? `${escText} · ${decision}` : decision, fire, esc: !!escText });
      entries = entries.slice(0, 6);
      log.replaceChildren(...entries.map(e => {
        const li = document.createElement('li');
        li.className = [e.fire && 'fire', e.esc && 'esc'].filter(Boolean).join(' ');
        const cell = (cls, s) => { const x = document.createElement('span'); x.className = cls; x.textContent = s; return x; };
        li.append(cell('fl-t', `${e.t.toFixed(1)} s`), cell('fl-q', `“${e.text}”`), cell(`fl-p ${e.band}`, e.p.toFixed(2)), cell(`fl-p ${e.clear >= 0.7 ? 'yes' : ''}`, e.clear.toFixed(2)), cell('fl-ms', `${e.rtt} ms`), cell('fl-d', e.decision));
        return li;
      }));
    },
    failed(msg) {
      E.req1.g.classList.remove('live'); E.req2.g.classList.remove('live');
      N.jev.live.textContent = 'error';
      N.jev.g.dataset.band = 'error';
      dLive.textContent = 'error ≠ no: run unchanged';
      dg.dataset.band = 'error';
      E.res2.t.textContent = trunc(msg, 22);
    },
    reset() {
      heard = sent = calls = detected = fetched = 0; entries = []; counts();
      log.replaceChildren();
      N.card.sub.textContent = 'none yet'; N.card.live.textContent = '';
      N.jev.live.textContent = ''; delete N.jev.g.dataset.band; N.big.live.textContent = '';
      dLive.textContent = 'code'; delete dg.dataset.band;
      E.req1.t.textContent = 'POST /api/jev'; E.res1.t.textContent = 'answers'; E.res2.t.textContent = 'asking / clear';
    },
  };
}

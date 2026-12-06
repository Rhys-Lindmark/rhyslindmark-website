// Live system diagram for the Exa + Jev demo, in the Caretta diagram's style (its CSS:
// /jev/demos/caretta/caretta.css, the fl-* classes). One SVG, updated on every search:
// the request goes Browser → Proxy → Exa, the results come back, the proxy asks Jev
// once over the top results, and code turns the answers into verdicts. The server does
// all of it in one round trip, so the second half plays back when the reply lands,
// with the real timings. Dots are slowed a little so the eye can follow.
const NS = 'http://www.w3.org/2000/svg';
const W = 1100, H = 300;
const NODES = {
  browser: { x: 20,  y: 35,  w: 190, h: 100, title: 'Browser', sub: 'query + questions' },
  proxy:   { x: 400, y: 35,  w: 200, h: 100, title: 'Proxy',   sub: 'adds both keys' },
  exa:     { x: 880, y: 20,  w: 200, h: 90,  title: 'Exa',     sub: 'search' },
  jev:     { x: 880, y: 170, w: 200, h: 100, title: 'Jev',     sub: 'one call, all questions', jev: true },
  out:     { x: 20,  y: 190, w: 190, h: 80,  title: 'Response', sub: 'results + decisions' },
};
const DECIDE = { cx: 500, cy: 232, w: 240, h: 96 };
const trunc = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;

export function createFlow(svg, log) {
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const add = (tag, attrs, parent = svg, text) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    parent.append(e); return e;
  };
  const restart = (el, cls) => { el.classList.remove(cls); void el.getBoundingClientRect(); el.classList.add(cls); };

  add('line', { x1: 800, x2: 800, y1: 14, y2: H - 8, class: 'fl-divider' });
  add('text', { x: 788, y: H - 12, class: 'fl-side', 'text-anchor': 'end' }, svg, 'CODE decides');
  add('text', { x: 812, y: H - 12, class: 'fl-side' }, svg, 'EXA finds · JEV judges');

  const defs = add('defs', {});
  const m = add('marker', { id: 'fl-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
  add('path', { d: 'M0,0 L10,5 L0,10 z', class: 'fl-head' }, m);
  const edge = (pts, label, lx, ly, anchor = 'middle') => {
    const g = add('g', { class: 'fl-edge' });
    add('polyline', { points: pts.map(p => p.join(',')).join(' '), 'marker-end': 'url(#fl-arrow)' }, g);
    return { g, t: add('text', { x: lx, y: ly, 'text-anchor': anchor, class: 'fl-label' }, g, label) };
  };
  // Request legs on y=60 (to Exa) and the Jev leg below; responses run just under each.
  const P = {
    req1:  [[210, 70], [400, 70]],
    exaQ:  [[600, 55], [880, 55]],
    exaA:  [[880, 80], [600, 80]],
    jevQ:  [[600, 103], [720, 103], [720, 200], [880, 200]],
    jevA:  [[880, 245], [660, 245], [660, 125], [600, 125]],
    dec:   [[500, 135], [DECIDE.cx, DECIDE.cy - DECIDE.h / 2]],
    out:   [[DECIDE.cx - DECIDE.w / 2, DECIDE.cy], [210, DECIDE.cy]],
  };
  const E = {
    req1: edge(P.req1, 'POST /api/jev', 305, 60),
    exaQ: edge(P.exaQ, '+ Exa key · query', 740, 45),
    exaA: edge(P.exaA, 'results', 740, 100),
    jevQ: edge(P.jevQ, '+ key · results · questions', 728, 158, 'start'),
    jevA: edge(P.jevA, 'answers', 770, 263),
    dec:  edge(P.dec, '', 0, 0),
    out:  edge(P.out, 'verdicts', 295, DECIDE.cy - 10),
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
  add('text', { x: cx, y: cy - 6, 'text-anchor': 'middle', class: 'fl-title' }, dg, 'verdict(p)');
  const dLive = add('text', { x: cx, y: cy + 16, 'text-anchor': 'middle', class: 'fl-live' }, dg, 'code');

  const packet = (pts, cls, ms, delay = 0) => setTimeout(() => {
    const c = add('circle', { r: 7, class: `fl-dot ${cls}` });
    const total = pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
    let run = 0;
    const frames = pts.map((p, i) => { if (i) run += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); return { transform: `translate(${p[0]}px, ${p[1]}px)`, offset: total ? run / total : 0 }; });
    const a = c.animate(frames, { duration: ms, easing: 'linear' });
    a.onfinish = a.oncancel = () => c.remove();
  }, delay);
  const live = (on, ...keys) => keys.forEach(k => E[k].g.classList.toggle('live', on));
  const at = (ms, f) => setTimeout(f, ms);

  let searches = 0, entries = [];
  const reset = () => {
    for (const n of Object.values(N)) { n.live.textContent = ''; delete n.g.dataset.band; }
    delete dg.dataset.band; dLive.textContent = 'code';
    live(false, ...Object.keys(E));
    E.exaA.t.textContent = 'results'; E.jevA.t.textContent = 'answers'; E.jevQ.t.textContent = '+ key · results · questions';
  };

  return {
    sent(query, nq) {
      reset();
      N.browser.live.textContent = `“${trunc(query, 20)}”`;
      E.req1.t.textContent = `${nq} question${nq === 1 ? '' : 's'}`;
      N.exa.live.textContent = 'searching…';
      live(true, 'req1', 'exaQ');
      packet([...P.req1, ...P.exaQ], 'req', 520);
    },
    answered(d, rtt) {
      searches++;
      live(false, 'req1', 'exaQ');
      const dec = d.decisions || {}, read = d.jev_request?.state.results.length || 0, nq = Object.keys(d.jev_request?.questions || {}).length;
      // Exa's results come back to the proxy.
      N.exa.live.textContent = `${d.results.length} results · ${d.exa_ms} ms`;
      E.exaA.t.textContent = `${d.results.length} results · ${d.exa_ms} ms`;
      restart(N.exa.g, 'flash'); packet(P.exaA, 'req', 300);
      N.proxy.live.textContent = `${rtt} ms round trip`;
      let t = 320;
      if (d.jev_request) {
        E.jevQ.t.textContent = `${read} results · ${nq} question${nq === 1 ? '' : 's'}`;
        at(t, () => { live(true, 'jevQ'); N.jev.live.textContent = 'thinking…'; }); packet(P.jevQ, 'req', 380, t); t += 400;
        at(t, () => {
          live(false, 'jevQ');
          if (dec.error) { N.jev.live.textContent = dec.error; N.jev.g.dataset.band = 'error'; E.jevA.t.textContent = `${dec.error} · ${d.jev_ms} ms`; return; }
          const yes = Object.values(dec.answers).filter(a => a.verdict !== 'no' && a.verdict !== 'unsure').length;
          N.jev.live.textContent = `${nq} answers · ${d.jev_ms} ms`; N.jev.g.dataset.band = yes ? 'yes' : '';
          E.jevA.t.textContent = `${nq} answers · ${d.jev_ms} ms`; restart(N.jev.g, 'flash');
        });
        packet(P.jevA, dec.error ? 'no' : 'yes', 360, t); t += 380;
      } else {
        N.jev.live.textContent = 'not called: no text';
      }
      packet(P.dec, dec.error ? 'no' : 'yes', 260, t); t += 280;
      const summary = dec.error ? (dec.error === 'no_text' ? 'no text → no call' : `error ≠ no`) : Object.entries(dec.answers).map(([id, a]) => `${id}: ${a.verdict}`).join(' · ');
      const short = dec.error ? summary : Object.values(dec.answers).map(a => a.verdict).join(' · ');
      at(t, () => { dLive.textContent = trunc(short, 26); dg.dataset.band = dec.error ? 'error' : 'yes'; restart(dg, 'flash'); });
      packet(P.out, 'fire', 220, t); t += 240;
      at(t, () => { N.out.live.textContent = dec.error ? `${d.results.length} results · ${dec.error}` : `${d.results.length} results · ${nq} verdicts`; restart(N.out.g, 'flash'); });

      entries.unshift({ n: searches, query: d.exa_request?.query || '', read, total: d.results.length, exa: d.exa_ms, jev: d.jev_ms, rtt, summary, ok: !dec.error });
      entries = entries.slice(0, 6);
      log.replaceChildren(...entries.map(e => {
        const li = document.createElement('li');
        if (e.ok) li.className = 'fire';
        const cell = (cls, s) => { const x = document.createElement('span'); x.className = cls; x.textContent = s; return x; };
        li.append(cell('fl-t', `#${e.n}`), cell('fl-q', `“${e.query}”`), cell('fl-p', `${e.read}/${e.total}`), cell('fl-ms', `${e.exa} ms`), cell('fl-ms', `${e.jev} ms`), cell('fl-d', e.summary));
        return li;
      }));
    },
    failed(msg) {
      live(false, ...Object.keys(E));
      N.proxy.live.textContent = trunc(msg, 24); N.proxy.g.dataset.band = 'error';
      N.exa.live.textContent = '';
    },
  };
}

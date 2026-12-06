// Draws an .excalidraw file as a hand-drawn SVG, so each demo's system diagram is
// one file: the page draws it, and the same file opens and edits at excalidraw.com.
// Supports what the diagrams use: rectangle, diamond, ellipse, arrow, line, text
// (free or bound to a shape). Lines wobble by a seeded amount, two strokes each,
// the way Excalidraw's "artist" roughness looks. Colors map to the site's theme.
const NS = 'http://www.w3.org/2000/svg';
const FILL = { '#b2f2bb': 'var(--jev-signal-soft)', '#ebfbee': 'var(--jev-signal-soft)', '#e9ecef': 'var(--jev-mist)', '#f8f9fa': 'var(--jev-mist)', '#ffec99': 'var(--sk-note)', '#fff9db': 'var(--sk-note)', '#ffffff': 'var(--jev-paper)', transparent: 'none' };
const STROKE = { '#1e1e1e': 'var(--ink)', '#2f9e44': 'var(--jev-signal)', '#868e96': 'var(--steel)', '#e03131': 'var(--jev-alert)' };
const FONT = '"Virgil", "Segoe Print", "Bradley Hand", "Chalkboard SE", "Comic Sans MS", cursive';

function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 10000) / 10000; };
}

export async function loadSketch(host, url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load ${url}`);
  const scene = await r.json();
  host.replaceChildren(drawScene(scene));
  return scene;
}

export function drawScene(scene) {
  const els = scene.elements.filter(e => !e.isDeleted);
  const byId = Object.fromEntries(els.map(e => [e.id, e]));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const e of els) {
    const pts = e.points ? e.points.map(([px, py]) => [e.x + px, e.y + py]) : [[e.x, e.y], [e.x + e.width, e.y + e.height]];
    for (const [x, y] of pts) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  }
  const pad = 24;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `${minX - pad} ${minY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`);
  svg.setAttribute('class', 'sk-svg');
  svg.setAttribute('role', 'img');
  const add = (tag, attrs, parent = svg, text) => {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text !== undefined) n.textContent = text;
    parent.append(n); return n;
  };
  const stroke = e => STROKE[e.strokeColor] || e.strokeColor || 'var(--ink)';
  const fill = e => FILL[e.backgroundColor] ?? e.backgroundColor ?? 'none';
  // One wobbly line: a quadratic curve whose middle bows a little off the straight line.
  const wob = (r, x1, y1, x2, y2, amt) => {
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const k = Math.min(amt, len / 40 + 0.6);
    const j = () => (r() - 0.5) * 2 * k;
    const mx = (x1 + x2) / 2 + (-(y2 - y1) / len) * j() * 1.6, my = (y1 + y2) / 2 + ((x2 - x1) / len) * j() * 1.6;
    return `M${(x1 + j()).toFixed(1)},${(y1 + j()).toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${(x2 + j()).toFixed(1)},${(y2 + j()).toFixed(1)}`;
  };
  const poly = (r, pts, closed, amt = 2) => {
    const segs = [];
    const n = closed ? pts.length : pts.length - 1;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; segs.push(wob(r, a[0], a[1], b[0], b[1], amt)); }
    return segs.join(' ');
  };
  const dash = e => e.strokeStyle === 'dashed' ? '8 7' : e.strokeStyle === 'dotted' ? '2 6' : null;

  for (const e of els) {
    if (e.type === 'text') continue;
    const r = rng(e.seed);
    const g = add('g', { class: `sk-${e.type}` });
    const sw = e.strokeWidth || 1.5;
    const common = { fill: 'none', stroke: stroke(e), 'stroke-width': sw, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
    if (dash(e)) common['stroke-dasharray'] = dash(e);
    if (e.type === 'rectangle' || e.type === 'diamond') {
      const { x, y, width: w, height: h } = e;
      const pts = e.type === 'rectangle' ? [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] : [[x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2]];
      if (fill(e) !== 'none') add('polygon', { points: pts.map(([px, py]) => `${px + (r() - 0.5) * 3},${py + (r() - 0.5) * 3}`).join(' '), fill: fill(e), stroke: 'none' }, g);
      add('path', { d: poly(r, pts, true), ...common }, g);
    } else if (e.type === 'ellipse') {
      const cx = e.x + e.width / 2, cy = e.y + e.height / 2;
      if (fill(e) !== 'none') add('ellipse', { cx, cy, rx: e.width / 2, ry: e.height / 2, fill: fill(e), stroke: 'none' }, g);
      for (let pass = 0; pass < 2; pass++) {
        const pts = [];
        const off = r() * Math.PI * 2;
        for (let i = 0; i <= 24; i++) { const a = off + (i / 24) * Math.PI * 2 * 1.04; const j = 1 + (r() - 0.5) * 0.04; pts.push(`${(cx + Math.cos(a) * e.width / 2 * j).toFixed(1)},${(cy + Math.sin(a) * e.height / 2 * j).toFixed(1)}`); }
        add('polyline', { points: pts.join(' '), ...common }, g);
      }
    } else if (e.type === 'arrow' || e.type === 'line') {
      const pts = e.points.map(([px, py]) => [e.x + px, e.y + py]);
      add('path', { d: poly(r, pts, false, 1.5), ...common }, g);
      if (e.type === 'arrow' && e.endArrowhead !== null) {
        const [a, b] = [pts[pts.length - 2], pts[pts.length - 1]];
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), L = 14;
        for (const s of [-1, 1]) {
          const hx = b[0] - L * Math.cos(ang + s * 0.45), hy = b[1] - L * Math.sin(ang + s * 0.45);
          add('path', { d: wob(r, hx, hy, b[0], b[1], 0.8), ...common, 'stroke-dasharray': '' }, g);
        }
      }
    }
  }
  // Text last, so it sits on top. Bound text centers in its shape (or on its arrow).
  for (const e of els.filter(t => t.type === 'text')) {
    const size = e.fontSize || 20, lh = (e.lineHeight || 1.25) * size;
    const lines = String(e.text).split('\n');
    const box = e.containerId && byId[e.containerId];
    let cx, top, anchor = 'start';
    if (box && box.type !== 'arrow') {
      cx = box.x + box.width / 2; top = box.y + box.height / 2 - (lines.length * lh) / 2; anchor = 'middle';
    } else if (box) {
      const p = box.points, mid = p[Math.floor((p.length - 1) / 2)], nxt = p[Math.min(p.length - 1, Math.floor((p.length - 1) / 2) + 1)];
      cx = box.x + (mid[0] + nxt[0]) / 2; top = box.y + (mid[1] + nxt[1]) / 2 - (lines.length * lh) / 2; anchor = 'middle';
    } else {
      anchor = e.textAlign === 'center' ? 'middle' : e.textAlign === 'right' ? 'end' : 'start';
      cx = anchor === 'middle' ? e.x + e.width / 2 : anchor === 'end' ? e.x + e.width : e.x; top = e.y;
    }
    const t = add('text', { 'text-anchor': anchor, fill: stroke(e), 'font-size': size, 'font-family': FONT, class: box?.type === 'arrow' ? 'sk-arrow-label' : '' });
    lines.forEach((line, i) => add('tspan', { x: cx, y: top + i * lh + size * 0.9 }, t, line));
  }
  return svg;
}

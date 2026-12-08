// Writes public/jev/demos/<demo>/system.excalidraw for each customer demo.
// Each file is a normal Excalidraw scene (open it at excalidraw.com, File > Open)
// and the demo page draws the same file with /jev/demos/kit/sketch.js.
//   node scripts/customer-demos/excalidraw.mjs
import { writeFileSync } from 'node:fs';

const KIND = {
  data:    { bg: '#fff9db', stroke: '#1e1e1e', sw: 1.5 },
  jev:     { bg: '#b2f2bb', stroke: '#2f9e44', sw: 2.5 },
  code:    { bg: '#ffffff', stroke: '#1e1e1e', sw: 1.5, dash: 'dashed' },
  ext:     { bg: '#e9ecef', stroke: '#1e1e1e', sw: 1.5 },
  product: { bg: '#ffffff', stroke: '#1e1e1e', sw: 2.5 },
};

function scene(spec) {
  let seed = 1000 + spec.name.length * 97;
  const els = [];
  const byId = {};
  const base = (type, id, x, y, w, h, extra = {}) => ({
    id, type, x, y, width: w, height: h, angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent',
    fillStyle: 'solid', strokeWidth: 1.5, strokeStyle: 'solid', roughness: 1, opacity: 100, groupIds: [], frameId: null,
    roundness: null, seed: seed += 7919, version: 1, versionNonce: seed * 3 % 2147483647, isDeleted: false,
    boundElements: [], updated: 1, link: null, locked: false, ...extra,
  });
  const text = (id, x, y, w, h, t, size, extra = {}) => base('text', id, x, y, w, h, {
    text: t, originalText: t, fontSize: size, fontFamily: 1, textAlign: 'center', verticalAlign: 'middle',
    containerId: null, lineHeight: 1.25, autoResize: true, ...extra,
  });
  const width = (t, size) => Math.max(...t.split('\n').map(l => l.length)) * size * 0.55;

  for (const n of spec.nodes) {
    const k = KIND[n.kind];
    const type = n.shape || 'rectangle';
    const shape = base(type, n.id, n.x, n.y, n.w, n.h, { backgroundColor: k.bg, strokeColor: k.stroke, strokeWidth: k.sw, strokeStyle: k.dash || 'solid', roundness: type === 'rectangle' ? { type: 3 } : null });
    const t = n.sub ? `${n.label}\n${n.sub}` : n.label;
    const size = n.size || 18;
    const lines = t.split('\n').length;
    const tw = Math.min(width(t, size), n.w - 10), th = lines * size * 1.25;
    const label = text(`${n.id}_t`, n.x + (n.w - tw) / 2, n.y + (n.h - th) / 2, tw, th, t, size, { containerId: n.id });
    shape.boundElements.push({ type: 'text', id: label.id });
    els.push(shape, label);
    byId[n.id] = shape;
  }
  // Arrows: straight between facing edges, or through explicit points.
  const edgePoint = (n, toward) => {
    const cx = n.x + n.width / 2, cy = n.y + n.height / 2;
    const dx = toward[0] - cx, dy = toward[1] - cy;
    if (Math.abs(dx) * n.height > Math.abs(dy) * n.width) return [cx + Math.sign(dx) * (n.width / 2 + 6), cy];
    return [cx, cy + Math.sign(dy) * (n.height / 2 + 6)];
  };
  spec.arrows.forEach((a, i) => {
    const A = byId[a.from], B = byId[a.to];
    const center = n => [n.x + n.width / 2, n.y + n.height / 2];
    let pts;
    if (a.pts) pts = a.pts;
    else {
      const p1 = edgePoint(A, center(B)), p2 = edgePoint(B, center(A));
      // Keep a horizontal or vertical arrow straight when the boxes overlap on that axis.
      if (p1[1] !== center(A)[1] || p2[1] !== center(B)[1]) { /* vertical */
        const lo = Math.max(A.x, B.x), hi = Math.min(A.x + A.width, B.x + B.width);
        if (hi - lo > 20) { const x = (lo + hi) / 2; p1[0] = x; p2[0] = x; }
      } else {
        const lo = Math.max(A.y, B.y), hi = Math.min(A.y + A.height, B.y + B.height);
        if (hi - lo > 20) { const y = (lo + hi) / 2; p1[1] = y; p2[1] = y; }
      }
      pts = [p1, p2];
    }
    const [x0, y0] = pts[0];
    const rel = pts.map(([x, y]) => [x - x0, y - y0]);
    const xs = rel.map(p => p[0]), ys = rel.map(p => p[1]);
    const id = `a${i}`;
    const arrow = base('arrow', id, x0, y0, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), {
      points: rel, lastCommittedPoint: null, startArrowhead: null, endArrowhead: 'arrow', strokeColor: a.color || '#1e1e1e',
      strokeStyle: a.dash ? 'dashed' : 'solid', roundness: { type: 2 },
      startBinding: a.from ? { elementId: a.from, focus: 0, gap: 6 } : null, endBinding: a.to ? { elementId: a.to, focus: 0, gap: 6 } : null,
    });
    els.push(arrow);
    A.boundElements.push({ type: 'arrow', id }); B.boundElements.push({ type: 'arrow', id });
    if (a.label) {
      const size = 15, tw = width(a.label, size), th = a.label.split('\n').length * size * 1.25;
      const mid = rel[Math.floor((rel.length - 1) / 2)], nxt = rel[Math.min(rel.length - 1, Math.floor((rel.length - 1) / 2) + 1)];
      const lt = text(`${id}_t`, x0 + (mid[0] + nxt[0]) / 2 - tw / 2, y0 + (mid[1] + nxt[1]) / 2 - th / 2, tw, th, a.label, size, { containerId: id, strokeColor: '#868e96' });
      arrow.boundElements.push({ type: 'text', id: lt.id });
      els.push(lt);
    }
  });
  for (const [i, n] of (spec.notes || []).entries()) {
    const size = n.size || 16;
    els.push(text(`n${i}`, n.x, n.y, width(n.text, size), n.text.split('\n').length * size * 1.25, n.text, size, { textAlign: 'left', verticalAlign: 'top', strokeColor: n.color || '#868e96' }));
  }
  return { type: 'excalidraw', version: 2, source: 'https://ai.rhyslindmark.com/jev/demos/', elements: els, appState: { viewBackgroundColor: '#ffffff', gridSize: null }, files: {} };
}

const LEGEND = (x, y) => [
  { x, y, text: 'yellow = state Jev reads   green = Jev judges   dashed = code decides   grey = other services', size: 14 },
];

const SPECS = {
  caretta: {
    name: 'Caretta live call',
    nodes: [
      { id: 'mic', kind: 'ext', shape: 'ellipse', x: 0, y: 30, w: 150, h: 90, label: 'Buyer talks', sub: 'live call' },
      { id: 'stt', kind: 'ext', x: 210, y: 40, w: 180, h: 70, label: 'Speech to text', sub: 'a partial every word', size: 16 },
      { id: 'part', kind: 'data', x: 450, y: 15, w: 230, h: 120, label: 'Partial transcript', sub: '"how long does it take\nto roll out to" + 4 lines', size: 16 },
      { id: 'jev', kind: 'jev', x: 750, y: 15, w: 240, h: 120, label: 'Jev', sub: 'asking? · clear?\n~150 ms, one call', size: 17 },
      { id: 'big', kind: 'ext', x: 1060, y: 15, w: 200, h: 120, label: 'Bigger model', sub: 'DeepSeek Flash\nonly if 0.3 < p < 0.7', size: 16 },
      { id: 'detect', kind: 'code', shape: 'diamond', x: 690, y: 210, w: 280, h: 150, label: 'detect', sub: 'asking yes, N in a row\n-> get a card ready', size: 16 },
      { id: 'fetch', kind: 'code', shape: 'diamond', x: 350, y: 210, w: 280, h: 150, label: 'fetch', sub: 'detected + clear\n-> look up the answer', size: 16 },
      { id: 'card', kind: 'product', x: 40, y: 235, w: 240, h: 100, label: 'Answer card', sub: 'on the rep\'s screen\nbefore the question ends', size: 16 },
    ],
    arrows: [
      { from: 'mic', to: 'stt', label: 'audio' },
      { from: 'stt', to: 'part', label: 'newest only' },
      { from: 'part', to: 'jev', label: 'state' },
      { from: 'jev', to: 'big', label: 'not sure', dash: true, color: '#868e96' },
      { from: 'jev', to: 'detect', label: 'p' },
      { from: 'detect', to: 'fetch', label: 'detected' },
      { from: 'fetch', to: 'card' },
      { from: 'detect', to: 'part', label: 'no: re-arm', dash: true, color: '#868e96', pts: [[976, 285], [1020, 285], [1020, 170], [565, 170], [565, 141]] },
    ],
    notes: [{ x: 0, y: 400, text: 'One call in flight; the newest partial wins. A failed call is an error, never a no.', size: 17, color: '#1e1e1e' }, ...LEGEND(0, 440)],
  },
  exa: {
    name: 'Exa decisions proxy',
    nodes: [
      { id: 'caller', kind: 'data', x: 0, y: 30, w: 210, h: 100, label: 'Caller', sub: 'query + questions\n(Nouls or Choices)', size: 16 },
      { id: 'exa', kind: 'ext', x: 270, y: 30, w: 200, h: 100, label: 'Exa search', sub: 'results + highlights', size: 16 },
      { id: 'build', kind: 'code', shape: 'diamond', x: 520, y: 5, w: 270, h: 150, label: 'jev_request()', sub: 'top 5 with text\nhighlights, cut to 300', size: 16 },
      { id: 'jev', kind: 'jev', x: 850, y: 30, w: 230, h: 100, label: 'Jev', sub: 'every question,\nONE call', size: 17 },
      { id: 'attach', kind: 'code', shape: 'diamond', x: 820, y: 210, w: 290, h: 150, label: 'attach_decisions()', sub: 'verdict per answer\nerror is never "no"', size: 15 },
      { id: 'out', kind: 'product', x: 420, y: 235, w: 300, h: 100, label: 'Results + decisions', sub: 'the search always comes back;\nsources Jev read are listed', size: 16 },
    ],
    arrows: [
      { from: 'caller', to: 'exa', label: 'query' },
      { from: 'exa', to: 'build', label: 'results' },
      { from: 'build', to: 'jev', label: 'state' },
      { from: 'jev', to: 'attach', label: 'p' },
      { from: 'attach', to: 'out' },
      { from: 'out', to: 'caller', pts: [[414, 285], [105, 285], [105, 136]] },
    ],
    notes: [{ x: 0, y: 390, text: 'Exa ships this as Exa Decisions. The proxy is ~50 lines: one search, one Jev call, a verdict per question.', size: 17, color: '#1e1e1e' }, ...LEGEND(0, 430)],
  },
  elise: {
    name: 'EliseAI tour intelligence',
    nodes: [
      { id: 'tour', kind: 'ext', shape: 'ellipse', x: 0, y: 30, w: 170, h: 90, label: 'In-person tour', sub: 'room to room' },
      { id: 'stt', kind: 'ext', x: 230, y: 40, w: 170, h: 70, label: 'Speech to text' },
      { id: 'utt', kind: 'data', x: 460, y: 15, w: 250, h: 120, label: 'One utterance', sub: 'renter: "is there\nanywhere to park"\n+ room + 3 earlier lines', size: 16 },
      { id: 'jev', kind: 'jev', x: 780, y: 15, w: 250, h: 120, label: 'Jev', sub: '3 moment Nouls\n+ 1 per open preference', size: 17 },
      { id: 'mom', kind: 'code', shape: 'diamond', x: 600, y: 210, w: 280, h: 150, label: 'moments()', sub: 'hits >= 0.7\nsurvive <= gap misses', size: 16 },
      { id: 'pref', kind: 'code', shape: 'diamond', x: 940, y: 210, w: 260, h: 150, label: 'preferences', sub: 'capture once,\nstop asking', size: 16 },
      { id: 'report', kind: 'product', x: 560, y: 430, w: 360, h: 100, label: 'Tour report', sub: 'objections · positives · property issues\neach tied to its moment', size: 16 },
      { id: 'extract', kind: 'ext', x: 970, y: 430, w: 220, h: 100, label: 'Extract the value', sub: 'one call, only when\nsomething is captured', size: 16 },
    ],
    arrows: [
      { from: 'tour', to: 'stt', label: 'audio' },
      { from: 'stt', to: 'utt', label: 'text' },
      { from: 'utt', to: 'jev', label: 'state' },
      { from: 'jev', to: 'mom', label: 'p per label', pts: [[860, 141], [740, 204]] },
      { from: 'jev', to: 'pref', label: 'p per item', pts: [[960, 141], [1070, 204]] },
      { from: 'mom', to: 'report', label: 'moments' },
      { from: 'pref', to: 'extract', label: 'captured' },
      { from: 'pref', to: 'jev', label: 'open items only', dash: true, color: '#868e96', pts: [[1206, 285], [1240, 285], [1240, 75], [1036, 75]] },
    ],
    notes: [{ x: 0, y: 200, text: 'Jev judges each line.\nCode joins lines into moments,\nand stops asking about\nwhat it already knows.', size: 17, color: '#1e1e1e' }, ...LEGEND(0, 560)],
  },
  parallel: {
    name: 'Parallel claim check',
    nodes: [
      { id: 'claim', kind: 'data', x: 0, y: 30, w: 200, h: 90, label: 'Claim', sub: '"The bridge opened\nin 1937"', size: 16 },
      { id: 'search', kind: 'ext', x: 260, y: 30, w: 200, h: 90, label: 'Web search', sub: 'Parallel Search API', size: 16 },
      { id: 'sources', kind: 'data', x: 520, y: 15, w: 230, h: 120, label: 'Sources', sub: 'up to 8 pages\nsite + text each', size: 16 },
      { id: 'jev', kind: 'jev', x: 820, y: 15, w: 250, h: 120, label: 'Jev', sub: '2 Nouls per source:\nsupports? contradicts?', size: 17 },
      { id: 'vote', kind: 'code', shape: 'diamond', x: 800, y: 200, w: 290, h: 150, label: 'one vote per site', sub: 'keep each domain\'s\nstrongest source', size: 16 },
      { id: 'verdict', kind: 'code', shape: 'diamond', x: 430, y: 200, w: 300, h: 150, label: 'verdict', sub: 'pro and con: contested\n2+ pro: verified\n1 pro: weak · con: refuted', size: 15 },
      { id: 'answer', kind: 'product', x: 60, y: 225, w: 280, h: 100, label: 'Answer + citations', sub: 'only the sources\nthe verdict rests on', size: 16 },
    ],
    arrows: [
      { from: 'claim', to: 'search', label: 'query' },
      { from: 'search', to: 'sources', label: 'results' },
      { from: 'sources', to: 'jev', label: 'state' },
      { from: 'jev', to: 'vote', label: 'p per source' },
      { from: 'vote', to: 'verdict', label: 'pro / con' },
      { from: 'verdict', to: 'answer' },
    ],
    notes: [{ x: 0, y: 380, text: 'Ten pages from one site are one vote, not ten. That rule is code, not a question for Jev.', size: 17, color: '#1e1e1e' }, ...LEGEND(0, 420)],
  },
  treg: {
    name: 'Treg People API',
    nodes: [
      { id: 'query', kind: 'data', x: 0, y: 30, w: 210, h: 100, label: 'Query', sub: 'name + email/phone\n+ "what I need"', size: 16 },
      { id: 'jev1', kind: 'jev', x: 280, y: 30, w: 230, h: 100, label: 'Jev', sub: 'which sources likely\nhave it? (1 Noul each)', size: 16 },
      { id: 'plan', kind: 'code', shape: 'diamond', x: 570, y: 5, w: 270, h: 150, label: 'plan_lookups()', sub: 'skip "no", yes first,\nfit the budget', size: 16 },
      { id: 'tools', kind: 'ext', x: 900, y: 30, w: 230, h: 100, label: 'Paid data tools', sub: 'Work Email 4¢ · Career 6¢\nMobile 12¢ · ...', size: 15 },
      { id: 'cands', kind: 'data', x: 900, y: 220, w: 230, h: 100, label: 'Candidates', sub: 'one record per tool\nname · email · phone', size: 16 },
      { id: 'hard', kind: 'code', shape: 'diamond', x: 590, y: 195, w: 250, h: 150, label: 'hard match?', sub: 'same email or phone\n= certain (1.0)', size: 16 },
      { id: 'jev2', kind: 'jev', x: 300, y: 220, w: 220, h: 100, label: 'Jev', sub: 'same person?\n(1 Noul per candidate)', size: 16 },
      { id: 'rank', kind: 'code', shape: 'diamond', x: 260, y: 390, w: 300, h: 150, label: 'match_person()', sub: 'group by identity\nmatch · ambiguous · none', size: 16 },
      { id: 'profile', kind: 'product', x: 640, y: 415, w: 230, h: 100, label: 'One profile', sub: '$0.07, or "ambiguous"\ninstead of a guess', size: 16 },
    ],
    arrows: [
      { from: 'query', to: 'jev1', label: 'state' },
      { from: 'jev1', to: 'plan', label: 'p per source' },
      { from: 'plan', to: 'tools', label: 'call these' },
      { from: 'tools', to: 'cands', label: 'records' },
      { from: 'cands', to: 'hard' },
      { from: 'hard', to: 'jev2', label: 'the rest' },
      { from: 'jev2', to: 'rank', label: 'p per candidate' },
      { from: 'hard', to: 'rank', label: '1.0', pts: [[715, 351], [715, 380], [520, 430]] },
      { from: 'rank', to: 'profile' },
    ],
    notes: [{ x: 0, y: 200, text: 'Every lookup costs money,\nso Jev picks the sources\nbefore any are called.\nCode trusts exact matches\nand asks Jev about the rest.', size: 16, color: '#1e1e1e' }, ...LEGEND(0, 570)],
  },
  pydantic: {
    name: 'Pydantic AI agent and browser',
    nodes: [
      { id: 'msg', kind: 'data', x: 0, y: 30, w: 210, h: 100, label: 'User message', sub: '"move my 3pm\nto Thursday"', size: 16 },
      { id: 'jev1', kind: 'jev', x: 270, y: 30, w: 220, h: 100, label: 'Jev', sub: 'which toolsets?\n(1 Noul each, ~0.3 s)', size: 16 },
      { id: 'pick', kind: 'code', shape: 'diamond', x: 545, y: 5, w: 260, h: 150, label: 'pick_toolsets()', sub: 'yes, then not sure,\ncap at N', size: 16 },
      { id: 'haiku', kind: 'ext', x: 870, y: 30, w: 240, h: 100, label: 'Haiku plans', sub: 'with only those tools\n"1. open the cart ..."', size: 16 },
      { id: 'page', kind: 'data', x: 870, y: 230, w: 240, h: 100, label: 'Page now', sub: 'visible elements\nid · role · text', size: 16 },
      { id: 'jev2', kind: 'jev', x: 560, y: 230, w: 240, h: 100, label: 'Jev', sub: 'target visible?\nwhich element? (1 each)', size: 16 },
      { id: 'act', kind: 'code', shape: 'diamond', x: 250, y: 205, w: 260, h: 150, label: 'next action', sub: 'click · scroll ·\nask the planner', size: 16 },
      { id: 'browser', kind: 'product', x: 270, y: 430, w: 220, h: 90, label: 'Browser', sub: 'click or scroll', size: 16 },
    ],
    arrows: [
      { from: 'msg', to: 'jev1', label: 'state' },
      { from: 'jev1', to: 'pick', label: 'p per toolset' },
      { from: 'pick', to: 'haiku', label: 'load these' },
      { from: 'haiku', to: 'page', label: 'one step' },
      { from: 'page', to: 'jev2', label: 'state' },
      { from: 'jev2', to: 'act', label: 'p' },
      { from: 'act', to: 'browser', label: 'click / scroll' },
      { from: 'browser', to: 'page', label: 'new page', dash: true, color: '#868e96', pts: [[496, 475], [990, 475], [990, 336]] },
      { from: 'act', to: 'haiku', label: 'not sure: re-plan', dash: true, color: '#868e96', pts: [[244, 280], [200, 280], [200, 175], [990, 175], [990, 136]] },
    ],
    notes: [{ x: 0, y: 380, text: 'Haiku thinks in steps.\nJev makes each small call.\nCode only clicks when\nJev is sure and the best\nelement clearly wins.', size: 16, color: '#1e1e1e' }, ...LEGEND(0, 560)],
  },
  devrel: {
    name: 'DevRel help for any customer',
    nodes: [
      { id: 'sample', kind: 'data', x: 0, y: 20, w: 230, h: 110, label: 'Customer\'s sample', sub: 'their messages +\nthe right answers', size: 16 },
      { id: 'jev1', kind: 'jev', x: 300, y: 20, w: 220, h: 110, label: 'Jev', sub: 'their question,\none call per message', size: 16 },
      { id: 'table', kind: 'code', shape: 'diamond', x: 580, y: 0, w: 280, h: 150, label: 'calibration table', sub: 'bin p, compare to\nlabels, ECE', size: 16 },
      { id: 'reply1', kind: 'product', x: 920, y: 25, w: 250, h: 100, label: '"Yes, trust 0.7+"', sub: 'or: move your cutoff', size: 16 },
      { id: 'req', kind: 'data', x: 0, y: 230, w: 230, h: 110, label: 'Customer\'s request', sub: 'state + questions\n(the JSON they\'ll ship)', size: 16 },
      { id: 'lint', kind: 'code', shape: 'diamond', x: 280, y: 210, w: 260, h: 150, label: 'lint_request()', sub: 'empty fields · "Should"\n"or" · option_1', size: 15 },
      { id: 'jev2', kind: 'jev', x: 610, y: 230, w: 220, h: 110, label: 'Jev', sub: 'try it live:\nreal answers', size: 16 },
      { id: 'reply2', kind: 'product', x: 920, y: 235, w: 250, h: 100, label: 'Review comments', sub: 'fix before they ship', size: 16 },
    ],
    arrows: [
      { from: 'sample', to: 'jev1', label: 'state' },
      { from: 'jev1', to: 'table', label: 'p' },
      { from: 'table', to: 'reply1' },
      { from: 'req', to: 'lint' },
      { from: 'lint', to: 'jev2', label: 'send it' },
      { from: 'jev2', to: 'reply2', label: 'answers' },
    ],
    notes: [{ x: 0, y: 400, text: 'The two questions every customer asks DevRel:\n"Can I trust Jev\'s numbers on my data?" and "Is my request right?"', size: 17, color: '#1e1e1e' }, ...LEGEND(0, 470)],
  },
  draft: {
    name: 'Jev Draft',
    nodes: [
      { id: 'screen', kind: 'data', x: 0, y: 30, w: 210, h: 100, label: 'Draft screen', sub: 'Arena screenshot\nor a stream frame', size: 16 },
      { id: 'set', kind: 'ext', x: 0, y: 220, w: 210, h: 100, label: '17lands + Scryfall', sub: '336 cards: win rates\nand rules text', size: 15 },
      { id: 'jev1', kind: 'jev', x: 290, y: 30, w: 240, h: 100, label: 'Jev: read', sub: 'in the pack? picked?\n× every card (~670 Nouls)', size: 15 },
      { id: 'gate', kind: 'code', shape: 'diamond', x: 590, y: 5, w: 260, h: 150, label: 'a draft pick?', sub: 'is_draft > 0.3\nand ≥ 3 pack cards', size: 16 },
      { id: 'jev2', kind: 'jev', x: 910, y: 30, w: 240, h: 100, label: 'Jev: judge + boxes', sub: 'removal? synergy?\nwhere? selected?', size: 15 },
      { id: 'pick', kind: 'code', shape: 'diamond', x: 590, y: 215, w: 280, h: 160, label: 'pick()', sub: 'power + off color\n+ removal + synergy', size: 16 },
      { id: 'out', kind: 'product', x: 920, y: 245, w: 230, h: 100, label: 'The pick', sub: 'outlined on the screen\nscored vs the drafter', size: 16 },
    ],
    arrows: [
      { from: 'screen', to: 'jev1', label: 'image' },
      { from: 'set', to: 'jev1', label: 'card names', pts: [[211, 250], [250, 200], [330, 131]] },
      { from: 'jev1', to: 'gate', label: 'p per card' },
      { from: 'gate', to: 'jev2', label: 'yes' },
      { from: 'jev2', to: 'pick', label: 'p, boxes' },
      { from: 'set', to: 'pick', label: 'GIH WR' },
      { from: 'pick', to: 'out' },
    ],
    notes: [{ x: 0, y: 400, text: 'Jev picks the cards out of the set, never writes their names.\nCode holds the strategy: 17lands win rates, colors, what the deck needs.', size: 17, color: '#1e1e1e' }, ...LEGEND(0, 470)],
  },
  bio: {
    name: 'Bio funnel',
    nodes: [
      { id: 'cands', kind: 'data', x: 0, y: 30, w: 215, h: 100, label: 'Candidates', sub: 'variants · protein pairs ·\ncompounds', size: 15 },
      { id: 'fm', kind: 'ext', x: 0, y: 225, w: 215, h: 110, label: 'Evo 2 · ESM · UniProt', sub: 'likelihoods, embeddings,\nrecords — scores, not odds', size: 14 },
      { id: 'resolve', kind: 'code', shape: 'diamond', x: 255, y: 205, w: 270, h: 150, label: 'resolve + annotate', sub: 'HGVS · rsID · accession\na lookup, not a judgment', size: 15 },
      { id: 'jev', kind: 'jev', x: 290, y: 30, w: 240, h: 100, label: 'Jev', sub: 'one typed question\ncalibrated p (~0.3 s)', size: 15 },
      { id: 'route', kind: 'code', shape: 'diamond', x: 585, y: 5, w: 270, h: 150, label: 'route(p)', sub: 'bands at 0.3 and 0.7\nset by what a miss costs', size: 15 },
      { id: 'drop', kind: 'product', x: 915, y: 0, w: 235, h: 85, label: 'Drop', sub: 'p ≤ 0.3 · $0', size: 16 },
      { id: 'assay', kind: 'ext', x: 915, y: 120, w: 235, h: 95, label: 'Assay or curator', sub: 'the middle band · $120', size: 15 },
      { id: 'keep', kind: 'product', x: 915, y: 250, w: 235, h: 85, label: 'Shortlist', sub: 'p ≥ 0.7 · $0', size: 16 },
    ],
    arrows: [
      { from: 'cands', to: 'jev', label: 'state' },
      { from: 'fm', to: 'resolve', label: 'raw output' },
      { from: 'resolve', to: 'jev', label: 'evidence in `state`' },
      { from: 'jev', to: 'route', label: 'p' },
      { from: 'route', to: 'drop', label: 'no' },
      { from: 'route', to: 'assay', label: 'not sure' },
      { from: 'route', to: 'keep', label: 'yes' },
    ],
    notes: [{ x: 0, y: 400, text: 'The bio model supplies the evidence. Jev turns it into a typed, calibrated answer.\nOnly the middle band costs money, and escalate-when-p×value>cost needs a probability:\na likelihood ratio of −2.3 cannot go in that expression at all.', size: 17, color: '#1e1e1e' }, ...LEGEND(0, 500)],
  },
};

for (const [dir, spec] of Object.entries(SPECS)) {
  const path = new URL(`../../public/jev/demos/${dir}/system.excalidraw`, import.meta.url);
  writeFileSync(path, JSON.stringify(scene(spec), null, 1) + '\n');
  console.log(`wrote ${path.pathname}`);
}

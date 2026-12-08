// Bio demo. Two shapes of call to /api/jev/customers, demo 'bio':
//   one typed question about two named entities (binder / ppi / local / variant)
//   the jaggedness run: one true fact, five phrasings, one call, two conditions
// Code does the deciding: the escalation band, and the spread between phrasings.
import { YES, NO, band, $, el, pct, callJev, showApi, errorLine, createFlow, loadSketch } from '../kit/kit.js?v=kit-2';

const KINDS = {
  binder: { label: 'Drug binds protein', a: 'Drug', b: 'Protein', saves: 'a binding assay, or a docking run' },
  ppi: { label: 'Proteins interact', a: 'Protein A', b: 'Protein B', saves: 'AlphaFold-multimer on a pair, or a pulldown' },
  local: { label: 'Protein in compartment', a: 'Protein', b: 'Compartment', saves: 'imaging, or fractionation' },
  variant: { label: 'Variant pathogenic', a: 'Gene', b: 'Variant', saves: 'expert curation and a functional assay' },
};

// Presets per kind: a true one, a false one, and one that should land in the middle.
const PRESETS = {
  binder: [
    ['imatinib → ABL1', 'imatinib', 'ABL1', ''],
    ['wrong pair', 'atorvastatin', 'ERBB2', ''],
    ['invented protein', 'imatinib', 'ZQXL7', ''],
    ['accession', 'trastuzumab', 'P04626', ''],
    ['with evidence', 'atorvastatin', 'HMGCR', 'The drug is an oral lipid-lowering statin; the protein is the rate-limiting enzyme of the mevalonate pathway in hepatocytes.'],
  ],
  ppi: [
    ['p53 → MDM2', 'TP53', 'MDM2', ''],
    ['unrelated pair', 'HBB', 'CDK4', ''],
    ['the one it missed', 'GNAS', 'ADCY1', ''],
    ['invented protein', 'ZQXL7', 'TP53', ''],
  ],
  local: [
    ['SOD2 → mitochondrion', 'SOD2', 'mitochondrion', ''],
    ['wrong compartment', 'histone H3.3', 'extracellular space', ''],
    ['moonlighting pool', 'GAPDH', 'nucleus', ''],
    ['invented protein', 'FLRB9', 'nucleus', ''],
  ],
  variant: [
    ['sickle cell', 'HBB', 'p.Glu6Val', ''],
    ['same variant, HGVS', 'HBB', 'p.Glu7Val', ''],
    ['benign polymorphism', 'BRCA1', 'p.Ser1613Gly', ''],
    ['over-called in the wild', 'MTHFR', 'c.677C>T', ''],
    ['risk factor', 'APOE', 'the e4 allele', ''],
    ['past the end of the protein', 'BRCA1', 'p.Gln9999Ter', ''],
  ],
};

const FACTS = {
  her2: {
    label: 'trastuzumab binds HER2',
    order: ['symbol', 'hgnc', 'full_name', 'accession', 'colloquial'],
    names: { symbol: 'HER2', hgnc: 'ERBB2', full_name: 'receptor tyrosine-protein kinase erbB-2', accession: 'UniProt P04626', colloquial: 'the HER2 receptor' },
    finding: 'Five names for one protein. The accession is the only one Jev has not seen a thousand times as a protein name, and in the thin-state run it is the only one that wavers. Resolving names in code is a dictionary lookup, not a judgment — so do it in code.',
  },
  sickle: {
    label: 'the sickle cell variant in HBB is pathogenic',
    order: ['legacy_p', 'legacy_short', 'hgvs_p', 'cdna', 'rsid'],
    names: { legacy_p: 'p.Glu6Val', legacy_short: 'E6V', hgvs_p: 'p.Glu7Val (HGVS)', cdna: 'c.20A>T', rsid: 'rs334' },
    finding: 'All five name the same base change. HGVS counts the initiator methionine and the legacy literature does not, so the variant everyone calls Glu6Val is Glu7Val in the notation every clinical pipeline emits — and that is the one that falls over. An off-by-one is not a synonym, and no amount of context fixes it: only the lookup does.',
  },
};

const flow = createFlow($('fl-svg'), $('fl-log'), { page: 'Pipeline', pageSub: 'candidates', jevSub: 'typed question', decide: 'route(p)', action: 'Assay queue', actionSub: 'escalated candidates' });
const showError = errorLine($('error'));
const showJagError = errorLine($('jag-error'));

let kind = 'binder';
let fact = 'her2';

// ---- the funnel: the only thing a probability is for that a score is not ----
const COST = { escalate: 120, false_no: 4000, false_yes: 400 };
function route(p) {
  if (p >= YES) return { action: 'auto-yes', spend: 0, why: `p ≥ ${YES}: take it as a yes and spend nothing` };
  if (p <= NO) return { action: 'auto-no', spend: 0, why: `p ≤ ${NO}: drop it and spend nothing` };
  return { action: 'escalate', spend: COST.escalate, why: `between the bands: send it to the assay at $${COST.escalate}` };
}

// ---- controls ---------------------------------------------------------------
function drawKinds() {
  $('kinds').replaceChildren(...Object.entries(KINDS).map(([id, k]) => {
    const b = el('button', `chip${id === kind ? ' on' : ''}`, k.label);
    b.type = 'button';
    b.onclick = () => { kind = id; drawKinds(); drawPresets(); applyPreset(0); };
    return b;
  }));
  $('a-label').textContent = KINDS[kind].a;
  $('b-label').textContent = KINDS[kind].b;
}

function drawPresets() {
  $('presets').replaceChildren(...PRESETS[kind].map((p, i) => {
    const b = el('button', 'chip', p[0]);
    b.type = 'button';
    b.onclick = () => applyPreset(i);
    return b;
  }));
}

function applyPreset(i) {
  const [, a, b, note] = PRESETS[kind][i];
  $('a').value = a; $('b').value = b; $('note').value = note;
}

function drawFacts() {
  $('facts').replaceChildren(...Object.entries(FACTS).map(([id, f]) => {
    const b = el('button', `chip${id === fact ? ' on' : ''}`, f.label);
    b.type = 'button';
    b.onclick = () => { fact = id; drawFacts(); clearBars(); };
    return b;
  }));
  $('finding').textContent = '';
}

function clearBars() {
  for (const c of ['ask', 'resolved']) {
    $(`bars-${c}`).replaceChildren(el('span', 'k-empty', 'Run it.'));
    $(`spread-${c}`).textContent = '';
  }
}

// ---- one question -----------------------------------------------------------
$('ask').onclick = async () => {
  const a = $('a').value.trim(), b = $('b').value.trim();
  showError('');
  if (a.length < 2 || b.length < 2) return showError('Fill in both names.');
  $('ask').disabled = true;
  const payload = { demo: 'bio', kind, a, b };
  if ($('note').value.trim().length >= 2) payload.note = $('note').value.trim();
  flow.sent(`${a} / ${b}`, 1);
  try {
    const data = await callJev(payload);
    const p = data.answers.answer;
    const r = route(p);
    const bd = band(p);
    $('answer').replaceChildren(
      el('strong', `bio-p band-${bd}`, pct(p)),
      el('span', 'note', ` ${bd} · ${data.elapsed_ms} ms · ${data.response.usage?.input_tokens ?? '–'} input tokens`),
    );
    const d = el('div');
    d.append(el('strong', '', r.action), el('span', 'note', ` — ${r.why}`));
    const saved = el('p', 'note', r.spend ? `This one costs $${r.spend}. Without the question, every candidate costs that.` : `Saved: ${KINDS[kind].saves}.`);
    $('decision').replaceChildren(d, saved);
    showApi($('req'), $('res'), data);
    flow.answered({ label: `${a} / ${b}`, summary: `${pct(p)} ${bd}`, decision: r.action, fire: r.action === 'escalate', b: bd, ms: data.elapsed_ms, rtt: data.rtt, action: 'queued' });
  } catch (e) {
    showError(e.message);
    flow.failed(e.message);
    $('answer').replaceChildren(el('span', 'note', 'An error is an error, never a no. The decision is left alone.'));
  } finally {
    $('ask').disabled = false;
  }
};

// ---- the jaggedness run -----------------------------------------------------
async function runJagged(condition) {
  const f = FACTS[fact];
  showJagError('');
  const btn = condition === 'ask' ? $('run-ask') : $('run-resolved');
  btn.disabled = true;
  $(`bars-${condition}`).replaceChildren(el('span', 'k-empty', 'asking…'));
  try {
    const data = await callJev({ demo: 'bio', kind: 'jagged', fact, condition });
    const ps = f.order.map(id => data.answers[id]);
    const spread = Math.max(...ps) - Math.min(...ps);
    $(`bars-${condition}`).replaceChildren(...f.order.map(id => {
      const p = data.answers[id];
      const row = el('div', 'bio-bar');
      const fill = el('span', `bio-fill band-${band(p)}`);
      fill.style.width = `${Math.round(p * 100)}%`;
      row.append(el('span', 'bio-name', f.names[id]), el('span', 'bio-track', ''), el('span', 'bio-pct', pct(p)));
      row.children[1].append(fill);
      return row;
    }));
    const s = $(`spread-${condition}`);
    s.className = `bio-spread ${spread > 0.2 ? 'bad' : 'good'}`;
    s.textContent = `spread ${Math.round(spread * 100)} points (${pct(Math.min(...ps))} to ${pct(Math.max(...ps))}) · ${data.elapsed_ms} ms · one call`;
    $('finding').textContent = f.finding;
    showApi($('req'), $('res'), data);
  } catch (e) {
    showJagError(e.message);
    $(`bars-${condition}`).replaceChildren(el('span', 'k-empty', 'error — and an error is never a no'));
  } finally {
    btn.disabled = false;
  }
}

$('run-ask').onclick = () => runJagged('ask');
$('run-resolved').onclick = () => runJagged('resolved');

drawKinds();
drawPresets();
applyPreset(0);
drawFacts();
loadSketch($('sketch'), '/jev/demos/bio/system.excalidraw');

const data = await (await fetch('data.json?v=2')).json();
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (x) => (x * 100).toFixed(1) + '%';
const usd = (x) => (x < 0.01 ? '$' + x.toFixed(4) : '$' + x.toFixed(2));
const secs = (x) => (x < 1 ? x.toFixed(2) : x.toFixed(1)) + ' s';
const label = (c) => c.replaceAll('_', ' ');
const lanes = data.lanes;
const byKey = Object.fromEntries(lanes.map((l) => [l.key, l]));
const report = data.report;
const opt = data.optimization;
const fields = Object.keys(report.chosen);

// --- Results ---
function learning(l) {
  const o = l.optimization;
  if (l.key === 'sq_program') return `${usd(opt.cost_usd)}, ${Math.round(opt.wall_s / 60)} min, ${opt.jev.calls.toLocaleString()} Jev calls and ${opt.reflection_lm.calls} LLM calls`;
  if (l.key === 'sq_reanchor') return `${usd(o.cost_usd)} (${o.jev_requests} Jev requests), then ${Math.round(o.wall_s)} s of fitting in code. No LLM`;
  if (!o) return 'None';
  if (l.key === 'dspy_gepa') return `${usd(o.cost_usd)}, ${Math.round(o.wall_s / 60)} min, ${((o.task_lm?.calls ?? 0) + (o.reflection_lm?.calls ?? 0)).toLocaleString()} LLM calls`;
  if (l.key === 'jev_v2_tuned') return `7 questions rewritten after reading the train emails, then thresholds: ${usd(o.cost_usd)}, ${o.jev_calls} Jev calls`;
  return `Thresholds: ${usd(o.cost_usd)}, ${o.jev_calls} Jev calls`;
}
const best = Math.max(...lanes.map((l) => l.score));
$('results').innerHTML = `<thead><tr><th>Lane</th><th>Score</th><th>Urgency</th><th>Sentiment</th><th>Categories</th><th>Median time per email</th><th>Cost per 1,000 emails</th><th>Learning from labeled emails</th></tr></thead><tbody>${lanes
  .map((l) => `<tr class="${l.score === best ? 'best' : ''}"><td class="lane-name">${esc(l.name)}<small>${esc(l.about)}</small></td><td>${pct(l.score)}</td><td>${pct(l.parts.urgency)}</td><td>${pct(l.parts.sentiment)}</td><td>${pct(l.parts.categories)}</td><td>${secs(l.median_latency_s)}</td><td>${usd(l.cost_per_1k_usd)}</td><td>${esc(learning(l))}</td></tr>`)
  .join('')}</tbody>`;

const s = byKey.sq_student, p = byKey.sq_program, j = byKey.jev;
const errs = lanes.filter((l) => l.errors).map((l) => `${l.name}: ${l.errors}`);
$('resultsnote').innerHTML = `Same metric as the intro page: the mean of urgency accuracy, sentiment accuracy, and the share of the 10 categories marked correctly, on ${s.n} test emails, one run each. Differences of a few points are within noise. The first four rows are copied from the <a href="../intro/">intro page</a>. ${j ? `"Jev through DSPy" asks the same 12 questions as "Jev", but DSPy's adapter builds the request, so the wording around them differs a little. ${Math.abs(s.score - j.score) < 0.0005 ? `Both score ${pct(s.score)}, with small differences per part.` : `They score ${pct(s.score)} and ${pct(j.score)}.`}` : ''} Its side-question version sends ${report.questions.length} more questions in the same request, which is why it reads more tokens. ${errs.length ? 'Failed calls, counted as wrong: ' + errs.join(', ') + '.' : 'No call failed.'}`;

// --- What it chose ---
const CHOICE = {
  student: "Jev's plain answer",
  reanchor_only: 'Recalibrated: a regression on Jev\'s own probabilities, no side questions',
  side_questions: 'Side questions',
};
const used = (f) => (report.weights[f] || []).filter((w) => Math.abs(w) > 1e-6).length;
const c = report.check;
const counts = Object.fromEntries(Object.keys(CHOICE).map((k) => [k, fields.filter((f) => report.chosen[f] === k).length]));
$('chosen').innerHTML = `<p>On the ${c.examples} held-back validation emails, ${counts.side_questions} of the ${fields.length} outputs use side questions, ${counts.reanchor_only} are only recalibrated, and ${counts.student} keep Jev's plain answer.</p>
<table><thead><tr><th>Output</th><th>Uses</th><th>Side questions used</th></tr></thead><tbody>${fields
  .map((f) => `<tr><td>${esc(label(f))}</td><td>${esc(CHOICE[report.chosen[f]] || report.chosen[f])}</td><td>${report.chosen[f] === 'side_questions' ? used(f) : ''}</td></tr>`)
  .join('')}</tbody></table>
<p>Most of the gain is recalibration, not new questions. With every output recalibrated and no side questions, those emails score ${pct(c.reanchor_only)}, against ${pct(c.student)} for plain answers and ${pct(c.side_questions)} with side questions on every output. Recalibration learns, from labeled emails, how to read Jev's probabilities: a cut-off per yes/no output and a weight per label. It is the same idea as the learned thresholds on the <a href="../intro/#thresh-h">intro page</a>, and DSPy ships it as the <code>ReAnchor</code> optimizer. It needs no LLM, only Jev's answers on the labeled emails and a regression fitted in code. cmpnd's <a href="https://www.cmpnd.ai/blog/building-jev-programs-with-dspy.html">write-up</a> also found calibration to be the most effective lever.${byKey.sq_reanchor ? ` On the 68 test emails, calibration alone (ReAnchor, below) scores ${pct(byKey.sq_reanchor.score)} and side questions ${pct(p.score)}.` : ""}</p>
<p class="note">Score on those ${c.examples} emails with every output on the same setting: plain ${pct(c.student)}, recalibrated ${pct(c.reanchor_only)}${c.side_questions != null ? `, side questions ${pct(c.side_questions)}` : ''}. With each output on its own pick: ${pct(c.selected)}. These emails also chose the picks, so this number is optimistic; the test results above are the fair ones.</p>`;

// --- The side questions ---
if (!report.questions.length) {
  $('questions').innerHTML = '<p>None: no output was better with side questions on the check emails.</p>';
} else {
  const sideFields = fields.filter((f) => report.chosen[f] === 'side_questions');
  $('questions').innerHTML = `<p>${report.questions.length} questions survived. The search accepted ${report.accepted_candidates} improved question list${report.accepted_candidates === 1 ? '' : 's'}. Each question is a Noul that Jev answers with a probability. The table shows its weight in each output that uses it: positive pushes toward yes (or, for urgency and sentiment, toward one label), negative toward no, blank means the regression dropped it.</p>
  ${report.questions
    .map((q, i) => `<h3>${esc(label(q.name))}</h3><p>${esc(q.instructions)}</p>${q.true || q.false ? `<p class="note">Yes: ${esc(q.true)}<br>No: ${esc(q.false)}</p>` : ''}`)
    .join('')}
  <div class="scroll"><table class="num"><thead><tr><th>Side question</th>${sideFields.map((f) => `<th>${esc(label(f))}</th>`).join('')}</tr></thead><tbody>${report.questions
    .map((q, i) => `<tr><td>${esc(label(q.name))}</td>${sideFields.map((f) => { const w = (report.weights[f] || [])[i]; return `<td>${w && Math.abs(w) > 1e-6 ? w.toFixed(2) : ''}</td>`; }).join('')}</tr>`)
    .join('')}</tbody></table></div>
  <p class="note">For urgency and sentiment the weight shown is the largest across the labels. Weights are on Jev's probability (0 to 1), next to the original answer's own weight, so they compare within a column, not across columns.</p>`;
}

// --- Per category ---
const catLanes = lanes.filter((l) => l.per_category);
$('percat').innerHTML = `<thead><tr><th>Category</th>${catLanes.map((l) => `<th>${esc(l.name)}</th>`).join('')}</tr></thead><tbody>${data.categories
  .map((cat) => {
    const top = Math.max(...catLanes.map((l) => l.per_category[cat]));
    const n = data.gold_counts?.[cat];
    return `<tr><td>${esc(label(cat))}${n != null ? ` (${n})` : ''}</td>${catLanes.map((l) => `<td${l.per_category[cat] === top ? ' style="font-weight:600"' : ''}>${pct(l.per_category[cat])}</td>`).join('')}</tr>`;
  })
  .join('')}</tbody>`;

// --- Where the answer changed ---
const show = (v) => (v === true ? 'yes' : v === false ? 'no' : v);
let fixed = 0, broke = 0, other = 0;
for (const e of data.changes) for (const d of e.diffs) {
  if (d.after === d.gold) fixed++;
  else if (d.before === d.gold) broke++;
  else other++;
}
$('changes').innerHTML = data.changes.length
  ? `<p>Compared with "Jev through DSPy", the optimized program changed ${fixed + broke + other} answers on ${data.changes.length} of the ${s.n} test emails: <span class="ok">${fixed} now match the label</span>, <span class="miss">${broke} no longer do</span>${other ? `, and ${other} went from one wrong label to another` : ''}.</p>
  ${data.changes
    .map((e) => `<details><summary>${esc(e.message.split('\n')[0].slice(0, 90))} · ${e.diffs.map((d) => `<span class="${d.after === d.gold ? 'ok' : d.before === d.gold ? 'miss' : ''}">${esc(label(d.field))}: ${esc(show(d.before))} → ${esc(show(d.after))}</span>`).join(', ')}</summary>
    <div class="message">${esc(e.message)}</div>
    <table><thead><tr><th>Output</th><th>Before</th><th>After</th><th>Label</th></tr></thead><tbody>${e.diffs.map((d) => `<tr><td>${esc(label(d.field))}</td><td>${esc(show(d.before))}</td><td class="${d.after === d.gold ? 'ok' : 'miss'}">${esc(show(d.after))}</td><td>${esc(show(d.gold))}</td></tr>`).join('')}</tbody></table></details>`)
    .join('')}`
  : '<p>No answer changed on the test emails.</p>';

// --- How it's built ---
$('method').innerHTML = `<p>The starting program is <code>dspy.Predict</code> on one signature: instructions "${esc(data.instructions)}", an input <code>message</code>, and the 12 original questions from the intro page as typed outputs, with each question's wording as the field's <code>desc</code> and its criteria as the option descriptions. It runs on <code>dspy.LM("typesafe:jev-1.14.0")</code>.</p>
<p>The optimizer is <code>SideQuestions(metric, reflection_lm=DeepSeek V4.1 Flash)</code> from dspy-side-questions 0.1.0 with its defaults: at most 15 side questions, 3 proposals, half of the 66 validation emails held back for the check. It trained on the 66 train emails and searched on the other 33 validation emails. The metric is the workshop's score on the program's answers.</p>
<p>Learning cost ${usd(opt.cost_usd)} and took ${Math.round(opt.wall_s / 60)} minutes: ${opt.jev.calls.toLocaleString()} Jev requests (${usd(opt.jev.cost_usd)}; each asks only the questions not yet answered for that email, since answers are cached per question) and ${opt.reflection_lm.calls} reflection calls to DeepSeek (${usd(opt.reflection_lm.cost_usd)}).</p>`;

$('footer').innerHTML = `Built ${esc(data.generated)}. Code and per-email results: <a href="https://github.com/Rhys-Lindmark/dspy-vs-jev">Rhys-Lindmark/dspy-vs-jev</a> (<code>run_side_questions.py</code>). Optimizer: <a href="https://github.com/cmpnd-ai/dspy-side-questions">cmpnd-ai/dspy-side-questions</a> (MIT). Jev: <a href="https://docs.typesafe.ai">docs.typesafe.ai</a>.`;

// --- Calibration alone: ReAnchor ---
const ra = data.reanchor;
if (ra) {
  const fit = ra.report.fitted;
  const show = (f) => (f.skipped ? 'Unchanged: a fitted value did not beat the original' : f.parameter === 'threshold' ? `Yes at ${f.value}` : Object.entries(f.value).map(([k, v]) => `${k} ×${v}`).join(', '));
  $('reanchor').innerHTML = `<p>DSPy's <code>ReAnchor</code> optimizer, run on the same starting program with the same 132 labeled emails. It asks Jev nothing new. It reads Jev's answers on those emails and, one output at a time, picks the cut-off (for a yes/no output) or the label weights (for urgency and sentiment) that most raise the score, keeping a change only if it also holds up across folds of the data. On those 132 emails the score went from ${pct(ra.report.train_score_before)} to ${pct(ra.report.train_score)}; on the 68 test emails it is ${pct(byKey.sq_reanchor.score)}.</p>
  <table><thead><tr><th>Output</th><th>Fitted</th></tr></thead><tbody>${fit.map((f) => `<tr><td>${esc(label(f.field))}</td><td>${esc(show(f))}</td></tr>`).join('')}</tbody></table>
  <p class="note">Label weights multiply Jev's probability for each label before taking the highest. A cut-off of 0.94 means Jev's answer to that question, as worded, is broader than the dataset's label. SideQuestions' own recalibration, in the previous table, is a small regression rather than a cut-off, but it does the same job.</p>`;
}

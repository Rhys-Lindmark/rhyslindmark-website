const data = await (await fetch('data.json?v=1')).json();
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (x) => (x * 100).toFixed(1) + '%';
const usd = (x) => (x < 0.01 ? '$' + x.toFixed(4) : '$' + x.toFixed(2));
const secs = (x) => (x < 1 ? x.toFixed(2) : x.toFixed(1)) + ' s';
const label = (c) => c.replaceAll('_', ' ');
const lanes = data.lanes;
const byKey = Object.fromEntries(lanes.map((l) => [l.key, l]));

// --- Signatures: one real call ---
const sd = data.signature_demo;
if (sd) {
  const roles = sd.messages.map((m) => `<div class="msg-role">${esc(m.role)} message</div><pre class="prompt">${esc(m.content)}</pre>`).join('');
  const u = sd.usage || {};
  $('sigdemo').innerHTML = `<p>Here is <code>dspy.ChainOfThought(FacilitySupportAnalyzerUrgency)</code> run on the shortest test email, recorded from a real call to ${esc((sd.model || '').replace('openrouter/', ''))}. DSPy turned the signature into two messages:</p>
  ${roles}
  <p class="note">Everything above was generated from the three lines of the signature. ChainOfThought's extra field is shown to the model as <code>plan</code> and comes back to your code as <code>reasoning</code>.</p>
  <div class="msg-role">The model's reply</div><pre class="prompt">${esc(sd.raw_reply)}</pre>
  <div class="msg-role">What your code gets</div><pre>Prediction(
    reasoning=${esc(JSON.stringify(sd.prediction.reasoning))},
    urgency=${esc(JSON.stringify(sd.prediction.urgency))}
)</pre>
  <p class="note">The label for this email is <code>${esc(sd.gold_urgency)}</code>. ${u.prompt_tokens ? `${u.prompt_tokens} tokens in, ${u.completion_tokens} out.` : ''}</p>`;
}

// --- Results ---
function learning(l) {
  const o = l.optimization;
  if (!o) return 'None';
  if (l.key === 'dspy_gepa') {
    const calls = (o.task_lm?.calls ?? 0) + (o.reflection_lm?.calls ?? 0);
    return `${usd(o.cost_usd)}, ${Math.round(o.wall_s / 60)} min, ${calls.toLocaleString()} LLM calls`;
  }
  if (l.key === 'jev_v2') return `7 questions rewritten after reading the 66 train emails; ${usd(o.cost_usd)} of Jev calls to check them`;
  return `${l.key === 'jev_v2_tuned' ? 'The rewrite, plus ' : ''}${usd(o.cost_usd)}, ${o.jev_calls} Jev calls, then under a second in code`;
}
const best = Math.max(...lanes.map((l) => l.score));
$('results').innerHTML = `<thead><tr><th>Lane</th><th>Score</th><th>Urgency</th><th>Sentiment</th><th>Categories</th><th>Calls per email</th><th>Median time per email</th><th>Cost per 1,000 emails</th><th>Learning from labeled emails</th></tr></thead><tbody>${lanes
  .map((l) => `<tr class="${l.score === best ? 'best' : ''}"><td class="lane-name">${esc(l.name)}<small>${esc(l.model)}</small></td><td>${pct(l.score)}</td><td>${pct(l.parts.urgency)}</td><td>${pct(l.parts.sentiment)}</td><td>${pct(l.parts.categories)}</td><td>${l.calls_per_email}</td><td>${secs(l.median_latency_s)}</td><td>${usd(l.cost_per_1k_usd)}</td><td>${esc(learning(l))}</td></tr>`)
  .join('')}</tbody>`;

const errs = lanes.filter((l) => l.errors).map((l) => `${l.name}: ${l.errors}`);
$('resultsnote').innerHTML = `Score is the workshop's metric: the mean of urgency accuracy, sentiment accuracy, and the share of the 10 categories marked correctly. ${lanes[0].n} test emails, one run each, so differences of a few points are within noise. DSPy runs DeepSeek V4.1 Flash on OpenRouter ($0.02 in, $0.20 out per million tokens), the same model for GEPA's reflection step (the workshop used a stronger one there). Jev is jev-1.14.0 at $0.042 per million input tokens. Time is the median wall time for one email; DSPy's three calls run one after another, as in the workshop. ${errs.length ? 'Failed calls, counted as wrong: ' + errs.join(', ') + '.' : 'No call failed.'}${byKey.dspy_gepa ? '' : ' The DSPy + GEPA lane is still running and will be added here.'}`;

// --- Per category ---
const goldCount = Object.fromEntries(data.categories.map((c) => [c, data.emails.filter((e) => e.gold.categories.includes(c)).length]));
$('percat').innerHTML = `<thead><tr><th>Category</th>${lanes.map((l) => `<th>${esc(l.name)}</th>`).join('')}</tr></thead><tbody>${data.categories
  .map((c) => {
    const top = Math.max(...lanes.map((l) => l.per_category[c]));
    return `<tr><td>${esc(label(c))} (${goldCount[c]})</td>${lanes.map((l) => `<td${l.per_category[c] === top ? ' style="font-weight:600"' : ''}>${pct(l.per_category[c])}</td>`).join('')}</tr>`;
  })
  .join('')}</tbody>`;

// --- What each lane learned ---
let learned = '';
if (byKey.dspy_gepa?.prompts) {
  const before = byKey.dspy_baseline?.prompts || {};
  learned += `<h3>DSPy + GEPA: rewritten prompts</h3><p class="note">GEPA ran kmad's program on the train emails, had the LLM reflect on its mistakes using the metric's feedback, and kept the prompts that scored best on the validation emails.</p>`;
  for (const [name, text] of Object.entries(byKey.dspy_gepa.prompts)) {
    const short = name.replace('_module.predict', '');
    if (text === before[name]) {
      learned += `<p>${esc(short)}: unchanged (<code>${esc(text)}</code>). Urgency accuracy still moved from ${pct(byKey.dspy_baseline.parts.urgency)} to ${pct(byKey.dspy_gepa.parts.urgency)}: that gap is run-to-run noise, from the model's sampling.</p>`;
    } else {
      learned += `<details><summary>${esc(short)}: ${text.length.toLocaleString()} characters, was ${(before[name] || '').length}</summary><pre>${esc(text)}</pre></details>`;
    }
  }
}
if (data.jev_thresholds) {
  learned += `<h3>Jev + learned thresholds: numbers in code</h3><p class="note">The questions stay as written. From Jev's answers on the 132 train and validation emails, code picked the probability cut-off for each category, and a weight per label for urgency and sentiment, that best matched those emails' labels. A cut-off near 0.95 means the question, as worded, reads broader than the dataset's label.</p>`;
  learned += `<table class="num"><thead><tr><th>Category</th><th>Yes when Jev's probability is at least</th></tr></thead><tbody>${Object.entries(data.jev_thresholds).map(([c, t]) => `<tr><td>${esc(label(c))}</td><td>${t.toFixed(2)}</td></tr>`).join('')}</tbody></table>`;
  learned += `<table class="num"><thead><tr><th>Choice</th><th>Label weights (pick the highest probability × weight)</th></tr></thead><tbody>${Object.entries(data.jev_weights).map(([f, w]) => `<tr><td>${esc(f)}</td><td>${Object.entries(w).map(([k, v]) => `${esc(k)} ${v}`).join(', ')}</td></tr>`).join('')}</tbody></table>`;
}
if (data.jev_v2_rewritten && byKey.jev_v2) {
  const fmt = (q) => `${q.instructions}\n${Object.entries(q.criteria).map(([k, v]) => `    ${k}: ${v}`).join('\n')}`;
  learned += `<h3>Jev, 7 questions rewritten: better definitions</h3><p class="note">The thresholds above pointed at questions that read broader or narrower than the labels. Any question wrong on 8 or more of the 66 train emails was rewritten after reading those emails, and only those. Claude, the coding agent that built this page, did the rewriting; GEPA's rewriting used DeepSeek V4.1 Flash, a much cheaper model. The validation emails were checked once afterwards, with no further edits, and the test emails last. What the train emails showed: urgency follows what the sender says ("urgent", "immediate attention"), not how serious the problem is; most emails open with praise, so the feedback, facility-management and maintenance questions fired on ordinary requests; and specialized cleaning includes concerns about cleaning products.</p>`;
  for (const [k, { v1, v2 }] of Object.entries(data.jev_v2_rewritten)) {
    learned += `<details><summary>${esc(label(k))}</summary><div class="msg-role">Before</div><pre>${esc(fmt(v1))}</pre><div class="msg-role">After</div><pre>${esc(fmt(v2))}</pre></details>`;
  }
  if (data.jev_v2_thresholds) {
    const far = Object.entries(data.jev_v2_thresholds).filter(([, t]) => t >= 0.85).map(([c, t]) => `${label(c)} (${t.toFixed(2)})`);
    learned += `<p class="note">Learning thresholds again over the rewritten questions moves most cut-offs back toward 0.5. The ones still at 0.85 or higher: ${esc(far.join(', '))}. Specialized cleaning was too narrow before and is now too broad: the rewrite overshot.</p>`;
  }
}
$('learned').innerHTML = learned || '<p class="note">Pending.</p>';

// --- Emails ---
const sel = $('email');
const disagree = (e) => {
  const keys = lanes.map((l) => JSON.stringify(e.pred[l.key]));
  return new Set(keys).size > 1;
};
function fillSelect() {
  const only = $('disagree').checked;
  const list = data.emails.filter((e) => !only || disagree(e));
  sel.innerHTML = list.map((e, i) => `<option value="${e.id}">${i + 1}. ${esc(e.message.match(/Subject:\s*(.*)/)?.[1] || 'Email ' + e.id)}</option>`).join('');
  showEmail();
}
function cell(field, gold, pred) {
  if (!pred || pred.error) return '<span class="miss">error</span>';
  if (field !== 'categories') return `<span class="${pred[field] === gold[field] ? 'ok' : 'miss'}">${esc(pred[field])}</span>`;
  const got = new Set(pred.categories);
  const parts = gold.categories.map((c) => `<span class="${got.has(c) ? 'ok' : 'miss'}">${esc(label(c))}</span>`);
  for (const c of pred.categories) if (!gold.categories.includes(c)) parts.push(`<span class="extra">${esc(label(c))}</span>`);
  return parts.join('<br>') || '<span class="p">none</span>';
}
function showEmail() {
  const e = data.emails.find((x) => String(x.id) === sel.value);
  if (!e) { $('emailview').innerHTML = '<p class="note">No emails match.</p>'; return; }
  const probs = e.jev_probs;
  const probLine = (field) => (probs ? `<div class="p">Jev: ${Object.entries(probs[field]).map(([k, v]) => `${esc(k)} ${v.toFixed(2)}`).join(', ')}</div>` : '');
  const catProbs = probs ? `<div class="p">Jev's yes probabilities: ${Object.entries(probs.categories).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${esc(label(k))} ${v.toFixed(2)}`).join(', ')}</div>` : '';
  $('emailview').innerHTML = `<div class="message">${esc(e.message)}</div>
  <div class="scroll"><table><thead><tr><th></th><th>Label</th>${lanes.map((l) => `<th>${esc(l.name)}</th>`).join('')}</tr></thead><tbody>
  ${['urgency', 'sentiment', 'categories'].map((f) => `<tr><td>${f}</td><td>${f === 'categories' ? e.gold.categories.map((c) => esc(label(c))).join('<br>') : esc(e.gold[f])}${f === 'categories' ? catProbs : probLine(f)}</td>${lanes.map((l) => `<td>${cell(f, e.gold, e.pred[l.key])}</td>`).join('')}</tr>`).join('')}
  </tbody></table></div>
  <p class="note">Green: matches the label. Red: missed. Struck through: marked but not in the label.</p>`;
}
sel.addEventListener('change', showEmail);
$('disagree').addEventListener('change', fillSelect);
fillSelect();

// --- Method ---
const program = `class FacilitySupportAnalyzerUrgency(dspy.Signature):
    """Read the provided message and determine the urgency."""
    message: str = dspy.InputField()
    urgency: Literal['low', 'medium', 'high'] = dspy.OutputField()

# ...the same for sentiment (positive / neutral / negative)
# and categories: List[Literal[...10 categories...]]

class FacilitySupportAnalyzerMM(dspy.Module):
    def __init__(self):
        self.urgency_module = dspy.ChainOfThought(FacilitySupportAnalyzerUrgency)
        self.sentiment_module = dspy.ChainOfThought(FacilitySupportAnalyzerSentiment)
        self.categories_module = dspy.ChainOfThought(FacilitySupportAnalyzerCategories)

    def forward(self, message):
        return dspy.Prediction(
            urgency=self.urgency_module(message=message).urgency,
            sentiment=self.sentiment_module(message=message).sentiment,
            categories=self.categories_module(message=message).categories)

optimizer = dspy.GEPA(metric=metric_with_feedback, auto="light", use_merge=False,
                      reflection_lm=lm)
optimized = optimizer.compile(FacilitySupportAnalyzerMM(), trainset=train, valset=val)`;

const q = data.jev_questions;
const qText = Object.entries(q).map(([k, v]) => {
  const crit = Object.entries(v.criteria).map(([ck, cv]) => `    ${ck}: ${cv}`).join('\n');
  return `${k} (${v.type}): ${v.instructions}\n${crit}`;
}).join('\n\n');

$('method').innerHTML = `<p>The data is Meta's <a href="https://github.com/meta-llama/llama-prompt-ops/tree/main/use-cases/facility-support-analyzer">facility-support-analyzer</a> set: 200 synthetic emails to a facilities company, each labeled with urgency, sentiment, and which of 10 categories apply. As in the workshop, they are shuffled with seed 0 and split into 66 train, 66 validation and 68 test emails. Every number above is on the 68 test emails, which no lane learned from. The labels were generated by an LLM, and some are debatable.</p>
<details><summary>The DSPy program (from the workshop, unchanged)</summary><pre>${esc(program)}</pre></details>
<details><summary>Jev's 12 questions, sent in one request per email</summary><p class="note">Written once from the label names, before looking at any labeled email. The 10 categories can be true together, so each is its own yes/no question rather than one multiple choice. The email is the state, at <code>message</code>.</p><pre>${esc(qText)}</pre></details>`;

$('footer').innerHTML = `Built ${esc(data.generated)}. Code and per-email results: <a href="https://github.com/Rhys-Lindmark/dspy-vs-jev">Rhys-Lindmark/dspy-vs-jev</a>. Workshop code: <a href="https://github.com/kmad/aie">kmad/aie</a> (MIT). GEPA tutorial: <a href="https://dspy.ai/tutorials/gepa_facilitysupportanalyzer/">dspy.ai</a>. Jev: <a href="https://docs.typesafe.ai">docs.typesafe.ai</a>.`;

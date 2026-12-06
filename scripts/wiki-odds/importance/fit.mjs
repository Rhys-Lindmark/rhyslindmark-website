// Fit and test Wiki Odds' importance model on label.mjs's answers.
//   node scripts/wiki-odds/importance/fit.mjs
//
// Target: the Vital tier (0 = not Vital ... 4 = Level 1-2). Features: the
// expected level (0-4) of each of the five importance Scores. Half the
// articles (by a stable hash of the title) fit the weights and tier cuts; the
// other half only score them. The baseline is the single direct question,
// "How important is {t}?", with its own cuts fitted the same way.
// Rule, set before reading the test half: ship the five-part model unless it
// does worse than the direct question on the test half.
// Result (2026-12-05): it passed, 0.91 to 0.88. The fitted weights came out
// negative for reach and "world without it" (the five parts overlap, so least
// squares trades them off), which would make "reaches many countries" lower
// the score on the page. The plain average scored the same on the test half,
// so the shipped model is the average, with tier cuts fitted on the train half.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expected, IMPORTANCE_PARTS } from '../../../functions/_lib/wiki-odds.js';

const here = name => new URL(name, import.meta.url);
const answers = JSON.parse(readFileSync(here('answers.json'), 'utf8'));
const TIER_LABELS = ['beyond the top 50,000', 'top 50,000', 'top 10,000', 'top 1,000', 'top 100'];
const isTest = t => parseInt(createHash('sha256').update('wiki-odds-split:' + t).digest('hex').slice(0, 2), 16) < 128;

const rows = Object.entries(answers).filter(([, a]) => !a.skipped).map(([title, a]) => ({
  title, tier: a.tier, test: isTest(title),
  parts: IMPORTANCE_PARTS.map(id => expected(a.scores[id])),
  direct: expected(a.scores['importance.direct']),
}));
const train = rows.filter(r => !r.test), test = rows.filter(r => r.test);

// Least squares with an intercept, by the normal equations.
function ols(X, y) {
  const A = X.map(r => [1, ...r]), k = A[0].length;
  const M = Array.from({ length: k }, (_, i) => Array.from({ length: k + 1 }, (_, j) => j < k ? A.reduce((s, r) => s + r[i] * r[j], 0) : A.reduce((s, r, n) => s + r[i] * y[n], 0)));
  for (let c = 0; c < k; c++) {
    const p = M.reduce((best, r, i) => i >= c && Math.abs(r[c]) > Math.abs(M[best][c]) ? i : best, c);
    [M[c], M[p]] = [M[p], M[c]];
    for (let i = 0; i < k; i++) if (i !== c) { const f = M[i][c] / M[c][c]; for (let j = c; j <= k; j++) M[i][j] -= f * M[c][j]; }
  }
  const b = M.map((r, i) => r[k] / r[i]);
  return { intercept: b[0], weights: b.slice(1) };
}
const predict = (m, x) => x.reduce((s, v, i) => s + m.weights[i] * v, m.intercept);

function spearman(a, b) {
  const rank = v => { const idx = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]); const r = Array(v.length); let i = 0; while (i < idx.length) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2; i = j + 1; } return r; };
  const ra = rank(a), rb = rank(b), n = a.length, ma = ra.reduce((s, x) => s + x, 0) / n, mb = rb.reduce((s, x) => s + x, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { num += (ra[i] - ma) * (rb[i] - mb); da += (ra[i] - ma) ** 2; db += (rb[i] - mb) ** 2; }
  return num / Math.sqrt(da * db);
}
function auc(scores, positive) {
  let wins = 0, pairs = 0;
  scores.forEach((s, i) => { if (!positive[i]) return; scores.forEach((t, j) => { if (positive[j]) return; pairs++; wins += s > t ? 1 : s === t ? 0.5 : 0; }); });
  return wins / pairs;
}
// Tier cuts: midway between the mean scores of neighbouring tiers, on train.
function cuts(scores, tiers) {
  const mean = t => { const v = scores.filter((_, i) => tiers[i] === t); return v.reduce((s, x) => s + x, 0) / v.length; };
  const m = [0, 1, 2, 3, 4].map(mean);
  return [1, 2, 3, 4].map(t => (m[t - 1] + m[t]) / 2);
}
const tierOf = (x, c) => c.filter(cut => x >= cut).length;

function evaluate(name, score) {
  const trS = train.map(score), teS = test.map(score);
  const c = cuts(trS, train.map(r => r.tier));
  const pred = teS.map(x => tierOf(x, c)), truth = test.map(r => r.tier);
  return {
    name, cuts: c,
    spearman: spearman(teS, truth),
    exact: pred.filter((p, i) => p === truth[i]).length / truth.length,
    within_one: pred.filter((p, i) => Math.abs(p - truth[i]) <= 1).length / truth.length,
    auc_top_1000: auc(teS, truth.map(t => t >= 3)),
  };
}

const model = ols(train.map(r => r.parts), train.map(r => r.tier));
const results = [
  evaluate('Five parts, fitted weights', r => predict(model, r.parts)),
  evaluate('Five parts, plain average', r => r.parts.reduce((s, x) => s + x, 0) / 5),
  evaluate('One direct question', r => r.direct),
  ...IMPORTANCE_PARTS.map((id, i) => evaluate(`${id} alone`, r => r.parts[i])),
];
const [five, average, direct] = results;
const ship = five.spearman >= direct.spearman;
const c = average.cuts;
const IMPORTANCE_MODEL = {
  parts: IMPORTANCE_PARTS,
  weights: IMPORTANCE_PARTS.map(() => 0.2), intercept: 0,
  min: 0, max: 4,
  tiers: [4, 3, 2, 1, 0].map(t => ({ from: t === 0 ? -Infinity : +c[t - 1].toFixed(4), label: TIER_LABELS[t] })).map(t => t.from === -Infinity ? { ...t, from: -1e9 } : t),
  fitted_on: `${train.length} Wikipedia articles with Vital tiers; held-out Spearman ${average.spearman.toFixed(2)} (direct question ${direct.spearman.toFixed(2)})`,
};
const counts = [0, 1, 2, 3, 4].map(t => ({ tier: TIER_LABELS[t], train: train.filter(r => r.tier === t).length, test: test.filter(r => r.tier === t).length }));
writeFileSync(here('results.json'), JSON.stringify({ counts, results, ship, fitted_weights: model, IMPORTANCE_MODEL }, null, 1));

const pct = x => `${(x * 100).toFixed(0)}%`;
console.log(`train ${train.length}, test ${test.length}`);
console.log('method'.padEnd(36), 'spearman  exact  within1  AUC(top 1,000)');
for (const r of results) console.log(r.name.padEnd(36), r.spearman.toFixed(2).padStart(8), pct(r.exact).padStart(6), pct(r.within_one).padStart(8), r.auc_top_1000.toFixed(2).padStart(10));
console.log(`\nship the five-part model: ${ship}`);
console.log('weights', IMPORTANCE_PARTS.map((p, i) => `${p.split('.')[1]} ${model.weights[i].toFixed(2)}`).join(', '), 'intercept', model.intercept.toFixed(2));
console.log('\nexport const IMPORTANCE_MODEL = ' + JSON.stringify(IMPORTANCE_MODEL) + ';');

# How important is this page?

Wiki Odds shows an importance score (0–100) for every article. The score isn't
one question to Jev. It is five judgments, combined in code and checked against
a ranking Wikipedia's editors already made.

## The five judgments

Each is a Score with five levels, asked in the same request as everything else
on the page (`functions/_lib/wiki-odds.js`, `SCORES`):

| Part | Question | Lowest and highest level |
|---|---|---|
| Reach | How many people's lives has X affected, directly or through what it led to? | a family … most of humanity |
| Lasting | For how long has X mattered? | a few years … all of human history |
| Without | How different would the world be today without X? | no difference … unrecognizable |
| Known | How widely known is X? | specialists … nearly everyone |
| Builds on | How much other knowledge builds on X? | nothing … many fields |

Code takes each Score's expected level (0–4), averages the five, and maps the
average to a tier.

## The label: Wikipedia's Vital articles

Wikipedia's editors keep a ranked list of the articles an encyclopedia most
needs: Level 1–2 (the top ~100), Level 3 (~1,000), Level 4 (~10,000) and
Level 5 (~50,000). `label.mjs` took a stable random sample from each tier, plus
random articles outside the list (at least 5 KB, so length can't give the tier
away), and asked Jev the full question set about each one. That was 579
articles and cost $0.26.

`fit.mjs` splits them in half by a hash of the title. One half fits the weights
and tier cuts. The other half (270 articles) only scores them. The rule, set
before reading the test half: ship the five-part model unless it does worse
than asking "How important is X?" directly.

## Results (held-out half)

| Method | Spearman | Exact tier | Within one tier | AUC, top 1,000 vs rest |
|---|---|---|---|---|
| **Five parts, averaged (shipped)** | **0.91** | 61% | 95% | 0.97 |
| Five parts, fitted weights | 0.91 | 60% | 96% | 0.97 |
| One direct question | 0.88 | 61% | 96% | 0.97 |
| Builds on, alone | 0.88 | 55% | 94% | 0.96 |
| Without, alone | 0.85 | 53% | 90% | 0.93 |
| Reach, alone | 0.84 | 54% | 87% | 0.92 |
| Known, alone | 0.84 | 53% | 89% | 0.93 |
| Lasting, alone | 0.76 | 42% | 80% | 0.87 |

The decomposition ranks articles better than the single question (0.91 vs
0.88), and it also explains its score: the page shows all five parts.

Fitted weights did no better than the plain average. Two of them also came out
negative (reach −0.20, without −0.07): the parts overlap, and least squares
trades them off against each other. On the page that would make "reaches many
countries" lower the score, so the shipped model uses equal weights. Only the
tier cuts are fitted.

## Where it disagrees with Wikipedia

Over all 579 articles, 26 land two or more tiers from Wikipedia's. The misses
follow a pattern:

- Broad everyday concepts score as world-important, but editors rank them
  lower: Fuel, Paint, Image, Writer, Feeling, Argument, Oryza sativa (rice).
- Small places score low, but editors include them for coverage: Nauru,
  Cần Thơ.
- Physical cosmology is a Level 3 article, but scores 57: few people know it
  and it reaches few lives directly.

Some of these are arguably Jev being right and the list being a curated
syllabus rather than a measure of importance. Either way, it's the kind of
disagreement a person would have too.

## Rerun

```bash
TYPESAFE_API_KEY=... node scripts/wiki-odds/importance/label.mjs   # resumable; writes answers.json
node scripts/wiki-odds/importance/fit.mjs                           # writes results.json, prints IMPORTANCE_MODEL
```

Paste the printed `IMPORTANCE_MODEL` into `functions/_lib/wiki-odds.js`, then
re-record the pool. If the questions change, bump `QUESTIONS_VERSION`, delete
`answers.json` and rerun both.

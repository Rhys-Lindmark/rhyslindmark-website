# Dev Tools Market Map, December 2026

Updated December 16, 2026. Canonical page: https://ai.rhyslindmark.com/dev-tools-market-map

Source: https://github.com/Rhys-Lindmark/rhyslindmark-website/tree/main/scripts/dev-tools-market-map · Data: https://github.com/Rhys-Lindmark/rhyslindmark-website/blob/main/scripts/dev-tools-market-map/data.json

Follow one small feature from a prompt to production through every system a coding agent touches. Then see the scale: over 40% of GitHub pull requests now start from an agent's draft (GitHub, Sept 2026: https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/), and at least 30.7% of public PRs carry an AI tool's marker (our count, Nov 2026, a lower bound: https://ai.rhyslindmark.com/ai-dev-survey-2027). Agents create most new databases on Supabase (70%, Oct 2026: https://www.prnewswire.com/news-releases/supabase-announces-150m-in-new-funding-and-turso-acquisition-302896752.html) and Neon (over 80%, May 2025: https://www.databricks.com/blog/databricks-neon). Blacksmith's CI jobs grew 18x from January to October 2026 (https://www.blacksmith.sh/blog/series-c), and Vercel's deploys about 10x in a year (https://dealroom.co/news/talk-mjCSYMrNxn4-vercel-cto-malte-ubl-tens-of-millions-of-daily-deployments-and-software/). Below that is the market map: 78 dev-tools companies, measured by usage.

## One feature, start to finish

Toy repo acme/teamboard. Task: Add team invites: an owner invites a teammate by email, and the link expires in 7 days.

1. **A one-line prompt.** A developer types one sentence into a coding agent. Before writing anything, a big model plans the change, and small models answer quick questions: what kind of task is this, which parts of the repo matter, does it need clarifying? Typically: Claude Code, Codex, Cursor, Copilot. Model calls (illustrative): 1 frontier, 3 small/decision.
2. **The agent writes the code.** The big model edits files turn by turn. Around each turn, smaller models handle the quick questions: is this file relevant, which test covers this, is the step finished, what did that long output say? Typically: Claude Code, Codex, Cursor, Copilot, Devin. Model calls (illustrative): 14 frontier, 46 small/decision.
3. **It runs the code in a sandbox.** A sandbox is a throwaway computer in the cloud where the agent can run what it just wrote without touching anything real. This one boots in under a second, installs packages, runs the tests and a headless browser, then disappears. Typically: E2B, Daytona, Modal, Vercel Sandbox. Model calls (illustrative): 3 frontier, 12 small/decision.
4. **Branch, commit, pull request.** The agent pushes a branch and opens a pull request with a description it wrote. A small model picks labels and flags how risky the change is. Typically: GitHub, GitLab. Model calls (illustrative): 1 frontier, 4 small/decision.
5. **An AI reviewer reads the diff.** A review bot reads every hunk. Most of its calls are small yes/no questions (is this a real bug or noise?), so it only posts what survives. Here it catches a missing check, and the agent pushes a fix. Typically: CodeRabbit, Greptile, Copilot code review, Graphite. Model calls (illustrative): 2 frontier, 18 small/decision.
6. **CI runs on a runner.** Every push starts a CI run: lint, type-check, four test shards and a build, each a separate job on a rented machine. Agents push often, so this is where volume piles up first. Typically: GitHub Actions, Blacksmith, Depot, Namespace, Buildkite. Model calls (illustrative): 0 frontier, 3 small/decision.
7. **A preview deploy.** The branch gets its own live URL so a human (or another agent) can click through the invite flow before it ships. Typically: Vercel, Netlify, Cloudflare, Render, Railway. Model calls (illustrative): 0 frontier, 1 small/decision.
8. **A database branch and new rows.** The preview gets its own copy of the database. The migration adds an invites table, and the first test invite lands as a row. Agents now create most new databases on Supabase and Neon. Typically: Supabase, Neon, PlanetScale, Convex. Model calls (illustrative): 0 frontier, 2 small/decision.
9. **Every request leaves a trace.** Logs, traces and errors from the preview stream into monitoring. A small model groups the events and decides that one warning is noise, not an incident. Typically: Datadog, Sentry, Grafana, PostHog. Model calls (illustrative): 0 frontier, 6 small/decision.
10. **Merge and ship.** Checks are green and a human approves. The PR merges, the production deploy goes out, and the migration runs on the real database. Elapsed: about 25 minutes, mostly CI. Typically: GitHub, Vercel, Supabase, Datadog. Model calls (illustrative): 0 frontier, 2 small/decision.

Illustrative counts for this one task, not measured: no vendor publishes how an agent's calls split between big and small models. Agents take roughly 25–30 steps on a typical benchmark coding task, and some checks that sound small run on big models (Claude Code's per-action permission check uses Sonnet).

## Zoom out: how many a day

Across the 6 like-for-like measures (same yardstick, a year apart; 4 of them GitHub's), the median is **3.3×** the year-ago rate, from 2.4× (merged pull requests) to 46× (OpenRouter tokens, a router also gaining share).

Every step in that one run now happens hundreds of thousands to billions of times a day. Each row compares an earlier daily rate, a year back where one exists, with the latest. Where a figure is a 12-month average or stops well before December, a grey box estimates December 2026, with the method and a range. Startup figures mostly come from funding announcements, which skew to the winners; slower-growing incumbents (GitLab, CircleCI, Netlify, Datadog, Sentry) publish no comparable daily volumes.

| Step | Measure | Earlier (per day) | Latest (per day) | Growth | Window | Sources |
|---|---|---|---|---|---|---|
| Write | Tokens through Google's model APIs | 14.4T (Q4 2025) | 46T (Q3 2026) | 3.2× | 9 months (not like for like) | https://blog.google/inside-google/message-ceo/alphabet-earnings-q4-2025/ https://blog.google/company-news/inside-google/message-ceo/alphabet-earnings-q3-2026/ |
| Write | Tokens through OpenRouter | 0.77T (week of Dec 1, 2025) | 35.7T (last full week of Nov 2026) | 46× | 51 weeks | https://openrouter.ai/state-of-ai-2026.md |
| Run | Agent sandboxes started on E2B | ~8M (Jun–Oct 2026 average) | ~33M (Oct–Nov 2026) | ~4× within 2026 | no year-ago figure; both points are in 2026 (not like for like) | https://e2b.dev/customers |
| Propose | Pull requests opened, per GitHub search (public repos) | 272K (Nov 2025) | 1.25M (Nov 2026) | 4.6× | 12 months, same month a year apart | https://ai.rhyslindmark.com/ai-dev-survey-2027 |
| Propose | …of which carry an AI coding tool's marker (a floor) | 25.2K (Nov 2025, 9.2%) | 383K (Nov 2026, 30.7%) | 15× | 12 months; a subset of the row above, so left out of the median (not like for like) | https://ai.rhyslindmark.com/ai-dev-survey-2027 |
| Propose | Pull requests merged on GitHub, public and private | 1.47M (year to Sept 2025) | 3.56M (year to Sept 2026) | 2.4× | 12-month averages, a year apart | https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/ |
| Propose | Commits on GitHub | 35M (year to Sept 2025) | 94M (year to Sept 2026) | 2.7× | 12-month averages, a year apart | https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/ |
| Review | Pull requests reviewed by CodeRabbit | ~18K (2-year average to Sept 2025) | 429K (Nov 2026) | under 24× | 2-year average vs a weekly rate, so the true multiple is lower (not like for like) | https://coderabbit.ai/blog/coderabbit-series-b-60-million-quality-gates-for-code-reviews https://coderabbit.ai/blog/coderabbit-100-million-arr |
| Test | GitHub Actions jobs | 38M (year to Sept 2025) | 124M (year to Sept 2026) | 3.2× | 12-month averages, a year apart | https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/ |
| Test | CI jobs on Blacksmith | 0.7M (Jan 2026) | 12.9M (Oct 2026) | 18× | 9 months (not like for like) | https://www.blacksmith.sh/blog/series-c |
| Test | npm package downloads (laptops, agents and CI all install) | 14.8B (Dec 1–14, 2025) | 49.0B (Dec 1–14, 2026) | 3.3× | same 14 days, a year apart | https://api.npmjs.org/downloads/range/2025-12-01:2025-12-14 https://api.npmjs.org/downloads/range/2026-12-01:2026-12-14 |
| Preview | Deployments on Vercel | ~1M (end of 2025) | 10M+ (Dec 2026) | ~10× | order of magnitude only: round figures from a summary of a talk (not like for like) | https://dealroom.co/news/talk-mjCSYMrNxn4-vercel-cto-malte-ubl-tens-of-millions-of-daily-deployments-and-software/ |
| Store | New databases on Supabase | ~19–22K (Oct 2025 (estimate)) | 133K (Oct 2026) | 6–7× (as reported) | the earlier figure is derived from Supabase's own +600% growth claim, so this is not an independent measurement (not like for like) | https://supabase.com/blog/series-f https://www.prnewswire.com/news-releases/supabase-announces-150m-in-new-funding-and-turso-acquisition-302896752.html |
| Observe | Product-analytics events ingested by PostHog | — | 8.6B (Dec 15, 2026) | — | no year-ago figure (not like for like) | https://posthog.com/scale |

- **Tokens through Google's model APIs, Dec 2026 estimate:** 46–65T a day. Last figure is Sept 2026. Low: no growth since. High: Q4 grows as fast as Q3 did (Google: +40% on the quarter, 22B → nearly 32B a minute).
- **Pull requests merged on GitHub, public and private, Dec 2026 estimate:** 5.2–6.5M a day. A 12-month average sits mid-year and trails the current rate. Low: the two yearly averages joined by a straight line, carried to mid-December. High: steady exponential growth at the same yearly rate.
- **Commits on GitHub, Dec 2026 estimate:** 140–180M a day. A 12-month average sits mid-year and trails the current rate. Low: the two yearly averages joined by a straight line, carried to mid-December. High: steady exponential growth at the same yearly rate.
- **GitHub Actions jobs, Dec 2026 estimate:** 190–270M a day. A 12-month average sits mid-year and trails the current rate. Low: the two yearly averages joined by a straight line, carried to mid-December. High: steady exponential growth at the same yearly rate. (Under that, the Sept 2026 exit rate is ~210M.)

- Tokens through Google's model APIs, year ago: 10B tokens a minute × 1,440
- Tokens through Google's model APIs, latest: ~32B tokens a minute × 1,440
- Tokens through OpenRouter, year ago: 5.4T a week ÷ 7
- Tokens through OpenRouter, latest: 250T a week ÷ 7
- Agent sandboxes started on E2B, year ago: E2B's site: one billion in June 2026, two billion in October, about 122 days. (Lupa.cz says the previous billion took nine months; we go with E2B's own dates.) No year-ago rate exists: the first billion took about three years.
- Agent sandboxes started on E2B, latest: Three billion by November 2026, the third billion in about a month (also Lupa.cz) ÷ 30
- Pull requests opened, per GitHub search (public repos), year ago: 8,169,085 in Nov 2025 ÷ 30. GitHub search counts compiled by this site's Agent Developer Survey; the same month a year apart avoids December's holiday dip
- Pull requests opened, per GitHub search (public repos), latest: 37,396,880 in Nov 2026 ÷ 30
- …of which carry an AI coding tool's marker (a floor), year ago: 755,473 in Nov 2025 ÷ 30
- …of which carry an AI coding tool's marker (a floor), latest: 11,478,402 in Nov 2026 ÷ 30 (about 27% counting only hits the survey's samples corroborate). A floor: tools that leave no marker aren't counted, and some growth is tools turning attribution on by default. A different measure, GitHub's share of PRs started from an agent's draft (Octoverse, Sept 2026, public and private), is over 40%
- Pull requests merged on GitHub, public and private, year ago: 538M a year ÷ 365
- Pull requests merged on GitHub, public and private, latest: 1.3B a year ÷ 365. A 12-month average, so the current rate is higher.
- Commits on GitHub, year ago: 12.9B a year ÷ 365
- Commits on GitHub, latest: 34.3B a year ÷ 365
- Pull requests reviewed by CodeRabbit, year ago: 13M reviewed in about two years ÷ 730 days. An average, so the Sept 2025 rate was higher and the growth multiple overstates.
- Pull requests reviewed by CodeRabbit, latest: 3M+ a week ÷ 7
- GitHub Actions jobs, year ago: 14.0B a year ÷ 365
- GitHub Actions jobs, latest: 45.4B a year ÷ 365
- CI jobs on Blacksmith, year ago: ~5M a week ÷ 7 (earliest figure; not a year ago)
- CI jobs on Blacksmith, latest: 90M+ a week ÷ 7
- npm package downloads (laptops, agents and CI all install), year ago: npm's registry-wide downloads API, daily average
- npm package downloads (laptops, agents and CI all install), latest: Same API and window, a year later. Counts include mirrors, security scanners and CI cache misses, not just people.
- Deployments on Vercel, year ago: CTO Malte Ubl, as summarized from a talk
- Deployments on Vercel, latest: “tens of millions” a day; we use 10M as the floor. TechCrunch put it at ~6M a day in July 2026.
- New databases on Supabase, year ago: Today's rate ÷ 7 (or ÷ 6), reading Supabase's June 2026 claim that database launches “have grown 600%” in a year, and assuming that pace held to October.
- New databases on Supabase, latest: 4M a month ÷ 30; 70% created by agents or AI tools
- Product-analytics events ingested by PostHog, latest: One full UTC day (Dec 15), from PostHog's /scale page; no year-ago figure published. No observability vendor (Datadog, Sentry, Grafana) publishes a daily volume.

## Where the volume lands

For each step, who gets the traffic. Two kinds of evidence sit side by side: usage (surveys, company figures, third-party estimates, each labelled) and what agents pick. The second comes from Open AEO, which asks 10 AI models to choose a product for a realistic buyer brief, 60 answers per category, and counts how often each product is the first pick. It tells you what an agent is likely to reach for, not market share. Open AEO: https://ai.rhyslindmark.com/aeo/ (Dec 16, 2026).

### Write: Two labs take the money; on OpenRouter, cheap open models carry the most tokens.

- **55% / 31%** of enterprise model-API spend goes to Anthropic / OpenAI (Google 9%) (Sept 2026; Estimate; Menlo Ventures survey; Menlo is an Anthropic investor). https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/
- **70%** of the $34B enterprise AI-coding market goes to Claude Code and Codex (Sept 2026; Estimate; Menlo's model of the market size). https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/
- **~8×** more tokens a week through DeepSeek's V4.1 Flash 1017 snapshot than through Claude Opus 5.5 on OpenRouter (79.5T vs 10.3T; ~12× counting all V4.1 Flash variants) (Dec 16, 2026; Company). https://openrouter.ai/rankings
- What agents pick, Coding agents (first pick in 60 answers): Claude Code 82%, OpenAI Codex 8%, Cursor 3%. https://ai.rhyslindmark.com/aeo/coding-agents

### Run: E2B is the sandbox agents name; Modal says it has the bigger sandbox business.

- **3B+** sandboxes started on E2B, the third billion in about a month (Nov 2026; Press). https://dealroom.co/news/174941-e2b-passes-3b-agent-sandboxes-on-120m-revenue-run-rate/
- **$300M vs ~$120M** revenue run rate: Modal's Sandboxes product alone vs all of E2B, as each company tells it (Nov 2026; Press). https://dealroom.co/news/174941-e2b-passes-3b-agent-sandboxes-on-120m-revenue-run-rate/
- What agents pick, AI code sandboxes (first pick in 60 answers): E2B 87%, Fly.io 5%, AWS Lambda 3%. https://ai.rhyslindmark.com/aeo/ai-sandboxes
- Gap: No neutral comparison of E2B, Modal and Daytona volumes exists.

### Propose: Code lives on GitHub, and agents draft a large and growing share of what lands there.

- **81% vs 36%** of developers use GitHub vs GitLab (2025 survey; Survey). https://survey.stackoverflow.co/2025/technology/
- **40%+** of GitHub pull requests started from an agent's first draft, up from 17% in March (Sept 2026; Company). https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/

### Review: On public GitHub, most automated review is now AI review, and CodeRabbit posts the most.

- **60%+** of bot pull-request reviews on public GitHub come from AI assistants, up from ~20% in early 2025 (Mar 2026; Estimate; Star History's count of GH Archive events). https://www.star-history.com/blog/state-of-coding-ai-on-github
- **180K vs 92K** public GitHub reviews in 30 days: CodeRabbit vs GitHub Copilot (Feb–Mar 2026; Estimate; Public repos only; Copilot review inside private repos is not counted). https://www.star-history.com/blog/state-of-coding-ai-on-github
- What agents pick, AI code review (first pick in 60 answers): CodeRabbit 77%, Greptile 12%, Codium.ai 3%. https://ai.rhyslindmark.com/aeo/code-review

### Test: GitHub Actions is the most-used CI; the fight is over the machines underneath it.

- **41% / 34% / 31%** of organizations use GitHub Actions / GitLab CI / Jenkins (2025 survey; Survey; JetBrains State of CI/CD 2025, 805 respondents describing their organizations, as reported by @IT). https://atmarkit.itmedia.co.jp/ait/articles/2510/14/news037.html
- **90M+** CI jobs a week on Blacksmith, one of several faster runners for GitHub Actions (Oct 2026; Company). https://www.blacksmith.sh/blog/series-c
- What agents pick, CI/CD (first pick in 60 answers): GitHub Actions 83%, Buildkite 15%, CircleCI 2%. https://ai.rhyslindmark.com/aeo/ci-cd
- What agents pick, Faster GitHub Actions (first pick in 60 answers): Blacksmith 48%, Depot 15%, Namespace 12%. https://ai.rhyslindmark.com/aeo/faster-github-actions
- Gap: No source gives third-party runners' share of GitHub Actions jobs.

### Preview: Agents now start most Vercel deploys; in April, three in four agent deploys came from Claude Code.

- **50%+** of Vercel deployments started by coding agents, up from over 30% in April (Sept 2026; Company). https://vercel.com/blog/agentic-infrastructure
- **75%** of agent-started Vercel deploys came from Claude Code (v0 and Lovable together 6%), when agents started about 30% of deploys (Apr 2026; Estimate; Sacra's AI summary; year inferred). https://sacra.com/research/340m-year-heroku-for-claude-code/
- **42% / 25% / 11%** of developers did extensive work on AWS / Cloudflare / Vercel in the past year (2026 survey; Survey). https://survey.stackoverflow.co/2026/technology/data
- What agents pick, App hosting (first pick in 60 answers): Render 77%, Heroku 12%, Railway 2%. https://ai.rhyslindmark.com/aeo/app-hosting

### Store: Postgres is the default, for developers and for every AI model asked, and agents spin up tens of thousands a day on Neon alone.

- **57.9%** of developers did extensive work in PostgreSQL in the past year (SQLite 42.1%, MySQL 35.1%) (2026 survey; Survey). https://survey.stackoverflow.co/2026/technology/
- **194 of 194** answers from 28 AI models named PostgreSQL for a new SaaS app when given no requirements (62% when given a buyer's brief) (Nov 2026; Survey; Self-reported by models over the API, not measured usage). https://ai.rhyslindmark.com/ai-dev-survey-2027
- **50–70K** Neon Postgres databases a day created by Replit's agent alone (Oct 2026; Press; Neon founder Nikita Shamgunov, as recapped by WorkOS). https://workos.com/blog/init-fireside-recap-nikita-shamgunov-neon-databricks
- What agents pick, Backend as a service (first pick in 60 answers): Supabase 97%, Appwrite 3%. https://ai.rhyslindmark.com/aeo/backend-as-a-service
- What agents pick, Managed Postgres (first pick in 60 answers): Neon 95%, Neon Postgres 3%. https://ai.rhyslindmark.com/aeo/managed-postgres

### Observe: A third of companies that pay for observability pay Datadog; OpenTelemetry has caught Prometheus on adoption but not in production.

- **33%** of companies with an observability vendor use Datadog (Dec 2026; Estimate; Ramp customers' card and bill-pay data; counts companies, not spend). https://ramp.com/vendors/datadog
- **76% vs 77%** of organizations adopt OpenTelemetry vs Prometheus (investigating to production); in production, 41% vs 59% (Jan 2026; Survey). https://grafana.com/blog/observability-survey-OSS-open-standards-2026
- What agents pick, Error monitoring (first pick in 60 answers): Sentry 97%, GlitchTip 3%. https://ai.rhyslindmark.com/aeo/error-monitoring
- What agents pick, Logging and observability (first pick in 60 answers): Grafana 28%, SigNoz 15%, Coralogix 15%. https://ai.rhyslindmark.com/aeo/logging-observability
- Gap: No published request or event volumes for Datadog or Sentry.

### What about small “decision” models?

The walkthrough shows most of an agent's calls going to small models. That split is illustrative: no lab, router or agent publishes what share of all calls, across providers, go to small or decision models, so this page does not give one. Here is what is published.

- **4 vendors** launched decision models in Sept–Oct 2026: TypeSafe's Jev, OpenAI's Decisions API, AWS Strands Decider 2B and Cloudflare Clef (Sept–Oct 2026; Press). https://www.implicator.ai/typesafe-ai-raises-870-million-for-jev-as-openai-amazon-and-cloudflare-ship-rivals.md
- **~1T** tokens a day through Jev about two weeks after launch, per TypeSafe's CEO (late Sept 2026; Press; Self-reported). https://aiweekly.co/alerts/typesafe-says-jev-reaches-25-of-fortune-500-trillion-tokens-daily
- **Drex** Nace.AI's decision models: instead of writing text, they pick an answer from a fixed set (yes/no, one option from a list, a level on a scale) and give each a probability; available through LiteLLM as nace/drex-* (Dec 2026; Company; Nace's own docs list Drex Max v2, released Dec 11, 2026; no usage figures published). https://docs.litellm.ai/docs/providers/nace
- **79% vs 21%** of OpenRouter tokens vs requests come from agentic keys: token counts hide how many calls there are (Nov 2026; Company). https://openrouter.ai/state-of-ai-2026.md
- **11% → 24%** Haiku's share of Anthropic tokens on OpenRouter (Dec 2025 → Nov 2026 (report window); Company). https://openrouter.ai/state-of-ai-2026.md
- **18% → 42%** frontier models' share of enterprise tokens; smaller closed models fell from 29% to 13% (Q3 2025 → Q3 2026; Estimate; Cuts the other way). https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/
- **Sonnet 4.6** runs Claude Code auto mode's safety check on risky actions (shell, web); reads and in-project edits skip it (Mar 2026; Company; Cuts the other way). https://www.anthropic.com/engineering/claude-code-auto-mode

## Share of work done by agents

- Neon: >80% of databases created by AI agents (2025-05). Source: https://www.databricks.com/blog/databricks-neon
- Supabase: 70% of new databases created by agents or AI tools (2026-10). Source: https://www.prnewswire.com/news-releases/supabase-announces-150m-in-new-funding-and-turso-acquisition-302896752.html
- Fly.io: ~2/3 of revenue from its largest customers is agent-native (2026-07). Source: https://fly.io/news/fly-io-launches-computers-for-agents/
- GitHub Copilot: 55% of Copilot monthly users use agent features (2026-09). Source: https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/
- Vercel: >50% of deployments started by coding agents (2026-09). Source: https://vercel.com/blog/agentic-infrastructure
- GitHub: >40% of pull requests started by an AI agent (2026-09). Source: https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/
- Modal: ~1/3 of revenue from agent sandboxes (2026-10). Source: https://siliconangle.com/2026/10/14/ai-cloud-startup-modal-raises-750m-at-15-75b-valuation/
- Claude Code: ~4% of public GitHub commits carry its co-author line (2026-02). Source: https://newsletter.semianalysis.com/p/claude-code-is-the-inflection-point

## AI coding

IDEs, terminal and cloud agents, app builders, and the model routers behind them.

### Cursor

AI-native fork of VS Code with in-editor and background coding agents; the fastest-growing dev tool of the cycle. Status: acquired by SpaceX (closed 2026-08-14). Last round: Acquisition by SpaceX, 2026-06 (last priced VC round: $2.3B at $29.3B, 2025-11). Valuation: $60B.

- Acquisition price: **$60B (all stock)** (2026-06-16; filing). https://www.sec.gov/Archives/edgar/data/0001181412/000162828026066880/spcx-20260930.htm
- Valuation (last VC round): **$29.3B** (2025-11; press). https://www.outlookbusiness.com/deeptech/artificial-intelligence/ai-coding-start-up-anysphere-raises-23-billion-soaring-to-293-billion-valuation
- Annualized revenue: **~$4B** (2026-05; estimate). https://sacra.com/c/cursor
- Merged agent PRs on GitHub (cumulative): **1.72M merged (94.7% of 1.82M ready PRs)** (2026-12-14 (fetched; tracker shows no timestamp); estimate). https://github.com/aavetis/PRarena
- Revenue recognized Aug 14 to Sep 30, 2026: **$608M** (2026-09; filing). https://www.sec.gov/Archives/edgar/data/0001181412/000162828026066880/spcx-20260930.htm

### Claude Code

Anthropic's terminal-first agentic coding tool (also IDE, desktop, web); the main driver of Anthropic's 2026 revenue surge. Status: product of Anthropic. Last round: Anthropic Series H ($65B at $965B post), 2026-05. Valuation: $965B.

- Claude Code run-rate revenue: **>$2.5B** (2026-02; company). https://www.anthropic.com/news/anthropic-raises-30-billion-series-g-funding-380-billion-post-money-valuation
- Share of public GitHub commits: **~4% of public commits (~135K commits/day)** (2026-02; estimate). https://newsletter.semianalysis.com/p/claude-code-is-the-inflection-point
- Anthropic company run-rate revenue: **>$47B** (2026-05; press). https://www.eweek.com/news/anthropic-965b-valuation-claude-ai-startup/
- Anthropic valuation: **$965B** (2026-05-27; press). https://www.eweek.com/news/anthropic-965b-valuation-claude-ai-startup/

### OpenAI Codex

OpenAI's coding agent across CLI, IDE extension, desktop app and cloud; increasingly used by non-developers. Status: product of OpenAI.

- Weekly active users: **5M+ WAU (6x since Feb 2026)** (2026-06-02; company). https://openai.com/index/codex-for-knowledge-work
- Codex + ChatGPT Work weekly users: **8M+ (combined)** (2026-07-14; company). https://thenewstack.io/tns-daily/july-14-2026/
- Merged agent PRs on GitHub (cumulative): **8.86M merged (91.1% of 9.73M ready PRs)** (2026-12-14 (fetched); estimate). https://github.com/aavetis/PRarena

### GitHub Copilot

Microsoft/GitHub's coding assistant, now with a cloud coding agent you assign issues to. Status: product of Microsoft (public, MSFT).

- Paid subscribers: **4.7M paid (+75% YoY)** (2026-01; company). https://techcrunch.com/2026/01/29/satya-nadella-insists-people-are-using-microsofts-copilot-ai-a-lot
- All-time users: **20M+ all-time** (2025-07; company). https://techcrunch.com/2025/07/30/github-copilot-crosses-20-million-all-time-users/
- Copilot MAU using agentic features: **55% (from 35% a year earlier); cloud agent usage +230% YoY** (2026-09; company). https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/
- Merged agent PRs on GitHub (cumulative): **1.59M merged (95.8% of 1.66M ready PRs)** (2026-12-14 (fetched); estimate). https://github.com/aavetis/PRarena

Agents: GitHub says agents started 110M pull requests in Sept 2026, more than 40% of all PRs that month; coverage flags strain on GitHub infrastructure (https://xenospectrum.com/en/github-octoverse-2026-agent-surge-infrastructure-strain/).

### Cognition (Devin + Windsurf)

Maker of the autonomous engineer Devin; bought the Windsurf IDE in July 2025. Status: independent. Last round: $2B+ at $48B, 2026-09. Valuation: $48B.

- Valuation: **$48B** (2026-09-08; press). https://siliconangle.com/2026/09/08/ai-coding-startup-cognition-raises-2b-at-48b-valuation-as-revenue-nears-900m/
- Run-rate revenue: **>$1B** (2026-09-25; company). https://cognition.com/blog/1b-run-rate
- Devin merged PRs on GitHub (cumulative): **265K merged (67.5% of 392K ready PRs)** (2026-12-14 (fetched); estimate). https://github.com/aavetis/PRarena

### Google Antigravity / Jules

Google's agentic development platform (desktop app, CLI, SDK); absorbed Gemini CLI in May 2026. Status: product of Google (public, GOOGL).

- Gemini CLI GitHub stars: **100K+ stars, 6K+ merged PRs, 'millions of users'** (2026-05-19; company). https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/
- Jules merged agent PRs (cumulative): **200K merged (83.4% of 240K ready PRs)** (2026-12-14 (fetched); estimate). https://github.com/aavetis/PRarena

### Lovable

Stockholm-based prompt-to-full-stack-app builder; the fastest software company to $100M ARR. Status: independent. Last round: Series C ($400M), 2026-08. Valuation: $13B.

- Annual run-rate revenue: **$600M+** (2026-09-24; press). https://techcrunch.com/2026/09/24/lovables-annualized-revenue-crosses-600m-as-vibe-coding-takes-off/
- Valuation: **$13.3B** (2026-08-12; press). https://www.vktr.com/ai-platforms/lovable-raises-400-million-at-133-billion-valuation/
- New projects per week: **1M/week** (2026-06; press). https://techcrunch.com/2026/06/09/lovable-says-it-has-hit-500m-in-annualized-revenue-with-1-million-new-projects-a-week/

### Replit

Browser IDE turned agent-driven app builder with built-in hosting, DBs and deploys. Status: independent. Last round: Series D ($400M), 2026-03. Valuation: $9B.

- Valuation: **$9B** (2026-03-12; press). https://siliconangle.com/2026/03/12/vibe-coding-startup-replit-closes-400m-round-9b-valuation/
- Annualized revenue: **~$525M** (2026-04; estimate). https://sacra.com/research/replit

### v0 (Vercel)

Vercel's prompt-to-UI/app builder that feeds deploys into Vercel's hosting cloud. Status: product of Vercel. Last round: Series F ($300M), 2025-09. Valuation: $9.3B.

- v0 users (cumulative): **4M+** (2026-02; estimate). https://sacra.com/research/vercel

Agents: Rauch credits AI agents for Vercel's revenue surge: agent-built apps become Vercel deploys.

### Bolt.new

In-browser full-stack app builder running on StackBlitz WebContainers. Status: independent.

- ARR: **~$40M** (2025-03; estimate). https://sacra.com/research/bolt-new
- Registered users: **5M registered** (2025-05; estimate). https://www.getpanto.ai/blog/bolt-new-statistics

### Factory

Enterprise 'Droids' coding agents that run across IDE, CLI, CI and Slack. Status: independent. Last round: $200M at $5B, 2026-09. Valuation: $5B.

- Valuation: **$5B** (2026-09-15; press). https://www.hpcwire.com/aiwire/2026/09/15/factory-raises-200m-at-5b-valuation-to-scale-enterprise-software-platform/
- Annualized revenue: **~$60M** (2026-03; estimate). https://sacra.com/research/factory

### Amp

Frontier coding agent spun out of Sourcegraph as Amp Inc. Status: independent (spun out of Sourcegraph 2025-12-02). Last round: No standalone round disclosed (Sourcegraph: $125M at $2.625B, 2021-07).

- Spin-out date: **Dec 2, 2025** (2025-12-02; company). https://ampcode.com/news/amp-inc

### Warp

Terminal rebuilt as an 'Agentic Development Environment', open-sourced in April 2026. Status: independent. Last round: Series B ($50M, Sequoia), 2023-06. Raised: $73M.

- Agents run daily: **2M agents/day; 15x revenue growth** (2025-07; company). https://www.warp.dev/blog/agentic-development-environment-two-million-agents
- Total funding: **$73M** (2023-06; estimate). https://sacra.com/c/warp

### Cline

Open-source, bring-your-own-model coding agent for VS Code and other editors. Status: independent (CB Insights lists an unconfirmed Jan 2026 'reverse acqui-hire'). Last round: Seed + Series A ($32M), 2025-07. Raised: $32M.

- Installs: **5M+ (third parties cite 8-11M by late 2026)** (2026-01; company). https://cline.bot/blog/5m-installs-1m-open-source-grant-program
- ARR: **~$5M** (2025-08; estimate). https://sacra.com/c/cline

### Kilo Code

Open-source VS Code/JetBrains coding agent co-founded by GitLab's ex-CEO; a top OpenRouter app by tokens. Status: independent (one unconfirmed report of an Anaconda acquisition, 2026-07). Last round: Seed ($8M), 2025-12. Raised: $8M.

- Seed funding: **$8M** (2025-12-10; company). https://www.businesswire.com/news/home/20251210195261/en
- Tokens processed (cumulative): **40T+ tokens; 3M+ downloads** (2026 (mid-year); estimate). https://rywalker.com/research/kilo

### Augment Code

Context-engine coding agent aimed at large enterprise codebases. Status: independent. Last round: Series B ($227M), 2024-04. Raised: $252M.

- Total funding: **$252M** (2024-04; company). https://www.augmentcode.com/blog/augment-inc-raises-227-million
- ARR: **~$20M** (2025-10; estimate). https://redreamality.com/ja/garden/questions/augment-code-investor-breakdown/

### Zed

High-performance Rust code editor with built-in agents and the Agent Client Protocol. Status: independent. Last round: Series B ($32M, Sequoia), 2025-08. Raised: $42M.

- Monthly active developers: **150K MAD** (2025-08; company). https://sequoiacap.com/article/partnering-with-zed-the-ai-powered-code-editor-built-from-scratch/
- Total funding: **>$42M** (2025-08-20; company). https://www.businesswire.com/news/home/20250820782241/en

### OpenRouter

Unified API and router across hundreds of LLMs; programming is its largest workload. Status: independent.

- Weekly tokens: **250T tokens/week** (2026-11 (last full week); company). https://openrouter.ai/state-of-ai-2026.md
- Tokens processed (12 months): **3.13 quadrillion (25x YoY)** (2025-12 to 2026-11; company). https://openrouter.ai/state-of-ai-2026.md
- Programming share of tokens: **>50% (from 11% at start of 2025)** (2025-12; press). https://dataconomy.com/?p=90673
- Anthropic share of coding spend: **39% (76% at Jan peak)** (2026-11-09 (week); company). https://openrouter.ai/state-of-ai-2026.md

## Source control, CI & review

Where agent output gets checked: repos, CI runners, build caches and AI code review.

### GitHub

Dominant code host; Actions is the default CI for most repos. Status: acquired by Microsoft (2018).

- GitHub Actions jobs per year: **45.4B (124M/day)** (2025-10 to 2026-09; company). https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/
- GitHub Actions minutes per year: **11.5B** (2024-09 to 2025-08; company). https://github.blog/news-insights/octoverse/octoverse-a-new-developer-joins-github-every-second-as-ai-leads-typescript-to-1/
- Merged pull requests per year: **1.3B (3.5M/day)** (2025-10 to 2026-09; company). https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/
- Commits per year: **34.3B** (2025-10 to 2026-09; company). https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/
- Share of PRs started by an AI agent: **>40%** (2026-09; company). https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/
- Developers on GitHub: **225M+** (2026-09; company). https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/
- Hosted runner price cut: **up to ~39-40% cheaper** (2026-01-01; company). https://github.blog/changelog/2025-12-16-coming-soon-simpler-pricing-and-a-better-experience-for-github-actions/

Agents: Actions jobs grew ~3.2x in a year (14.0B to 45.4B) while agent-started PRs rose from 17% to over 40% of all PRs between March and September 2026.

### Blacksmith

Drop-in faster, cheaper GitHub Actions runners on bare-metal gaming CPUs. Status: independent. Last round: Series C ($66M, Sequoia), 2026-10. Raised: $125M. Valuation: $1B.

- CI jobs per week: **>90M/week** (2026-10; company). https://www.blacksmith.sh/blog/series-c
- Customers: **10,000+** (2026-10; press). https://siliconangle.com/2026/10/21/code-testing-startup-blacksmith-becomes-a-unicorn-after-raising-66m-in-series-c-funding/
- Annualized revenue: **~$50M** (2026-07; estimate). https://sacra.com/research/software-factory-ci-bottleneck/
- Series B valuation: **$550M** (2026-08 (raised 2026-03); press). https://siliconangle.com/2026/08/12/blacksmith-raises-45m-aid-ai-code-validation-agentic-development-grows/

Agents: A single frontier-model launch in July 2026 lifted Blacksmith's CI volume more than 40% in one day, and Anthropic's validation workload grew 25x+ in six months (SiliconANGLE).

### CodeRabbit

Most widely installed AI pull-request reviewer. Status: independent. Last round: Series C ($143M), 2026-08. Valuation: $1.5B.

- ARR: **$100M** (2026-11; company). https://coderabbit.ai/blog/coderabbit-100-million-arr
- PRs reviewed per week: **3M+/week** (2026-11; company). https://coderabbit.ai/blog/coderabbit-100-million-arr
- Customers: **20,000+** (2026-11; company). https://coderabbit.ai/blog/coderabbit-100-million-arr
- Valuation: **$1.5B** (2026-08; press). https://www.financialcontent.com/article/bizwire-2026-8-12-coderabbit-raises-143-million-at-15-billion-valuation-and-introduces-agentic-change-management

Agents: CodeRabbit says weekly PRs across its tracked users rose 128% YoY as coding agents produce more and larger PRs.

### GitLab

All-in-one DevSecOps platform, main GitHub alternative. Status: public (GTLB). Last round: IPO, 2021-10.

- Quarterly revenue: **$293.6M (+20% YoY)** (Q3 FY27 (quarter ended 2026-10-31); filing). https://finviz.com/news/428815/gitlab-reports-third-quarter-fiscal-year-2027-financial-results
- FY27 revenue guidance: **$1.156-1.158B** (2026-12-01; press). https://www.fool.com/investing/2026/12/02/why-gitlab-stock-skyrocketed-today/

### Harness

Enterprise 'AI for everything after code': CI/CD, feature flags, security, cost. Status: independent. Last round: Series E ($240M, Goldman Sachs Alternatives), 2025-12. Raised: $570M. Valuation: $5.5B.

- ARR: **>$250M (50%+ YoY)** (2025; company). https://www.harness.io/press-and-news/harness-announces-240m-financing-round-led-by-goldman-sachs
- Valuation: **$5.5B** (2025-12; press). https://techcrunch.com/2025/12/11/harness-hits-5-5b-valuation-with-240m-to-automate-ais-after-code-gap

### Greptile

AI code reviewer with full-codebase context; customers include Nvidia and Coinbase. Status: independent. Last round: Series B ($50M, Menlo), 2026-10. Valuation: $750M.

- Share of GitHub PRs reviewed: **>1% of all GitHub PRs daily** (2026-10; company). https://www.greptile.com/blog/series-b
- Valuation: **$750M** (2026-10; press). https://runtimewire.com/article/greptile-raises-50m-series-b-at-750m-valuation

Agents: Pitches itself as the review layer that every coding agent's output is run through.

### Graphite

Stacked-diff code review and AI reviewer, used by Shopify, Snowflake, Figma. Status: acquired by Cursor (Anysphere) (announced 2025-12-19).

- Acquisition: **Acquired by Cursor, terms undisclosed** (2025-12-19; press). https://techcrunch.com/2025/12/19/cursor-continues-acquisition-spree-with-graphite-deal

Agents: Cursor bought Graphite because review became the bottleneck once AI sped up writing code; GitHub shipped its own stacked PRs in July 2026 (264K+ devs by Sept).

### Depot

Fast remote Docker builds, GitHub Actions runners, and its own Depot CI engine. Status: independent. Last round: Series A ($10M, Felicis/YC/Pioneer), 2026-03. Raised: $14M.

- Builds accelerated in 2025: **100M+** (2025; company). https://depot.dev/blog/depot-2025-recap
- Total funding: **$14.1M** (2026-03; estimate). https://sacra.com/c/depot/

Agents: Depot launched agent sandboxes and pitches Depot CI as built for autonomous agents (Series A post).

### Namespace

High-performance runners for GitHub Actions, GitLab, CircleCI plus build caching and agent compute. Status: independent. Last round: Series B ($42M, Scale Venture Partners), 2026-10. Raised: $65M.

- Total funding: **$65M** (2026-10; estimate). https://sacra.com/c/namespace/
- Customers: **hundreds of engineering orgs** (2026-03; press). https://nea.com/blog/namespace-cicd-is-dead-agents-need-computers

Agents: Its lead investor frames the thesis as 'CI/CD is dead, agents need computers', but no load figure is given.

### RWX

Agentic CI/CD platform with content-based caching (formerly Mint). Status: independent. Last round: Series A ($12M, Hyde Park), 2026-08.

- Series A: **$12M** (2026-08; company). https://www.rwx.com/blog/series-a

### Buildkite

Hybrid CI used by large AI labs and monorepo shops; now selling per-second hosted agents. Status: independent. Raised: $53M.

- Total funding: **$53M** (2026-12; estimate). https://sacra.com/research/software-factory-ci-bottleneck/
- Hosted agent price: **$0.004/vCPU-min** (2026-12; estimate). https://sacra.com/research/software-factory-ci-bottleneck/

Agents: Exposing more setup and troubleshooting via API/MCP to make headless CI usable by agents (InfoQ, Oct 2026).

### CircleCI

Long-running cloud CI vendor; no new round since 2021. Status: independent. Last round: Series F ($100M), 2021-05. Raised: $315M. Valuation: $1.7B.

- Total funding: **$315M** (2021-05; estimate). https://sacra.com/c/circleci

### Nx

Monorepo build tool with remote caching and Nx Cloud distributed CI agents. Status: independent.

- CI speedup vs GitHub Actions (vendor benchmark): **10.6x faster, 79% less compute** (2026; company). https://nx.dev/blog/nx-cloud-ci-public-beta

Agents: Nx's 2026 roadmap says 2026 is the year Nx becomes infrastructure for autonomous AI agents; no usage figure published.

### Qodo

Multi-agent code review and governance (formerly CodiumAI). Status: independent. Last round: Series B ($70M, Qumra), 2026-03. Raised: $120M.

- Total funding: **$120M** (2026-03; press). https://www.techcrunch.com/2026/03/30/qodo-bets-on-code-verification-as-ai-coding-scales-raises-70m/

### Socket

Detects malicious and risky open-source packages before they enter the codebase. Status: independent. Last round: Series C ($60M, Thrive), 2026-05. Raised: $125M. Valuation: $1B.

- Valuation: **$1B** (2026-05; company). https://socket.dev/blog/socket-raises-60m-series-c-press-release

Agents: Raise framed around securing AI-generated code (Pulse2, May 2026).

### Snyk

Developer-first application security scanning; growth has slowed. Status: independent. Last round: Series G, 2021 ($8.5B). Valuation: $8.5B.

- ARR: **$326M (+7% YoY)** (2026-02; estimate). https://sacra.com/research/snyk-at-326m-arr-growing-7-yoy/

## Databases & backend

Databases, auth, email and workflow engines that apps get wired into.

### Supabase

Open-source Postgres platform (db, auth, storage, edge functions); default backend for Lovable, Bolt and other vibe-coding tools. Status: independent. Last round: Series F, $500M at $10B pre-money ($10.5B post), 2026-06; then $150M led by GIC, 2026-10. Valuation: $11B.

- Developers on platform: **13M+** (2026-10; company). https://www.prnewswire.com/news-releases/supabase-announces-150m-in-new-funding-and-turso-acquisition-302896752.html
- New users per month: **1M+/mo** (2026-10; company). https://www.prnewswire.com/news-releases/supabase-announces-150m-in-new-funding-and-turso-acquisition-302896752.html
- Databases created per month: **4M/month** (2026-10; company). https://www.prnewswire.com/news-releases/supabase-announces-150m-in-new-funding-and-turso-acquisition-302896752.html
- Share of new databases created by AI agents/tools: **70%** (2026-10; company). https://www.prnewswire.com/news-releases/supabase-announces-150m-in-new-funding-and-turso-acquisition-302896752.html
- Database launch growth: **+600% YoY** (2026-06; company). https://supabase.com/blog/series-f
- ARR: **~$170M** (2026-05; estimate). https://sacra.com/research/supabase-170m-year-growing-221-yoy/

Agents: Supabase says 70% of its ~4M new databases a month are now created by agents or AI tools (Claude Code, Codex, Lovable, Bolt, Replit), up from >60% in June 2026; it bought Turso in Oct 2026 to serve per-agent databases.

### Neon

Serverless, branchable Postgres that spins up in under a second; backs Replit Agent and other agent platforms. Status: acquired by Databricks (announced 2025-05, ~$1B). Last round: Acquisition by Databricks, 2025-05 (~$1B reported). Valuation: $1B.

- Acquisition price: **~$1B** (2025-05; press). https://finance.yahoo.com/news/databricks-buy-open-source-database-120751104.html
- Share of databases created by AI agents: **>80%** (2025-05; company). https://www.databricks.com/blog/databricks-neon
- Databases created per day from Replit alone: **50-70K/day** (2026-10; company). https://workos.com/blog/init-fireside-recap-nikita-shamgunov-neon-databricks
- Driver downloads per week: **~5M/wk** (2026-10; company). https://workos.com/blog/init-fireside-recap-nikita-shamgunov-neon-databricks
- Revenue growth since acquisition: **>10x** (2026-10; company). https://workos.com/blog/init-fireside-recap-nikita-shamgunov-neon-databricks

Agents: Neon was the first database to publish agent share: over 80% of its databases were created by AI agents by May 2025, and Replit alone now drives an estimated 50-70K databases a day.

### Temporal

Open-source durable execution engine; the reliability layer for long-running AI agents (OpenAI, Snap). Status: independent. Last round: Series E $550M at $12.55B co-led by Lightspeed, 2026-09. Raised: $1.2B. Valuation: $13B.

- Billable actions on Temporal Cloud in August 2026: **1.9T/mo (+350% YoY)** (2026-08; company). https://temporal.io/blog/temporal-raises-usd550m-series-e-at-usd12-55b-valuation-ai
- Paying customers: **4,300+ (+139% YoY)** (2026-09; company). https://temporal.io/blog/temporal-raises-usd550m-series-e-at-usd12-55b-valuation-ai
- Open-source installs: **43M+** (2026-09; company). https://temporal.io/blog/temporal-raises-usd550m-series-e-at-usd12-55b-valuation-ai
- Net dollar retention: **>200%** (2026-09; company). https://temporal.io/blog/temporal-raises-usd550m-series-e-at-usd12-55b-valuation-ai
- Valuation: **$12.55B** (2026-09; company). https://temporal.io/blog/temporal-raises-usd550m-series-e-at-usd12-55b-valuation-ai

Agents: OpenAI's Temporal usage grew 60x in under a year; 1.86T of 9.1T lifetime actions (as of Feb 2026) came from AI-native companies (https://temporal.io/blog/temporal-raises-usd300m-series-d-at-a-usd5b-valuation).

### MongoDB Atlas

MongoDB's cloud database service, ~77% of MongoDB revenue. Status: public (NASDAQ: MDB). Last round: Public.

- Total quarterly revenue (Q3 FY27): **$781.7M (+24% YoY)** (2026-10; filing). https://finviz.com/news/428783/mongodb-inc-announces-third-quarter-fiscal-2027-financial-results
- Atlas quarterly revenue: **~$605M (+29% YoY)** (2026-10; press). https://www.zacks.com/stock/news/3038860/mdb-q3-earnings-beat-estimates-on-atlas-ea-strength-outlook-raised
- Customers: **71.9K** (2026-10; filing). https://finviz.com/news/428783/mongodb-inc-announces-third-quarter-fiscal-2027-financial-results
- FY27 revenue guidance: **$3.055-3.060B** (2026-12; filing). https://finviz.com/news/428783/mongodb-inc-announces-third-quarter-fiscal-2027-financial-results

### Convex

TypeScript-native reactive database plus backend functions, pitched as the backend for agent-written software. Status: independent. Last round: Series B $57M led by Insight Partners, 2026-08. Raised: $111M.

- Applications powered: **~2M** (2026-08; press). https://siliconangle.com/2026/08/04/convex-reels-57m-ai-optimized-application-backend/
- Total funding: **$110.5M** (2026-08; press). https://siliconangle.com/2026/08/04/convex-reels-57m-ai-optimized-application-backend/

Agents: Convex positions its Series B explicitly around agent-written software; no agent share of apps disclosed.

### Turso

SQLite-based (libSQL) database built for very high counts of small, per-user or per-agent databases. Status: acquired by Supabase (2026-10). Last round: Acquired by Supabase, 2026-10 (terms undisclosed).

- Acquisition announced: **Oct 2, 2026** (2026-10; company). https://www.prnewswire.com/news-releases/supabase-announces-150m-in-new-funding-and-turso-acquisition-302896752.html

Agents: Supabase bought Turso specifically for on-demand per-agent databases (customers include Mastra, CTO.new).

### PlanetScale

High-performance managed MySQL and Postgres, now adding sharded Postgres (Neki). Status: independent. Last round: Series C $50M, 2021-11. Raised: $105M.

- Total funding: **$105M** (2021-11; estimate). https://sacra.com/c/planetscale/

Agents: No sourced agent-share figure; product news in 2026 includes Neki sharded Postgres (Sept 2026) and a Stripe Projects partnership.

### Firebase

Google's BaaS (Firestore, Auth, Hosting) now tied into AI Studio and Antigravity for prompt-to-app building. Status: part of Google (acquired 2014).

- Firebase Studio workspaces created in first ~month: **1.5M+** (2025-05; company). https://firebase.blog/posts/2025/05/studio-updates-from-io

Agents: At I/O 2026 Google made Agent Skills for Firebase default in Android Studio and wired Firebase into AI Studio's one-prompt full-stack builds (https://firebase.blog/posts/2026/05/google-io-2026-announcements).

### Clerk

Drop-in auth and user management for React/Next.js, now pushing agent identity. Status: independent. Last round: Series C $50M led by Menlo and Anthropic's Anthology Fund, 2025.

- Series C: **$50M** (2025-10; company). https://clerk.com/blog/series-c
- Managed end users: **200M+** (2025-10; estimate). https://yespress.io/clerk-com

Agents: Clerk's Series C is framed around agent identity, co-led by Anthropic's Anthology Fund.

### WorkOS

APIs that make apps enterprise-ready; auth for most leading AI labs and AI apps. Status: independent. Last round: Series C $100M at $2B led by Meritech and Sapphire, 2026-03. Valuation: $2B.

- Valuation: **$2B** (2026-03; company). https://workos.com/blog/series-c
- ARR: **~$100M** (2026-10; estimate). https://sacra.com/chat/h/60fe437f-06f7-4193-be39-20fa17ffd514/
- API requests: **Billions/mo** (2026-03; company). https://workos.com/blog/series-c

Agents: WorkOS's customer list is dominated by AI labs and AI apps, which drove its valuation doubling in 2026.

### Resend

Developer-first email API (and React Email), widely used by vibe-coded apps. Status: independent. Last round: Series A $18M led by a16z, 2024-12. Raised: $21M.

- Users: **1M** (2025-12; company). https://resend.com/blog/1-million-users
- Emails sent per day: **Tens of millions/day** (2025-12; company). https://resend.com/blog/1-million-users
- Revenue growth 2025: **5x** (2025-12; company). https://resend.com/blog/1-million-users
- Weekly npm downloads: **1.4M/wk** (2025-12; company). https://resend.com/blog/1-million-users

### Inngest

Event-driven durable functions and AgentKit for TypeScript developers. Status: independent. Last round: Series A $21M led by Altimeter, 2025-09.

- Series A: **$21M** (2025-09; company). https://inngest.com/blog/announcing-inngest-series-a
- Executions per day: **100M+/day** (2026; estimate). https://yespress.io/inngest

### Trigger.dev

Open-source background jobs and long-running AI agent runtime for TypeScript. Status: independent. Last round: Series A $16M led by Standard Capital, 2025-12.

- Developers: **30K+** (2025-12; company). https://trigger.dev/blog/series-a
- Agent runs per month: **Hundreds of millions/mo** (2025-12; company). https://trigger.dev/blog/series-a
- Series A: **$16M** (2025-12; company). https://trigger.dev/blog/series-a

Agents: Trigger.dev repositioned around running AI agents, executing hundreds of millions of agent runs a month.

## Hosting, compute & agent infra

Where the code runs: app hosting, serverless compute, and sandboxes and browsers built for agents.

### Vercel

Next.js creator's serverless hosting platform, plus the v0 app builder, now selling itself as the 'AI Cloud'. Status: independent. Last round: Series F, 2025-09. Valuation: $9.3B.

- Share of deployments initiated by coding agents: **>50%** (2026-09; company). https://vercel.com/blog/agentic-infrastructure
- Share of apps on Vercel that came from agents (CEO): **30%** (2026-04; press). https://techcrunch.com/2026/04/13/vercel-ceo-guillermo-rauch-signals-ipo-readiness-as-ai-agents-fuel-revenue-surge/
- Revenue run rate: **$500M+** (2026-07; company). https://www.financialcontent.com/article/bizwire-2026-8-6-vercel-appoints-amit-agarwal-standard-template-labs-ceo-and-former-datadog-president-to-board-of-directors
- Series F valuation: **$9.3B** (2025-09; company). https://www.businesswire.com/news/home/20250930898216/en/Vercel-Closes-Series-F-at-%249.3B-Valuation-to-Scale-the-AI-Cloud

Agents: Vercel says coding agents started over 30% of its deployments in April 2026 and more than 50% by September; Sacra puts Claude Code at 75% of agent deploys in April.

### Netlify

Web hosting and deploy platform that has become the default host behind vibe-coding tools like Bolt. Status: independent.

- ARR (expected, end of 2026): **$130M (forecast)** (2026-11; company). https://www.netlify.com/press/netlify-unveils-new-ai-app-building-experience-as-annual-recurring-revenue-approaches-130-million
- New projects created per week: **1M+** (2026-11; company). https://www.netlify.com/press/netlify-unveils-new-ai-app-building-experience-as-annual-recurring-revenue-approaches-130-million
- Developers and teams on platform: **10M+** (2026-03; company). https://www.netlify.com/press/netlify-turns-ai-prompts-into-production-ready-software
- New sites per day from AI codegen platforms: **10K+** (2025-03; company). https://www.netlify.com/blog/why-netlify-is-the-1-platform-for-ai-deployments/

Agents: Netlify reports over 10,000 sites a day from AI codegen tools (about 6,600 from Bolt), and in November 2026 it was adding 1M+ projects a week.

### Cloudflare Workers

Isolate-based serverless compute, storage and AI inference running on Cloudflare's global network. Status: public (NYSE: NET).

- Developers building on Cloudflare: **10M+** (2026-10; company). https://www.financialcontent.com/article/bizwire-2026-10-20-more-than-10-million-developers-are-building-on-cloudflare
- New paying customers added in Q3: **158K+** (2026-09; press). https://ppc.land/cloudflare-revenue-gains-39-to-782-5m-fastest-growth-in-nearly-four-years/
- Quarterly revenue (whole company): **$782.5M** (2026-09; filing). https://ppc.land/cloudflare-revenue-gains-39-to-782-5m-fastest-growth-in-nearly-four-years/
- Acquisitions (dev tooling): **VoidZero ($164.2M, Jun 2026); Deno ($26.5M, Oct 2026)** (2026-10; filing). https://ppc.land/cloudflare-revenue-gains-39-to-782-5m-fastest-growth-in-nearly-four-years/

Agents: Management tied the Q3 2026 beat to Workers and agentic workloads, including an $11M one-year Workers contract with an AI company.

### Modal

Serverless Python cloud for GPU inference, training and batch jobs, with sandboxes for agent code. Status: independent. Last round: Series D, 2026-10. Raised: $1.2B. Valuation: $16B.

- Annualized revenue: **>$1B** (2026-10; press). https://siliconangle.com/2026/10/14/ai-cloud-startup-modal-raises-750m-at-15-75b-valuation/
- Sandboxes share of revenue: **nearly 1/3** (2026-10; press). https://siliconangle.com/2026/10/14/ai-cloud-startup-modal-raises-750m-at-15-75b-valuation/
- Series D valuation: **$15.75B** (2026-10; press). https://siliconangle.com/2026/10/14/ai-cloud-startup-modal-raises-750m-at-15-75b-valuation/

Agents: Sandboxes for agent-run code made up nearly a third of Modal's $1B+ run rate as of October 2026.

### E2B

Open-source Firecracker micro-VM sandboxes where AI agents run code. Status: independent. Last round: Series A, 2025-07. Raised: $32M.

- Cumulative sandboxes started: **3B** (2026-11; press). https://www.lupa.cz/aktuality/prvni-miliarda-jim-trvala-tri-roky-ta-posledni-jen-mesic-ceska-ai-firma-zacina-rust-exponencialnim-tempem/
- Sandboxes started per month (latest): **~1B** (2026-11; press). https://www.lupa.cz/aktuality/prvni-miliarda-jim-trvala-tri-roky-ta-posledni-jen-mesic-ceska-ai-firma-zacina-rust-exponencialnim-tempem/
- ARR: **~$120M** (2026-10; press). https://www.lupa.cz/aktuality/prvni-miliarda-jim-trvala-tri-roky-ta-posledni-jen-mesic-ceska-ai-firma-zacina-rust-exponencialnim-tempem/
- Fortune 100 companies signed up: **94%** (2026-11; company). https://e2b.dev/about

Agents: Every E2B sandbox is started by an agent. Launches went from about three years for the first billion to about one month for the third.

### Daytona

Fast-start, stateful sandboxes ('a computer for every agent') used by AI labs for RL and coding agents. Status: independent. Last round: Series B, 2026-10. Raised: $91M. Valuation: $1B.

- Revenue run rate: **$100M** (2026-11; estimate). https://www.arr.club/research/how-daytona-went-from-1m-to-100m-in-four-quarters
- Sandboxes per day (largest customer): **~850K** (2026; estimate). https://www.arr.club/research/how-daytona-went-from-1m-to-100m-in-four-quarters
- Series B valuation: **$1B** (2026-10; press). https://techstartups.com/2026/10/20/daytona-raises-60m-at-1b-valuation-to-provide-ai-agent-infrastructure-to-openai-anthropic-and-others/

Agents: Daytona's revenue rose about 25x in 2026 on sandbox demand from AI labs and coding-agent companies.

### Railway

Deploy-anything cloud on Railway's own hardware, adding sandboxes for agents. Status: independent. Last round: Series B, 2026-01. Raised: $124M.

- Builds per month: **50M+** (2026-05; estimate). https://sacra.com/c/railway
- Users: **2M+** (2026-01; press). https://pulse2.com/railway-100-million-series-b/
- ARR: **~$100M** (2026-09; estimate). https://sacra.com/c/railway
- Series B: **$100M** (2026-01; press). https://siliconangle.com/2026/01/22/intelligent-cloud-infrastructure-startup-railway-gets-100m-simplify-application-deployment/

### Render

Heroku-style managed cloud for web services, workers and databases, positioning as the runtime for AI apps and agents. Status: independent. Last round: Series C extension, 2026-02. Raised: $258M. Valuation: $1.5B.

- Developers on platform: **4.5M+** (2026-02; press). https://siliconangle.com/2026/02/17/render-raises-another-100m-ai-optimized-cloud-platform/
- Series C extension valuation: **$1.5B** (2026-02; press). https://venturebeat.com/business/render-raises-100-million-series-c-extension-at-15-billion-valuation-to-build-the-cloud-for-ai-native-software

### Fly.io

Global micro-VM cloud (Fly Machines) that has pivoted to 'Sprites': persistent computers for AI agents. Status: independent. Last round: Series D, 2026-07.

- Customers: **37K+** (2026-07; company). https://fly.io/news/fly-io-launches-computers-for-agents/
- Agent-native share of revenue from largest customers: **~2/3** (2026-07; company). https://fly.io/news/fly-io-launches-computers-for-agents/
- Series D: **$25M** (2026-07; company). https://fly.io/news/fly-io-launches-computers-for-agents/

Agents: Agent-native companies are now about two-thirds of revenue among Fly.io's largest customers, and that revenue grew nearly 12x in a year.

### DigitalOcean

Developer-focused public cloud whose App Platform PaaS and GPU inference business are courting Heroku refugees and AI startups. Status: public (NYSE: DOCN).

- Total ARR: **~$1.28B** (2026-09; filing). https://www.sec.gov/Archives/edgar/data/0001582961/000162828026069125/a2026-q3dopressrelease.htm
- AI customer ARR: **$376M** (2026-09; filing). https://www.sec.gov/Archives/edgar/data/0001582961/000162828026069125/a2026-q3dopressrelease.htm

### Browserbase

Headless browser infrastructure (plus the Stagehand framework) for AI agents and automation. Status: independent. Last round: Series B, 2025-06. Raised: $68M. Valuation: $300M.

- Browser sessions per month: **35M+** (2026-11; estimate). https://sacra.com/research/browserbase
- Customers: **~10K** (2026-11; estimate). https://sacra.com/research/browserbase
- Annualized revenue: **~$45M** (2026-10; estimate). https://sacra.com/research/browserbase

### Kernel

Cloud browser infrastructure for agents, with identity, auth and payments. Status: independent. Last round: Series B, 2026-12. Raised: $82M. Valuation: $600M.

- Series B valuation: **$600M** (2026-12; press). https://theaiinsider.tech/2026/12/04/kernel-raises-60m-series-b-led-by-lightspeed-to-build-the-best-infrastructure-layer-for-ai-agents-to-use-the-internet/
- Customers: **4K+** (2026-12; press). https://theaiinsider.tech/2026/12/04/kernel-raises-60m-series-b-led-by-lightspeed-to-build-the-best-infrastructure-layer-for-ai-agents-to-use-the-internet/

### Runloop

Enterprise devboxes and benchmarking infrastructure for AI coding agents. Status: independent. Last round: Seed, 2025-07. Raised: $7M.

- Seed round: **$7M** (2025-07; company). https://www.runloop.ai/press/runloop-raises-7m-seed-round-to-bring-enterprise-grade-infrastructure-to-ai-coding-agents

### Northflank

Developer platform that deploys workloads, databases, GPUs and sandboxes on its own cloud or the customer's. Status: independent. Last round: Series A, 2024-11. Raised: $25M.

- Total funding: **$24.9M** (2024-11; estimate). https://www.cbinsights.com/company/northflank/financials

### Heroku

The original developer PaaS, owned by Salesforce, now in maintenance mode. Status: acquired by Salesforce (2010).

- Moved to 'sustaining engineering' (no new features, no new enterprise contracts): **Feb 6, 2026** (2026-02; press). https://www.theregister.com/2026/02/09/heroku_freeze/

## Observability & registries

Monitoring, analytics, flags, LLM tracing, and the package registries every build pulls from.

### Datadog

Cloud monitoring, APM, logs, security and LLM observability in one SaaS platform. Status: public (NASDAQ: DDOG). Last round: IPO, 2019-09.

- Quarterly revenue (Q3 2026): **$1.20B (+35% YoY)** (2026-09; filing). https://www.sec.gov/Archives/edgar/data/0001561550/000162828026069792/ex-991x20260930x8k.htm
- FY2026 revenue guidance: **$4.515-4.525B** (2026-11; filing). https://www.sec.gov/Archives/edgar/data/0001561550/000162828026069792/ex-991x20260930x8k.htm
- Customers with ARR >= $100K: **~4,860 (+20% YoY)** (2026-09; filing). https://www.sec.gov/Archives/edgar/data/0001561550/000162828026069792/ex-991x20260930x8k.htm
- AI customers on platform: **850+** (2026-09; press). https://finviz.com/news/415590/datadog-reports-35-revenue-growth-to-12-billion-in-q3-2026-and-issues-full-year-guidance
- Share of customers using an AI product: **~1/3** (2026-09; press). https://zacks.com/stock/news/3024408/ddog-q3-earnings-call-highlights-ai-growth-and-customer-renewals

Agents: AI-native customers scaled fast enough that several renewed early at lower unit prices, a short-term revenue headwind; growth excluding AI customers was in the high-20% range (Q3 2026 call, per Zacks/StockStory), and the AI-native revenue share was not found in sources.

### npm

GitHub-owned JavaScript package registry. Status: acquired by GitHub/Microsoft (2020).

- Downloads per month (Oct 2026): **1.27T** (2026-10; company). https://api.npmjs.org/downloads/range/2026-10-01:2026-10-31
- Downloads per month (Oct 2025): **424B** (2025-10; company). https://api.npmjs.org/downloads/range/2025-10-01:2025-10-31
- Weekend/weekday download ratio: **47% (was 23-29% for 25 quarters)** (2026-11; estimate). https://dev.to/notaflightrisk/npm-stopped-taking-weekends-3n18
- Downloads in 2025: **7.97T** (2025; estimate). https://commandlinux.com/statistics/package-manager-downloads-npm-pypi-cargo/

Agents: npm downloads roughly 2.4x'd in a year to ~1T/month and stopped dipping on weekends, which the analyst links (unproven) to AI coding agents, AI app builders like Lovable, and Linux CI/sandboxes.

### PyPI

Python Software Foundation's package index. Status: nonprofit (PSF).

- Requests per day: **6B+** (2026-08; company). https://blog.pypi.org/posts/2026-08-14-how-aws-powers-pypi-and-the-psf/
- Package egress per day: **~10 PB/day** (2026-08; company). https://blog.pypi.org/posts/2026-08-14-how-aws-powers-pypi-and-the-psf/
- Total requests served in 2025: **2.56T** (2025; company). https://blog.pypi.org/posts/2025-12-31-pypi-2025-in-review
- Downloads in 2025: **~805B (+51% YoY), ~67B/month** (2025; estimate). https://commandlinux.com/statistics/package-manager-downloads-npm-pypi-cargo/

### Docker Hub

Docker's public container image registry. Status: independent (Docker Inc.).

- Image pulls per month: **20B** (2026; company). https://hub.docker.com/publisher-program
- Image downloads per month (brief): **26B+ from 29M unique IPs** (unknown; company). https://www.docker.com/solution-briefs/docker-hub-where-development-happens/

### Hugging Face

The main hub for open-weight models, datasets and Spaces. Status: independent.

- Public models: **~3.0M** (2026-08; press). https://techjacksolutions.com/ai-brief/hugging-face-summer-2026-datasets-hit-1-million-85-6-percent/
- Users: **13M** (2025; company). https://huggingface.co/blog/huggingface/state-of-os-hf-spring-2026
- Download share of top 200 models: **49.6%** (2025; company). https://huggingface.co/blog/huggingface/state-of-os-hf-spring-2026
- Chinese models' share of downloads: **41%** (2025; company). https://huggingface.co/blog/huggingface/state-of-os-hf-spring-2026

### Grafana Labs

Grafana dashboards plus Loki/Tempo/Mimir and Grafana Cloud. Status: independent. Last round: Series E (~$250M), 2026-03. Valuation: $9B.

- ARR: **$400M+** (2025-09; company). https://grafana.com/about/press/2025/09/30/grafana-labs-surpasses-400m-arr-and-7000-customers-gains-new-investors-to-accelerate-global-expansion/
- Customers: **7,000+** (2025-09; company). https://grafana.com/about/press/2025/09/30/grafana-labs-surpasses-400m-arr-and-7000-customers-gains-new-investors-to-accelerate-global-expansion/
- Valuation (reported): **~$9B** (2026-02; press). https://siliconangle.com/2026/02/13/grafana-labs-reportedly-raising-funding-9b-valuation/
- ARR (estimate): **~$605M** (2026-08; estimate). https://sacra.com/research/grafana-labs

### Sentry

Developer-first error tracking, tracing and AI debugging (Seer agent). Status: independent. Last round: Series E ($90M), 2022-05. Raised: $217M. Valuation: $3B.

- Developers using Sentry: **4M+** (2026-04; company). https://sentry.io/about/press-releases/sentry-launches-seer-agent/
- Organizations: **150K** (2026-04; company). https://sentry.io/about/press-releases/sentry-launches-seer-agent/
- Valuation at last round: **>$3B** (2022-05; press). https://www.businesswire.com/news/home/20220504005222/en
- ARR (estimate): **~$128M** (2023-12; estimate). https://sacra.com/research/sentry-revenue-users-growth-valuation/

Agents: Sentry repositioned around Seer, an AI debugging agent extended to local dev and code review (2026-01) and Seer Agent (beta 2026-04, GA per Sentry blog 2026-12); no usage volume disclosed.

### PostHog

Open-source product analytics, session replay, feature flags, experiments and LLM analytics. Status: independent. Last round: Series E ($75M), 2025-09. Valuation: $1.4B.

- Valuation (Series D): **$920M** (2025-06; press). https://builtin.com/articles/posthog-raises-70m-series-d-20250616
- Valuation (Series E, reported): **~$1.4B** (2025-09; estimate). https://sacra.com/research/58m-year-hedgehog-of-product-analytics/
- Revenue 2026 (estimate): **~$58M (+~112% YoY)** (2026; estimate). https://sacra.com/research/58m-year-hedgehog-of-product-analytics/

### LaunchDarkly

Feature management and experimentation, now pitched as runtime control for AI agents. Status: independent.

- ARR: **$200M+ (+25% YoY)** (2026-08; company). https://www.financialcontent.com/article/gnwcq-2026-8-6-launchdarkly-surpasses-200-million-in-arr-as-demand-for-runtime-control-accelerates
- Flag evaluations per day: **50T+** (2026-08; press). https://cfotech.news/story/launchdarkly-tops-usd-200-million-arr-as-ai-demand-grows
- Customers: **5,500+** (2026; estimate). https://confidence.spotify.com/comparisons/what-is-launchdarkly

Agents: LaunchDarkly frames its 2026 ARR milestone around demand for runtime control of AI agents and AI features (press coverage, 2026-08).

### Amplitude

Digital analytics, experimentation and (since 2026) the Statsig platform. Status: public (NASDAQ: AMPL). Last round: Direct listing, 2021-09.

- ARR: **$431M (+24% YoY)** (2026-09; company). https://amplitude.com/press/third-quarter-2026-financial-results
- Quarterly revenue (Q3 2026): **$110.6M (+25%)** (2026-09; company). https://amplitude.com/press/third-quarter-2026-financial-results
- Customers with ARR >= $100K: **855 (+31%)** (2026-09; company). https://amplitude.com/press/third-quarter-2026-financial-results

Agents: Amplitude's CFO cites the Statsig deal and AI agents as growth drivers (Barchart coverage).

### Statsig

Experimentation and flags platform; bought by OpenAI, then brand and customers handed to Amplitude. Status: acquired by OpenAI (2025-09); brand, platform and customers taken over by Amplitude (2026-05). Last round: Acquisition by OpenAI, 2025-09. Valuation: $1.1B.

- OpenAI acquisition price: **$1.1B (all stock)** (2025-09; press). https://techcrunch.com/2025/09/02/openai-acquires-product-testing-startup-statsig-and-shakes-up-its-leadership-team/
- Net new ARR contributed to Amplitude (Q3 2026): **$6M** (2026-09; company). https://amplitude.com/press/third-quarter-2026-financial-results

### Chronosphere

Metrics/telemetry control plane, now Palo Alto Networks' observability unit. Status: acquired by Palo Alto Networks (2026-01-29). Last round: Acquisition, 2026-01. Valuation: $3.4B.

- Acquisition price: **$3.35B** (2025-11; company). https://www.paloaltonetworks.com/company/press/2025/palo-alto-networks-to-acquire-chronosphere--next-gen-observability-leader--for-the-ai-era

Agents: Palo Alto is wiring Chronosphere into Cortex AgentiX to feed operational telemetry into its agentic security framework.

### Honeycomb

Event-based observability for distributed systems; added Honeycomb Metrics GA in 2026-03. Status: independent. Last round: Series D ($50M), 2023-04.

- Last round size: **$50M** (2023-04; press). https://techcrunch.com/2023/04/06/honeycomb-lands-50m-investment-to-expand-modern-observability-platform

### LangChain (LangSmith)

Agent framework maker whose LangSmith product traces, evaluates and governs agents. Status: independent. Last round: Series C ($300M), 2026-11. Raised: $460M. Valuation: $3B.

- Series C valuation: **$3B post-money** (2026-11; company). https://www.langchain.com/blog/series-c
- Organizations using LangSmith: **7,000+** (2026-11; press). https://fourweekmba.com/ai-langchain-confirms-300m-raise-langsmith-tops-7000-firms/
- Open-source downloads per month: **~90M** (2026-11; press). https://unite.ai/langchain-secures-300m-series-c-at-3b-valuation-for-agent-governance

Agents: The Series C is pitched as agent governance; LLM observability is now the monetized layer on top of free agent frameworks.

### Langfuse

Open-source LLM tracing, evals and prompt management. Status: acquired by ClickHouse (2026-01-16). Last round: Acquisition (undisclosed), 2026-01.

- SDK installs per month: **26M+** (2025-12; company). https://clickhouse.com/blog/clickhouse-raises-400-million-series-d-acquires-langfuse-launches-postgres
- Fortune 500 users: **63 of the Fortune 500 (19 of Fortune 50)** (2026-01; company). https://clickhouse.com/blog/clickhouse-raises-400-million-series-d-acquires-langfuse-launches-postgres
- Acquirer ClickHouse Series D: **$400M (reported $15B valuation)** (2026-01; press). https://siliconangle.com/2026/01/16/database-maker-clickhouse-raises-400m-acquires-ai-observability-startup-langfuse/

Agents: LLM-trace storage is a database workload: ClickHouse bought Langfuse to own the analytics layer for agent traces.

### Braintrust

Evals, logging and prompt playground for AI product teams. Status: independent. Last round: Series B ($80M), 2026-02. Valuation: $800M.

- Series B: **$80M at ~$800M valuation** (2026-02; press). https://www.cbinsights.com/company/braintrust-data/financials

## Method

Five research agents each took one stage and searched the web for figures from late 2025 to December 2026; every figure carries a source URL and the date it describes. Two more agents then re-opened the sources behind the headline figures and corrected the ones that didn't hold up. Usage numbers are mostly self-reported and defined differently by each company. Third-party estimates are marked "estimate". The daily-volume section converts each published figure to a per-day rate (shown in each row's note), keeps comparisons that aren't like for like out of the headline median, and gives December 2026 estimates only as a range with the method. A fresh agent re-checked every volume figure against its source and a second one red-teamed the comparisons and extrapolations; their fixes are applied. "What agents pick" comes from Open AEO (10 models, 60 answers per category) and measures what an agent recommends for one buyer brief, not market share. No source gives the share of model calls that go to small or decision models, so the walkthrough's per-step calls are illustrative.

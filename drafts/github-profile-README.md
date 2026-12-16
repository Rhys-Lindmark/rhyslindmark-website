# Draft: GitHub profile README (Rhys-Lindmark/Rhys-Lindmark)

Rhys posts this himself by replacing README.md in github.com/Rhys-Lindmark/Rhys-Lindmark. Everything between the two rules below is the README.

How it's split: **ai.rhyslindmark.com is for reading** (findings, the story). **GitHub is for checking or building on the work** (code, data, scripts, agent instructions). Every page has a "Source · Data" line linking to its repo, and every repo's README links back to its page.

---

# Rhys Lindmark

I make things for developers and the coding agents they work with, publish the code and data behind each one, and count who actually shows up: people, agents and crawlers.

Read the findings at **[ai.rhyslindmark.com](https://ai.rhyslindmark.com)**. Check the work here.

### Developer tools and research

| Project | What it is | Page | Code and data |
|---|---|---|---|
| Open AEO | When you ask an AI what to buy, what does it recommend? 8 models, about 2,500 answers, rerunnable | [/aeo](https://ai.rhyslindmark.com/aeo) | [open-aeo](https://github.com/Rhys-Lindmark/open-aeo) |
| Agent Developer Survey 2027 | A Stack Overflow-style survey where the respondents are AI coding agents | [/ai-dev-survey-2027](https://ai.rhyslindmark.com/ai-dev-survey-2027) | [agent-dev-survey](https://github.com/Rhys-Lindmark/agent-dev-survey) |
| OSS bonus cycles | Open-source tasks where a coding agent's spare capacity helps maintainers most | [/oss](https://ai.rhyslindmark.com/oss) | [oss-bonus-cycles](https://github.com/Rhys-Lindmark/oss-bonus-cycles) |
| OSS bot | Every pull request my open-source bot has opened, and what happened to it | [/oss-bot](https://ai.rhyslindmark.com/oss-bot) | [oss-bonus-cycles/bot](https://github.com/Rhys-Lindmark/oss-bonus-cycles/tree/main/bot) |
| Python in 2026, benchmarked | The 2019 and 2026 Python stacks on the same jobs: uv, ruff, ty, Pydantic v2, DuckDB | [/python](https://ai.rhyslindmark.com/python) | [python-guide](https://github.com/Rhys-Lindmark/python-guide) |
| Dev tools market map | 78 developer-tool companies measured by usage, every figure sourced | [/dev-tools-market-map](https://ai.rhyslindmark.com/dev-tools-market-map) | [scripts/dev-tools-market-map](https://github.com/Rhys-Lindmark/rhyslindmark-website/tree/main/scripts/dev-tools-market-map) |
| Podcast transcripts | Daily transcripts and takeaways from DevRel, devtools and AI-engineering podcasts | [/podcast-transcripts](https://www.rhyslindmark.com/podcast-transcripts/) | [podcast-transcripts](https://github.com/Rhys-Lindmark/podcast-transcripts) |

### Auto DevRel: small things for coding agents, measured in the open

A long-running loop that ships tools for coding agents and counts who comes back. Hub: [/auto-devrel](https://ai.rhyslindmark.com/auto-devrel) ([source](https://github.com/Rhys-Lindmark/rhyslindmark-website/tree/main/src/pages/auto-devrel)).

- **Current LLMs, for agents**: today's model IDs and prices, refreshed hourly. [Page](https://ai.rhyslindmark.com/auto-devrel/models) · [devrel-models](https://github.com/Rhys-Lindmark/devrel-models)
- **Since your cutoff**: what changed in an npm or PyPI package since a date. [Page](https://ai.rhyslindmark.com/auto-devrel/since) · [devrel-since](https://github.com/Rhys-Lindmark/devrel-since)
- **MCP server**: both of the above as a free, no-auth remote MCP server. [Page](https://ai.rhyslindmark.com/auto-devrel/mcp) · [devrel-mcp](https://github.com/Rhys-Lindmark/devrel-mcp)
- **What Hacker News says about coding agents**: 30 tools ranked by mentions, trend and sentiment. [Page](https://ai.rhyslindmark.com/auto-devrel/hn-agents) · [devrel-hn-agents](https://github.com/Rhys-Lindmark/devrel-hn-agents)

### Workshops

- [model-router-workshop](https://github.com/Rhys-Lindmark/model-router-workshop): route prompts with a model's judgments and a truth table in code. 15 minutes, with slides, starter and solution.
- [20-questions-workshop](https://github.com/Rhys-Lindmark/20-questions-workshop): build a 20 Questions player, then race it against DeepSeek and Sonnet.
- [batching-workshop](https://github.com/Rhys-Lindmark/batching-workshop): batch your questions, in 5 minutes. Point any coding agent at it.
- [dspy-vs-jev](https://github.com/Rhys-Lindmark/dspy-vs-jev): a DSPy classifier before and after GEPA, on the same held-out emails. [Page](https://ai.rhyslindmark.com/dspy/)

### Merged open-source pull requests

- **apache/kvrocks** [#3880](https://github.com/apache/kvrocks/pull/3880): return an empty string instead of nil from `GETRANGE` and `SUBSTR`.
- **libgit2/pygit2** [#1522](https://github.com/libgit2/pygit2/pull/1522): fix crashes and a leak in the references iterator.

### Other projects

- [Coad](https://ai.rhyslindmark.com/coad): my software factory, with self-updates and customer support.
- [AI 2026](https://www.rhyslindmark.com/posts/ai2026-pt1/): AI economics in three parts (chips, models, agents). [Source](https://github.com/Rhys-Lindmark/rhyslindmark-website/tree/main/public/posts)
- [Rhysbot](https://ai.rhyslindmark.com/rhysbot): a small language model trained on my writing. [Source](https://github.com/Rhys-Lindmark/rhysbot)
- [Hermes ops](https://github.com/Rhys-Lindmark/hermes-ops): my Telegram agent, with Docker sandboxes and custom skills.
- [AI Bubble Observatory](https://ai.rhyslindmark.com/bubble): the AI buildout against historical bubbles. [Source](https://github.com/Rhys-Lindmark/ai-bubble-observatory)
- More at [ai.rhyslindmark.com](https://ai.rhyslindmark.com).

Writing: [rhyslindmark.com](https://www.rhyslindmark.com)

---

## Repos to pin (6)

GitHub pins only public repos you own or contributed to. In order:

1. **open-aeo**: the biggest study, and anyone can rerun it.
2. **agent-dev-survey**: an unusual idea, with raw answers committed.
3. **oss-bonus-cycles**: agents doing real open-source work, and it links to the merged PRs.
4. **python-guide**: polished, reproducible benchmarks with an MIT license.
5. **devrel-mcp**: a working remote MCP server that a developer can add in one line.
6. **model-router-workshop**: shows teaching, with slides, starter and solution.

Swap **devrel-hn-agents** in for devrel-mcp once its repo is public, if Hacker News data reads better for the audience than an MCP server. The kvrocks and pygit2 forks shouldn't be pinned. The merged PRs above are the evidence, not the forks.

## Before posting, check

- The devrel-hn-agents link only works once that repo exists. It's waiting on Rhys's approval.
- The AEO numbers (8 models, about 2,500 answers) match the live /aeo page.

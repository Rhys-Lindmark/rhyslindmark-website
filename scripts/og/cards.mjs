// Data cards: pages whose link card leads with a key number, built from the same
// data the page shows, so a card is current as of the last deploy. Every other
// page gets a generic card from its <title> and description (build.mjs).
// To give a new page a data card, add a function here that returns { path: card }.
//
// Card text follows marketing/og-card-rules.md: one big number, one short line
// that ends on the question the page answers (*highlighted*), never the answer
// itself unless the number is the payoff. alt and description carry the full answer.
import { readFileSync } from 'node:fs';

const pct = (x) => `${Math.round(x * 100)}%`;
const n = (x) => x.toLocaleString('en-US');

// Open AEO (/aeo, a mounted Worker): home and one card per question, from its live data.
export async function aeoCards() {
	const [index, models, products] = await Promise.all(['index', 'models', 'products'].map(async (name) => {
		const res = await fetch(`https://open-aeo.rhyslindmark.workers.dev/data/catalog/${name}.json`, { signal: AbortSignal.timeout(20000) });
		if (!res.ok) throw new Error(`aeo ${name}.json: ${res.status}`);
		return res.json();
	}));
	const round = index.waves.at(-1);
	const asked = Object.keys(round.progress || {});
	// Agreement is only counted among the models that have answered every question.
	const done = asked.filter((m) => round.progress[m] >= round.per_model);
	const favorite = (own) => own?.[1].filter((p) => p[2] > 0).sort((a, b) => b[2] - a[2] || b[3] - a[3])[0]?.[0];
	const cats = index.categories.filter((c) => c.waves[round.id]?.top.length);
	const unanimous = cats.filter((c) => {
		const picks = done.map((m) => favorite(models[round.id][c.id][m]));
		return picks[0] && picks.every((p) => p === picks[0]);
	});
	const leaders = {};
	for (const p of products) for (const [cat, wave, place, , first, , answers] of p.in) if (wave === round.id && place === 1) leaders[cat] = first / answers;
	const cards = {
		'/aeo': {
			type: 'number',
			mark: 'ai.rhyslindmark.com/aeo',
			number: `${unanimous.length} of ${cats.length}`,
			title: `buying questions where ${done.length} AIs pick the same #1. *Which tools?*`,
			alt: `In ${unanimous.length} of ${cats.length} buying questions, ${done.length} AI models recommend the same #1, e.g. ${unanimous.slice(0, 3).map((c) => `${c.waves[round.id].top[0][0]} (${c.name})`).join(', ')}.`,
		},
	};
	for (const c of cats) {
		const { top, validated } = c.waves[round.id];
		cards[`/aeo/${c.id}`] = {
			type: 'number',
			mark: 'ai.rhyslindmark.com/aeo',
			number: pct(leaders[c.id]),
			title: `of AI answers pick the same #1. ${c.name}: *which one?*`,
			alt: `${c.name}: what do AI models recommend? ${top.slice(0, 3).map(([name, score]) => `${name} ${Math.round(score)}%`).join(', ')}.`,
			pageTitle: `${c.name}: what does AI recommend?`,
			description: `We asked ${asked.length} AI models one buyer's question (${validated} answers so far). See which product wins, and every answer.`,
		};
	}
	return cards;
}

// OSS Bot (/oss-bot, a mounted Worker): PR counts from its live prs.json.
export async function ossBotCards() {
	const res = await fetch('https://ai.rhyslindmark.com/oss-bot/prs.json', { signal: AbortSignal.timeout(15000) });
	if (!res.ok) throw new Error(`oss-bot prs.json: ${res.status}`);
	const { prs } = await res.json();
	const merged = prs.filter((p) => p.status === 'merged');
	return {
		'/oss-bot': {
			type: 'number',
			mark: 'ai.rhyslindmark.com/oss-bot',
			number: `${merged.length} of ${prs.length}`,
			title: merged.length
				? `AI-written PRs merged into open source. *Which repos said yes?*`
				: `AI-written PRs sent to open-source maintainers. *Will they merge?*`,
			alt: `An AI agent fixing open-source bugs: ${prs.length} PRs opened, ${merged.length} merged${merged.length ? ` (${[...new Set(merged.map((p) => p.repo))].join(', ')})` : ''}.`,
		},
	};
}

// Main-site pages whose <title> alone makes a thin card.
export function siteCards(root) {
	const aiIndex = readFileSync(`${root}/src/pages/ai/index.astro`, 'utf8');
	const projects = (aiIndex.match(/url: 'https:\/\/ai\.rhyslindmark\.com\//g) || []).length;
	return {
		'/': {
			type: 'generic',
			mark: 'rhyslindmark.com',
			title: 'Rhys Lindmark',
			subtitle: 'Founder type, mapping and helping technical ecosystems.',
			alt: 'Rhys Lindmark: founder type mapping and helping technical ecosystems.',
		},
		'/ai': {
			type: 'number',
			mark: 'ai.rhyslindmark.com',
			number: n(projects),
			title: 'open AI projects by Rhys Lindmark. *Data and code included.*',
			alt: `AI projects by Rhys Lindmark: ${projects} open projects, including Open AEO, the OSS Bot and DevRelBot.`,
		},
		// Mounted page (github.com/Rhys-Lindmark/agent-native-lang); numbers from its eval/results/summary.md.
		'/agent-native': {
			type: 'number',
			mark: 'ai.rhyslindmark.com/agent-native',
			number: '44 of 56',
			title: 'failing AI-written tests were wrong, not the code. *What makes a language agent-native?*',
			alt: 'An eval of Python, TypeScript, Rust and a new language for agents: making code pass the model\'s own tests cut shipped bugs from 19% to 3%, but 44 of 56 failing tests were wrong, not the code.',
		},
		'/work-with-me': {
			type: 'number',
			mark: 'rhyslindmark.com/work-with-me',
			number: '4x',
			title: 'founder. 25+ hires, 10k+ community members. *Work with me.*',
			alt: 'Work with Rhys Lindmark: 4x founder, 25+ hires, 10,000+ community members reached.',
		},
	};
}

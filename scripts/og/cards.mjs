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

// "Which agent framework gets recommended?" or "Which agent framework?" → "agent framework".
function noun(c) {
	const m = c.headline.match(/^Which (.+?)(?: gets recommended.*)?\?$/);
	return (m ? m[1] : c.category).replace(/^AI (?=\w+ \w)/, '');
}

// Open AEO (/aeo): home and one card per category, from public/aeo/data/results.json.
export function aeoCards(root) {
	const data = JSON.parse(readFileSync(`${root}/public/aeo/data/results.json`, 'utf8'));
	const models = data.models.length;
	const cats = data.categories.filter((c) => c.products.length);
	const unanimous = cats.filter((c) => c.distinct_top_picks === 1);
	const cards = {
		'/aeo': {
			type: 'number',
			mark: 'ai.rhyslindmark.com/aeo',
			number: `${unanimous.length} of ${cats.length}`,
			title: `product categories where all ${models} AIs pick the same #1. *Which tools?*`,
			alt: `In ${unanimous.length} of ${cats.length} product categories, all ${models} AI models recommend the same #1, e.g. ${unanimous.slice(0, 3).map((c) => `${c.products[0].name} (${noun(c)})`).join(', ')}.`,
		},
	};
	for (const c of cats) {
		const top = c.products.slice(0, 3);
		const what = noun(c);
		const answer = `${top.map((p) => `${p.name} ${pct(p.score)}`).join(', ')}`;
		const card = top[0].first_rate >= 0.5
			// A clear favourite: how often it is the first pick (the page's "first pick" column).
			? { number: pct(top[0].first_rate), title: `of AI answers pick the same ${what} first. *Which one?*` }
			// No consensus: how many different #1s the models picked.
			: { number: `${c.distinct_top_picks} picks`, title: `for #1 ${what} from ${c.models} AIs. *Who wins?*` };
		cards[`/aeo/${c.slug}`] = {
			type: 'number',
			mark: 'ai.rhyslindmark.com/aeo',
			...card,
			alt: `Which ${what} do AI models recommend? ${answer}.`,
			pageTitle: `Which ${what} do AIs recommend?`,
			description: `We asked ${c.models} AI models which ${c.category} to pick (${c.valid} answers). See which one wins, and every answer.`,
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

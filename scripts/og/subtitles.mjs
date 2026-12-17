// Link-card subtitles: one line (about 8–12 words, under ~58 characters so it fits one line), written as a hook,
// not a description. Every number here is on the page. A page without an entry
// gets the first sentence of its description if that is 12 words or fewer, and
// no subtitle otherwise (never a cut-off sentence). null: no subtitle.
export const SUBTITLES = {
	'/ai-dev-survey-2027': '28 AI models on how they code, and what their PRs show.',
	'/auto-devrel/hn-agents': '30 coding agents, ranked by what Hacker News says.',
	'/auto-devrel/mcp': 'Free MCP: today’s model IDs and package changes.',
	'/auto-devrel/models': 'Your agent’s training data is stale. These IDs aren’t.',
	'/auto-devrel/since': 'What changed in your packages since the training cutoff?',
	'/auto-devrel/status': 'Is it your code, or is the LLM API down?',
	'/bubble': 'Is AI a bubble? Five dated lenses, with the evidence.',
	'/claims': 'Type a book title. See how many of its claims hold up.',
	'/coad': 'Coding goals run in sandboxes, with tests, costs and PRs.',
	'/commonplace': 'Collect the quotes worth keeping, then print the book.',
	'/dev-tools-market-map': 'One agent-built feature, then how many happen a day.',
	'/devrel-bot': 'One small dev tool a day, counted by who uses it.',
	'/devrel-cos': null,
	'/dspy': 'Prompt optimizer vs typed question, on one classifier.',
	'/dspy/intro': 'DSPy before and after GEPA, vs Jev on 68 emails.',
	'/dspy/side-questions': 'What if Jev answers the optimizer’s side questions?',
	'/exa': 'Explore any topic through Exa search.',
	'/games': 'Fast visual games for timelines, quantities and scale.',
	'/givebetter': 'GiveBetter’s giving research, city by city.',
	'/interview-prep': 'Paste a URL or text, get a 20-minute practice interview.',
	'/jev/demos/tru': 'Paste any article. Each sentence: true, disputed, opinion?',
	'/jobbot': 'Rank real job postings against your experience.',
	'/jobbot/evals': 'How well does JobBot rank a shortlist? A synthetic test.',
	'/lean-speed': '~7 hours to build the proof. A parallel checker: 3 minutes.',
	'/mafias': 'Watch talent flow from olympiads to the hottest companies.',
	'/marriage-counseling-with-capitalism': 'Humanity and Capitalism go to couples therapy.',
	'/podcast-transcripts': 'DevRel and AI-engineering podcasts, summarised daily.',
	'/python': 'The 2019 Python stack vs 2026’s, on the same laptop.',
	'/resume': 'Founder, chief of staff and ecosystem lead.',
	'/rhysbot': 'Training a small model on everything Rhys has written.',
	'/rhysbot/evals': 'Does the Rhys adapter beat its base model? Card by card.',
	'/rhysbot/lab': 'Put AI perspectives in one room and let them talk.',
	'/rhysbot/learn': 'What Rhysbot actually learned, and what it didn’t.',
	'/singularity': null, // the page fills in "Day N" with JavaScript
	'/tools/lean-coffee': 'One topic at a time: a shared Lean Coffee board.',
	'/tools/sf-hosting': 'SF venues for workshops and offsites, compared.',
	'/us': 'How should humanity navigate accelerating change?',
	'/': 'Founder type, mapping and helping technical ecosystems.',
	'/_default': 'Essays, projects and tools.',
	'/_default-ai': 'Open experiments, trackers and tools for AI builders.',
};

const wordCount = (s) => s.trim().split(/\s+/).length;
// The fallback for pages without an entry: a short first sentence, or nothing.
export function shortSubtitle(path, description) {
	if (path in SUBTITLES) return SUBTITLES[path] ?? undefined;
	const first = (description || '').replace(/\s+/g, ' ').trim().match(/^[^.!?]+[.!?]/)?.[0];
	return first && wordCount(first) <= 12 ? first : undefined;
}

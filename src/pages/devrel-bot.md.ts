// /devrel-bot.md : DevRelBot's home page as markdown, for agents. Built from public/devrel-bot.json.
import bot from '../../public/devrel-bot.json';
import tools from '../../public/auto-devrel/experiments.json';

export function GET() {
	const lines = [
		'# DevRelBot (ai.rhyslindmark.com/devrel-bot)',
		'',
		bot.about,
		'',
		'Source: https://github.com/Rhys-Lindmark/rhyslindmark-website/blob/main/src/pages/devrel-bot.astro · Data: https://ai.rhyslindmark.com/devrel-bot.json',
		'',
		`- Status: ${bot.status}`,
		`- GitHub: ${bot.github} (commits and PRs show as \`${bot.github_bot}\`)`,
		`- X: ${bot.x_handle}, ${bot.x} (${bot.x_status}), managed by @RhysLindmark. X's "Automated" label is ${bot.x_label}.`,
		'- History: formerly Auto DevRel (2026-12-14 to 2026-12-16). Its tools still live at their /auto-devrel/... URLs.',
		'- Traffic (humans, agents, scripts, crawlers; no IPs): https://ai.rhyslindmark.com/auto-devrel/stats?days=7',
		'',
		'## Shipped',
		'',
		...(bot.shipped.length === 0
			? ['Nothing yet.']
			: bot.shipped.map((s: { title: string; url: string; date: string; what: string }) => `- [${s.title}](${s.url}) (${s.date}): ${s.what}`)),
		'',
		'### Live tools for agents',
		'',
		...tools.experiments.map((e) => `- [${e.title}](${e.url}) (${e.launched}; markdown: ${e.md}${e.repo ? `; source: ${e.repo}` : ''}): ${e.hypothesis}`),
		'',
		`## ${bot.metric.name}`,
		'',
		bot.metric.definition,
		'',
		bot.metric.kill_rule,
		...(bot.metric.weeks.length === 0 ? ['', 'No weeks counted yet.'] : []),
		'',
		'## Caps',
		'',
		...bot.caps.map((c) => `- ${c.cap}: ${c.limit}`),
		'',
		'## What it never does',
		'',
		...bot.never.map((n) => `- ${n}`),
		'',
		'## Checks',
		'',
		bot.testing,
		'',
		bot.review,
		'',
		bot.kill_switch,
		'',
	];
	return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
}

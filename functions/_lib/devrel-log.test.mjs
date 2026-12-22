import assert from 'node:assert/strict';
import test from 'node:test';
import { classify, classifyUA, prefersMarkdown, shouldLog, hitRow, slugOf, logHit } from './devrel-log.js';

const cases = [
	['Claude-User (claude-code/2.1.308; +https://support.anthropic.com/)', 'agent', 'claude-code'],
	['Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot', 'agent'],
	['Cursor/3.0.16 (darwin arm64)', 'agent', 'cursor'],
	['Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ClaudeBot/1.0; +claudebot@anthropic.com', 'crawler'],
	['Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +Claude-SearchBot@anthropic.com)', 'search'],
	['Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'search'],
	['curl/8.7.1', 'script'],
	['axios/1.7.2', 'script'],
	['python-httpx/0.27.0', 'script'],
	['codex_cli_rs/0.44.0 (Mac OS 15.6.0; arm64) iTerm.app/3.5.14', 'agent', 'codex'],
	['Mozilla/5.0 (X11; Linux x86_64) ChatGPT-Sites-Index/1.0', 'search', 'chatgpt-sites-index'],
	['codex-mcp-client/0.169.0', 'agent', 'codex'],
	['practices-check', 'bot', 'practices-check'],
	['', 'unknown', 'none'],
	['pircrawl/0.1 (+https://swlee.me/pircrawl/; pirwebcrawl@berkeley.edu)', 'bot', 'other-bot'],
	['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/112.0.0.0 Safari/537.36 AppEngine-Google; (+http://code.google.com/appengine; appid: s~virustotalcloud)', 'bot', 'other-bot'],
];

for (const [ua, kind, family] of cases) {
	test(`classifies ${ua.slice(0, 40) || '(empty)'}`, () => {
		const got = classifyUA(ua);
		assert.equal(got.kind, kind);
		if (family) assert.equal(got.family, family);
	});
}

test('logs pages on the ai host, skips assets, other hosts and the scoreboard API', () => {
	const get = new Request('https://ai.rhyslindmark.com/x');
	assert.equal(shouldLog(new URL('https://ai.rhyslindmark.com/bubble/'), get), true);
	assert.equal(shouldLog(new URL('https://ai.rhyslindmark.com/llms.txt'), get), true);
	assert.equal(shouldLog(new URL('https://ai.rhyslindmark.com/app.js'), get), false);
	assert.equal(shouldLog(new URL('https://www.rhyslindmark.com/us'), get), false);
	assert.equal(shouldLog(new URL('https://ai.rhyslindmark.com/api/devrel/stats'), get), false);
});

test('a row keeps no query string or IP and finds the slug', () => {
	const req = new Request('https://ai.rhyslindmark.com/bubble/page?token=secret', {
		headers: { 'user-agent': 'curl/8', 'cf-connecting-ip': '192.0.2.1', referer: 'https://news.ycombinator.com/item?id=1', accept: 'text/markdown, text/html' },
	});
	const row = hitRow(req, new URL(req.url), 200, Date.UTC(2026, 11, 15));
	assert.equal(row.path, '/bubble/page');
	assert.equal(row.slug, 'bubble');
	assert.equal(row.ref_host, 'news.ycombinator.com');
	assert.equal(row.wants_md, 1);
	assert.equal(row.day, '2026-12-15');
	assert.ok(!JSON.stringify(row).includes('192.0.2.1'));
	assert.ok(!JSON.stringify(row).includes('secret'));
});

test('a browser UA is human only with sec-fetch headers', () => {
	const chrome = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
	assert.equal(classify({ 'user-agent': chrome, 'sec-fetch-mode': 'navigate' }).kind, 'human');
	assert.equal(classify({ 'user-agent': chrome }).kind, 'unknown');
});

test('a markdown-first Accept marks an agent even behind a browser UA', () => {
	const chrome = 'Mozilla/5.0 (Macintosh) Chrome/141.0.0.0 Safari/537.36';
	assert.equal(prefersMarkdown('text/markdown, text/html, */*'), true);
	assert.equal(prefersMarkdown('text/html,application/xhtml+xml,*/*;q=0.8'), false);
	assert.deepEqual(classify({ 'user-agent': chrome, accept: 'text/markdown;q=1.0, text/html;q=0.7' }), { kind: 'agent', family: 'markdown-first' });
});

test("the loop's own checks (devrel-selftest UA) are not logged", () => {
	const req = new Request('https://ai.rhyslindmark.com/models', { headers: { 'user-agent': 'curl/8 devrel-selftest' } });
	assert.equal(shouldLog(new URL(req.url), req), false);
});

test('Auto DevRel experiments get their own slug; .md twins count as their page', () => {
	assert.equal(slugOf('/auto-devrel/since/npm/react'), 'auto-devrel/since');
	assert.equal(slugOf('/auto-devrel/models.md'), 'auto-devrel/models');
	assert.equal(slugOf('/auto-devrel'), 'auto-devrel');
	assert.equal(slugOf('/auto-devrel.md'), 'auto-devrel');
	assert.equal(slugOf('/bubble/page'), 'bubble');
	assert.equal(slugOf('/'), '');
	const get = new Request('https://ai.rhyslindmark.com/x');
	assert.equal(shouldLog(new URL('https://ai.rhyslindmark.com/auto-devrel/stats'), get), false);
});

test('LLM-proxy scans with a borrowed agent UA count as bot, real agent fetches stay agent', () => {
	const row = (path, status, method = 'GET') => {
		const req = new Request('https://ai.rhyslindmark.com' + path, { method, headers: { 'user-agent': 'codex_cli_rs/0.44.0' } });
		return hitRow(req, new URL(req.url), status);
	};
	for (const [p, m, s] of [['/v1/models', 'GET', 404], ['/api/v1/models', 'GET', 404], ['/v1/messages', 'POST', 405], ['/v1/chat/completions', 'POST', 405], ['/api/claude', 'POST', 405], ['/api/status', 'GET', 404], ['/api/v1/settings/public', 'GET', 404], ['/api/v1/model-plaza', 'GET', 404], ['/oss-bot/v1/api/models', 'GET', 404], ['/oss-bot/models', 'GET', 404], ['/api/tags', 'GET', 404], ['/api/version', 'GET', 404]]) {
		assert.deepEqual([row(p, s, m).kind, row(p, s, m).family], ['bot', 'llm-proxy-scan'], p);
	}
	assert.equal(row('/', 200).kind, 'agent');
	assert.equal(row('/auto-devrel/models', 200).kind, 'agent');
	assert.equal(row('/auto-devrel/status', 200).kind, 'agent');
	assert.equal(row('/v1/models', 200).kind, 'agent');
	assert.equal(row('/some-old-post', 404).kind, 'agent');
});

test('Kestrel headless scanner counts as bot', () => {
	const req = new Request('https://ai.rhyslindmark.com/.env', { headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36 Kestrel/1.0' } });
	const r = hitRow(req, new URL(req.url), 404);
	assert.deepEqual([r.kind, r.family], ['bot', 'kestrel']);
});

test('secret-file probes from browser UAs count as bot, real 404s and pages stay human', () => {
	const edge = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36 Edg/135.0.0.0';
	const row = (path, status) => {
		const req = new Request('https://ai.rhyslindmark.com' + path, { headers: { 'user-agent': edge, 'sec-fetch-mode': 'navigate' } });
		return hitRow(req, new URL(req.url), status);
	};
	for (const p of ['/.env', '/api/.env', '/.env.production', '/.git/config', '/config.json', '/api/config.json', '/docker-compose.yml', '/wp-login.php', '/.aws/credentials', '/api/env', '/__vite_rsc_findSourceMapURL']) {
		assert.deepEqual([row(p, 404).kind, row(p, 404).family], ['bot', 'secret-probe'], p);
	}
	assert.equal(row('/aeo', 200).kind, 'human');
	assert.equal(row('/some-old-post', 404).kind, 'human');
	assert.equal(row('/environment', 404).kind, 'human');
	assert.equal(row('/config.json', 200).kind, 'human');
});

test('a secret probe relabels the same UA + country + day, not agents', async () => {
	const calls = [];
	const db = { prepare: (sql) => ({ bind: (...a) => ({ run: async () => calls.push([sql, a]) }) }) };
	const req = new Request('https://ai.rhyslindmark.com/.env', { headers: { 'user-agent': 'Mozilla/5.0 Firefox/138.0', 'sec-fetch-mode': 'navigate' } });
	await logHit({ DEVREL_DB: db }, req, new URL(req.url), 404);
	assert.equal(calls.length, 2);
	assert.match(calls[1][0], /UPDATE hits SET kind = 'bot'.*kind IN \('human', 'unknown'\)/);
	const page = new Request('https://ai.rhyslindmark.com/aeo', { headers: { 'user-agent': 'Mozilla/5.0 Firefox/138.0', 'sec-fetch-mode': 'navigate' } });
	calls.length = 0;
	await logHit({ DEVREL_DB: db }, page, new URL(page.url), 200);
	assert.equal(calls.length, 1);
});

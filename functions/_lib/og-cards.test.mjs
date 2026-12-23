import test from 'node:test';
import assert from 'node:assert/strict';
import { cardTags } from './og-cards.js';

test('share text is escaped once: plain text is escaped, text already escaped is left alone', () => {
	const tags = cardTags({ title: 'R&D "tools"', description: 'buyer&#x27;s &amp; seller&#39;s', url: 'https://ai.rhyslindmark.com/x', image: 'https://ai.rhyslindmark.com/x.png', alt: 'a' });
	assert.match(tags, /R&amp;D &quot;tools&quot;/);
	assert.match(tags, /buyer&#x27;s &amp; seller&#39;s/);
	assert.doesNotMatch(tags, /&amp;(#|amp)/);
});

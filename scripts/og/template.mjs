// Link-card template: one 1200×630 PNG per page, drawn for the X timeline,
// where the card shows about 500px wide (42% scale). So: one big headline,
// the key numbers large, high contrast, and nothing important in the bottom-left
// corner, where X lays the "From <domain>" label over the image.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import satori from 'satori';
import sharp from 'sharp';

export const WIDTH = 1200;
export const HEIGHT = 630;

const require = createRequire(import.meta.url);
const font = (weight) => readFileSync(require.resolve(`@fontsource/inter/files/inter-latin-${weight}-normal.woff`));
const FONTS = [400, 600, 800].map((weight) => ({ name: 'Inter', data: font(weight), weight, style: 'normal' }));

const INK = '#0b0b0f';
const MUTED = '#5b5b66';
const ACCENT = '#2f5bd3';
const TRACK = '#e6e8ef';
const SUB = '#3a3a44';
const PAD_X = 72;
// Bottom 90px stays empty: X draws its "From <domain>" label over the bottom-left of the card.
const BOTTOM = 90;

const h = (type, style, ...children) => ({ type, props: { style: { display: 'flex', ...style }, children: children.flat().filter((c) => c !== null && c !== undefined && c !== false) } });

// Shrink the headline as it gets longer, so it always fits in two or three lines.
function headlineSize(text, lines) {
	const n = text.length;
	if (lines === 2) return n <= 28 ? 76 : n <= 40 ? 66 : n <= 52 ? 58 : 52;
	return n <= 24 ? 92 : n <= 40 ? 80 : n <= 64 ? 68 : 58;
}

function frame(card, ...body) {
	return h('div', { width: WIDTH, height: HEIGHT, background: '#ffffff', fontFamily: 'Inter', color: INK },
		h('div', { width: WIDTH - 2 * PAD_X, height: HEIGHT - 56 - BOTTOM, marginLeft: PAD_X, marginTop: 56, flexDirection: 'column' },
		// Top line: the site mark, small, top-left. X's domain label sits bottom-left, so the top is ours.
		h('div', { alignItems: 'center', fontSize: 30, fontWeight: 600, color: MUTED },
			h('div', { width: 18, height: 18, background: ACCENT, borderRadius: 4, marginRight: 14 }),
			h('div', {}, card.mark),
			card.kicker ? h('div', { marginLeft: 'auto', color: MUTED, fontWeight: 400 }, card.kicker) : null),
		...body));
}

function ranked(card) {
	const rows = card.rows.slice(0, 3);
	// card.lead: how many rows share the winner styling (2 for a close race).
	const lead = card.lead || 1;
	return frame(card,
		h('div', { marginTop: 18, fontSize: Math.min(58, headlineSize(card.title, 2)), fontWeight: 800, lineHeight: 1.08, letterSpacing: -1.5, textWrap: 'balance' }, card.title),
		card.sub ? h('div', { marginTop: 10, fontSize: 30, fontWeight: 600, color: SUB }, card.sub) : null,
		h('div', { flexDirection: 'column', marginTop: 'auto' },
			rows.map((r, i) => h('div', { flexDirection: 'column', marginTop: i ? 12 : 0 },
				h('div', { alignItems: 'flex-end', fontSize: i < lead ? 42 : 37, fontWeight: i < lead ? 800 : 600 },
					h('div', { flexGrow: 1, overflow: 'hidden', whiteSpace: 'nowrap' }, r.label),
					h('div', { marginLeft: 24, fontWeight: 800, color: i < lead ? ACCENT : INK }, r.display)),
				// Bars on a 0–100% scale, so a 40% winner doesn't look dominant.
				h('div', { marginTop: 7, height: 11, width: '100%', background: TRACK, borderRadius: 6 },
					h('div', { height: 11, width: `${Math.max(2, Math.min(1, r.value) * 100)}%`, background: i < lead ? ACCENT : '#8fa6e6', borderRadius: 6 }))))));
}

function numbers(card) {
	const stats = card.stats.slice(0, 3);
	return frame(card,
		h('div', { marginTop: 30, fontSize: headlineSize(card.title, 2), fontWeight: 800, lineHeight: 1.08, letterSpacing: -1.5, textWrap: 'balance' }, card.title),
		h('div', { marginTop: 'auto', marginBottom: card.foot ? 20 : 0 },
			stats.map((s, i) => h('div', { flexDirection: 'column', marginLeft: i ? 64 : 0, paddingLeft: i ? 64 : 0, borderLeft: i ? `3px solid ${TRACK}` : 'none' },
				h('div', { fontSize: stats.length > 2 ? 112 : 132, fontWeight: 800, lineHeight: 1, letterSpacing: -3, color: i ? INK : ACCENT }, s.value),
				h('div', { marginTop: 10, fontSize: 36, fontWeight: 600, color: MUTED }, s.label)))),
		card.foot ? h('div', { fontSize: 34, fontWeight: 600, color: SUB }, card.foot) : null);
}

function generic(card) {
	return frame(card,
		h('div', { marginTop: 'auto', marginBottom: 'auto', flexDirection: 'column' },
			h('div', { fontSize: headlineSize(card.title, 3), fontWeight: 800, lineHeight: 1.06, letterSpacing: -2, textWrap: 'balance' }, card.title),
			card.subtitle ? h('div', { marginTop: 26, fontSize: 40, lineHeight: 1.3, color: SUB }, card.subtitle) : null));
}

const LAYOUTS = { ranked, numbers, generic };

export async function renderCard(card) {
	const svg = await satori(LAYOUTS[card.type](card), { width: WIDTH, height: HEIGHT, fonts: FONTS });
	return sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true, quality: 95 }).toBuffer();
}

// Pulls the public-PR series from the Agent Developer Survey's published data, so
// shared numbers stay in sync with /ai-dev-survey-2027 instead of being retyped.
// Fetches the live file at build time and refreshes the committed snapshot; falls
// back to the snapshot when offline.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const SURVEY_PAGE = 'https://ai.rhyslindmark.com/ai-dev-survey-2027';
const SURVEY_DATA = `${SURVEY_PAGE}/data/github.json`;

export async function loadSurvey(here) {
  const snap = join(here, 'survey-github.json');
  let raw;
  try {
    const res = await fetch(SURVEY_DATA, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    raw = await res.json();
    writeFileSync(snap, JSON.stringify(raw) + '\n');
  } catch (e) {
    console.warn(`Survey fetch failed (${e.message}); using snapshot`);
    raw = JSON.parse(readFileSync(snap, 'utf8'));
  }
  const n = raw.months.length - 1;
  const p = raw.months.indexOf(prevYear(raw.months[n]));
  if (p < 0) throw new Error('Survey has no month a year before its latest');
  // "Any marker": the survey's ai_any series (each PR counted once) once it ships;
  // until then the sum of the per-tool series, which double-counts the few PRs with two tools' markers.
  const marker = (i) => raw.ai_any?.[i] ?? Object.values(raw.agent_prs).reduce((s, arr) => s + (arr[i] || 0), 0);
  const pt = (i) => ({ month: raw.months[i], label: monthLabel(raw.months[i]), days: daysIn(raw.months[i]), all: raw.all_prs[i], marker: marker(i) });
  const now = pt(n), ago = pt(p);
  // The survey's stricter count: each tool's hits weighted by how many of its sampled PRs showed independent evidence.
  const corr = raw.corroborated?.month === now.month && raw.corroborated.prs ? (raw.corroborated.prs / now.all) * 100 : null;
  return { collected: raw.collected, now, ago, pct: (now.marker / now.all) * 100, pctAgo: (ago.marker / ago.all) * 100, corr };
}

const prevYear = (m) => `${+m.slice(0, 4) - 1}${m.slice(4)}`;
const daysIn = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
const monthLabel = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1, 1)).toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

const human = (v) => v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e5 ? `${Math.round(v / 1e3)}K` : `${(v / 1e3).toFixed(1)}K`;
const commas = (v) => v.toLocaleString('en-US');

// Overwrites the values of volume rows tagged "survey": "all" | "marker".
export function applySurvey(volume, s) {
  for (const r of volume.rows) {
    if (!r.survey) continue;
    const k = r.survey;
    for (const [side, pt, pct] of [['ago', s.ago, s.pctAgo], ['now', s.now, s.pct]]) {
      const v = pt[k] / pt.days;
      r[side] = { ...r[side], value: v, display: human(v), source_url: SURVEY_PAGE, source_type: 'own',
        as_of: k === 'marker' ? `${pt.label}, ${pct.toFixed(1)}%` : pt.label,
        note: `${commas(pt[k])} in ${pt.label} ÷ ${pt.days}${k === 'marker' && side === 'now' && s.corr ? ` (about ${Math.round(s.corr)}% counting only hits the survey's samples corroborate)` : ''}${r[`${side}_note_suffix`] ? `. ${r[`${side}_note_suffix`]}` : ''}` };
    }
  }
}

// Fills {survey_marker_pct} and {survey_month} in page copy.
export const fillSurvey = (text, s) => String(text)
  .replaceAll('{survey_marker_pct}', `${s.pct.toFixed(1)}%`)
  .replaceAll('{survey_month}', s.now.label);

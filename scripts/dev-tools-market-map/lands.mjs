// "Where the volume lands" — one card per walkthrough step: a punchy line, sourced
// usage facts, and Open AEO's "what agents pick" first-pick rates (read at build
// time from aeo-results.json, the first study). Ends with the decision-model box.
// Returns { css, html, md }.
export function renderLands(lands, story, aeoResults, { esc, slot, host }) {
  const stepOf = Object.fromEntries(story.steps.map((s) => [s.id, s]));
  const cats = Object.fromEntries(aeoResults.categories.map((c) => [c.slug, c]));
  const typeLabel = { company: 'Company', press: 'Press', survey: 'Survey', estimate: 'Estimate', own: 'Own count' };
  const pct = (x) => `${Math.round(x * 100)}%`;

  const aeoTop = (slug) => {
    const c = cats[slug];
    if (!c) throw new Error(`Unknown AEO category ${slug}`);
    const top = [...c.products].sort((a, b) => b.first_rate - a.first_rate).filter((p) => p.first_rate > 0).slice(0, 3);
    return { c, top, url: `${lands.aeo.url}${slug}` };
  };

  const fact = (f) => `
        <li class="ld-fact">
          <span class="ld-val">${esc(f.display)}</span>
          <span class="ld-lab">${esc(f.label)}</span>
          <span class="ld-src">${esc(f.as_of)} · <a href="${esc(f.source_url)}" rel="noopener" target="_blank">${esc(host(f.source_url))}</a> <span class="ld-type ld-${esc(f.source_type)}">${esc(typeLabel[f.source_type] || f.source_type)}</span>${f.note ? ` · ${esc(f.note)}` : ''}</span>
        </li>`;

  const aeoBlock = (a) => {
    const { c, top, url } = aeoTop(a.slug);
    return `
          <div class="ld-aeo-cat"><a href="${esc(url)}" rel="noopener" target="_blank">${esc(c.name)}</a>
            <ul>${top.map((p) => `<li title="${esc(`${p.name}: first pick in ${pct(p.first_rate)} of ${c.answers} answers`)}"><span class="ld-pn">${esc(p.name)}</span><span class="ld-rail"><span class="ld-bar" style="--w:${(p.first_rate * 100).toFixed(1)}%"></span></span><span class="ld-pv">${pct(p.first_rate)}</span></li>`).join('')}</ul>
          </div>`;
  };

  const cards = lands.stages.map((st) => `
    <article class="ld-card" style="--seg:var(--s${slot(st.seg)})">
      <p class="ld-step"><span>${esc(stepOf[st.step].verb)}</span> ${esc(stepOf[st.step].title)}</p>
      <h3 class="ld-line">${esc(st.line)}</h3>
      <ul class="ld-facts">${st.facts.map(fact).join('')}
      </ul>
      ${st.aeo ? `<div class="ld-aeo"><p class="ld-aeo-h">What agents pick <span>first-pick rate, Open AEO</span></p>${st.aeo.map(aeoBlock).join('')}</div>` : ''}
      ${st.gap ? `<p class="ld-gap">Gap: ${esc(st.gap)}</p>` : ''}
    </article>`).join('');

  const d = lands.decision;
  const decision = `
  <div class="ld-dm">
    <h3>${esc(d.title)}</h3>
    <p class="sub">${esc(d.lede)}</p>
    <ul class="ld-facts ld-dm-facts">${d.facts.map(fact).join('')}
    </ul>
  </div>`;

  const css = `
.ld-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.ld-card{background:var(--surface);border:1px solid var(--line);border-top:3px solid var(--seg);border-radius:10px;padding:18px 20px 16px;display:flex;flex-direction:column;gap:12px}
.ld-step{margin:0;font:500 11px/1.4 var(--f-mono);text-transform:uppercase;letter-spacing:.06em;color:var(--ink-2)}
.ld-step span{color:var(--ink);font-weight:600}
.ld-line{margin:0;font-size:20px;line-height:1.25;font-weight:650;letter-spacing:-.01em}
.ld-facts{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
.ld-fact{display:grid;grid-template-columns:auto 1fr;gap:0 10px;align-items:baseline}
.ld-val{font-weight:650;font-size:17px;white-space:nowrap;min-width:5.5ch}
.ld-lab{line-height:1.35}
.ld-src{grid-column:2;font-size:12px;color:var(--ink-3);margin-top:2px}.ld-src a{color:inherit}
.ld-type{font:500 10px/1 var(--f-mono);text-transform:uppercase;letter-spacing:.05em;border:1px solid var(--line-2);border-radius:3px;padding:2px 4px;color:var(--ink-2)}
.ld-type.ld-estimate{border-style:dashed}
.ld-aeo{border-top:1px solid var(--line);padding-top:10px;display:grid;gap:10px}
.ld-aeo-h{margin:0;font:600 12px/1.3 var(--f-body)}.ld-aeo-h span{font-weight:400;color:var(--ink-3);margin-left:6px}
.ld-aeo-cat{font-size:12.5px}.ld-aeo-cat>a{color:var(--ink-2)}
.ld-aeo-cat ul{list-style:none;margin:4px 0 0;padding:0;display:grid;gap:4px}
.ld-aeo-cat li{display:grid;grid-template-columns:minmax(0,9.5em) 1fr 3.2em;gap:8px;align-items:center}
.ld-pn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ld-rail{height:8px;background:var(--track);border-radius:3px;position:relative}
.ld-bar{position:absolute;left:0;top:0;bottom:0;width:var(--w);min-width:2px;background:var(--seg);border-radius:0 3px 3px 0}
.ld-pv{text-align:right;font-weight:600}
.ld-gap{margin:0;font-size:12.5px;color:var(--ink-2);font-style:italic}
.ld-dm{margin-top:28px;border:1px dashed var(--line-2);border-radius:10px;padding:20px 22px;background:color-mix(in srgb,var(--dm) 5%,var(--surface))}
.ld-dm h3{margin:0 0 6px;font-size:20px}
.ld-dm-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 24px}
@media (max-width:860px){.ld-grid,.ld-dm-facts{grid-template-columns:1fr}}
@media (max-width:520px){.ld-fact{grid-template-columns:1fr}.ld-src{grid-column:1}}`;

  const html = `
<section class="block" id="lands"><div class="wrap">
  <h2>${esc(lands.title)}</h2>
  <p class="sub">${esc(lands.intro)} <a href="${esc(lands.aeo.url)}">Open AEO</a>, ${esc(lands.aeo.as_of)}.</p>
  <div class="ld-grid">${cards}
  </div>
  ${decision}
</div></section>`;

  const factMd = (f) => `- **${f.display}** ${f.label} (${f.as_of}; ${typeLabel[f.source_type] || f.source_type}${f.note ? `; ${f.note}` : ''}). ${f.source_url}`;
  const md = [
    `## ${lands.title}`, '', `${lands.intro} Open AEO: ${lands.aeo.url} (${lands.aeo.as_of}).`, '',
    ...lands.stages.flatMap((st) => [
      `### ${stepOf[st.step].verb}: ${st.line}`, '',
      ...st.facts.map(factMd),
      ...(st.aeo || []).map((a) => { const { c, top, url } = aeoTop(a.slug); return `- What agents pick, ${c.name} (first pick in ${c.answers} answers): ${top.map((p) => `${p.name} ${pct(p.first_rate)}`).join(', ')}. ${url}`; }),
      ...(st.gap ? [`- Gap: ${st.gap}`] : []), '',
    ]),
    `### ${d.title}`, '', d.lede, '', ...d.facts.map(factMd), '',
  ].join('\n');

  return { css, html, md };
}

// Scroll-driven walkthrough of one agent-driven change in a toy repo.
// renderStory(story, { esc, slot }) → { css, html, js }. Content lives in story.json.

export function renderStory(story, { esc, slot }) {
  const steps = story.steps;
  const segVar = (s) => `var(--s${slot(s.seg)})`;
  const pad = (n) => String(n).padStart(2, '0');
  const ln = (text, i, cls = '') => `<div class="ln ${cls}" style="--i:${i}">${esc(text)}</div>`;

  const art = (s) => {
    const a = s.artefact;
    switch (a.type) {
      case 'chat': return `
        <div class="bubble ln" style="--i:0">${esc(a.prompt)}</div>
        <div class="plan">${a.lines.map((l, i) => ln(l, i + 2, i === 0 ? 'plan-h' : '')).join('')}</div>`;
      case 'diff': return `
        <div class="files">${a.files.map(([f, n], i) => `<div class="ln file" style="--i:${i}"><span>${esc(f)}</span><b>+${n}</b></div>`).join('')}</div>
        <pre class="code">${a.code.map((l, i) => `<span class="ln" style="--i:${i + 6}">${esc(l) || ' '}</span>`).join('')}</pre>`;
      case 'terminal': case 'obs': return `
        <pre class="term">${a.lines.map((l, i) => `<span class="ln${/✗|warn/.test(l) ? ' bad' : /✓|^200|event/.test(l) ? ' good' : ''}" style="--i:${i}">${esc(l)}</span>`).join('')}</pre>`;
      case 'pr': return `
        <div class="pr ln" style="--i:0"><span class="pr-state">Open</span><div class="pr-name">${esc(a.name)} <span class="muted">#${a.number}</span></div>
        <div class="muted">${esc(a.branch)} → main · ${esc(a.stats)}</div></div>
        <div class="labels">${a.labels.map((l, i) => `<span class="lab ln" style="--i:${i + 2}">${esc(l)}</span>`).join('')}</div>
        <div class="ln muted small" style="--i:6">Checks: waiting for CI</div>`;
      case 'review': return `
        <div class="rv ln" style="--i:0"><div class="rv-h"><b>${esc(a.bot)}</b> <span class="muted">commented · ${esc(a.file)}</span></div><p>${esc(a.comment)}</p></div>
        <div class="ln fixed" style="--i:6">✓ ${esc(a.fix)}</div>`;
      case 'ci': return `
        <div class="jobs">${a.jobs.map(([j, t], i) => `<div class="job" style="--i:${i}"><span class="job-n">${esc(j)}</span><span class="job-bar"><i></i></span><span class="job-t">✓ ${esc(t)}</span></div>`).join('')}</div>
        <div class="ln muted small" style="--i:12">7 jobs · 7 machines · ~6 min of compute per push</div>`;
      case 'deploy': return `
        <div class="dep ln" style="--i:0"><span class="dot-ok"></span><span class="dep-url">${esc(a.url)}</span></div>
        <div class="kv">${a.lines.map((l, i) => { const [k, ...v] = l.split(' '); return `<div class="ln" style="--i:${i + 2}"><span class="muted">${esc(k)}</span> ${esc(v.join(' '))}</div>`; }).join('')}</div>`;
      case 'db': return `
        <pre class="code sql ln" style="--i:0">${esc(a.sql)}</pre>
        <table class="rows"><thead><tr>${a.cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>
        <tbody>${a.rows.map((r, i) => `<tr class="ln" style="--i:${i * 2 + 3}">${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      case 'merge': return `
        <div class="merged ln" style="--i:0">Merged</div>
        ${a.lines.map((l, i) => ln(l, i + 2, 'good')).join('')}`;
      default: return '';
    }
  };

  const stepHtml = steps.map((s, i) => `
      <article class="step" data-step="${i}" style="--seg:${segVar(s)}">
        <span class="step-n">${pad(i + 1)} · ${esc(s.verb)}</span>
        <h3>${esc(s.title)}</h3>
        <p>${esc(s.what)}</p>
        <p class="vend"><span class="muted">Typically</span> ${s.vendors.map((v) => `<span class="vchip">${esc(v)}</span>`).join('')}</p>
      </article>`).join('');

  const rail = steps.map((s, i) => `<li style="--seg:${segVar(s)}"><button type="button" data-go="${i}" aria-label="Step ${i + 1}: ${esc(s.title)}"><i></i><span>${esc(s.verb)}</span></button></li>`).join('');
  const logHtml = (s) => `<div class="log"><div class="log-h">${esc(story.log_title)}</div>${s.log.map(([k, q, a], i) => `<div class="ln log-l" style="--i:${i + 8}"><span class="lk lk-${k}">${k === 'f' ? 'Frontier' : 'Decision'}</span><span class="lq">${esc(q)}</span><span class="la">→ ${esc(a)}</span></div>`).join('')}</div>`;
  const arts = steps.map((s, i) => `<div class="art art-${s.artefact.type}" data-art="${i}" data-title="${esc(s.artefact.title)}" aria-hidden="${i ? 'true' : 'false'}"><div class="art-main">${art(s)}</div>${logHtml(s)}</div>`).join('');
  const cum = steps.reduce((acc, s) => { const p = acc[acc.length - 1] || { f: 0, d: 0 }; acc.push({ f: p.f + s.calls.frontier, d: p.d + s.calls.decision }); return acc; }, []);
  const total = cum[cum.length - 1];

  const html = `
<section class="story" id="story" aria-label="One feature, start to finish">
  <div class="wrap story-head">
    <h2>One feature, start to finish</h2>
    <p class="sub">${esc(story.intro)}</p>
    <p class="task"><span class="muted">${esc(story.repo)}</span> ${esc(story.task)}</p>
  </div>
  <div class="wrap story-grid">
    <div class="stage" aria-hidden="true"><div class="sp">
      <ol class="rail">${rail}</ol>
      <div class="win"><div class="win-bar"><i></i><i></i><i></i><span class="win-title">${esc(steps[0].artefact.title)}</span></div>
        <div class="win-body">${arts}</div></div>
      <div class="meter">
        <div class="meter-head"><span>Model calls for this task</span><b class="m-total">0</b></div>
        <div class="meter-bar"><span class="mb-f"></span><span class="mb-d"></span></div>
        <div class="meter-keys"><span><i class="kf"></i>Frontier model <b class="m-f">0</b></span><span><i class="kd"></i>Small / decision model <b class="m-d">0</b></span></div>
        <div class="meter-tok">Tokens: <b class="m-tf">0</b> frontier · <b class="m-td">0</b> decision</div>
      </div>
    </div></div>
    <div class="steps">${stepHtml}
      <p class="calls-note">${esc(story.calls_note)} Sources: ${(story.calls_sources || []).map(([t, u]) => `<a href="${esc(u)}" rel="noopener" target="_blank">${esc(t)}</a>`).join(', ')}. In this run, frontier calls average ~${Math.round(story.tokens.frontier_per_call / 1000)}K tokens of context; decision calls ~${(story.tokens.decision_per_call / 1000).toFixed(1)}K. By the end: ${total.f + total.d} calls, ${Math.round(total.d / (total.f + total.d) * 100)}% of them small, but ${Math.round(total.f * story.tokens.frontier_per_call / (total.f * story.tokens.frontier_per_call + total.d * story.tokens.decision_per_call) * 100)}% of the tokens go to the frontier model.</p>
    </div>
  </div>
</section>`;

  const css = `
.story{padding:44px 0 24px;border-bottom:1px solid var(--line)}
.story-head .task{font:500 14px/1.5 var(--f-mono);background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin:0;max-width:75ch}
.story-head .task .muted{margin-right:8px}
.muted{color:var(--ink-2)} .small{font-size:12px}
.story-grid{display:grid;grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr);gap:40px;margin-top:28px;align-items:start}
.stage{grid-column:2;grid-row:1;position:sticky;top:max(20px,calc(50vh - 300px))}
.stage .win{flex:none;height:min(430px,calc(100vh - 220px))}
.steps{grid-column:1;grid-row:1}
.step{min-height:72vh;display:flex;flex-direction:column;justify-content:center;opacity:.35;transition:opacity .3s}
.step.on{opacity:1}
.step-n{font:500 12px/1 var(--f-mono);letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2);display:flex;align-items:center;gap:8px}
.step-n::before{content:"";width:18px;height:3px;border-radius:2px;background:var(--seg)}
.step h3{font-size:24px;letter-spacing:-.015em;margin:8px 0 8px;line-height:1.15}
.step p{margin:0 0 12px;color:var(--ink-2);font-size:16px;max-width:46ch}
.vend{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:13px}
.vchip{border:1px solid var(--line-2);border-radius:999px;padding:3px 9px;background:var(--surface);color:var(--ink)}
.calls-note{font-size:13px;color:var(--ink-2);max-width:46ch;margin:0 0 40px;padding-top:12px;border-top:1px solid var(--line)}
.sp{height:100%;display:flex;flex-direction:column;gap:10px}
.rail{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(${steps.length},1fr);gap:4px}
.rail button{all:unset;cursor:pointer;display:flex;flex-direction:column;gap:5px;width:100%}
.rail i{display:block;height:4px;border-radius:2px;background:var(--line-2);transition:background .3s}
.rail li.done i,.rail li.on i{background:var(--seg)}
.rail span{font:500 10px/1 var(--f-mono);text-transform:uppercase;letter-spacing:.04em;color:var(--ink-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rail li.on span{color:var(--ink)}
.rail button:focus-visible{outline:2px solid var(--s1);outline-offset:2px}
.win{flex:1;min-height:0;display:flex;flex-direction:column;background:var(--surface);border:1px solid var(--line-2);border-radius:12px;overflow:hidden;box-shadow:0 1px 0 var(--line),0 12px 32px -18px rgba(0,0,0,.25)}
.win-bar{display:flex;align-items:center;gap:6px;padding:9px 12px;border-bottom:1px solid var(--line);background:var(--bg)}
.win-bar i{width:9px;height:9px;border-radius:50%;background:var(--line-2)}
.win-title{font:500 12px/1 var(--f-mono);color:var(--ink-2);margin-left:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.win-body{position:relative;flex:1;min-height:0}
.art{display:flex;flex-direction:column;gap:10px}
.art-main{flex:1;min-height:0;overflow:hidden}
.log{flex:none;border-top:1px dashed var(--line-2);padding-top:8px}
.log-h{font:500 10px/1 var(--f-mono);text-transform:uppercase;letter-spacing:.06em;color:var(--ink-3);margin-bottom:6px}
.log-l{display:flex;align-items:baseline;gap:8px;font:400 12px/1.5 var(--f-mono);white-space:nowrap}
.lk{flex:none;font:600 9.5px/1 var(--f-mono);text-transform:uppercase;letter-spacing:.04em;padding:3px 5px;border-radius:4px;width:62px;text-align:center}
.lk-f{background:var(--ink);color:var(--bg)} .lk-d{background:var(--dm);color:#fff}
.lq{overflow:hidden;text-overflow:ellipsis;min-width:0} .la{flex:none;color:var(--ink-2)}
.art{position:absolute;inset:0;padding:16px;overflow:hidden;opacity:0;visibility:hidden;transition:opacity .25s,visibility 0s .25s;font-size:14px}
.art.on{opacity:1;visibility:visible;transition:opacity .25s}
.ln{opacity:0;transform:translateY(4px);transition:opacity .25s,transform .25s}
.art.on .ln{opacity:1;transform:none;transition-delay:calc(var(--i) * 110ms + 120ms)}
pre.code,pre.term{margin:0;font:400 12.5px/1.6 var(--f-mono);white-space:pre-wrap;word-break:break-word}
pre.code span,pre.term span{display:block}
pre.term{color:var(--ink)} .term .good,.art .good{color:var(--good)} .term .bad{color:var(--bad)}
.bubble{background:var(--ink);color:var(--bg);border-radius:12px 12px 4px 12px;padding:10px 12px;margin:0 0 14px auto;max-width:85%;font-size:14px;width:fit-content}
.plan .ln{font-size:14px;padding:3px 0}.plan .plan-h{font-weight:600}
.files{margin-bottom:12px;border:1px solid var(--line);border-radius:8px}
.file{display:flex;justify-content:space-between;gap:8px;font:400 12px/1.3 var(--f-mono);padding:6px 10px;border-bottom:1px solid var(--line)}
.file:last-child{border-bottom:0} .file span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap} .file b{color:var(--good);font-weight:500}
.pr{border:1px solid var(--line);border-radius:10px;padding:12px;margin-bottom:10px}
.pr-state{display:inline-block;font:600 11px/1 var(--f-body);color:#fff;background:var(--good-fill);border-radius:999px;padding:4px 9px;margin-bottom:8px}
.pr-name{font-weight:600;font-size:16px;margin-bottom:4px}
.labels{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
.lab{font:500 11px/1 var(--f-mono);border:1px solid var(--line-2);border-radius:999px;padding:4px 8px}
.rv{border:1px solid var(--line);border-left:3px solid var(--seg-ci);border-radius:8px;padding:10px 12px;margin-bottom:10px}
.rv-h{font-size:12.5px;margin-bottom:6px}.rv p{margin:0;font-size:14px}
.fixed{color:var(--good);font-size:13px}
.jobs{display:flex;flex-direction:column;gap:7px;margin-bottom:12px}
.job{display:grid;grid-template-columns:84px 1fr 64px;gap:10px;align-items:center;font:400 12px/1 var(--f-mono)}
.job-bar{height:8px;border-radius:4px;background:var(--track);overflow:hidden}
.job-bar i{display:block;height:100%;width:0;background:var(--seg-ci);border-radius:4px}
.art.on .job-bar i{animation:jobfill 1.1s ease-out forwards;animation-delay:calc(var(--i) * 160ms + 200ms)}
.job-t{color:var(--good);opacity:0;text-align:right}
.art.on .job-t{animation:fadein .2s forwards;animation-delay:calc(var(--i) * 160ms + 1300ms)}
@keyframes jobfill{to{width:100%}} @keyframes fadein{to{opacity:1}}
.dep{display:flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:8px;padding:12px;margin-bottom:12px;font:500 13px/1.3 var(--f-mono);word-break:break-all}
.dot-ok{flex:none;width:10px;height:10px;border-radius:50%;background:var(--good-fill)}
.kv .ln{font-size:14px;padding:3px 0}
.sql{font-size:11.5px;color:var(--ink-2);margin-bottom:12px}
table.rows{width:100%;border-collapse:collapse;font:400 12px/1.3 var(--f-mono)}
table.rows th{position:static;text-transform:none;letter-spacing:0;font:500 11px/1.2 var(--f-mono);cursor:default}
table.rows th,table.rows td{padding:6px 6px;border-bottom:1px solid var(--line);text-align:left}
.merged{display:inline-block;font-weight:600;color:#fff;background:var(--merge);border-radius:999px;padding:6px 14px;margin-bottom:12px}
.art-merge .ln:not(.merged){font-size:14px;padding:3px 0}
.meter{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:10px 12px}
.meter-head{display:flex;justify-content:space-between;font-size:13px;color:var(--ink-2);margin-bottom:7px}
.meter-head b{color:var(--ink);font-size:15px}
.meter-bar{display:flex;gap:2px;height:10px;background:var(--track);border-radius:5px;overflow:hidden;margin-bottom:8px}
.meter-bar span{display:block;height:100%;width:0;transition:width .5s}
.mb-f{background:var(--ink)} .mb-d{background:var(--dm)}
.meter-keys{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:12.5px;color:var(--ink-2)}
.meter-keys i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:6px;vertical-align:-1px}
.meter-keys .kf{background:var(--ink)} .meter-keys .kd{background:var(--dm)}
.meter-keys b,.meter-tok b{color:var(--ink);font-weight:600}
.meter-tok{font-size:12px;color:var(--ink-3);margin-top:4px}
@media (max-width:900px){
  .story-grid{display:flex;flex-direction:column;gap:0}
  .stage .win{flex:1;height:auto}
  .stage{position:sticky;top:0;z-index:3;height:58vh;max-height:none;background:var(--bg);padding:8px 0 10px;margin:0 -16px;padding-left:16px;padding-right:16px;border-bottom:1px solid var(--line)}
  .step{min-height:78vh;justify-content:flex-start;padding-top:4vh}
  .step h3{font-size:21px} .step p{font-size:15px}
  .rail span{display:none}
  .art{padding:12px;font-size:13px;gap:6px} pre.code,pre.term{font-size:11.5px}
  .art-diff .files,.art-db .sql,.log-h{display:none} .log-l{font-size:11px} .lk{width:auto}
  .meter{padding:8px 10px} .meter-tok{display:none} .meter-keys{font-size:12px}
  .win-bar{padding:7px 10px}
}
@media (prefers-reduced-motion:reduce){
  .ln,.art,.step,.meter-bar span{transition:none!important}
  .art.on .job-bar i{animation:none;width:100%} .art.on .job-t{animation:none;opacity:1}
}`;

  const js = `
(() => {
  const root = document.getElementById('story'); if (!root) return;
  const steps = [...root.querySelectorAll('.step')], arts = [...root.querySelectorAll('.art')], rail = [...root.querySelectorAll('.rail li')];
  const title = root.querySelector('.win-title');
  const cum = ${JSON.stringify(cum)}, total = ${total.f + total.d}, tf = ${story.tokens.frontier_per_call}, td = ${story.tokens.decision_per_call};
  const $ = s => root.querySelector(s);
  const fmt = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let cur = -1, shown = { f: 0, d: 0 }, raf;
  const paint = v => {
    $('.m-f').textContent = Math.round(v.f); $('.m-d').textContent = Math.round(v.d); $('.m-total').textContent = Math.round(v.f + v.d);
    $('.m-tf').textContent = fmt(v.f * tf); $('.m-td').textContent = fmt(v.d * td);
  };
  const tween = to => {
    cancelAnimationFrame(raf); const from = { ...shown }, t0 = performance.now(), dur = reduce ? 0 : 600;
    const tick = t => { const k = dur ? Math.min(1, (t - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 3);
      shown = { f: from.f + (to.f - from.f) * e, d: from.d + (to.d - from.d) * e }; paint(shown); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
  };
  const set = i => {
    if (i === cur) return; cur = i;
    steps.forEach((s, j) => s.classList.toggle('on', j === i));
    arts.forEach((a, j) => { a.classList.toggle('on', j === i); a.setAttribute('aria-hidden', j === i ? 'false' : 'true'); });
    rail.forEach((r, j) => { r.classList.toggle('on', j === i); r.classList.toggle('done', j < i); });
    title.textContent = arts[i].dataset.title;
    const c = cum[i]; $('.mb-f').style.width = (c.f / total * 100) + '%'; $('.mb-d').style.width = (c.d / total * 100) + '%';
    tween(c);
  };
  const mobile = matchMedia('(max-width: 900px)').matches;
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) set(+e.target.dataset.step); }),
    { rootMargin: mobile ? '-64% 0px -20% 0px' : '-45% 0px -45% 0px' });
  steps.forEach(s => io.observe(s));
  root.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
    const s = steps[+b.dataset.go]; const y = s.getBoundingClientRect().top + scrollY - (mobile ? innerHeight * 0.6 : innerHeight * 0.3);
    scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });
  }));
  set(0);
})();`;

  return { css, html, js };
}

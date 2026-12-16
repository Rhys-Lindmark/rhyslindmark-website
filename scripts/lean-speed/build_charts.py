#!/usr/bin/env python3
"""Render the static SVG charts and tables on ai.rhyslindmark.com/lean-speed from data.json.

Writes each block between <!-- NAME --> and <!-- /NAME --> markers in index.html.
Usage: python3 build_charts.py public/lean-speed
"""
import html, json, math, re, sys
from pathlib import Path

page = Path(sys.argv[1])
data = json.loads((page / "data.json").read_text())


def fmt(s):
    s = float(s)
    if s < 90: return f"{s:.0f} s"
    if s < 3600: return f"{int(s // 60)} min {int(s % 60):02d} s"
    h, m = int(s // 3600), int((s % 3600) // 60)
    return f"{h} h" if m == 0 else f"{h} h {m:02d} min"


def esc(t): return html.escape(str(t), quote=True)


def rh_chart(rows):
    """Horizontal bars on a log time axis, grouped by proof version."""
    W, left, right, top = 760, 290, 92, 34
    bar, gap, ghead = 16, 11, 30
    lo, hi = 60, 400_000
    x = lambda s: left + (math.log10(s) - math.log10(lo)) / (math.log10(hi) - math.log10(lo)) * (W - left - right)
    y, out, groups = top, [], []
    for r in rows:
        if not groups or groups[-1] != r["group"]:
            groups.append(r["group"]); y += ghead if len(groups) > 1 else 6
            out.append(f'<text class="g" x="0" y="{y - 10}">{esc(r["group"])}</text>')
        x1 = x(max(r["seconds"], lo))
        extra = "".join(f", {v}" for v in (f'{r["cpu_hours"]} CPU-hours' if r.get("cpu_hours") else None, r.get("memory")) if v)
        tip = f'{r["label"]}: {fmt(r["seconds"])} ({r["threads"]}{extra}). Source: {r["who"]}'
        out.append(f'<g class="row"><title>{esc(tip)}</title>'
                   f'<rect class="hit" x="0" y="{y - 4}" width="{W}" height="{bar + 8}"/>'
                   f'<text class="l" x="{left - 10}" y="{y + bar - 4}" text-anchor="end">{esc(r["label"])}</text>'
                   f'<path class="{r["kind"]}" d="M{left},{y} H{x1 - 4:.1f} a4,4 0 0 1 4,4 V{y + bar - 4} a4,4 0 0 1 -4,4 H{left} Z"/>'
                   f'<text class="v" x="{x1 + 6:.1f}" y="{y + bar - 4}">{esc(fmt(r["seconds"]))}</text></g>')
        y += bar + gap
    H = y + 22
    ticks = [(60, "1 min"), (600, "10 min"), (3600, "1 h"), (36000, "10 h"), (360000, "100 h")]
    axis = "".join(f'<line class="grid" x1="{x(t):.1f}" x2="{x(t):.1f}" y1="{top - 8}" y2="{y - gap + 4}"/>'
                   f'<text class="t" x="{x(t):.1f}" y="{y + 12}" text-anchor="middle">{lab}</text>' for t, lab in ticks)
    legend = (f'<g class="legend"><rect class="build" x="{left}" y="4" width="12" height="12" rx="3"/>'
              f'<text x="{left + 18}" y="14">Build: find the proof and check it</text>'
              f'<rect class="check" x="{left + 240}" y="4" width="12" height="12" rx="3"/>'
              f'<text x="{left + 258}" y="14">Check only: re-verify the exported proof</text></g>')
    return (f'<svg class="chart" viewBox="0 0 {W} {H}" role="img" aria-labelledby="rh-title rh-desc">'
            f'<title id="rh-title">Time to build and to check the Lean proof of the Riemann Hypothesis</title>'
            f'<desc id="rh-desc">Log-scale bars. Building the 17.4 million line original took about 7 hours on 48 threads. Lean\'s kernel took 9 to 72 hours on one thread to re-check the export. Parallel checkers took 3 to 28 minutes on 64-thread servers.</desc>'
            f'{legend}{axis}{"".join(out)}</svg>')


PARTS = [("import", "Load imports", "s3"), ("elab", "Find: elaboration and tactics", "s1"),
         ("kernel", "Check: kernel", "s2"), ("output", "Write output, codegen, linting", "s4")]


def split_bar(y, label, sub, st, W, out):
    total = sum(st[k] for k, _, _ in PARTS)
    out.append(f'<text class="g" x="0" y="{y - 22}">{esc(label)}</text><text class="t" x="0" y="{y - 8}">{esc(sub)}</text>')
    x = 0.0
    for i, (key, name, cls) in enumerate(PARTS):
        ww = st[key] / total * W
        g = 2 if i < len(PARTS) - 1 else 0
        pct = st[key] / total * 100
        out.append(f'<g class="row"><title>{esc(name)}: {pct:.1f}%</title>'
                   f'<rect class="{cls}" x="{x:.1f}" y="{y}" width="{max(ww - g, 1):.1f}" height="22" rx="{4 if i in (0, len(PARTS) - 1) else 0}"/></g>')
        if ww > 60:  # label inside a wide segment, at its start
            out.append(f'<text class="v in" x="{x + 6:.1f}" y="{y + 15.5}">{pct:.0f}%</text>')
        else:        # label under a narrow segment, right-aligned to its end
            out.append(f'<text class="v" x="{x + ww - g:.1f}" y="{y + 38}" text-anchor="end">{pct:.0f}%</text>')
        x += ww


def mathlib_chart(radar, laptop):
    W, out = 760, []
    split_bar(40, "Lean FRO benchmark server: all of Mathlib", "48-core AMD EPYC 9455 · radar.lean-lang.org, commit 14131a92", radar, W, out)
    split_bar(132, "This laptop: random 10% of Mathlib (878 files)", "M1 Pro, 16 GB, one thread per file · imports slowed by memory pressure", laptop, W, out)
    lx, legend = 0, []
    for key, name, cls in PARTS:
        legend.append(f'<rect class="{cls}" x="{lx}" y="198" width="12" height="12" rx="3"/><text class="t" x="{lx + 18}" y="208">{esc(name)}</text>')
        lx += 18 + len(name) * 6.4 + 20
    return (f'<svg class="chart" viewBox="0 0 {W} 216" role="img" aria-label="Share of Mathlib build time by stage, on Lean FRO\'s server and on a laptop">'
            f'{"".join(out)}{"".join(legend)}</svg>')


def rh_table(rows):
    return "".join(f'<tr><td>{esc(r["group"])}</td><td>{esc(r["label"])}</td><td class="n">{esc(fmt(r["seconds"]))}</td>'
                   f'<td class="n">{esc(r["cpu_hours"]) if r.get("cpu_hours") else "–"}</td><td>{esc(r.get("memory") or "–")}</td>'
                   f'<td>{esc(r["threads"])} · <a href="{esc(r["source"])}">{esc(r["who"])}</a></td></tr>' for r in rows)


def checkers_table(rows):
    out, last = [], None
    for r in rows:
        if "wall_s" not in r: continue
        if r.get("target") != last:
            last = r.get("target")
            out.append(f'<tr><td colspan="5"><b>{esc(last)}</b></td></tr>')
        mem = f'{r["max_rss_bytes"] / 2**30:.1f} GiB' if r.get("max_rss_bytes") else ""
        note = "" if r.get("exit") == 0 else f' (exit {r.get("exit")})'
        if r["step"] == "export" and r.get("export_bytes"):
            note += f' ({r["export_bytes"] / 1e9:.1f} GB)'
        if r.get("declarations"):
            note += f' · {r["declarations"]:,} declarations'
        kind = f'{r["threads"]} thread' + ("s" if r["threads"] != "1" else "")
        cpu = (r.get("user_s") or 0) + (r.get("sys_s") or 0)
        out.append(f'<tr><td>{esc(r["label"])}{esc(note)}</td><td>{kind}</td><td class="n">{esc(fmt(r["wall_s"]))}</td>'
                   f'<td class="n">{esc(fmt(cpu))}</td><td class="n">{mem}</td></tr>')
    return "".join(out)


src = (page / "index.html").read_text()
parts = (("chart:rh", rh_chart(data["rh_rows"])),
         ("chart:mathlib", mathlib_chart(data["radar_mathlib"]["stage_seconds"], data["mathlib_sample"]["stage_seconds_sample"])),
         ("table:rh", rh_table(data["rh_rows"])), ("table:checkers", checkers_table(data["mathlib_checkers"])))
for name, svg in parts:
    src, n = re.subn(rf"<!-- {name} -->.*?<!-- /{name} -->",
                     lambda _: f"<!-- {name} -->{svg}<!-- /{name} -->", src, flags=re.S)
    assert n == 1, f"marker for {name} not found"
(page / "index.html").write_text(src)
print("charts written")

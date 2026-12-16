#!/usr/bin/env python3
"""Split Lean CPU time on the Mathlib sample into stages, and extrapolate to all of Mathlib.

Stages are defined in stages.py.
Usage: analyze_sample.py SAMPLE.jsonl TOTAL_FILES > summary.json
"""
import json, random, sys
rows = [json.loads(l) for l in open(sys.argv[1])]
seen = {}
for r in rows:  # profile_sample.py appends; keep the last run of each file
    if r["kind"] == "sample": seen[r["file"]] = r
rows = list(seen.values())
N = int(sys.argv[2])

from stages import STAGES, split

per = [split(r["profile_s"]) for r in rows]
tot = {k: sum(p[k] for p in per) for k in STAGES}
allsum = sum(tot.values())
work = tot["elab"] + tot["kernel"]
rng = random.Random(0)
boot = []
for _ in range(2000):
    idx = [rng.randrange(len(per)) for _ in per]
    e = sum(per[i]["elab"] for i in idx); k = sum(per[i]["kernel"] for i in idx)
    boot.append(k / (e + k))
boot.sort()
cats = {}
for r in rows:
    for c, v in r["profile_s"].items(): cats[c] = cats.get(c, 0) + v
ratios = sorted(p["kernel"] / max(p["elab"], 1e-9) for p in per)
scale = N / len(rows)
out = {
    "files_sampled": len(rows), "files_total": N, "failed": sum(r["exit"] != 0 for r in rows),
    "stage_seconds_sample": {k: round(v, 1) for k, v in tot.items()},
    "stage_share": {k: round(v / allsum, 4) for k, v in tot.items()},
    "kernel_share_of_elab_plus_kernel": round(tot["kernel"] / work, 4),
    "kernel_share_95ci": [round(boot[50], 4), round(boot[1949], 4)],
    "files_where_kernel_exceeds_elab": sum(p["kernel"] > p["elab"] for p in per),
    "median_kernel_to_elab_ratio": round(ratios[len(ratios) // 2], 4),
    "extrapolated_all_mathlib_profiled_hours": {k: round(v * scale / 3600, 2) for k, v in tot.items()},
    "process_cpu_hours_extrapolated": round(sum((r["user_s"] or 0) + (r["sys_s"] or 0) for r in rows) * scale / 3600, 2),
    "process_wall_hours_extrapolated_single_thread": round(sum(r["wall_s"] for r in rows) * scale / 3600, 2),
    "top_categories_seconds": dict(sorted(((c, round(v, 1)) for c, v in cats.items()), key=lambda x: -x[1])[:20]),
    "slowest_files": sorted(({"file": r["file"], "wall_s": r["wall_s"], **{k: round(p[k], 2) for k in STAGES}}
                             for r, p in zip(rows, per)), key=lambda x: -x["wall_s"])[:10],
    "highest_kernel_files": sorted(({"file": r["file"], "kernel_s": round(p["kernel"], 2), "elab_s": round(p["elab"], 2)}
                                    for r, p in zip(rows, per)), key=lambda x: -x["kernel_s"])[:10],
}
print(json.dumps(out, indent=2))

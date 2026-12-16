#!/usr/bin/env python3
"""Assemble public/lean-speed/data.json from the raw measurement files.

Usage: collect.py DATA_DIR OUT_JSON
DATA_DIR holds: rh_rows.json, sample10.jsonl, sample10-summary.json, micro.jsonl,
checkers/*.err (from run_checkers.sh), machine.json.
"""
import json, re, statistics, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from stages import split  # noqa: E402

d, out = Path(sys.argv[1]), Path(sys.argv[2])


def time_l(path):
    """Parse macOS `/usr/bin/time -l` output plus the exit= line run_checkers.sh appends."""
    t = path.read_text(errors="replace")
    r = {}
    m = re.search(r"([0-9.]+) real\s+([0-9.]+) user\s+([0-9.]+) sys", t)
    if m: r["wall_s"], r["user_s"], r["sys_s"] = map(float, m.groups())
    m = re.search(r"(\d+)\s+maximum resident set size", t)
    if m: r["max_rss_bytes"] = int(m.group(1))
    m = re.search(r"exit=(\d+)", t)
    if m: r["exit"] = int(m.group(1))
    m = re.search(r"accepted (\d+) declarations", t)
    if m: r["declarations"] = int(m.group(1))
    return r


steps = [("export", "leanexport", "Export proof terms from .olean files", "1"),
         ("con-leche", "con-leche --jobs=8", "con-leche (Lean FRO, verified mode)", "8"),
         ("con-ron", "con-ron --jobs=8", "con-ron (Rust port of con-leche)", "8"),
         ("nanoda", "nanoda_bin, 8 threads", "nanoda (Rust)", "8"),
         ("leanchecker-export", "leanchecker --from-export", "Lean’s own kernel, reading the export", "1"),
         ("leanchecker-fresh", "leanchecker --fresh", "Lean’s own kernel, reading .olean files", "1")]


def checker_runs(sub, target):
    rows = []
    for key, cmd, label, threads in steps:
        p = d / sub / f"{key}.err"
        if not p.exists(): continue
        r = {"target": target, "step": key, "label": label, "command": cmd, "threads": threads, **time_l(p)}
        o = d / sub / f"{key}.out"
        if o.exists() and o.stat().st_size:
            text = o.read_text(errors="replace")
            r["stdout_tail"] = text.strip().splitlines()[-3:]
            mm = re.search(r"(?:accepted|Checked) (\d+) declarations", text)
            if mm: r["declarations"] = int(mm.group(1))
        if key == "export" and (d / sub / "export_bytes.txt").exists():
            r["export_bytes"] = int((d / sub / "export_bytes.txt").read_text().split()[0])
        rows.append(r)
    return rows


checkers = checker_runs("checkers-zeta", "Mathlib.NumberTheory.LSeries.RiemannZeta and the 2,997 Mathlib files it imports (2,998 in all)") + \
           checker_runs("checkers-mathlib", "All of Mathlib")
micro = {}
for line in (d / "micro.jsonl").read_text().splitlines() if (d / "micro.jsonl").exists() else []:
    r = json.loads(line)
    name = Path(r["file"]).stem
    micro.setdefault(name, []).append(r)
micro_summary = {}
for name, rs in micro.items():
    ok = [r for r in rs if r["exit"] == 0]
    def med(f):
        v = [f(r) for r in rs]
        return round(statistics.median(v), 3) if v else None
    prof = lambda r, k: r["profile_s"].get(k, 0.0)
    micro_summary[name] = {
        "runs": len(rs), "ok": len(ok), "exit_codes": sorted({r["exit"] for r in rs}), "errors": rs[0]["errors"] if not ok else [],
        "median_wall_s": med(lambda r: r["wall_s"]),
        "median_import_s": med(lambda r: prof(r, "import")),
        "median_kernel_s": med(lambda r: prof(r, "type checking")),
        "median_find_s": med(lambda r: sum(v for k, v in r["profile_s"].items()
                                           if k not in ("import", "interpretation", "initialization", "type checking",
                                                        "blocked (unaccounted)") and not k.startswith("compilation")
                                           and "lint" not in k.lower() and k != "tacticAnalysis")),
        "median_codegen_s": med(lambda r: sum(v for k, v in r["profile_s"].items() if k.startswith("compilation"))),
    }

radar_raw = json.loads((d / "radar_mathlib_profile.json").read_text())
radar_cats = {}
for mtr in radar_raw["metrics"]:
    name, v = mtr["metric"], mtr["measurements"][0]
    if name.startswith("build/profile/") and v is not None:
        radar_cats[name[len("build/profile/"):-len("//wall-clock")]] = v
    elif name in ("build//task-clock", "build//wall-clock"):
        radar_cats[name] = v
radar_stages = split({k: v for k, v in radar_cats.items() if not k.startswith("build//")})

data = {
    "updated": "2026-12-16",
    "page": "https://ai.rhyslindmark.com/lean-speed",
    "machine": json.loads((d / "machine.json").read_text()),
    "rh_rows": json.loads((d / "rh_rows.json").read_text()),
    "mathlib_sample": json.loads((d / "sample10-summary.json").read_text()),
    "mathlib_checkers": checkers,
    "zeta_closure": json.loads((d / "zeta-closure.json").read_text()) if (d / "zeta-closure.json").exists() else None,
    "micro": micro_summary,
    "radar_mathlib": {"source": "https://radar.lean-lang.org/api/repos/mathlib4/graph/?n=1&m=build//task-clock (plus every build/profile/*//wall-clock metric)",
                      "commit": radar_raw["commits"][0]["chash"], "runner": "AMD EPYC 9455, 48 cores",
                      "task_clock_s": radar_cats["build//task-clock"], "wall_s": radar_cats["build//wall-clock"],
                      "kernel_share_of_task_clock": round(radar_cats["type checking"] / radar_cats["build//task-clock"], 4),
                      "stage_seconds": {k: round(v, 1) for k, v in radar_stages.items()},
                      "kernel_share_of_find_plus_check": round(radar_stages["kernel"] / (radar_stages["kernel"] + radar_stages["elab"]), 4),
                      "categories_s": {k: round(v, 2) for k, v in sorted(radar_cats.items(), key=lambda kv: -kv[1])}},
    "context": {
        "kernel_lines": {"source": "https://github.com/leanprover/lean4/tree/fe8482e676/src/kernel", "cpp_and_h_lines": 8180},
        "metamath_set_mm_seconds": {"source": "https://groups.google.com/g/metamath/c/RQX4HPaq954", "metamath-knife": 0.5747},
        "anthropic_flt": {"source": "https://www.anthropic.com/research/formalizing-fermats-last-theorem", "lines": 13000000,
                          "build_and_nanoda_source": "https://raw.githubusercontent.com/anthropics/fermats-last-theorem/main/README.md",
                          "build": "5 h 32 min at 96 jobs (README)", "nanoda": "about 30 min at 16 threads (README)"},
        "mathlib_cache_get": {"files": 9211, "seconds": 116, "lake_dir_gb": 7.6},
    },
}
out.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n")
print(f"wrote {out}: {len(checkers)} checker steps, {len(micro_summary)} micro files")

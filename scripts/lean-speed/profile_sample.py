#!/usr/bin/env python3
"""Re-elaborate a random sample of Mathlib files with Lean's profiler, one thread each.

Imports come from the prebuilt Mathlib cache (`lake exe cache get`), so each run
does exactly what `lake build` does for that file: load imports, elaborate, kernel-check.
Usage: profile_sample.py BENCH_DIR OUT.jsonl FRACTION SEED WORKERS [extra files...]
"""
import json, os, random, re, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor

bench, out, frac, seed, workers = sys.argv[1], sys.argv[2], float(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
extra = sys.argv[6:]
mroot = os.path.join(bench, ".lake/packages/mathlib")
env = dict(os.environ)
env["PATH"] = os.path.expanduser("~/.elan/bin") + ":" + env["PATH"]
env["LEAN_PATH"] = subprocess.check_output(["lake", "env", "printenv", "LEAN_PATH"], cwd=bench, env=env, text=True).strip()

files = sorted(os.path.relpath(os.path.join(d, f), mroot)
               for d, _, fs in os.walk(os.path.join(mroot, "Mathlib")) for f in fs if f.endswith(".lean"))
rng = random.Random(seed)
sample = sorted(rng.sample(files, max(1, round(len(files) * frac)))) if frac > 0 else []
todo = [(f, "sample") for f in sample] + [(f, "named") for f in extra if f not in sample]

# The options Mathlib's lakefile passes to every Mathlib file (mathlibLeanOptions), as Lake passes them.
MATHLIB_OPTS = ["-Dpp.unicode.fun=true", "-DautoImplicit=false", "-DmaxSynthPendingDepth=3",
                "-Dweak.linter.unreachableTactic=false", "-Dweak.linter.unnecessarySeqFocus=false",
                "-Dweak.linter.mathlibStandardSet=true", "-Dweak.linter.style.header=true",
                "-Dweak.linter.checkInitImports=true", "-Dweak.linter.allScriptsDocumented=true",
                "-Dweak.linter.style.longFile=1500"]
UNIT = {"ns": 1e-9, "us": 1e-6, "μs": 1e-6, "ms": 1e-3, "s": 1.0}
cat_re = re.compile(r"^\t(.+?) ([0-9.]+)(ns|us|μs|ms|s)$")

def run(item):
    rel, kind = item
    t0 = time.time()
    p = subprocess.run(["/usr/bin/time", "-l", "lean", *MATHLIB_OPTS, "-Dprofiler=true", "-j1", rel],
                       cwd=mroot, env=env, capture_output=True, text=True, timeout=1800)
    wall = time.time() - t0
    cats, rss, user, sys_ = {}, None, None, None
    for line in (p.stdout + "\n" + p.stderr).splitlines():
        m = cat_re.match(line)
        if m:
            cats[m.group(1)] = cats.get(m.group(1), 0) + float(m.group(2)) * UNIT[m.group(3)]
        m = re.match(r"\s*([0-9.]+) real\s+([0-9.]+) user\s+([0-9.]+) sys", line)
        if m: user, sys_ = float(m.group(2)), float(m.group(3))
        m = re.match(r"\s*(\d+)\s+maximum resident set size", line)
        if m: rss = int(m.group(1))
    lines = sum(1 for _ in open(os.path.join(mroot, rel), encoding="utf-8"))
    return {"file": rel, "kind": kind, "lines": lines, "exit": p.returncode, "wall_s": round(wall, 3),
            "user_s": user, "sys_s": sys_, "max_rss_bytes": rss, "profile_s": cats}

print(f"{len(files)} Mathlib files, running {len(todo)} with {workers} workers", flush=True)
with open(out, "a") as fh, ThreadPoolExecutor(workers) as ex:
    for i, r in enumerate(ex.map(run, todo), 1):
        fh.write(json.dumps(r) + "\n"); fh.flush()
        if i % 20 == 0: print(f"{i}/{len(todo)}", flush=True)
print("done", flush=True)

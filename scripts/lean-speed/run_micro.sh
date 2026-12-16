#!/bin/bash
# Time each micro-benchmark file: Lean's profiler (elaboration vs kernel) plus wall/CPU.
# Usage: run_micro.sh BENCH_DIR OUT.jsonl
B="$1"; OUT="$2"; export PATH="$HOME/.elan/bin:$PATH"
cd "$B" && export LEAN_PATH="$(lake env printenv LEAN_PATH)"
for f in micro/*.lean; do
  for rep in 1 2 3; do
    log=$(mktemp)
    /usr/bin/time -l timeout 900 lean -Dprofiler=true -j1 "$f" > "$log" 2>&1; code=$?
    python3 - "$f" "$rep" "$code" "$log" >> "$OUT" <<'PY'
import json, re, sys
f, rep, code, log = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
U = {"ns": 1e-9, "us": 1e-6, "μs": 1e-6, "ms": 1e-3, "s": 1.0}
cats, wall, user, sys_, err = {}, None, None, None, []
for line in open(log, encoding="utf-8", errors="replace"):
    m = re.match(r"^\t(.+?) ([0-9.]+)(ns|us|μs|ms|s)$", line)
    if m: cats[m.group(1)] = cats.get(m.group(1), 0) + float(m.group(2)) * U[m.group(3)]
    m = re.match(r"\s*([0-9.]+) real\s+([0-9.]+) user\s+([0-9.]+) sys", line)
    if m: wall, user, sys_ = map(float, m.groups())
    if "error" in line and len(err) < 3: err.append(line.strip()[:300])
print(json.dumps({"file": f, "rep": rep, "exit": code, "wall_s": wall, "user_s": user, "sys_s": sys_, "profile_s": cats, "errors": err}))
PY
    rm -f "$log"
  done
done

#!/usr/bin/env python3
"""List the Mathlib modules a module transitively imports, from the import lines of the sources.
Usage: closure.py MATHLIB_DIR MODULE [SAMPLE.jsonl]"""
import json, re, sys
from pathlib import Path
root, target = Path(sys.argv[1]), sys.argv[2]
imp = re.compile(r"^\s*(?:public\s+|private\s+)?(?:meta\s+)?import\s+(?:all\s+)?([A-Za-z0-9_.']+)", re.M)
seen, todo = set(), [target]
while todo:
    m = todo.pop()
    if m in seen or not m.startswith("Mathlib"): continue
    p = root / (m.replace(".", "/") + ".lean")
    if not p.exists(): continue
    seen.add(m)
    head = p.read_text(encoding="utf-8").split("\n/-!", 1)[0]
    todo += imp.findall(head)
print(len(seen), "Mathlib modules in the closure of", target, file=sys.stderr)
if len(sys.argv) > 3:
    rows = [json.loads(l) for l in open(sys.argv[3])]
    inside = [r for r in rows if r["kind"] == "sample" and r["file"][:-5].replace("/", ".") in seen]
    cpu = [(r["user_s"] or 0) + (r["sys_s"] or 0) for r in inside]
    allcpu = [(r["user_s"] or 0) + (r["sys_s"] or 0) for r in rows if r["kind"] == "sample"]
    print(json.dumps({"closure_modules": len(seen), "sampled_in_closure": len(inside),
                      "mean_cpu_s_in_closure": round(sum(cpu) / len(cpu), 2),
                      "mean_cpu_s_all": round(sum(allcpu) / len(allcpu), 2),
                      "est_closure_build_cpu_h": round(sum(cpu) / len(cpu) * len(seen) / 3600, 2)}))

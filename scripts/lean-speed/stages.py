"""Group Lean profiler categories into the stages the page uses. Shared by analyze_sample.py and collect.py.

  import  = import + initialization                 (load .olean files, run initializers)
  kernel  = type checking                           (the trusted kernel: Environment.addDecl)
  output  = compilation*, C code generation, .olean serialization, linters
  elab    = everything else except "blocked (unaccounted)": parsing, elaboration, tactics, typeclass search,
            simp, unification, and "interpretation" (running interpreted tactic and metaprogram code;
            in the sample it tracks elaboration, r = 0.82, more than import, r = 0.50)
"""
STAGES = ["import", "elab", "kernel", "output"]


def stage(cat):
    if cat in ("import", "initialization"): return "import"
    if cat == "type checking": return "kernel"
    if cat.startswith("compilation") or cat in ("C code generation", ".olean serialization"): return "output"
    if "lint" in cat.lower() or cat == "tacticAnalysis": return "output"
    if cat == "blocked (unaccounted)": return None
    return "elab"


def split(cats):
    s = dict.fromkeys(STAGES, 0.0)
    for c, v in cats.items():
        k = stage(c)
        if k and v: s[k] += v
    return s

# lean-speed

Scripts and raw data behind https://ai.rhyslindmark.com/lean-speed: why Lean proofs take minutes to hours to "compile", which part of that is checking, and how fast pure checking is once the proof terms exist.

Measured 2026-12-16 on an Apple M1 Pro (8 cores, 16 GB, macOS 15.8.4), Lean v4.37.0, Mathlib v4.37.0 (`b19a33db`). Other apps and agent sessions were running, so treat times as wall clock on a shared laptop.

## Files

| File | What it is |
|---|---|
| `lean-toolchain`, `lakefile.toml` | Throwaway project that depends on Mathlib v4.37.0 |
| `profile_sample.py` | Re-elaborates a random sample of Mathlib files with `lean -Dprofiler=true -j1`, using Mathlib's own lakefile options and imports from the prebuilt cache. Appends to its output file and writes no `.olean` |
| `stages.py` | The one mapping from profiler categories to stages (import, find, kernel, output), shared by the scripts below |
| `analyze_sample.py` | Sums stages over the sample (if a file appears twice, the last run wins), extrapolates to all of Mathlib, and bootstraps an interval over files |
| `closure.py` | Finds a module's transitive Mathlib imports from source `import` lines and estimates their build CPU time from the sample |
| `run_checkers.sh` | Exports a module and its imports with `leanexport` (lean4export), then re-checks them with con-leche, con-ron, nanoda and Lean's `leanchecker` |
| `run_micro.sh`, `micro/*.lean` | Same theorem, different proof styles (`norm_num` vs `decide` vs `native_decide`; `simp` vs `simp only` vs a term; `nlinarith` vs `linarith` vs `calc`) |
| `collect.py` | Builds `public/lean-speed/data.json` from `data/` |
| `build_charts.py`, `template.html` | Renders the page's SVG charts and tables from `data.json` into the page template |
| `data/sample10.jsonl` | One line per sampled Mathlib file (878 of 8,785): wall, CPU, memory and every profiler category |
| `data/sample10-summary.json` | Output of `analyze_sample.py` |
| `data/radar_mathlib_profile.json` | Lean FRO radar's profile of a full Mathlib build (commit 14131a92, 48-core EPYC 9455), for comparison |
| `data/checkers-zeta/` | Raw `/usr/bin/time -l` output and logs for each checker on `Mathlib.NumberTheory.LSeries.RiemannZeta` and its imports |
| `data/checkers-mathlib/` | `leanchecker --fresh Mathlib` (Lean's kernel on all of Mathlib) |
| `data/checkers-full-export-stalled/` | The abandoned full-Mathlib export; see its NOTE |
| `data/zeta-closure.json` | Output of `closure.py` for the zeta module |
| `data/micro.jsonl`, `data/idle-*.log` | Micro-benchmark runs (3 each), plus one-off reruns of the `decide` variants on an idle machine |
| `data/rh_rows.json` | Published timings for the Riemann Hypothesis proof, with sources |
| `data/machine.json` | Machine and versions |

## Reproduce

```bash
curl -sSfL https://raw.githubusercontent.com/leanprover/elan/master/elan-init.sh | sh -s -- -y --default-toolchain none
mkdir bench && cp lean-toolchain lakefile.toml bench/ && cd bench
echo 'import Mathlib.Tactic' > LeanSpeed.lean
lake update && lake exe cache get                     # ~2 min, 7.6 GB in .lake
python3 ../profile_sample.py "$PWD" data/sample10.jsonl 0.10 42 5     # ~1 h on 8 cores
python3 ../analyze_sample.py data/sample10.jsonl 8785 > data/sample10-summary.json
python3 ../closure.py .lake/packages/mathlib Mathlib.NumberTheory.LSeries.RiemannZeta data/sample10.jsonl > data/zeta-closure.json
bash ../run_checkers.sh "$PWD" /path/to/export-dir data/checkers-zeta Mathlib.NumberTheory.LSeries.RiemannZeta   # export is 2.6 GB
mkdir -p data/checkers-mathlib && lake env /usr/bin/time -l leanchecker --fresh Mathlib > data/checkers-mathlib/leanchecker-fresh.out 2> data/checkers-mathlib/leanchecker-fresh.err
cp -r ../micro . && bash ../run_micro.sh "$PWD" data/micro.jsonl
python3 ../collect.py data out/data.json && cp ../template.html out/index.html && python3 ../build_charts.py out
```

`run_micro.sh` uses `timeout` (on macOS: `brew install coreutils`). The `prime_decide_kernel_deep` variant was run once by hand with `timeout 600`, then again on an idle machine with `timeout 1200` (`data/idle-*.log`).

The Lean 4.37.0 toolchain ships `leanexport`, `leanchecker`, `leanchecker-paranoid`, `con-leche`, `con-ron`, `nanoda_bin` and `lean4lean` in `~/.elan/toolchains/leanprover--lean4---v4.37.0/bin` (call them by that path; elan has no proxies for them). `con-leche --olean` could not read v4.37's `.olean` format (it reads version 2, the files are version 4), and the bundled `lean4lean` rejected the `.olean` headers, so the checkers read the `leanexport` file instead and lean4lean is not timed.

nanoda takes a JSON config, written by `run_checkers.sh`: 8 threads, the three standard axioms plus `Lean.trustCompiler` permitted, an unpermitted axiom reported but not fatal, and its Nat and String extensions on. It printed one harmless "pretty printer error: Unable to print axioms" and exited 0.

## Caveats

- The profiler's "type checking" category is the kernel call (`addDecl`). "interpretation" (running tactic code) counts as find. "blocked (unaccounted)" is time a thread spent waiting and is left out of every stage.
- Each sampled file ran on one thread (`-j1`), five files at a time. Lake normally elaborates a file's theorems in parallel, so wall times here are not build wall times; CPU time is comparable.
- Import times are I/O-bound and swing a lot on a 16 GB machine (12 s to 52 s for `import Mathlib`).
- The bootstrap interval resamples files only. It does not cover machine noise.
- The Riemann Hypothesis rows are published numbers from other machines, linked per row. They were not re-run here: building that repository runs its own third-party cache scripts, which this run did not execute.

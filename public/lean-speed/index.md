# Why Lean proofs take hours to "compile," and how fast checking really is

Measured December 16, 2026. Canonical page: https://ai.rhyslindmark.com/lean-speed

Source: https://github.com/Rhys-Lindmark/rhyslindmark-website/tree/main/scripts/lean-speed · Data: https://github.com/Rhys-Lindmark/rhyslindmark-website/tree/main/scripts/lean-speed/data · JSON: https://ai.rhyslindmark.com/lean-speed/data.json

Lean's "compile" does two jobs. It **finds** the proof (runs tactics, searches, fills in every detail), then a small trusted kernel **checks** the finished proof. Finding is most of the time. For the Lean proof of the Riemann Hypothesis, the "~10 hours" matches both the build (about 7 hours on a 128-core cloud machine) and a re-check by Lean's kernel on **one thread** (9 to 72 hours). **A parallel checker re-verified the same proof in 3 minutes** on a 64-thread server. Math is still far cheaper to check than to find. AI-written proofs are huge, and the default checker is serial. That is a tooling problem, not a reason for a new language.

## Finding a proof is slow. Checking one can be fast.

Time to build and to re-check the Lean proof of the Riemann Hypothesis (Levent Alpöge with Claude, announced November 20, 2026). "Build" includes finding the proof (elaboration). "Check" only re-checks a proof already exported from a build (`lean4export`, which took 1 h 25 min for the original). Machines differ between rows.

| Version | Stage | Time | CPU-h | Memory | Threads · source |
|---|---|---:|---:|---|---|
| Original: 17.4M lines, 61.6 GB export | Build from source (find + check) | 6 h 58 min | – | 210 GiB peak incl. file cache | 48 build threads on 128 vCPUs · Kaiyi Zhang |
| Original | Lean paranoid kernel, 1 thread | 72 h 20 min | 72.3 | 98.8 GiB | 1 thread, default allocator · Andrew Sutherland, MIT |
| Original | Lean kernel, 1 thread | 48 h 03 min | 48.0 | 82.6 GiB | 1 thread, default allocator · Sutherland |
| Original | Lean paranoid kernel, tuned allocator | 10 h | 10.0 | 98.8 GiB | 1 thread, MIMALLOC_GENERIC_COLLECT set · Sutherland |
| Original | Lean kernel, tuned allocator | 9 h 08 min | 9.1 | 82.6 GiB | 1 thread, MIMALLOC_GENERIC_COLLECT set · Sutherland |
| Original | nanoda (Rust) | 27 min 42 s | 9.2 | 84.8 GiB | 80 threads set, ~20 cores busy on average · Sutherland |
| Original | con-ron (Rust), master, --compare | 7 min 06 s | 1.24 | 44.6 GiB | 64 threads · Sutherland |
| Original | con-leche (Lean FRO), master | 3 min 15 s | 2.8 | 45.6 GiB | 64 threads · Sutherland |
| Condensed (25 Nov): 477k lines, 4.5 GB export | Build from source (find + check) | 32 min 12 s | – | – | 16-core Ryzen AI Max+ 395, 128 GB · Sutherland |
| Condensed | Lean kernel, whole export, 1 thread | 29 min 29 s | – | – | 1 thread · Sutherland |
| Condensed | Lean kernel, modules replayed in parallel | 12 min 00 s | – | – | 16-core desktop · Sutherland |
| Condensed | con-leche | 76 s | – | – | threads not stated · Sutherland |

Sources: Andrew Sutherland's verification page and logs (https://math.mit.edu/~drew/grh/), his condensed-proof page (https://math.mit.edu/~drew/shortgrh/), Kaiyi Zhang's build (https://proveriemannhypothesis.github.io/).

## The short answer

1. **"~10 hours" is real, but it is not the cost of checking.** The post (https://x.com/labenz/status/2133215552877252994) doesn't say which run it means. Building the original 17.4-million-line proof took 6 h 58 min with 48 threads (Zhang; 8 h 22 min end to end). Re-checking its 61.6 GB export with Lean's kernel on one thread took 48 hours, and 9 to 10 hours once an allocator setting was changed. con-leche (https://github.com/leanprover/con-leche), a checker built by the Lean FRO with a consistency proof written in Lean, did the same check in 3 min 15 s on 64 threads (about 2.8 CPU-hours, 45.6 GiB).
2. **On ordinary math the kernel is a small slice.** On Lean FRO's benchmark server, the kernel is 7.8% of the CPU time it takes to build all of Mathlib; finding the proofs is about 73% of profiled time. My laptop run on 878 random Mathlib files agrees: kernel 5.8%, finding 46% (imports took a bigger share there because the laptop was short of memory).
3. **Re-checking is about 5% of the cost of building.** Lean's kernel re-checked all of Mathlib in 17 min 37 s on one laptop thread (16 CPU-minutes). Building Mathlib costs about 5.7 CPU-hours (5.8 on the server). On the 2,998 Mathlib files under the Riemann zeta function, con-leche on 8 threads took 36 s, against 7 min 34 s for Lean's kernel on one.

## What "compiling" a Lean proof does

A Lean file goes through four stages, and only one of them has to be trusted.

| Stage | What it does | Trusted? |
|---|---|---|
| Load imports | Reads the compiled `.olean` files of everything the file imports (all of Mathlib, often). | No |
| Find (elaborate) | Turns what a person or AI wrote into a complete proof term: runs tactics like `simp`, `omega`, `aesop`, `grind` and `norm_num`, searches for typeclass instances, solves unification problems, runs metaprograms. This is search, and it can take as long as it likes. | No |
| Check (kernel) | Type-checks the finished proof term. Lean 4's kernel is about 8,200 lines of C++ (https://github.com/leanprover/lean4/tree/fe8482e676/src/kernel); the elaborator, tactic framework and Mathlib's tactics are far larger. | **Yes** |
| Write output | Compiles definitions to runnable code, runs linters, saves the `.olean` for the next file. | No |

This split is the **de Bruijn criterion**: a proof assistant should produce proofs that a small, simple checker can verify, so that you trust the checker, not the clever and buggy machinery that found the proof. It is why "easy to verify" is a fair claim. If the elaborator produces a bad proof, the kernel rejects it. The fine print: this assumes no extra axioms slipped in (`native_decide` adds one that trusts Lean's compiler), that the exporter and file reader are faithful, and that the kernel itself has no bug, which is why several independent kernels now exist.

It also means a verifier does not need to repeat the search. Export the finished proof terms once (`lean4export`, shipped as `leanexport`) and any number of independent kernels can re-check them.

### Where Mathlib's build time goes (Lean's built-in profiler)

| Run | Load imports | Find | Check (kernel) | Write output |
|---|---:|---:|---:|---:|
| Lean FRO radar, full build (https://radar.lean-lang.org) | 13% | 73% | 7% | 8% |
| This laptop, 878 of 8,785 files at random, one thread each | 45% | 46% | 6% | 3% |

Shares of profiled time. Kernel share of find + check: 8.5% on the server, 11% on the laptop (8–14% across resamples of files; that interval does not cover machine noise). "Find" includes interpreted tactic code. The laptop runs used imports from the prebuilt cache and wrote no `.olean`, so serialization is missing.

## Re-checking Mathlib on a laptop

Every declaration re-checked from scratch, with no proof search. Two targets: all of Mathlib (about 2.4 million lines), checked by Lean's kernel from the `.olean` files; and Mathlib's definition of the Riemann zeta function with everything it imports (2,998 of 8,785 files), exported once and checked by four independent kernels. Apple M1 Pro, 8 cores, 16 GB.

| Step | Threads | Wall | CPU | Max RSS |
|---|---|---:|---:|---:|
| **Mathlib.NumberTheory.LSeries.RiemannZeta and the 2,997 Mathlib files it imports (2,998 in all)** | | | | |
| Export proof terms from .olean files (2.6 GB) | 1 thread | 2 min 01 s | 1 min 47 s | 5.0 GiB |
| con-leche (Lean FRO, verified mode) · 409,107 declarations | 8 threads | 36 s | 4 min 04 s | 2.2 GiB |
| con-ron (Rust port of con-leche) · 409,107 declarations | 8 threads | 32 s | 2 min 14 s | 2.4 GiB |
| nanoda (Rust) · 419,806 declarations | 8 threads | 71 s | 5 min 28 s | 2.9 GiB |
| Lean's own kernel, reading the export | 1 thread | 19 min 08 s | 7 min 58 s | 3.6 GiB |
| Lean's own kernel, reading .olean files | 1 thread | 7 min 34 s | 6 min 51 s | 3.0 GiB |
| **All of Mathlib** | | | | |
| Lean's own kernel, reading .olean files | 1 thread | 17 min 37 s | 16 min 25 s | 5.5 GiB |

The checkers trust neither the elaborator nor the cache: they re-check every declaration. con-leche used about 40% less CPU than Lean's kernel here; most of its lead is parallelism. Lean's kernel reading the export spent more than half its wall time waiting rather than computing. nanoda counts declarations differently from con-leche, hence the different totals. Building this closure from source would cost about 1.7 CPU-hours on this laptop (estimated from the 305 sampled files inside it). An export of all of Mathlib needed more memory than the laptop has: after an hour it was mostly swapping, and the file had stopped growing at expression 100,663,291, so I stopped it and used the smaller target.

## Does this undercut "math is easy to verify"?

Mostly no, with three caveats.

**Why no.** The asymmetry holds even in the hardest case. Building the original Riemann proof took about 6 to 7 hours with 48 to 64 build threads. Re-checking its export took 3 minutes with con-leche on 64 threads, or about 2.8 CPU-hours: still a fraction of the build, and the build is only the last step of finding the proof. Checking parallelizes well across declarations, with a long tail (con-leche's slowest single theorem took 55 s).

**Caveat 1: size and computation.** Check time grows with the size of the proof term and with how much computation the kernel is asked to do. AI-written proofs are enormous: the original Riemann proof was 17.4 million lines in 175,187 files, and Anthropic's Fermat proof was 13 million lines (https://www.anthropic.com/research/formalizing-fermats-last-theorem). By November 25 the community had condensed the Riemann proof to 477,000 lines (https://github.com/leanprover-community/riemann-hypothesis); its export shrank 14×, from 61.6 GB to 4.5 GB, the build fell to 32 minutes, and con-leche checked it in 76 seconds.

**Caveat 2: you need the hardware or the patience.** The fast checks used servers with 64 threads and 45 GiB of memory; Lean's kernel needed 83 to 99 GiB. Downloading the export is 7.7 GB compressed. On a 16 GB laptop, checking a proof this size is not practical today.

**Caveat 3: the kernel is not the whole story.** The kernel shows the proof term proves *some* statement. A person still has to check that the statement is the one they care about: that `riemannHypothesis` uses Mathlib's real definition of the zeta function, and that no extra axioms crept in. `lake comparator` automates the mechanical part against a short file of the statements, but on the original proof it took 122 h 45 min (https://math.mit.edu/~drew/grh/), because its kernel stages run on one thread.

## What would make it faster, ranked

| # | Lever | Evidence | Status |
|---|---|---|---|
| 1 | **Parallel checkers** | Riemann proof: 9–48 h on one thread → 3 min 15 s (con-leche, 64 threads), 7 min (con-ron, Rust), 28 min (nanoda, Rust). Laptop, zeta closure: 7 min 34 s → 36 s. Lean can also replay modules in parallel: 12 min vs. 29 min single-threaded on the condensed proof. | con-leche, con-ron and nanoda ship with Lean 4.37. The 3-minute run used con-leche built from its main branch; the copies bundled with Lean 4.36 declined the proof over one unsupported inductive type. Lean FRO's roadmap (https://lean-lang.org/fro/roadmap/y4-1) adds `lake check`, which uses the official (serial) kernel unless you pick another. |
| 2 | **Ship proof terms; verifiers skip the search** | Mathlib on this laptop: about 5.7 CPU-hours to build vs. 16 CPU-minutes for Lean's kernel to re-check all of it. | Works today with `lean4export` plus any checker. Cached `.olean` files need no trust if an independent kernel re-checks them (and you check the statements). |
| 3 | **Shrink the proof** | Riemann proof: 17.4M → 0.48M lines, export 61.6 → 4.5 GB: build ~7 h → 32 min, Lean kernel 9 h → 29 min (on different machines). | Done by the community within five days. Golfing AI proofs before release should be routine. |
| 4 | **Tune the reference kernel** | One allocator setting (`MIMALLOC_GENERIC_COLLECT`) cut Lean's kernel from 48 h to 9 h on the Riemann export. | Cheap. The kernel already uses GMP for big-number arithmetic. |
| 5 | **Certificates instead of computation** | Proving 1,000,003 is prime: `norm_num` builds a certificate in 14 ms that the kernel checks in 8 ms. Plain `decide` hits the recursion limit (raised to 100,000) after about 30 s of elaboration. `decide +kernel` hits the kernel’s own recursion limit in 0.2 s; with the limit raised to 1,000,000, Lean ran 14 minutes and then crashed without an answer. `native_decide` takes 6 ms but adds an axiom. | A checkable certificate gives speed without new trust. `native_decide` is fast but trusts the compiler (each use is now its own axiom), so Mathlib bans it. |
| 6 | **Cheaper tactics in finished proofs** | On small goals the gaps are milliseconds: `simp` 25 ms vs. `simp only` 13 ms; `nlinarith` 92 ms vs. a `calc` proof 77 ms. Across Mathlib, `simp` is about 10% of build CPU time (radar). | Speeds the find stage only. Worth it in libraries that rebuild constantly, like Mathlib. |
| 7 | **Caching and parallel builds** | Mathlib's cache: 9,211 files in under 2 minutes, vs. 5.5 minutes on Lean FRO's 48-core server or about an hour or more on a laptop. | Done. A cache alone verifies nothing, but pairs well with #1 and #2. |

## Do we need a new language?

**No, though Lean's design does explain part of the cost.** Metamath (https://us.metamath.org/) checks all of set.mm in about half a second (metamath-knife, 575 ms: https://groups.google.com/g/metamath/c/RQX4HPaq954), because each step is an explicit substitution and checking is linear. Lean's kernel is different: to compare two terms it may have to unfold definitions and compute, so a small proof can demand a lot of work (a one-line `decide +kernel` proof that 1,000,003 is prime ran 14 minutes and crashed without an answer, while a `norm_num` certificate for the same fact checks in 8 ms). That is a deliberate trade: proofs stay short, and the kernel does routine computation.

Lean already has the levers to control that cost: certificates instead of kernel computation, limits on reduction, and a library culture (Mathlib's) that bans the shortcuts. The slow part, finding proofs, is search, and it is slow in every system; a new language would not change that. What the Riemann case shows is a tooling gap that is already closing: the default checker was serial and memory-hungry, and the fast ones were weeks old. The useful work is to make a parallel checker the default in `lake check`, to golf AI proofs before release, and to publish proof-term exports with every big result.

## Method and how to reproduce

Machine: Apple M1 Pro, 8 cores (6 performance, 2 efficiency), 16 GB, macOS 15.8.4, with other apps running. Lean v4.37.0, Mathlib v4.37.0 (commit `b19a33db`). All scripts and raw data are in https://github.com/Rhys-Lindmark/rhyslindmark-website/tree/main/scripts/lean-speed; its README has the full steps.

1. Install Lean and fetch Mathlib's prebuilt cache:

```bash
curl -sSfL https://raw.githubusercontent.com/leanprover/elan/master/elan-init.sh | sh -s -- -y --default-toolchain none
mkdir bench && cp lean-toolchain lakefile.toml bench/ && cd bench   # files from scripts/lean-speed
echo 'import Mathlib.Tactic' > LeanSpeed.lean
lake update && lake exe cache get      # 9,211 files, about 2 minutes, 7.6 GB
```

2. Split time by stage on a random 10% of Mathlib:

```bash
python3 ../profile_sample.py "$PWD" data/sample10.jsonl 0.10 42 5
python3 ../analyze_sample.py data/sample10.jsonl 8785
```

Each file runs as `lean -Dprofiler=true -j1 FILE` with the options Mathlib's lakefile passes (`maxSynthPendingDepth=3`, its linters). It writes no `.olean`, so serialization time is missing. The profiler's "type checking" category is the kernel call. Five files ran at once.

3. Re-check with independent kernels:

```bash
lake env leanchecker --fresh Mathlib            # all of Mathlib, Lean's kernel
bash ../run_checkers.sh "$PWD" exports data/checkers-zeta Mathlib.NumberTheory.LSeries.RiemannZeta
#   leanexport MODULE > export.ndjson
#   con-leche --jobs=8 export.ndjson ; con-ron --jobs=8 export.ndjson
#   nanoda_bin nanoda.json ; leanchecker --from-export export.ndjson ; leanchecker --fresh MODULE
```

4. Proof-style micro-benchmarks:

```bash
cp -r ../micro . && bash ../run_micro.sh "$PWD" data/micro.jsonl
```

Not done here: building the Riemann proof. Its repository fetches a third-party build cache with its own scripts, which this run did not execute. The Riemann numbers are published ones, linked per row.

By Rhys Lindmark (https://rhyslindmark.com), with Claude. An outside review of an earlier draft caught several errors, now fixed. Corrections welcome.

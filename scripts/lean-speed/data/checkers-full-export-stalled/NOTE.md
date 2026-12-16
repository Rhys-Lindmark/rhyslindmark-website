# Full-Mathlib export: stopped, not finished

`leanexport Mathlib > export.ndjson` was started on 2026-12-16 on the 16 GB M1 Pro (launched with nohup, so it ran at nice 5). Its memory use grew to about 7–8 GB while other apps were running, and the machine swapped heavily.

After about an hour the export file was 5.94 GB and had not grown for 20 minutes; its last complete line was expression id 100,663,291. The process was killed and the partial file deleted. `export.err` holds the `/usr/bin/time -l` output of the killed process: 3,600 s wall but only 311 s user and 825 s system CPU, 8.8 GB max RSS and 19.8 million page faults, which is what swapping looks like.

Instead, the page uses `leanchecker --fresh Mathlib` (Lean's kernel on all of Mathlib, no export needed; see `../checkers-mathlib/`) and a smaller export of `Mathlib.NumberTheory.LSeries.RiemannZeta` and its imports (`../checkers-zeta/`).

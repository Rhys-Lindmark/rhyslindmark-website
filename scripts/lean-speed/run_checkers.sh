#!/bin/bash
# Export a module and everything it imports from the prebuilt .olean cache, then re-check every
# declaration with several independent kernels. Each step is timed with /usr/bin/time -l.
# (A full `leanexport Mathlib` needed more than this 16 GB laptop's memory and stalled.)
# Usage: run_checkers.sh BENCH_DIR EXPORT_DIR LOG_DIR MODULE
set -u
B="$1"; E="$2"; L="$3"; MOD="$4"; mkdir -p "$E" "$L"
export PATH="$HOME/.elan/toolchains/leanprover--lean4---v4.37.0/bin:$PATH"
cd "$B" && export LEAN_PATH="$(lake env printenv LEAN_PATH)"
X="$E/export.ndjson"; J=$(sysctl -n hw.ncpu)
step() { name="$1"; shift; echo "== $name: $*" | tee -a "$L/steps.txt"
  /usr/bin/time -l "$@" > "$L/$name.out" 2> "$L/$name.err"; echo "exit=$?" >> "$L/$name.err"; tail -22 "$L/$name.err" | egrep "real|maximum resident|exit=" | tee -a "$L/steps.txt"; }
[ -s "$X" ] || { echo "== export" | tee -a "$L/steps.txt"; /usr/bin/time -l leanexport "$MOD" > "$X" 2> "$L/export.err"; echo "exit=$?" >> "$L/export.err"; egrep "real|maximum resident|exit=" "$L/export.err" | tee -a "$L/steps.txt"; ls -l "$X" | tee -a "$L/steps.txt"; wc -c < "$X" > "$L/export_bytes.txt"; }
cat > "$E/nanoda.json" <<JSON
{"export_file_path": "$X", "use_stdin": false, "num_threads": $J,
 "permitted_axioms": ["propext", "Classical.choice", "Quot.sound", "Lean.trustCompiler"],
 "unpermitted_axiom_hard_error": false, "nat_extension": true, "string_extension": true,
 "print_success_message": true}
JSON
step con-leche con-leche --jobs=$J "$X"
step con-ron con-ron --jobs=$J "$X"
step nanoda nanoda_bin "$E/nanoda.json"
step leanchecker-export leanchecker --from-export "$X"
step leanchecker-fresh leanchecker --fresh "$MOD"
echo "== all done" | tee -a "$L/steps.txt"

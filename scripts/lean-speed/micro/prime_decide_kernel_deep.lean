import Mathlib

set_option maxRecDepth 1000000 in
theorem p : Nat.Prime 1000003 := by decide +kernel

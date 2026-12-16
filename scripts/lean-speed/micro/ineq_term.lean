import Mathlib

theorem t (a b : ℝ) : 2 * a * b ≤ a ^ 2 + b ^ 2 := by
  have h := sq_nonneg (a - b); linarith [h, show (a - b) ^ 2 = a ^ 2 - 2 * a * b + b ^ 2 by ring]

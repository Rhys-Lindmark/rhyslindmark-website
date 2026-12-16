import Mathlib

theorem t (s : Finset ℕ) (f : ℕ → ℕ) : ∑ i ∈ s, (2 * f i + 0) * 1 = 2 * ∑ i ∈ s, f i := by simp only [add_zero, mul_one, Finset.mul_sum]

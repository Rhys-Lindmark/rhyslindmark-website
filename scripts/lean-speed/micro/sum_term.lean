import Mathlib

theorem t (s : Finset ℕ) (f : ℕ → ℕ) : ∑ i ∈ s, (2 * f i + 0) * 1 = 2 * ∑ i ∈ s, f i :=
  (Finset.sum_congr rfl fun i _ => by rw [add_zero, mul_one]).trans (Finset.mul_sum s f 2).symm

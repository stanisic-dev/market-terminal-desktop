//! Exponential backoff with bounded jitter.
//!
//! The delay for attempt `n` (0-based) is `min(max, base * factor^n)`, then spread by ±`jitter`
//! (a fraction of the delay) so that many desktops that lost the same network do not all hit the
//! site in the same second when it comes back. The jitter source is passed in, which keeps the
//! function deterministic under test.

use std::time::Duration;

/// Backoff parameters.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Backoff {
    pub base: Duration,
    pub max: Duration,
    pub factor: f64,
    /// Fraction of the delay used for jitter, clamped to `0.0..=0.5`.
    pub jitter: f64,
}

impl Default for Backoff {
    /// 1 s, 2 s, 4 s … capped at 60 s, ±20 %.
    fn default() -> Self {
        Self {
            base: Duration::from_secs(1),
            max: Duration::from_secs(60),
            factor: 2.0,
            jitter: 0.2,
        }
    }
}

impl Backoff {
    /// Delay before retry number `attempt`. `unit` is a random number in `0.0..1.0`; `0.5` means
    /// "no jitter".
    pub fn delay(&self, attempt: u32, unit: f64) -> Duration {
        let base = self.base.as_secs_f64();
        let max = self.max.as_secs_f64().max(base);
        let exp = self.factor.max(1.0).powi(attempt.min(64) as i32);
        let raw = (base * exp).min(max);
        let j = self.jitter.clamp(0.0, 0.5);
        let unit = if unit.is_finite() {
            unit.clamp(0.0, 1.0)
        } else {
            0.5
        };
        let spread = raw * j * (unit * 2.0 - 1.0);
        Duration::from_secs_f64((raw + spread).clamp(0.0, max * (1.0 + j)))
    }
}

/// A tiny xorshift generator so the app does not need a `rand` dependency for jitter.
#[derive(Debug, Clone)]
pub struct Jitter(u64);

impl Jitter {
    pub fn new(seed: u64) -> Self {
        Self(seed.max(1))
    }

    /// Next value in `0.0..1.0`.
    pub fn next_unit(&mut self) -> f64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        (x >> 11) as f64 / (1u64 << 53) as f64
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn grows_exponentially_then_caps() {
        let b = Backoff::default();
        let secs: Vec<u64> = (0..9).map(|n| b.delay(n, 0.5).as_secs()).collect();
        assert_eq!(secs, vec![1, 2, 4, 8, 16, 32, 60, 60, 60]);
    }

    #[test]
    fn jitter_stays_within_bounds() {
        let b = Backoff::default();
        let mut j = Jitter::new(42);
        for attempt in 0..20 {
            let mid = b.delay(attempt, 0.5).as_secs_f64();
            for _ in 0..200 {
                let d = b.delay(attempt, j.next_unit()).as_secs_f64();
                assert!(
                    d >= mid * 0.8 - 1e-9 && d <= mid * 1.2 + 1e-9,
                    "attempt {attempt}: {d} vs {mid}"
                );
            }
        }
    }

    #[test]
    fn survives_hostile_inputs() {
        let b = Backoff {
            factor: 0.1,
            jitter: 9.0,
            ..Backoff::default()
        };
        assert_eq!(b.delay(5, 0.5), Duration::from_secs(1));
        assert!(b.delay(u32::MAX, f64::NAN) <= Duration::from_secs(90));
    }

    #[test]
    fn jitter_generator_is_uniform_enough() {
        let mut j = Jitter::new(7);
        let n = 10_000;
        let mean: f64 = (0..n).map(|_| j.next_unit()).sum::<f64>() / n as f64;
        assert!((mean - 0.5).abs() < 0.02, "mean {mean}");
    }
}

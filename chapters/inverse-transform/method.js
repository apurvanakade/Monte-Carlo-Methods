/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/inverse-transform/index.qmd: inverse transform
// sampling (X = F^{-1}(U)) for a few continuous distributions, the generalized
// inverse for a CDF with jumps and flat stretches, sampling from a slice of a
// distribution, the normal quantile by Newton's method, the Box-Muller
// transform, and three Poisson samplers. Imported by the page's OJS cells and
// by method.test.js. Pure functions of numbers and a random source `rng` (a
// function returning uniforms on [0, 1), e.g. from VM.sampling.seededRandom);
// no DOM, no OJS. The normal CDF, quantile and density come from the library,
// read as globalThis.VM when a function is called.

// A uniform on the open interval (0, 1): rng can return exactly 0, where a
// quantile function may be infinite, so a 0 is drawn again.
export function openUniform(rng) {
  let u = rng()
  while (u === 0) u = rng()
  return u
}

// Triangular density on [a, b] with mode c.
export function triangularPdf(x, a, b, c) {
  if (a <= x && x < c) return 2 * (x - a) / ((b - a) * (c - a))
  if (c <= x && x <= b) return 2 * (b - x) / ((b - a) * (b - c))
  return 0
}

// Its CDF: a parabola opening upward on [a, c], downward on [c, b].
export function triangularCdf(x, a, b, c) {
  if (x <= a) return 0
  if (x >= b) return 1
  if (x <= c) return (x - a) * (x - a) / ((b - a) * (c - a))
  return 1 - (b - x) * (b - x) / ((b - a) * (b - c))
}

// Its quantile function: one square root on each side of u = F(c).
export function triangularQuantile(u, a, b, c) {
  if (u <= (c - a) / (b - a)) return a + Math.sqrt(u * (b - a) * (c - a))
  return b - Math.sqrt((1 - u) * (b - a) * (b - c))
}

// The distributions of the app. Each has its CDF, its quantile function
// F^{-1} (for u in (0, 1)) and its density, the window [lo, hi] the app
// draws, and its mean and median (mean null where it does not exist). Keys
// are the app's URL values.
export const distributions = {
  exponential: {
    label: "Exponential, rate 1",
    cdf: x => (x <= 0 ? 0 : 1 - Math.exp(-x)),
    quantile: u => -Math.log(1 - u),
    pdf: x => (x < 0 ? 0 : Math.exp(-x)),
    lo: 0, hi: 6, mean: 1, median: Math.log(2)
  },
  weibull: {
    label: "Weibull, shape 2, scale 1",
    cdf: x => (x <= 0 ? 0 : 1 - Math.exp(-x * x)),
    quantile: u => Math.sqrt(-Math.log(1 - u)),
    pdf: x => (x < 0 ? 0 : 2 * x * Math.exp(-x * x)),
    lo: 0, hi: 3, mean: Math.sqrt(Math.PI) / 2, median: Math.sqrt(Math.log(2))
  },
  triangular: {
    label: "Triangular on [0, 1], mode 1/4",
    cdf: x => triangularCdf(x, 0, 1, 0.25),
    quantile: u => triangularQuantile(u, 0, 1, 0.25),
    pdf: x => triangularPdf(x, 0, 1, 0.25),
    lo: 0, hi: 1, mean: 1.25 / 3, median: 1 - Math.sqrt(0.375)
  },
  cauchy: {
    label: "Cauchy",
    cdf: x => 0.5 + Math.atan(x) / Math.PI,
    quantile: u => Math.tan(Math.PI * (u - 0.5)),
    pdf: x => 1 / (Math.PI * (1 + x * x)),
    lo: -8, hi: 8, mean: null, median: 0
  },
  normal: {
    label: "Standard normal",
    cdf: x => globalThis.VM.distributions.normalCdf(x),
    quantile: u => globalThis.VM.distributions.normalQuantile(u),
    pdf: x => globalThis.VM.distributions.normalPdf(x, 0, 1),
    lo: -4, hi: 4, mean: 0, median: 0
  }
}

// n uniforms on (0, 1) and the samples xs[i] = quantile(us[i]).
export function inverseTransformSample(rng, quantile, n) {
  const us = [], xs = []
  for (let i = 0; i < n; i++) {
    const u = openUniform(rng)
    us.push(u)
    xs.push(quantile(u))
  }
  return {us, xs}
}

// The mean, median and largest of the first n of xs.
export function sampleSummary(xs, n) {
  const sorted = xs.slice(0, n).sort((a, b) => a - b)
  let sum = 0
  for (const x of sorted) sum += x
  let median = sorted[(n - 1) / 2]
  if (n % 2 === 0) median = (sorted[n / 2 - 1] + sorted[n / 2]) / 2
  return {n, mean: sum / n, median, max: sorted[n - 1]}
}

// A histogram of the first n of xs over [lo, hi] in `bins` equal bins, as
// densities: count / (n * width). Samples outside the window are left out of
// the bars but still counted in n, so the bars line up with the density on
// the window even when it has mass outside (the Cauchy).
export function histogram(xs, n, lo, hi, bins) {
  const width = (hi - lo) / bins
  const counts = []
  for (let k = 0; k < bins; k++) counts.push(0)
  for (let i = 0; i < n; i++) {
    if (xs[i] < lo || xs[i] >= hi) continue
    counts[Math.min(bins - 1, Math.floor((xs[i] - lo) / width))]++
  }
  const centers = [], densities = []
  for (let k = 0; k < bins; k++) {
    centers.push(lo + (k + 0.5) * width)
    densities.push(counts[k] / (n * width))
  }
  return {centers, densities, width}
}

// The generalized inverse F^{-1}(u) = min{x : F(x) >= u} of a discrete
// distribution on increasing `values` with probabilities `probs`: walk up the
// cumulative sums until they reach u.
export function discreteQuantile(u, values, probs) {
  let cumulative = 0
  for (let i = 0; i < values.length; i++) {
    cumulative += probs[i]
    if (cumulative >= u) return values[i]
  }
  return values[values.length - 1]
}

// The geometric distribution on 1, 2, 3, ... (trials until the first success,
// success probability p): its generalized inverse in closed form,
// ceil(ln(1 - u) / ln(1 - p)), at least 1.
export function geometricQuantile(u, p) {
  return Math.max(1, Math.ceil(Math.log(1 - u) / Math.log(1 - p)))
}

// The same value by walking up the CDF 1 - (1 - p)^k, for checking.
export function geometricQuantileSearch(u, p) {
  let k = 1
  let survive = 1 - p
  while (1 - survive < u) {
    k++
    survive *= 1 - p
  }
  return k
}

// The figure's mixed distribution: X = 0 with probability 0.3, and otherwise
// uniform on [1, 2]. Its CDF jumps by 0.3 at 0 and is flat on [0, 1].
export function mixedCdf(x) {
  if (x < 0) return 0
  if (x < 1) return 0.3
  if (x < 2) return 0.3 + 0.7 * (x - 1)
  return 1
}

// Its generalized inverse min{x : F(x) >= u}, for u in (0, 1].
export function mixedQuantile(u) {
  if (u <= 0.3) return 0
  return 1 + (u - 0.3) / 0.7
}

// A sample of X given a < X <= b from one uniform u: the quantile at a point
// uniform on (F(a), F(b)).
export function truncatedQuantile(u, cdf, quantile, a, b) {
  const lower = cdf(a)
  const upper = cdf(b)
  return quantile(lower + u * (upper - lower))
}

// The standard normal quantile by Newton's method on Phi(x) = u, started at
// x = 0: x <- x - (Phi(x) - u) / phi(x), until a step is below tol. Returns
// the root and the number of steps taken.
export function normalQuantileNewton(u, tol = 1e-12, maxSteps = 200) {
  const d = globalThis.VM.distributions
  let x = 0
  let steps = 0
  while (steps < maxSteps) {
    const step = (d.normalCdf(x) - u) / d.normalPdf(x, 0, 1)
    x -= step
    steps++
    if (Math.abs(step) < tol) break
  }
  return {x, steps}
}

// The Box-Muller transform: two uniforms to two independent standard normals.
// The radius is the inverse transform of R's CDF 1 - exp(-r^2 / 2), and the
// angle is uniform.
export function boxMuller(u1, u2) {
  const r = Math.sqrt(-2 * Math.log(1 - u1))
  const theta = 2 * Math.PI * u2
  return [r * Math.cos(theta), r * Math.sin(theta)]
}

// n Box-Muller pairs: the uniforms (u1s, u2s) and the normals (xs, ys).
export function boxMullerSample(rng, n) {
  const u1s = [], u2s = [], xs = [], ys = []
  for (let i = 0; i < n; i++) {
    const u1 = rng()
    const u2 = rng()
    const [x, y] = boxMuller(u1, u2)
    u1s.push(u1)
    u2s.push(u2)
    xs.push(x)
    ys.push(y)
  }
  return {u1s, u2s, xs, ys}
}

// A Poisson(rate) count as the number of arrivals in [0, 1] when the gaps
// between arrivals are independent Exponential(rate), each -ln(U) / rate with
// U uniform on (0, 1]. Returns the count, the arrival times, and the number
// of uniforms used (count + 1).
export function poissonByGaps(rng, rate) {
  const times = []
  let time = 0
  let uniforms = 0
  for (;;) {
    time += -Math.log(1 - rng()) / rate
    uniforms++
    if (time > 1) return {count: times.length, times, uniforms}
    times.push(time)
  }
}

// Knuth's version of the same sampler: multiply uniforms until the product
// drops to exp(-rate) or below, with no logarithm in the loop. For rate above
// about 745, exp(-rate) is 0 in double precision, and the loop then runs
// until the product itself underflows: the count returned is wrong.
export function poissonKnuth(rng, rate) {
  const limit = Math.exp(-rate)
  let product = 1
  let uniforms = 0
  for (;;) {
    product *= 1 - rng()
    uniforms++
    if (product <= limit) return {count: uniforms - 1, uniforms}
  }
}

// Poisson(rate) by the inverse transform, from one uniform u: walk up the
// CDF, using P(N = k + 1) = P(N = k) * rate / (k + 1).
export function poissonInversion(u, rate) {
  let k = 0
  let mass = Math.exp(-rate)
  let cumulative = mass
  while (cumulative < u) {
    k++
    mass *= rate / k
    cumulative += mass
    // Past the bulk the masses fall below rounding, and the sum can stall
    // just under u.
    if (mass === 0 && k > rate) break
  }
  return k
}

// One long stream of arrivals with exponential gaps, for the app: the arrival
// times up to time `end` (a whole number), and counts[m], the number of
// arrivals in [m, m + 1). Gaps run across the whole numbers; since they are
// memoryless, the counts are still independent Poisson(rate) samples.
export function poissonStream(rng, rate, end) {
  const times = [], counts = []
  for (let m = 0; m < end; m++) counts.push(0)
  let time = -Math.log(1 - rng()) / rate
  while (time < end) {
    times.push(time)
    counts[Math.floor(time)]++
    time += -Math.log(1 - rng()) / rate
  }
  return {times, counts}
}

// The mean, variance (dividing by n), fraction of zeros and largest of a
// list of counts.
export function countSummary(counts) {
  const n = counts.length
  let sum = 0, sumSquares = 0, zeros = 0, max = 0
  for (const c of counts) {
    sum += c
    sumSquares += c * c
    if (c === 0) zeros++
    max = Math.max(max, c)
  }
  const mean = sum / n
  return {n, mean, variance: sumSquares / n - mean * mean, zeroFraction: zeros / n, max}
}

// The fraction of `counts` equal to each k = 0, ..., max.
export function countFrequencies(counts, max) {
  const frequencies = []
  for (let k = 0; k <= max; k++) frequencies.push(0)
  for (const c of counts) {
    if (c <= max) frequencies[c] += 1 / counts.length
  }
  return frequencies
}

// The mean of `samples` counts from Knuth's sampler at each rate, with the
// 10% and 90% quantiles of the counts (lo, hi).
export function knuthMeans(rng, rates, samples) {
  const points = []
  for (const rate of rates) {
    const counts = []
    let sum = 0
    for (let i = 0; i < samples; i++) {
      const count = poissonKnuth(rng, rate).count
      counts.push(count)
      sum += count
    }
    counts.sort((a, b) => a - b)
    points.push({
      rate, mean: sum / samples,
      lo: counts[Math.floor(0.1 * (samples - 1))],
      hi: counts[Math.ceil(0.9 * (samples - 1))]
    })
  }
  return points
}

/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/probability-review/index.qmd: matches in a
// shuffled deck, two dice and their conditional moments, sample averages of
// several distributions and their confidence intervals, a heavy-tailed
// average, the plug-in estimator of a coin's variance, and the average of a
// correlated chain. Imported by the page's OJS cells and by method.test.js.
// Functions of numbers and a random source `rng` (a function returning
// uniforms on [0, 1), e.g. from VM.sampling.seededRandom); the library is
// read as globalThis.VM; no DOM, no OJS.

// ---------------------------------------------------------------------------
// Dice
// ---------------------------------------------------------------------------

// One roll of a fair die: 1, ..., 6.
export function rollDie(rng) {
  return 1 + Math.floor(6 * rng())
}

// The probability mass function of the sum of n fair dice, by convolving one
// die at a time: pmf[s] = P(sum = s) for s = 0, ..., 6n.
export function diceSumPmf(n) {
  let pmf = [1]
  for (let roll = 0; roll < n; roll++) {
    const next = new Array(pmf.length + 6).fill(0)
    for (let s = 0; s < pmf.length; s++) {
      for (let face = 1; face <= 6; face++) next[s + face] += pmf[s] / 6
    }
    pmf = next
  }
  return pmf
}

// The exact probability that the average of n fair dice is at least `delta`
// away from 3.5, from diceSumPmf.
export function diceAverageTail(n, delta) {
  const pmf = diceSumPmf(n)
  let tail = 0
  for (let s = n; s <= 6 * n; s++) {
    if (Math.abs(s / n - 3.5) >= delta - 1e-12) tail += pmf[s]
  }
  return tail
}

// The 36 equally likely outcomes of two dice, seen through a statistic of the
// pair: "sum" (d1 + d2) or "max". Returns
//   points       [{d1, value, count}]: the values the statistic takes for each
//                first die, and how many of the six second dice give each;
//   conditional  [{d1, mean, variance}]: the mean and variance of the
//                statistic given the first die;
//   mean, variance   of the statistic over all 36 outcomes;
//   explained    the variance of the conditional mean;
//   unexplained  the mean of the conditional variance.
export function twoDice(statistic) {
  const points = [], conditional = []
  let total = 0, totalSquares = 0
  for (let d1 = 1; d1 <= 6; d1++) {
    const counts = new Map()
    let sum = 0, sumSquares = 0
    for (let d2 = 1; d2 <= 6; d2++) {
      let value = d1 + d2
      if (statistic === "max") value = Math.max(d1, d2)
      counts.set(value, (counts.get(value) || 0) + 1)
      sum += value
      sumSquares += value * value
    }
    for (const [value, count] of counts) points.push({d1, value, count})
    const mean = sum / 6
    conditional.push({d1, mean, variance: sumSquares / 6 - mean * mean})
    total += sum
    totalSquares += sumSquares
  }
  const mean = total / 36
  const variance = totalSquares / 36 - mean * mean
  let explained = 0, unexplained = 0
  for (const row of conditional) {
    explained += (row.mean - mean) ** 2 / 6
    unexplained += row.variance / 6
  }
  return {points, conditional, mean, variance, explained, unexplained}
}

// ---------------------------------------------------------------------------
// Matches in a shuffled deck
// ---------------------------------------------------------------------------

// Shuffles the cards 0, ..., n - 1 (Fisher-Yates) and counts the cards that
// end where they started.
export function shuffleMatches(rng, n) {
  const deck = []
  for (let i = 0; i < n; i++) deck.push(i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor((i + 1) * rng())
    const swap = deck[i]
    deck[i] = deck[j]
    deck[j] = swap
  }
  let matches = 0
  for (let i = 0; i < n; i++) {
    if (deck[i] === i) matches++
  }
  return matches
}

// `runs` shuffles of an n-card deck: frequency[m] is the fraction of shuffles
// with m matches, and mean and variance are those of the number of matches
// over the runs (the variance divides by runs - 1).
export function matchCounts(rng, n, runs) {
  const frequency = new Array(n + 1).fill(0)
  let sum = 0, sumSquares = 0
  for (let run = 0; run < runs; run++) {
    const m = shuffleMatches(rng, n)
    frequency[m] += 1 / runs
    sum += m
    sumSquares += m * m
  }
  const mean = sum / runs
  return {n, runs, frequency, mean, variance: (sumSquares - runs * mean * mean) / (runs - 1)}
}

// ---------------------------------------------------------------------------
// Sample averages
// ---------------------------------------------------------------------------

// The distributions of the averaging app: one draw from `sample(rng)`, with
// its exact mean and variance. `lattice` is the spacing of the values of a
// discrete distribution (they are its integer multiples), and null for a
// continuous one. Keys are the app's URL values.
export const distributions = {
  die: {label: "A fair die", sample: rollDie, mean: 3.5, variance: 35 / 12, lattice: 1},
  uniform: {label: "Uniform on [0, 1]", sample: rng => rng(), mean: 0.5, variance: 1 / 12, lattice: null},
  exponential: {label: "Exponential, rate 1", sample: rng => -Math.log(1 - rng()), mean: 1, variance: 1, lattice: null},
  rare: {label: "Coin with p = 0.02", sample: rng => (rng() < 0.02 ? 1 : 0), mean: 0.02, variance: 0.02 * 0.98, lattice: 1}
}

// `runs` independent experiments of maxN draws each. sums[r * (maxN + 1) + n]
// and squares[...] are the sum and the sum of squares of experiment r's first
// n draws, so one set of draws serves every sample size n <= maxN.
export function runningSums(rng, distribution, runs, maxN) {
  const stride = maxN + 1
  const sums = new Float64Array(runs * stride)
  const squares = new Float64Array(runs * stride)
  for (let r = 0; r < runs; r++) {
    const base = r * stride
    for (let n = 1; n <= maxN; n++) {
      const x = distribution.sample(rng)
      sums[base + n] = sums[base + n - 1] + x
      squares[base + n] = squares[base + n - 1] + x * x
    }
  }
  return {sums, squares, runs, maxN}
}

// What the experiments of runningSums look like at sample size n >= 2:
//   mean, sd     of the averages over the experiments (sd divides by runs - 1);
//   coverage     the fraction of experiments whose interval
//                average ± zLevel sd / sqrt(n), with the exact sd, contains
//                the exact mean;
//   coverageS    the same with each experiment's own sample standard deviation
//                S in place of sd: the interval a practitioner can compute.
export function averagesSummary(running, distribution, n, zLevel = 1.96) {
  const stride = running.maxN + 1
  const sigma = Math.sqrt(distribution.variance)
  let total = 0, totalSquares = 0, covered = 0, coveredS = 0
  for (let r = 0; r < running.runs; r++) {
    const sum = running.sums[r * stride + n]
    const average = sum / n
    const s2 = Math.max(0, (running.squares[r * stride + n] - n * average * average) / (n - 1))
    const error = average - distribution.mean
    if (Math.abs(error) <= zLevel * sigma / Math.sqrt(n)) covered++
    if (Math.abs(error) <= zLevel * Math.sqrt(s2 / n)) coveredS++
    total += average
    totalSquares += average * average
  }
  const mean = total / running.runs
  const sd = Math.sqrt(Math.max(0, (totalSquares - running.runs * mean * mean) / (running.runs - 1)))
  return {n, mean, sd, coverage: covered / running.runs, coverageS: coveredS / running.runs}
}

// A histogram of the experiments' standardized averages at sample size n,
// (average - mean) / (sd / sqrt(n)), over [-range, range], as densities: the
// bars' total area is 1, so the standard normal density overlays directly.
// Returns {centers, densities, width}; an average beyond the range is counted
// in the end bar.
//
// A continuous distribution gets bars of width `target`. The sum of n draws
// of a discrete one moves in steps of its lattice, so its standardized
// average moves in steps of h = lattice / (sd sqrt(n)); bars of any other
// width would hold unequal numbers of those steps and show ripples that are
// not in the data. Its bars are k h wide, k the whole number of steps nearest
// `target`, each holding exactly k consecutive values of the sum.
export function standardizedHistogram(running, distribution, n, target = 0.25, range = 4) {
  const stride = running.maxN + 1
  const scale = Math.sqrt(distribution.variance * n)
  let step = 1, perBar = 1, width = target
  if (distribution.lattice !== null) {
    step = distribution.lattice
    perBar = Math.max(1, Math.round(target * scale / step))
    width = perBar * step / scale
  }
  // The center of bar j, in standardized units.
  const center = j => {
    if (distribution.lattice === null) return (j + 0.5) * target
    return ((j * perBar + (perBar - 1) / 2) * step - n * distribution.mean) / scale
  }
  // The first and last bars whose centers lie in the range.
  let first, last
  if (distribution.lattice === null) {
    first = Math.round(-range / target)
    last = Math.round(range / target) - 1
  } else {
    first = Math.ceil(((n * distribution.mean - range * scale) / step - (perBar - 1) / 2) / perBar)
    last = Math.floor(((n * distribution.mean + range * scale) / step - (perBar - 1) / 2) / perBar)
  }
  const counts = new Array(last - first + 1).fill(0)
  for (let r = 0; r < running.runs; r++) {
    const sum = running.sums[r * stride + n]
    let j
    if (distribution.lattice === null) j = Math.floor((sum - n * distribution.mean) / scale / target)
    else j = Math.floor(Math.round(sum / step) / perBar)
    j = Math.min(last, Math.max(first, j))
    counts[j - first]++
  }
  const centers = [], densities = []
  for (let j = first; j <= last; j++) {
    centers.push(center(j))
    densities.push(counts[j - first] / (running.runs * width))
  }
  return {centers, densities, width}
}

// The exact probability that the interval phat ± zLevel S / sqrt(n) contains
// p, for phat the fraction of successes in n coin flips with success
// probability p, and S^2 = n phat (1 - phat) / (n - 1) the flips' sample
// variance. A sum of binomial probabilities, using
// VM.distributions.binomialPmf.
export function coinCoverage(n, p, zLevel = 1.96) {
  let coverage = 0
  for (let k = 0; k <= n; k++) {
    const phat = k / n
    const halfWidth = zLevel * Math.sqrt(phat * (1 - phat) / (n - 1))
    if (Math.abs(phat - p) <= halfWidth) coverage += globalThis.VM.distributions.binomialPmf(k, n, p)
  }
  return coverage
}

// ---------------------------------------------------------------------------
// Error against sample size
// ---------------------------------------------------------------------------

// Sample sizes from 10 to max, about perDecade per decade, rounded to
// integers.
export function checkpoints(max, perDecade = 8) {
  const out = []
  const top = Math.log10(max)
  for (let k = 0; ; k++) {
    const e = 1 + k / perDecade
    if (e > top + 1e-9) break
    const n = Math.round(10 ** e)
    if (out.length === 0 || n > out[out.length - 1]) out.push(n)
  }
  if (out[out.length - 1] !== max) out.push(max)
  return out
}

function quantile(sorted, q) {
  const pos = (sorted.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
}

// One point per sample size: the RMS (rms), the median, and the 10% and 90%
// quantiles (lo, hi) of each list in errors, where errors[k] holds the
// absolute errors at n = counts[k].
function errorSummary(counts, errors) {
  const points = []
  for (let k = 0; k < counts.length; k++) {
    const sorted = errors[k].slice().sort((a, b) => a - b)
    let sumSquares = 0
    for (const e of sorted) sumSquares += e * e
    points.push({n: counts[k], rms: Math.sqrt(sumSquares / sorted.length), median: quantile(sorted, 0.5),
      lo: quantile(sorted, 0.1), hi: quantile(sorted, 0.9)})
  }
  return points
}

// The error of the average of n i.i.d. draws of `sample(rng)`, whose mean is
// `mean`, at each n in counts (increasing), over `runs` independent runs that
// add draws one at a time. Returns
//   points     [{n, rms, median, lo, hi}] of |average - mean| over the runs;
//   coverage   the fraction of runs whose interval average ± zLevel S / sqrt(n)
//              contains the mean at the last n, S the run's sample standard
//              deviation.
export function averageErrors(rng, sample, mean, counts, runs, zLevel = 1.96) {
  const errors = []
  for (let k = 0; k < counts.length; k++) errors.push([])
  const last = counts[counts.length - 1]
  let covered = 0
  for (let run = 0; run < runs; run++) {
    let sum = 0, sumSquares = 0
    let next = 0
    for (let i = 1; i <= last; i++) {
      const x = sample(rng)
      sum += x
      sumSquares += x * x
      if (i === counts[next]) {
        errors[next].push(Math.abs(sum / i - mean))
        next++
      }
    }
    const average = sum / last
    const s2 = Math.max(0, (sumSquares - last * average * average) / (last - 1))
    if (Math.abs(average - mean) <= zLevel * Math.sqrt(s2 / last)) covered++
  }
  return {points: errorSummary(counts, errors), coverage: covered / runs}
}

// A draw of U^(-a) for U uniform on (0, 1]: mean 1 / (1 - a) for a < 1, and
// a finite variance only for a < 1/2.
export function powerSample(a) {
  return rng => (1 - rng()) ** -a
}

// ---------------------------------------------------------------------------
// The plug-in estimator of a coin's variance
// ---------------------------------------------------------------------------

// The exact bias and standard error of phat (1 - phat) as an estimator of
// p (1 - p), for phat the fraction of successes in n flips of a coin with
// success probability p: sums over the binomial distribution, using
// VM.distributions.binomialPmf.
export function pluginVarianceMoments(n, p) {
  const values = [], weights = []
  let mean = 0
  for (let k = 0; k <= n; k++) {
    const phat = k / n
    const value = phat * (1 - phat)
    const weight = globalThis.VM.distributions.binomialPmf(k, n, p)
    values.push(value)
    weights.push(weight)
    mean += weight * value
  }
  let variance = 0
  for (let k = 0; k <= n; k++) variance += weights[k] * (values[k] - mean) ** 2
  return {n, bias: mean - p * (1 - p), stdError: Math.sqrt(variance)}
}

// pluginVarianceMoments at each n in counts, with the delta method's
// approximation |1 - 2p| sqrt(p (1 - p) / n) of the standard error (delta).
export function pluginVarianceCurve(p, counts) {
  const points = []
  for (const n of counts) {
    const moments = pluginVarianceMoments(n, p)
    points.push({n, bias: Math.abs(moments.bias), stdError: moments.stdError,
      delta: Math.abs(1 - 2 * p) * Math.sqrt(p * (1 - p) / n)})
  }
  return points
}

// ---------------------------------------------------------------------------
// A correlated chain
// ---------------------------------------------------------------------------

// The exact variance of the average of X_1, ..., X_n when each X_i has
// variance 1 and Corr(X_i, X_j) = rho^|i - j|:
// (1 / n) (1 + 2 sum_{k=1}^{n-1} (1 - k / n) rho^k).
export function chainAverageVariance(rho, n) {
  let sum = 0
  let power = 1
  for (let k = 1; k < n; k++) {
    power *= rho
    sum += (1 - k / n) * power
  }
  return (1 + 2 * sum) / n
}

// The error of the average of the chain X_1 ~ N(0, 1),
// X_{i+1} = rho X_i + sqrt(1 - rho^2) Z_{i+1} with Z_i i.i.d. N(0, 1) (every
// X_i is N(0, 1), so the average estimates 0), at each n in counts
// (increasing), over `runs` independent chains. Returns
//   points     [{n, rms, median, lo, hi}] of |average| over the runs;
//   coverage   the fraction of chains whose naive interval
//              average ± zLevel S / sqrt(n), which ignores the correlation,
//              contains 0 at the last n.
// Normal draws come from VM.sampling.gaussianRandom.
export function chainAverageErrors(rng, rho, counts, runs, zLevel = 1.96) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const step = Math.sqrt(1 - rho * rho)
  const errors = []
  for (let k = 0; k < counts.length; k++) errors.push([])
  const last = counts[counts.length - 1]
  let covered = 0
  for (let run = 0; run < runs; run++) {
    let x = gaussian()
    let sum = 0, sumSquares = 0
    let next = 0
    for (let i = 1; i <= last; i++) {
      if (i > 1) x = rho * x + step * gaussian()
      sum += x
      sumSquares += x * x
      if (i === counts[next]) {
        errors[next].push(Math.abs(sum / i))
        next++
      }
    }
    const average = sum / last
    const s2 = Math.max(0, (sumSquares - last * average * average) / (last - 1))
    if (Math.abs(average) <= zLevel * Math.sqrt(s2 / last)) covered++
  }
  return {points: errorSummary(counts, errors), coverage: covered / runs}
}

// ---------------------------------------------------------------------------
// Fitted rates
// ---------------------------------------------------------------------------

// The least-squares line through (log10 n, log10 error) over n >= 100, where
// error is each point's `key`: error ≈ 10^intercept * n^(-order). null with
// fewer than two points. Uses VM.numerical.linearRegression.
export function convergenceFit(points, key) {
  const logPoints = []
  for (const p of points) {
    if (p.n >= 100 && p[key] > 1e-14) logPoints.push({x: Math.log10(p.n), y: Math.log10(p[key])})
  }
  if (logPoints.length < 2) return null
  const fit = globalThis.VM.numerical.linearRegression(logPoints)
  if (!fit) return null
  return {order: -fit.slope, intercept: fit.intercept}
}

/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/bootstrap-method/index.qmd: resampling a sample
// with replacement, the bootstrap standard error, bias and percentile
// interval, the exact (ideal) bootstrap of the median, and the studies of the
// bootstrap's two errors and of its failure for the maximum. Imported by the
// page's OJS cells and by method.test.js. Pure functions of numbers and a
// random source `rng` (uniforms on [0, 1), e.g. from VM.sampling.seededRandom);
// the mathviz library is read as globalThis.VM.

// ---------------------------------------------------------------------------
// The data and the statistics
// ---------------------------------------------------------------------------

// n draws from Exp(1), by the inverse transform -log(1 - U).
export function exponentialSample(rng, n) {
  const out = []
  for (let i = 0; i < n; i++) out.push(-Math.log(1 - rng()))
  return out
}

// The chapter's data: 25 draws from Exp(1) (seed 2), rounded to two decimals
// and sorted. The page prints these numbers, so they are the data.
export function lifetimes() {
  const raw = exponentialSample(globalThis.VM.sampling.seededRandom(2), 25)
  const out = []
  for (const x of raw) out.push(Math.round(100 * x) / 100)
  out.sort((a, b) => a - b)
  return out
}

export function mean(values) {
  let sum = 0
  for (const v of values) sum += v
  return sum / values.length
}

// The middle value, or the average of the two middle values when the count
// is even.
export function median(values) {
  const sorted = values.slice().sort((a, b) => a - b)
  const half = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return sorted[half]
  return (sorted[half - 1] + sorted[half]) / 2
}

export function maximum(values) {
  let max = -Infinity
  for (const v of values) {
    if (v > max) max = v
  }
  return max
}

// The plug-in variance (1/n) sum (x_i - xbar)^2: the variance of the
// empirical distribution.
export function plugInVariance(values) {
  const m = mean(values)
  let sum = 0
  for (const v of values) sum += (v - m) * (v - m)
  return sum / values.length
}

// The statistics the page offers, by name.
export const statistics = {Mean: mean, Median: median, Maximum: maximum, Variance: plugInVariance}

// The exact mean and standard error of a statistic of n draws from Exp(1).
// The k-th smallest of n is a sum of independent exponentials with rates
// n, n - 1, ..., n - k + 1 (the memoryless property), so its mean and
// variance are sums of 1/i and 1/i^2 over i = n - k + 1, ..., n. The median
// needs an odd n. The plug-in variance is (n - 1)/n times the sample variance
// S^2, and Var(S^2) = (mu4 - (n - 3)/(n - 1) sigma^4) / n with mu4 = 9 and
// sigma = 1 for Exp(1).
export function exponentialTruth(name, n) {
  if (name === "Mean") return {mean: 1, se: 1 / Math.sqrt(n)}
  if (name === "Variance") {
    const shrink = (n - 1) / n
    return {mean: shrink, se: shrink * Math.sqrt((9 - (n - 3) / (n - 1)) / n)}
  }
  let k = n
  if (name === "Median") {
    if (n % 2 === 0) throw new RangeError("the exact median needs an odd n")
    k = (n + 1) / 2
  }
  let sum = 0, sumSquares = 0
  for (let i = n - k + 1; i <= n; i++) {
    sum += 1 / i
    sumSquares += 1 / (i * i)
  }
  return {mean: sum, se: Math.sqrt(sumSquares)}
}

// The statistic on each of R fresh samples of n draws from Exp(1): its true
// sampling distribution, which only a simulation that knows the population
// can draw.
export function freshReplicates(rng, n, statistic, R) {
  const out = []
  for (let r = 0; r < R; r++) out.push(statistic(exponentialSample(rng, n)))
  return out
}

// ---------------------------------------------------------------------------
// Resampling
// ---------------------------------------------------------------------------

// One resample of n points, as counts: counts[i] is how many of the n draws
// (each uniform on the indices 0, ..., n - 1) picked index i.
export function resampleCounts(rng, n) {
  const counts = new Array(n).fill(0)
  for (let i = 0; i < n; i++) counts[Math.floor(rng() * n)]++
  return counts
}

// The resample those counts describe, and how many data points it uses.
export function resampleFromCounts(data, counts) {
  const values = []
  let distinct = 0
  for (let i = 0; i < data.length; i++) {
    if (counts[i] > 0) distinct++
    for (let c = 0; c < counts[i]; c++) values.push(data[i])
  }
  return {values, distinct, leftOut: data.length - distinct}
}

// B bootstrap replicates of statistic(resample), each resample n draws from
// `data` with replacement.
export function bootstrapReplicates(data, statistic, B, rng) {
  const out = []
  const n = data.length
  for (let b = 0; b < B; b++) {
    const resample = []
    for (let i = 0; i < n; i++) resample.push(data[Math.floor(rng() * n)])
    out.push(statistic(resample))
  }
  return out
}

// The q-quantile of a sorted list, interpolating between neighbors.
export function quantile(sorted, q) {
  const pos = (sorted.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
}

// What the first B replicates say about an estimate: their mean, the
// bootstrap standard error (their standard deviation), the bootstrap
// estimate of bias (their mean minus the estimate) and the 95% percentile
// interval (their 2.5% and 97.5% quantiles).
export function bootstrapSummary(replicates, B, estimate) {
  const first = replicates.slice(0, B)
  const stats = globalThis.VM.distributions.sampleStats(first)
  const sorted = first.slice().sort((a, b) => a - b)
  return {
    B, mean: stats.mean, se: stats.sd, bias: stats.mean - estimate,
    lo: quantile(sorted, 0.025), hi: quantile(sorted, 0.975)
  }
}

// ---------------------------------------------------------------------------
// The ideal bootstrap of the median, with no resampling
// ---------------------------------------------------------------------------

// P(Binomial(n, p) >= m), through the regularized incomplete beta function.
export function binomialUpperTail(n, p, m) {
  if (m <= 0) return 1
  if (m > n) return 0
  if (p <= 0) return 0
  if (p >= 1) return 1
  return globalThis.VM.distributions.regularizedBeta(m, n - m + 1, p).lower
}

// For odd n = 2r + 1: the probability that the median of a resample is the
// k-th smallest data point, k = 1, ..., n (returned at index k - 1). The
// resample's median is at most x_(k) exactly when at least r + 1 of its n
// draws land on the k smallest points, each draw doing so with probability
// k/n; the probabilities are the differences of that binomial tail.
export function medianBootstrapPmf(n) {
  if (n % 2 === 0) throw new RangeError("the exact bootstrap median needs an odd n")
  const need = (n + 1) / 2
  const pmf = []
  let previous = 0
  for (let k = 1; k <= n; k++) {
    const cdf = binomialUpperTail(n, k / n, need)
    pmf.push(cdf - previous)
    previous = cdf
  }
  return pmf
}

// The ideal bootstrap mean and standard error of the median of `sorted`
// (odd length), from the exact distribution; pass `pmf` to reuse it.
export function exactMedianBootstrap(sorted, pmf = medianBootstrapPmf(sorted.length)) {
  let m = 0
  for (let k = 0; k < sorted.length; k++) m += pmf[k] * sorted[k]
  let variance = 0
  for (let k = 0; k < sorted.length; k++) variance += pmf[k] * (sorted[k] - m) * (sorted[k] - m)
  return {mean: m, se: Math.sqrt(variance)}
}

// The ideal 95% percentile interval for the median is [x_(a), x_(b)]: a and b
// are the smallest k at which the exact bootstrap CDF P*(median* <= x_(k))
// reaches alpha/2 and 1 - alpha/2.
export function medianPercentileIndices(n, alpha = 0.05) {
  const pmf = medianBootstrapPmf(n)
  let cdf = 0, a = null, b = null
  for (let k = 1; k <= n; k++) {
    cdf += pmf[k - 1]
    if (a === null && cdf >= alpha / 2) a = k
    if (b === null && cdf >= 1 - alpha / 2 - 1e-12) b = k
  }
  return {a, b}
}

// P(x_(a) <= m <= x_(b)) for the true median m of a continuous population:
// the number of data points below m is Binomial(n, 1/2), and the interval
// covers m exactly when that number is between a and b - 1.
export function orderIntervalCoverage(n, a, b) {
  return binomialUpperTail(n, 0.5, a) - binomialUpperTail(n, 0.5, b)
}

// ---------------------------------------------------------------------------
// The two errors
// ---------------------------------------------------------------------------

// Log-spaced counts from 10 to max, `perDecade` per factor of ten.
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

// The median of one resample of `sorted` (odd length): n draws tallied by
// index, then a walk to the middle. The same draws as bootstrapReplicates,
// without building or sorting the resample.
function resampleMedian(rng, sorted, counts) {
  const n = sorted.length
  counts.fill(0)
  for (let i = 0; i < n; i++) counts[Math.floor(rng() * n)]++
  const need = (n + 1) / 2
  let seen = 0
  for (let k = 0; k < n; k++) {
    seen += counts[k]
    if (seen >= need) return sorted[k]
  }
  return sorted[n - 1]
}

// Monte Carlo error. `runs` independent bootstraps of the median of `sorted`,
// each of counts[last] resamples: runs[r][k] is the bootstrap standard error
// from the first counts[k] resamples of run r.
export function runningMedianSE(rng, sorted, counts, runs) {
  const out = []
  const tally = new Array(sorted.length)
  for (let r = 0; r < runs; r++) {
    const row = []
    let sum = 0, sumSquares = 0, next = 0
    for (let b = 1; b <= counts[counts.length - 1]; b++) {
      const t = resampleMedian(rng, sorted, tally)
      sum += t
      sumSquares += t * t
      if (b === counts[next]) {
        const m = sum / b
        row.push(Math.sqrt(Math.max(0, (sumSquares - b * m * m) / (b - 1))))
        next++
      }
    }
    out.push(row)
  }
  return out
}

// |se_B - ideal| at each B in counts over those runs: the RMS, and the 10%
// and 90% quantiles (lo, hi).
export function monteCarloErrors(running, counts, ideal) {
  const points = []
  for (let k = 0; k < counts.length; k++) {
    const errors = []
    let sumSquares = 0
    for (const row of running) {
      const e = Math.abs(row[k] - ideal)
      errors.push(e)
      sumSquares += e * e
    }
    errors.sort((a, b) => a - b)
    points.push({n: counts[k], error: Math.sqrt(sumSquares / errors.length), lo: quantile(errors, 0.1), hi: quantile(errors, 0.9)})
  }
  return points
}

// Statistical error. For each odd n in sizes, `samples` fresh samples of n
// draws from Exp(1); for each, the ideal bootstrap standard error of the mean
// (sqrt(plug-in variance / n)) and of the median (exact), divided by the true
// standard error. Returns, for each statistic, points {n, error, lo, hi}: the
// RMS of (ratio - 1) and the 10% and 90% quantiles of |ratio - 1|.
export function statisticalErrors(rng, sizes, samples) {
  const out = {mean: [], median: []}
  for (const n of sizes) {
    const pmf = medianBootstrapPmf(n)
    const truthMean = exponentialTruth("Mean", n).se
    const truthMedian = exponentialTruth("Median", n).se
    const errors = {mean: [], median: []}
    for (let s = 0; s < samples; s++) {
      const sample = exponentialSample(rng, n)
      errors.mean.push(Math.abs(Math.sqrt(plugInVariance(sample) / n) / truthMean - 1))
      sample.sort((a, b) => a - b)
      errors.median.push(Math.abs(exactMedianBootstrap(sample, pmf).se / truthMedian - 1))
    }
    for (const key of ["mean", "median"]) {
      const sorted = errors[key].sort((a, b) => a - b)
      let sumSquares = 0
      for (const e of sorted) sumSquares += e * e
      out[key].push({n, error: Math.sqrt(sumSquares / sorted.length), lo: quantile(sorted, 0.1), hi: quantile(sorted, 0.9)})
    }
  }
  return out
}

// The ratios themselves at one n: bootstrap SE / true SE of the median, for
// `samples` fresh samples.
export function medianSERatios(rng, n, samples) {
  const pmf = medianBootstrapPmf(n)
  const truth = exponentialTruth("Median", n).se
  const out = []
  for (let s = 0; s < samples; s++) {
    const sample = exponentialSample(rng, n)
    sample.sort((a, b) => a - b)
    out.push(exactMedianBootstrap(sample, pmf).se / truth)
  }
  return out
}

// The order p of error ~ n^(-p): minus the slope of the least-squares line
// through (log10 n, log10 error) over points with n >= from. Returns
// {order, intercept}, or null with fewer than two usable points.
export function convergenceFit(points, from = 0) {
  const logs = []
  for (const p of points) {
    if (p.n >= from && p.error > 0) logs.push({x: Math.log10(p.n), y: Math.log10(p.error)})
  }
  const fit = globalThis.VM.numerical.linearRegression(logs)
  if (fit === null) return null
  return {order: -fit.slope, intercept: fit.intercept}
}

// ---------------------------------------------------------------------------
// The maximum: where the bootstrap fails
// ---------------------------------------------------------------------------

// The probability that a resample of n points contains the largest one.
export function maxAtom(n) {
  return 1 - (1 - 1 / n) ** n
}

// n draws from Uniform(0, theta).
export function uniformSample(rng, n, theta) {
  const out = []
  for (let i = 0; i < n; i++) out.push(theta * rng())
  return out
}

// B replicates of n (thetaHat - T*) / thetaHat, thetaHat the maximum of
// `data` and T* the maximum of a resample of it.
export function maxBootstrap(rng, data, B) {
  const n = data.length
  const top = maximum(data)
  const replicates = bootstrapReplicates(data, maximum, B, rng)
  const out = []
  for (const t of replicates) out.push(n * (top - t) / top)
  return out
}

// The same, with each resample drawn from the fitted model Uniform(0,
// thetaHat) instead of from the data: the parametric bootstrap.
export function maxParametricBootstrap(rng, data, B) {
  const n = data.length
  const top = maximum(data)
  const out = []
  for (let b = 0; b < B; b++) out.push(n * (top - maximum(uniformSample(rng, n, top))) / top)
  return out
}

// P(n (theta - T) / theta <= t) for T the maximum of n draws from
// Uniform(0, theta): 1 - (1 - t/n)^n, which tends to 1 - e^(-t).
export function maxTruthCdf(t, n) {
  if (t <= 0) return 0
  if (t >= n) return 1
  return 1 - (1 - t / n) ** n
}

// The empirical CDF of `values` at each point of `grid`: the fraction of
// values at or below it.
export function empiricalCdf(values, grid) {
  const sorted = values.slice().sort((a, b) => a - b)
  const out = []
  let k = 0
  for (const t of grid) {
    while (k < sorted.length && sorted[k] <= t + 1e-12) k++
    out.push(k / sorted.length)
  }
  return out
}

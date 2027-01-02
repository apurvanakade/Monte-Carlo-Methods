/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/variance-reduction/index.qmd: antithetic
// variates, control variates and stratified sampling for an integral over
// [0, 1], and common random numbers for a difference (two queues, a
// finite-difference derivative).
// Imported by the page's OJS cells and by method.test.js.
// Functions of numbers and a random source `rng` (a function returning
// uniforms on [0, 1), e.g. from VM.sampling.seededRandom); the library is read
// as globalThis.VM; no DOM, no OJS.

// ---------------------------------------------------------------------------
// Integrands on [0, 1]
// ---------------------------------------------------------------------------

// The integrands of the antithetic and control-variate apps: f on [0, 1] and
// its exact integral. Keys are the apps' URL values.
export const integrands = {
  exp: {label: "eˣ", f: x => Math.exp(x), exact: Math.E - 1},
  lorentz: {label: "1 / (1 + x²)", f: x => 1 / (1 + x * x), exact: Math.PI / 4},
  xexp: {label: "x e⁻ˣ", f: x => x * Math.exp(-x), exact: 1 - 2 / Math.E},
  sin: {label: "sin(πx)", f: x => Math.sin(Math.PI * x), exact: 2 / Math.PI}
}

// The moments of f(U), U uniform on [0, 1], by Simpson's rule:
//   mean, variance      of f(U);
//   antitheticCov       Cov(f(U), f(1 - U));
//   controlCov          Cov(f(U), U);
//   evenVariance, oddVariance   the variances of the even and odd parts of f
//                       about 1/2, (f(x) ± f(1 - x)) / 2, which add up to
//                       `variance`.
export function integrandMoments(f, cells = 2000) {
  const integral = g => globalThis.VM.numerical.simpsonEstimate(g, 0, 1, cells)
  const mean = integral(f)
  const variance = integral(x => f(x) * f(x)) - mean * mean
  const antitheticCov = integral(x => f(x) * f(1 - x)) - mean * mean
  const controlCov = integral(x => x * f(x)) - mean / 2
  return {
    mean, variance, antitheticCov, controlCov,
    evenVariance: (variance + antitheticCov) / 2,
    oddVariance: (variance - antitheticCov) / 2
  }
}

// ---------------------------------------------------------------------------
// Antithetic variates
// ---------------------------------------------------------------------------

// nPairs antithetic pairs for the integral of f over [0, 1]. Pair i is
// (us[i], 1 - us[i]) with heights fu[i] and fm[i]; fv[i] = f(vs[i]) is the
// height at a second, independent uniform, so that crude Monte Carlo can spend
// the same two evaluations on f(us[i]) and f(vs[i]). The rng gives us[i], then
// vs[i]. Every sums.* array is cumulative: entry n is the sum over the first
// n pairs.
export function antitheticSample(rng, f, nPairs) {
  const us = [], fu = [], fm = [], fv = []
  const sums = {pair: [0], pair2: [0], crude: [0], crude2: [0], fu: [0], fu2: [0], fm: [0], fm2: [0], fufm: [0]}
  for (let i = 0; i < nPairs; i++) {
    const u = rng()
    const v = rng()
    const a = f(u), b = f(1 - u), c = f(v)
    us.push(u)
    fu.push(a)
    fm.push(b)
    fv.push(c)
    const pair = (a + b) / 2
    sums.pair.push(sums.pair[i] + pair)
    sums.pair2.push(sums.pair2[i] + pair * pair)
    sums.crude.push(sums.crude[i] + a + c)
    sums.crude2.push(sums.crude2[i] + a * a + c * c)
    sums.fu.push(sums.fu[i] + a)
    sums.fu2.push(sums.fu2[i] + a * a)
    sums.fm.push(sums.fm[i] + b)
    sums.fm2.push(sums.fm2[i] + b * b)
    sums.fufm.push(sums.fufm[i] + a * b)
  }
  return {us, fu, fm, fv, sums}
}

// A mean and its estimated standard error s / sqrt(n) from the sum and the sum
// of squares of n values (s with divisor n - 1; null when n < 2).
function meanAndError(sum, sumSquares, n) {
  const mean = sum / n
  let stdError = null
  if (n >= 2) stdError = Math.sqrt(Math.max(0, (sumSquares - n * mean * mean) / (n - 1)) / n)
  return {mean, stdError}
}

// The two estimates from the first n pairs of an antitheticSample, each from
// 2n evaluations of f: the antithetic estimate (the mean of the n pair
// averages, standard error from their sample standard deviation) and the crude
// one (the mean of the 2n independent heights). `correlation` is the sample
// correlation of f(U) and f(1 - U), null when either has no spread.
export function antitheticEstimate(sample, n) {
  const s = sample.sums
  const pair = meanAndError(s.pair[n], s.pair2[n], n)
  const crude = meanAndError(s.crude[n], s.crude2[n], 2 * n)
  const varU = s.fu2[n] - s.fu[n] * s.fu[n] / n
  const varM = s.fm2[n] - s.fm[n] * s.fm[n] / n
  const cov = s.fufm[n] - s.fu[n] * s.fm[n] / n
  let correlation = null
  if (varU > 1e-12 && varM > 1e-12) correlation = cov / Math.sqrt(varU * varM)
  return {n, estimate: pair.mean, stdError: pair.stdError, crudeEstimate: crude.mean, crudeStdError: crude.stdError, correlation}
}

// ---------------------------------------------------------------------------
// Control variates
// ---------------------------------------------------------------------------

// The control variates C = h(U) of the app, each with its known mean
// c0 = E[C]. Keys are the app's URL values.
export const controls = {
  u: {label: "U", h: u => u, mean: 1 / 2},
  parabola: {label: "U(1 − U)", h: u => u * (1 - u), mean: 1 / 6}
}

// n uniforms us[i] with heights fs[i] = f(us[i]) and values cs[i] = h(us[i])
// of the control variate (an entry of `controls`), whose known mean is kept as
// controlMean. Every sums.* array is cumulative over the first n points.
export function controlSample(rng, f, n, control = controls.u) {
  const us = [], fs = [], cs = []
  const sums = {f: [0], f2: [0], c: [0], c2: [0], fc: [0]}
  for (let i = 0; i < n; i++) {
    const u = rng()
    const fx = f(u)
    const c = control.h(u)
    us.push(u)
    fs.push(fx)
    cs.push(c)
    sums.f.push(sums.f[i] + fx)
    sums.f2.push(sums.f2[i] + fx * fx)
    sums.c.push(sums.c[i] + c)
    sums.c2.push(sums.c2[i] + c * c)
    sums.fc.push(sums.fc[i] + fx * c)
  }
  return {us, fs, cs, sums, controlMean: control.mean}
}

// The control-variate estimate from the first n points of a controlSample:
// the mean of f(U_i) - beta (C_i - c0), and its estimated standard error
// (sample standard deviation of those values over sqrt(n); null when n < 2).
// `betaHat` is the least-squares slope of f(U) on C, the sample covariance
// over the sample variance of C.
export function controlEstimate(sample, n, beta) {
  const s = sample.sums
  const meanF = s.f[n] / n
  const meanC = s.c[n] / n
  let stdError = null, betaHat = null
  if (n >= 2) {
    const varF = (s.f2[n] - n * meanF * meanF) / (n - 1)
    const varC = (s.c2[n] - n * meanC * meanC) / (n - 1)
    const cov = (s.fc[n] - n * meanF * meanC) / (n - 1)
    stdError = Math.sqrt(Math.max(0, varF + beta * beta * varC - 2 * beta * cov) / n)
    betaHat = cov / varC
  }
  return {n, meanF, meanC, estimate: meanF - beta * (meanC - sample.controlMean), stdError, betaHat}
}

// The control-variate estimator with beta estimated from the same n points
// (the least-squares slope betaHat), over `runs` independent runs: its bias
// (mean estimate minus the exact integral), the standard error of that bias
// estimate, and the estimator's standard deviation.
export function estimatedBetaBias(rng, integrand, n, runs) {
  let sum = 0, sumSquares = 0
  for (let run = 0; run < runs; run++) {
    const sample = controlSample(rng, integrand.f, n)
    const betaHat = controlEstimate(sample, n, 0).betaHat
    const estimate = controlEstimate(sample, n, betaHat).estimate
    sum += estimate
    sumSquares += estimate * estimate
  }
  const stats = meanAndError(sum, sumSquares, runs)
  return {n, bias: stats.mean - integrand.exact, stdError: stats.stdError, sd: stats.stdError * Math.sqrt(runs)}
}

// ---------------------------------------------------------------------------
// Error studies
// ---------------------------------------------------------------------------

// Even sample sizes from 10 to max, about perDecade per decade. Even, so that
// n evaluations are exactly n / 2 antithetic pairs.
export function checkpoints(max, perDecade = 8) {
  const out = []
  const top = Math.log10(max)
  for (let k = 0; ; k++) {
    const e = 1 + k / perDecade
    if (e > top + 1e-9) break
    const n = 2 * Math.round(10 ** e / 2)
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

// The RMS and the 10% and 90% quantiles (lo, hi) of each list in errors, where
// errors[k] holds the errors at n = counts[k].
function errorSummary(counts, errors) {
  const points = []
  for (let k = 0; k < counts.length; k++) {
    const sorted = errors[k].slice().sort((a, b) => a - b)
    let sumSquares = 0
    for (const e of sorted) sumSquares += e * e
    points.push({n: counts[k], error: Math.sqrt(sumSquares / sorted.length), lo: quantile(sorted, 0.1), hi: quantile(sorted, 0.9)})
  }
  return points
}

// The errors of three estimators of the integral of f over [0, 1] at each
// number of evaluations n in counts (increasing, even), over `runs`
// independent runs: crude Monte Carlo, the control variate U with the given
// fixed beta (on the same uniforms as crude), and antithetic pairs (n / 2
// pairs from their own uniforms). Returns {crude, control, antithetic}, each a
// list of {n, error, lo, hi}: the RMS error and the 10% and 90% quantiles of
// |estimate - exact|.
export function estimatorErrors(rng, integrand, beta, counts, runs) {
  const f = integrand.f
  const crude = [], control = [], antithetic = []
  for (let k = 0; k < counts.length; k++) {
    crude.push([])
    control.push([])
    antithetic.push([])
  }
  for (let run = 0; run < runs; run++) {
    let sumF = 0, sumU = 0, sumPair = 0, next = 0
    for (let i = 1; i <= counts[counts.length - 1]; i++) {
      const u = rng()
      sumF += f(u)
      sumU += u
      if (i % 2 === 0) {
        const w = rng()
        sumPair += (f(w) + f(1 - w)) / 2
      }
      if (i === counts[next]) {
        crude[next].push(Math.abs(sumF / i - integrand.exact))
        control[next].push(Math.abs(sumF / i - beta * (sumU / i - 0.5) - integrand.exact))
        antithetic[next].push(Math.abs(sumPair / (i / 2) - integrand.exact))
        next++
      }
    }
  }
  return {crude: errorSummary(counts, crude), control: errorSummary(counts, control), antithetic: errorSummary(counts, antithetic)}
}

// ---------------------------------------------------------------------------
// Stratified sampling
// ---------------------------------------------------------------------------

// The variance of the stratified estimator, the sum of w_i^2 sigma_i^2 / n_i:
// stratum i has probability weights[i], standard deviation sds[i] and
// counts[i] independent samples.
export function stratifiedVariance(weights, sds, counts) {
  let variance = 0
  for (let i = 0; i < weights.length; i++) variance += (weights[i] * sds[i]) ** 2 / counts[i]
  return variance
}

// The stratified estimate of the integral of f over [0, 1]: `strata` equal
// intervals with perStratum independent uniform points in each, so that every
// point has the same weight.
export function stratifiedEstimate(rng, f, strata, perStratum = 1) {
  let sum = 0
  for (let i = 0; i < strata; i++) {
    for (let j = 0; j < perStratum; j++) sum += f((i + rng()) / strata)
  }
  return sum / (strata * perStratum)
}

// The errors of the stratified estimator with n equal intervals and one point
// in each, for each n in counts, over `runs` independent runs: a list of
// {n, error, lo, hi} as in estimatorErrors. The intervals change with n, so
// every n draws its own points.
export function stratifiedErrors(rng, integrand, counts, runs) {
  const errors = []
  for (const n of counts) {
    const atN = []
    for (let run = 0; run < runs; run++) atN.push(Math.abs(stratifiedEstimate(rng, integrand.f, n) - integrand.exact))
    errors.push(atN)
  }
  return errorSummary(counts, errors)
}

// ---------------------------------------------------------------------------
// Common random numbers: two queues
// ---------------------------------------------------------------------------

// Waiting times in queue of a single-server queue that starts empty, by the
// Lindley recursion W_{i+1} = max(0, W_i + S_i - A_{i+1}). interArrivals[i]
// is the gap before customer i, requirements[i] the work customer i brings;
// the service time is S_i = requirements[i] / serviceRate.
export function queueWaitingTimes(interArrivals, requirements, serviceRate) {
  const waits = []
  let arrival = 0
  let previousDeparture = 0
  for (let i = 0; i < interArrivals.length; i++) {
    arrival += interArrivals[i]
    let wait = 0
    if (i > 0) wait = Math.max(0, previousDeparture - arrival)
    waits.push(wait)
    previousDeparture = arrival + wait + requirements[i] / serviceRate
  }
  return waits
}

// n draws from a zero-argument sampler.
export function drawMany(draw, n) {
  const out = []
  for (let i = 0; i < n; i++) out.push(draw())
  return out
}

function mean(values) {
  let sum = 0
  for (const v of values) sum += v
  return sum / values.length
}

// The sample covariance summary of paired values: means, variances (divisor
// n - 1), covariance and correlation.
function pairStats(xs, ys) {
  const n = xs.length
  const mx = mean(xs), my = mean(ys)
  let sxx = 0, syy = 0, sxy = 0
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - mx) * (xs[i] - mx)
    syy += (ys[i] - my) * (ys[i] - my)
    sxy += (xs[i] - mx) * (ys[i] - my)
  }
  return {meanX: mx, meanY: my, varX: sxx / (n - 1), varY: syy / (n - 1), cov: sxy / (n - 1), correlation: sxy / Math.sqrt(sxx * syy)}
}

// `replications` runs of `nCustomers` customers through two servers of rates
// mu1 and mu2 (arrival gaps Exp(lambda), work Exp(1)). In each run, server 1
// and `common` server 2 see the same customers (common random numbers), and
// `independent` server 2 sees fresh ones. Returns the runs' mean waits
// {slow, common, independent} (arrays), and for each way of pairing the mean,
// variance and standard deviation of the difference slow - fast, with the
// correlation between the two servers' mean waits. slowSd and fastSd are the
// standard deviations of the two servers' mean waits (fast: the common runs).
export function queueStudy(rng, nCustomers, replications, lambda, mu1, mu2) {
  const VM = globalThis.VM
  const gap = VM.sampling.exponentialRandom(rng, lambda)
  const work = VM.sampling.exponentialRandom(rng, 1)
  const slow = [], common = [], independent = []
  for (let rep = 0; rep < replications; rep++) {
    const arrivals = drawMany(gap, nCustomers)
    const requirements = drawMany(work, nCustomers)
    slow.push(mean(queueWaitingTimes(arrivals, requirements, mu1)))
    common.push(mean(queueWaitingTimes(arrivals, requirements, mu2)))
    const arrivals2 = drawMany(gap, nCustomers)
    const requirements2 = drawMany(work, nCustomers)
    independent.push(mean(queueWaitingTimes(arrivals2, requirements2, mu2)))
  }
  function differenceStats(fast) {
    const diffs = []
    for (let i = 0; i < replications; i++) diffs.push(slow[i] - fast[i])
    const stats = VM.distributions.sampleStats(diffs)
    return {mean: stats.mean, variance: stats.variance, sd: stats.sd, correlation: pairStats(slow, fast).correlation}
  }
  return {replications, slow, common, independent, slowSd: VM.distributions.sampleStats(slow).sd, fastSd: VM.distributions.sampleStats(common).sd,
    commonStats: differenceStats(common), independentStats: differenceStats(independent)}
}

// ---------------------------------------------------------------------------
// Common random numbers: a derivative
// ---------------------------------------------------------------------------

// g(theta) = E[exp(theta U)] = (e^theta - 1) / theta, U uniform on [0, 1].
export function expMean(theta) {
  if (Math.abs(theta) < 1e-8) return 1
  return Math.expm1(theta) / theta
}

// The central difference (exp((1 + h) U) - exp((1 - h) U')) / (2h) as an
// estimator of g'(1) = 1, from one pair of evaluations: its bias, and its
// variance with U' independent of U and with U' = U (common random numbers).
// All three in closed form, from E[exp(a U) exp(b U)] = g(a + b).
export function derivativeTheory(h) {
  const up = 1 + h, down = 1 - h
  const bias = (expMean(up) - expMean(down)) / (2 * h) - 1
  const varUp = expMean(2 * up) - expMean(up) ** 2
  const varDown = expMean(2 * down) - expMean(down) ** 2
  const cov = expMean(2) - expMean(up) * expMean(down)
  return {
    h, bias,
    independentVariance: (varUp + varDown) / (4 * h * h),
    commonVariance: (varUp + varDown - 2 * cov) / (4 * h * h)
  }
}

// The RMS error of the central-difference estimate of g'(1) = 1 from n pairs
// of evaluations, at each step h in hs, over `runs` runs: {h, independent,
// common}. Each run draws n pairs (U, U'); the common estimator uses U twice,
// the independent one uses U and U'.
export function derivativeErrors(rng, hs, n, runs) {
  const points = []
  for (const h of hs) {
    let squaresIndependent = 0, squaresCommon = 0
    for (let run = 0; run < runs; run++) {
      let sumIndependent = 0, sumCommon = 0
      for (let i = 0; i < n; i++) {
        const u = rng()
        const v = rng()
        const up = Math.exp((1 + h) * u)
        sumCommon += up - Math.exp((1 - h) * u)
        sumIndependent += up - Math.exp((1 - h) * v)
      }
      squaresCommon += (sumCommon / (2 * h * n) - 1) ** 2
      squaresIndependent += (sumIndependent / (2 * h * n) - 1) ** 2
    }
    points.push({h, independent: Math.sqrt(squaresIndependent / runs), common: Math.sqrt(squaresCommon / runs)})
  }
  return points
}

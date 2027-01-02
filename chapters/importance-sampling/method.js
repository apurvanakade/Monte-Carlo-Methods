/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/importance-sampling/index.qmd: importance
// sampling for a Gaussian tail, for the volume of a ball, and with a proposal
// that is too narrow. Imported by the page's OJS cells and by method.test.js.
// Functions of numbers and a random source `rng` (a function returning
// uniforms on [0, 1), e.g. from VM.sampling.seededRandom); the library is read
// as globalThis.VM; no DOM, no OJS.

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// A mean and its estimated standard error s / sqrt(n) from the sum and the sum
// of squares of n values (s with divisor n - 1; null when n < 2).
function meanAndError(sum, sumSquares, n) {
  const mean = sum / n
  let stdError = null
  if (n >= 2) stdError = Math.sqrt(Math.max(0, (sumSquares - n * mean * mean) / (n - 1)) / n)
  return {mean, stdError}
}

// Even sample sizes from 10 to max, about perDecade per decade.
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

// n draws from a zero-argument sampler.
function drawMany(draw, n) {
  const out = []
  for (let i = 0; i < n; i++) out.push(draw())
  return out
}

// The median of a list of numbers.
export function median(values) {
  const sorted = values.slice().sort((a, b) => a - b)
  return quantile(sorted, 0.5)
}

// ---------------------------------------------------------------------------
// A Gaussian tail
// ---------------------------------------------------------------------------

// P(Z > x) for a standard normal Z, accurate far into the tail.
export function normalTail(x) {
  return globalThis.VM.distributions.normalCdf(-x)
}

// n standard normals, the common randomness of the tail app: the proposal
// N(mu, 1) is sampled as mu + zs[i], so moving mu slides the same points.
export function tailSample(rng, n) {
  return drawMany(globalThis.VM.sampling.gaussianRandom(rng), n)
}

// The importance-sampling estimate of P(Z > gamma) from the first n points
// Y_i = mu + zs[i] of a tailSample, with weight phi(y) / phi(y - mu) =
// exp(-mu y + mu^2 / 2) on the points above gamma: the number of those points
// (`hits`), the estimate, and its estimated standard error (null when n < 2).
// mu = 0 is crude Monte Carlo.
export function tailEstimate(zs, n, gamma, mu) {
  let hits = 0, sum = 0, sumSquares = 0
  for (let i = 0; i < n; i++) {
    const y = mu + zs[i]
    if (y > gamma) {
      const w = Math.exp(-mu * y + mu * mu / 2)
      hits++
      sum += w
      sumSquares += w * w
    }
  }
  const stats = meanAndError(sum, sumSquares, n)
  return {n, hits, estimate: stats.mean, stdError: stats.stdError, trueValue: normalTail(gamma)}
}

// The relative variance Var(W) / l^2 of one weighted sample W for the tail
// probability l = P(Z > gamma), so that the relative standard error with N
// samples is sqrt(relative variance / N):
//   crude              (1 - l) / l;
//   shifted normal     proposal N(mu, 1): E[W^2] = exp(mu^2) P(Z > gamma + mu);
//   shifted exponential   proposal gamma + Exp(gamma): the weight is
//                      (phi(gamma) / gamma) exp(-E^2 / 2), E ~ Exp(gamma), and
//                      E[W^2] = phi(gamma)^2 exp(gamma^2 / 4) sqrt(pi)
//                      P(Z > gamma / sqrt 2) / gamma.
export function tailRelativeVariance(gamma, mu) {
  const l = normalTail(gamma)
  return Math.exp(mu * mu) * normalTail(gamma + mu) / (l * l) - 1
}

export function exponentialTailRelativeVariance(gamma) {
  const l = normalTail(gamma)
  const phi = globalThis.VM.distributions.normalPdf(gamma, 0, 1)
  const second = phi * phi * Math.exp(gamma * gamma / 4) * Math.sqrt(Math.PI) * normalTail(gamma / Math.SQRT2) / gamma
  return second / (l * l) - 1
}

// The sample relative variance of the weights of both proposals, shifted
// normal N(gamma, 1) and shifted exponential gamma + Exp(gamma), from n draws
// each: {gamma, normal, exponential}. The sample mean of the weights stands in
// for l only in the centering; the exact l divides.
export function tailWeightStudy(rng, gamma, n) {
  const VM = globalThis.VM
  const gaussian = VM.sampling.gaussianRandom(rng)
  const exponential = VM.sampling.exponentialRandom(rng, gamma)
  const l = normalTail(gamma)
  const normalWeights = [], exponentialWeights = []
  const scale = VM.distributions.normalPdf(gamma, 0, 1) / gamma
  for (let i = 0; i < n; i++) {
    const y = gamma + gaussian()
    let w = 0
    if (y > gamma) w = Math.exp(-gamma * y + gamma * gamma / 2)
    normalWeights.push(w)
    const e = exponential()
    exponentialWeights.push(scale * Math.exp(-e * e / 2))
  }
  return {
    gamma,
    normal: VM.distributions.sampleStats(normalWeights).variance / (l * l),
    exponential: VM.distributions.sampleStats(exponentialWeights).variance / (l * l)
  }
}

// ---------------------------------------------------------------------------
// The volume of the unit ball
// ---------------------------------------------------------------------------

// The volume pi^(d/2) / Gamma(d/2 + 1) of the unit ball in d dimensions.
export function ballVolume(d) {
  return Math.exp(d / 2 * Math.log(Math.PI) - globalThis.VM.distributions.logGamma(d / 2 + 1))
}

// The largest weight 1 / q(y) on the ball for the proposal q = N(0, I / d),
// (2 pi e / d)^(d/2), divided by the volume: an upper bound on E[W^2] / V^2.
export function ballWeightBound(d) {
  return Math.exp(d / 2 * Math.log(2 * Math.PI * Math.E / d)) / ballVolume(d)
}

// E[W^2] / V^2 for the weight W = 1{|Y| <= 1} / q(Y), Y ~ q = N(0, s2 I), in
// d dimensions: (2 pi s2)^(d/2) d int_0^1 r^(d-1) exp(r^2 / (2 s2)) dr / V_d,
// by Simpson's rule. The relative variance is this minus 1.
export function ballSecondMoment(d, s2) {
  const radial = globalThis.VM.numerical.simpsonEstimate(r => Math.pow(r, d - 1) * Math.exp((r * r - 1) / (2 * s2)), 0, 1, 4000)
  return Math.exp(d / 2 * Math.log(2 * Math.PI * s2) + 1 / (2 * s2)) * d * radial / ballVolume(d)
}

// The relative error |estimate / V_d - 1| of the importance-sampling estimate
// of the ball's volume, proposal N(0, I / d), at each n in counts (increasing)
// over `runs` independent runs: {n, error, lo, hi}, the RMS and the
// 10% and 90% quantiles.
export function ballErrors(rng, d, counts, runs) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const exact = ballVolume(d)
  const logScale = d / 2 * Math.log(2 * Math.PI / d)
  const errors = []
  for (let k = 0; k < counts.length; k++) errors.push([])
  for (let run = 0; run < runs; run++) {
    let sum = 0, next = 0
    for (let i = 1; i <= counts[counts.length - 1]; i++) {
      // |Z|^2 for Z ~ N(0, I); the point Y = Z / sqrt(d) is in the ball when
      // |Z|^2 <= d, and then 1 / q(Y) = (2 pi / d)^(d/2) exp(|Z|^2 / 2).
      let normSq = 0
      for (let k = 0; k < d; k++) {
        const z = gaussian()
        normSq += z * z
      }
      if (normSq <= d) sum += Math.exp(logScale + normSq / 2)
      if (i === counts[next]) {
        errors[next].push(Math.abs(sum / i / exact - 1))
        next++
      }
    }
  }
  return errorSummary(counts, errors)
}

// The sample value of E[W^2] / V^2 from n draws of the weight W of the
// proposal N(0, I / d), to set beside ballSecondMoment(d, 1 / d).
export function ballWeightStudy(rng, d, n) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const exact = ballVolume(d)
  const logScale = d / 2 * Math.log(2 * Math.PI / d)
  let sumSquares = 0
  for (let i = 0; i < n; i++) {
    let normSq = 0
    for (let k = 0; k < d; k++) {
      const z = gaussian()
      normSq += z * z
    }
    if (normSq <= d) sumSquares += Math.exp(2 * (logScale + normSq / 2))
  }
  return sumSquares / n / (exact * exact)
}

// ---------------------------------------------------------------------------
// A proposal that is too narrow
// ---------------------------------------------------------------------------

// E[(Y^2 w(Y))^2] for Y ~ N(0, s^2) and w = phi / q, the second moment of one
// weighted sample of E[X^2] = 1, X ~ N(0, 1): 3 s^6 / (2 s^2 - 1)^(5/2), and
// infinite when s^2 <= 1/2.
export function scaleSecondMoment(s) {
  const a = 2 * s * s - 1
  if (a <= 0) return Infinity
  return 3 * Math.pow(s, 6) / Math.pow(a, 2.5)
}

// `runs` importance-sampling runs for E[X^2] = 1, X ~ N(0, 1), with the
// proposal N(0, s^2). `running[r][k]` is run r's estimate after counts[k]
// samples, for the first `shown` runs; `final` holds, for every run after all
// counts[last] samples, the estimate, its reported standard error, and the
// effective sample size (sum w)^2 / sum w^2 of its weights.
export function scaleRuns(rng, s, counts, runs, shown) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const exponent = (1 / (s * s) - 1) / 2
  const total = counts[counts.length - 1]
  const running = [], final = []
  for (let run = 0; run < runs; run++) {
    const path = []
    let sum = 0, sumSquares = 0, sumW = 0, sumW2 = 0, next = 0
    for (let i = 1; i <= total; i++) {
      const y = s * gaussian()
      // w = phi(y) / q(y) = s exp(y^2 (1 / s^2 - 1) / 2)
      const w = s * Math.exp(exponent * y * y)
      const value = y * y * w
      sum += value
      sumSquares += value * value
      sumW += w
      sumW2 += w * w
      if (i === counts[next]) {
        path.push(sum / i)
        next++
      }
    }
    if (run < shown) running.push(path)
    const stats = meanAndError(sum, sumSquares, total)
    final.push({estimate: stats.mean, stdError: stats.stdError, ess: sumW * sumW / sumW2})
  }
  return {s, running, final}
}

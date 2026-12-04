/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/particle-filters/index.qmd: exact filters (a
// finite-state one and the scalar Kalman filter), the particle filter with
// its resampling schemes and proposals, the closed forms the chapter derives
// for Gaussian weights, and the studies behind its figures. Imported by the
// page's OJS cells and by method.test.js. Pure functions of numbers and a
// random source `rng` (a function returning uniforms on [0, 1), e.g. from
// VM.sampling.seededRandom); the library is read as globalThis.VM; no DOM,
// no OJS.

// ---------------------------------------------------------------- weights

// The effective sample size (sum w)^2 / sum w^2 of nonnegative weights, which
// need not be normalized: N for equal weights, 1 when one weight has it all.
export function effectiveSampleSize(weights) {
  let sum = 0, sumSquares = 0
  for (let i = 0; i < weights.length; i++) {
    sum += weights[i]
    sumSquares += weights[i] * weights[i]
  }
  return sum * sum / sumSquares
}

// Multinomial resampling: N independent draws from the weights (which need
// not be normalized). The N uniforms are generated already sorted, as the
// partial sums of N + 1 exponentials divided by their total, so one pass over
// the cumulative weights places them all. Returns the N chosen indices in
// increasing order.
export function resampleMultinomial(weights, rng) {
  const n = weights.length
  let total = 0
  for (let i = 0; i < n; i++) total += weights[i]
  const sums = new Float64Array(n + 1)
  let sum = 0
  for (let k = 0; k <= n; k++) {
    sum += -Math.log(1 - rng())
    sums[k] = sum
  }
  const indices = []
  let j = 0
  let cumulative = weights[0]
  for (let k = 0; k < n; k++) {
    const target = total * sums[k] / sum
    while (cumulative <= target && j < n - 1) {
      j++
      cumulative += weights[j]
    }
    indices.push(j)
  }
  return indices
}

// Systematic resampling: the N evenly spaced pointers (k + u) / N, with one
// uniform u, read off the cumulative weights (VM.filters.systematicResample).
// Returns the N chosen indices in increasing order.
export function resampleSystematic(weights, rng) {
  return globalThis.VM.filters.systematicResample(Array.from(weights), rng())
}

// How many times each of the n particles was chosen.
export function offspringCounts(indices, n) {
  const counts = new Array(n).fill(0)
  for (const j of indices) counts[j]++
  return counts
}

// Normalized weights of n particles after one observation: particle i sits at
// x_i ~ N(0, s2), the observation y = x + N(0, r) noise came out as `y`, and
// w_i is proportional to exp(-(y - x_i)^2 / (2r)).
export function oneStepWeights(rng, n, s2, r, y = 0) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const weights = []
  let total = 0
  for (let i = 0; i < n; i++) {
    const x = Math.sqrt(s2) * gaussian()
    const w = Math.exp(-(y - x) * (y - x) / (2 * r))
    weights.push(w)
    total += w
  }
  for (let i = 0; i < n; i++) weights[i] /= total
  return weights
}

// ----------------------------------------------------------- exact filters

// The exact filter of a finite-state hidden Markov model. prior[i] is
// P(X_0 = i), transition[i][j] = P(X_t = j | X_{t-1} = i), emission[j][k] =
// P(Y_t = k | X_t = j), and observations are the indices k seen at t = 1, 2,
// ... Returns, for each t, {predicted, filtered}: the distribution of X_t
// given y_{1:t-1} and given y_{1:t}.
export function discreteFilter(prior, transition, emission, observations) {
  const k = prior.length
  let current = prior.slice()
  const out = []
  for (const y of observations) {
    const predicted = new Array(k).fill(0)
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k; j++) predicted[j] += current[i] * transition[i][j]
    }
    const filtered = []
    let total = 0
    for (let j = 0; j < k; j++) {
      filtered.push(predicted[j] * emission[j][y])
      total += filtered[j]
    }
    for (let j = 0; j < k; j++) filtered[j] /= total
    out.push({predicted, filtered})
    current = filtered
  }
  return out
}

// The random-walk model of the chapter: X_0 = 0, X_t = X_{t-1} + V_t with
// V_t ~ N(0, q), and Y_t = X_t + W_t with W_t ~ N(0, r). init, step and
// logLik are what particleFilter needs; `gaussian` returns standard normals.
export function linearModel(q, r) {
  return {
    q, r,
    init: () => 0,
    step: (x, t, gaussian) => x + Math.sqrt(q) * gaussian(),
    observe: (x, gaussian) => x + Math.sqrt(r) * gaussian(),
    // The Gaussian's constant is the same for every particle, so it is left out.
    logLik: (y, x) => -(y - x) * (y - x) / (2 * r)
  }
}

// T standard normals for the steps and T for the observation errors, so that
// one draw gives the same path under every noise level.
export function standardNoise(rng, T) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const steps = [], errors = []
  for (let t = 0; t < T; t++) {
    steps.push(gaussian())
    errors.push(gaussian())
  }
  return {steps, errors}
}

// The random-walk model's path xs[0..T] (xs[0] = 0) and observations
// ys[0..T-1] (ys[t - 1] is y_t), built from standardNoise's normals.
export function linearData(noise, q, r) {
  const xs = [0], ys = []
  for (let t = 0; t < noise.steps.length; t++) {
    const x = xs[t] + Math.sqrt(q) * noise.steps[t]
    xs.push(x)
    ys.push(x + Math.sqrt(r) * noise.errors[t])
  }
  return {xs, ys}
}

// The Kalman filter for the random-walk model, started from X_0 = 0 known.
// For each t = 1, ..., T: the mean and variance of X_t given y_{1:t}, the
// gain K_t, and logLik[t - 1] = log p(y_{1:t}).
export function exactFilter(ys, q, r) {
  const means = [], variances = [], gains = [], logLik = []
  let m = 0, P = 0, total = 0
  for (const y of ys) {
    const predicted = P + q
    const S = predicted + r
    const K = predicted / S
    const innovation = y - m
    total += -0.5 * (Math.log(2 * Math.PI * S) + innovation * innovation / S)
    m += K * innovation
    P = (1 - K) * predicted
    means.push(m)
    variances.push(P)
    gains.push(K)
    logLik.push(total)
  }
  return {means, variances, gains, logLik}
}

// The variance the Kalman filter settles to: the positive root of
// P^2 + q P - q r = 0, the fixed point of P -> (P + q) r / (P + q + r).
export function steadyVariance(q, r) {
  return (-q + Math.sqrt(q * q + 4 * q * r)) / 2
}

// ------------------------------------------------------ Gaussian weights

// One Gaussian reweighting in closed form. Particles X ~ N(m, s2) get the
// weight g(X) = N(y; X, r). Returns rho = E[g^2] / E[g]^2 when the
// observation lies `y` away from m; N / rho is the effective sample size of
// N such particles, for large N.
export function weightRatio(s2, r, y = 0) {
  return (s2 + r) / Math.sqrt(r * (2 * s2 + r)) * Math.exp(y * y / (s2 + r) - y * y / (2 * s2 + r))
}

// The average of 1 / weightRatio(s2, r, y) over the observation's own
// distribution, y - m ~ N(0, s2 + r): the typical fraction ESS / N.
export function meanEssFraction(s2, r) {
  return Math.sqrt(r) * (2 * s2 + r) / ((s2 + r) * Math.sqrt(4 * s2 + r))
}

// Importance sampling over whole paths of the random-walk model, with no
// resampling, as N -> infinity: the fraction ESS / N = E[w]^2 / E[w^2] at
// each t, where w is the product of the likelihoods along a path drawn from
// the model. E[w] = p(y_{1:t}), and E[w^2] is (4 pi r)^(-t/2) times the same
// marginal likelihood with r / 2 in place of r, so two Kalman filters give it.
export function sisEssFraction(ys, q, r) {
  const full = exactFilter(ys, q, r).logLik
  const half = exactFilter(ys, q, r / 2).logLik
  const out = []
  for (let t = 1; t <= ys.length; t++) {
    out.push(Math.exp(2 * full[t - 1] + (t / 2) * Math.log(4 * Math.PI * r) - half[t - 1]))
  }
  return out
}

// ------------------------------------------------------- particle filter

// The bootstrap proposal: move each particle by the model, weight it by the
// likelihood of the new observation.
export function bootstrapKernel(model) {
  return {
    sample: (x, y, t, gaussian) => model.step(x, t, gaussian),
    logWeight: (previous, x, y, t) => model.logLik(y, x, t)
  }
}

// The optimal proposal for the random-walk model: X_t given X_{t-1} = x and
// y_t is N((r x + q y) / (q + r), q r / (q + r)), and the weight is
// p(y_t | x_{t-1}) = N(y_t; x, q + r), which does not depend on the new X_t.
export function optimalKernel(model) {
  const {q, r} = model
  const sd = Math.sqrt(q * r / (q + r))
  return {
    sample: (x, y, t, gaussian) => (r * x + q * y) / (q + r) + sd * gaussian(),
    logWeight: (previous, x, y) => -(y - previous) * (y - previous) / (2 * (q + r))
  }
}

// A particle filter over the observations ys (ys[t - 1] is y_t). `model` is
// {init, step, logLik}; options are
//   n         the number of particles;
//   resample  "adaptive" (when the effective sample size is below n / 2,
//             the default), "always" or "never";
//   scheme    "systematic" (default) or "multinomial";
//   kernel    {sample, logWeight}, the bootstrap proposal by default;
//   record    keep every particle and weight, for drawing.
// At each step: move, reweight, record, then resample. Returns per-step
// arrays: the weighted mean and standard deviation of the particles, the
// effective sample size, whether the step resampled, all from the weighted
// particles before any resampling; and with `record`, the particles and
// their normalized weights then.
export function particleFilter(rng, ys, model, options) {
  const VM = globalThis.VM
  const n = options.n
  const resample = options.resample ?? "adaptive"
  const scheme = options.scheme ?? "systematic"
  const kernel = options.kernel ?? bootstrapKernel(model)
  const gaussian = VM.sampling.gaussianRandom(rng)

  let xs = new Float64Array(n)
  for (let i = 0; i < n; i++) xs[i] = model.init(gaussian)
  const logW = new Float64Array(n)
  const w = new Float64Array(n)

  const means = [], sds = [], ess = [], resampled = [], particles = [], weights = []
  for (let t = 1; t <= ys.length; t++) {
    const y = ys[t - 1]
    // Move and reweight. The largest log weight is subtracted before
    // exponentiating, so the weights never all underflow to zero.
    let top = -Infinity
    for (let i = 0; i < n; i++) {
      const x = kernel.sample(xs[i], y, t, gaussian)
      logW[i] += kernel.logWeight(xs[i], x, y, t)
      xs[i] = x
      if (logW[i] > top) top = logW[i]
    }
    let total = 0
    for (let i = 0; i < n; i++) {
      w[i] = Math.exp(logW[i] - top)
      total += w[i]
    }
    let mean = 0, sumSquares = 0
    for (let i = 0; i < n; i++) {
      w[i] /= total
      mean += w[i] * xs[i]
      sumSquares += w[i] * w[i]
    }
    let variance = 0
    for (let i = 0; i < n; i++) variance += w[i] * (xs[i] - mean) * (xs[i] - mean)
    const nEff = 1 / sumSquares
    means.push(mean)
    sds.push(Math.sqrt(variance))
    ess.push(nEff)
    if (options.record) {
      particles.push(xs.slice())
      weights.push(w.slice())
    }

    const doResample = resample === "always" || (resample === "adaptive" && nEff < n / 2)
    resampled.push(doResample)
    if (doResample) {
      let indices
      if (scheme === "multinomial") indices = resampleMultinomial(w, rng)
      else indices = resampleSystematic(w, rng)
      const next = new Float64Array(n)
      for (let i = 0; i < n; i++) next[i] = xs[indices[i]]
      xs = next
      logW.fill(0)
    } else {
      for (let i = 0; i < n; i++) logW[i] -= top
    }
  }
  return {means, sds, ess, resampled, particles, weights}
}

// Two summaries of a recorded run (particleFilter with `record`) for a model
// whose observations cannot tell x from -x. For each step: absMeans, the
// weighted mean of |x|, and positive, the total weight on x > 0.
export function signSummary(run) {
  const absMeans = [], positive = []
  for (let t = 0; t < run.particles.length; t++) {
    let absMean = 0, mass = 0
    for (let i = 0; i < run.particles[t].length; i++) {
      absMean += run.weights[t][i] * Math.abs(run.particles[t][i])
      if (run.particles[t][i] > 0) mass += run.weights[t][i]
    }
    absMeans.push(absMean)
    positive.push(mass)
  }
  return {absMeans, positive}
}

// ----------------------------------------------------------------- studies

// Sample sizes from 10 to max, about perDecade per decade, rounded to
// integers.
export function checkpoints(max, perDecade = 4) {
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

// The root-mean-square distance, over the time steps, between two series.
export function rmsDistance(a, b) {
  let sum = 0
  for (let t = 0; t < a.length; t++) sum += (a[t] - b[t]) * (a[t] - b[t])
  return Math.sqrt(sum / a.length)
}

// The particle filter's error against a reference (the exact filter's means)
// at each n in counts: over `runs` independent filters on the same
// observations, the RMS of rmsDistance(filter means, reference), and its 10%
// and 90% quantiles (lo, hi). `options` are particleFilter's, without n.
export function filterErrors(rng, ys, model, reference, counts, runs, options = {}) {
  const points = []
  for (const n of counts) {
    const errors = []
    let sumSquares = 0
    for (let run = 0; run < runs; run++) {
      const e = rmsDistance(particleFilter(rng, ys, model, {...options, n}).means, reference)
      errors.push(e)
      sumSquares += e * e
    }
    errors.sort((a, b) => a - b)
    points.push({n, error: Math.sqrt(sumSquares / runs), lo: quantile(errors, 0.1), hi: quantile(errors, 0.9)})
  }
  return points
}

// The least-squares line through (log10 n, log10 error): error is about
// 10^intercept * n^(-order). null with fewer than two points.
export function convergenceFit(points) {
  const logPoints = []
  for (const p of points) {
    if (p.error > 0) logPoints.push({x: Math.log10(p.n), y: Math.log10(p.error)})
  }
  const fit = globalThis.VM.numerical.linearRegression(logPoints)
  if (!fit) return null
  return {order: -fit.slope, intercept: fit.intercept}
}

// The factor by which a positive series shrinks per step, fitted by least
// squares to its logarithm over the steps from..to (1-based, inclusive).
export function decayFactor(series, from, to) {
  const points = []
  for (let t = from; t <= to; t++) points.push({x: t, y: Math.log(series[t - 1])})
  return Math.exp(globalThis.VM.numerical.linearRegression(points).slope)
}

// How unequal one step makes the weights, for each observation noise standard
// deviation in sds, with the bootstrap and with the optimal proposal: the
// random-walk model with step variance q is simulated for T steps and
// filtered with n particles, resampling at every step, and ESS / n is
// averaged over the steps after `skip`. `theory` is meanEssFraction at the
// Kalman filter's steady state.
export function proposalStudy(rng, sds, q, n, T, skip = 10) {
  const out = []
  for (const sd of sds) {
    const r = sd * sd
    const model = linearModel(q, r)
    const data = linearData(standardNoise(rng, T), q, r)
    const P = steadyVariance(q, r)
    const row = {sd}
    const kernels = {bootstrap: bootstrapKernel(model), optimal: optimalKernel(model)}
    for (const name of ["bootstrap", "optimal"]) {
      const run = particleFilter(rng, data.ys, model, {n, resample: "always", kernel: kernels[name]})
      let sum = 0
      for (let t = skip; t < T; t++) sum += run.ess[t] / n
      row[name] = sum / (T - skip)
    }
    row.bootstrapTheory = meanEssFraction(P + q, r)
    row.optimalTheory = meanEssFraction(P, q + r)
    out.push(row)
  }
  return out
}

// ------------------------------------------------------ a nonlinear model

// A standard nonlinear test model: X_0 ~ N(0, 10),
// X_t = X_{t-1}/2 + 25 X_{t-1} / (1 + X_{t-1}^2) + 8 cos(1.2 t) + V_t with
// V_t ~ N(0, 10), and Y_t = X_t^2 / 20 + W_t with W_t ~ N(0, 1).
export const benchmarkModel = {
  init: gaussian => Math.sqrt(10) * gaussian(),
  step: (x, t, gaussian) => x / 2 + 25 * x / (1 + x * x) + 8 * Math.cos(1.2 * t) + Math.sqrt(10) * gaussian(),
  observe: (x, gaussian) => x * x / 20 + gaussian(),
  logLik: (y, x) => -(y - x * x / 20) * (y - x * x / 20) / 2
}

// A path xs[0..T] and observations ys[0..T-1] (ys[t - 1] is y_t) from a
// model {init, step, observe}.
export function simulateModel(rng, model, T) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const xs = [model.init(gaussian)], ys = []
  for (let t = 1; t <= T; t++) {
    const x = model.step(xs[t - 1], t, gaussian)
    xs.push(x)
    ys.push(model.observe(x, gaussian))
  }
  return {xs, ys}
}

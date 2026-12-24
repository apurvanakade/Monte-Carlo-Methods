/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the filters against exact answers and the chapter's formulas, with
// fixed seeds and the installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import { effectiveSampleSize, resampleMultinomial, resampleSystematic, offspringCounts, oneStepWeights, discreteFilter,
  linearModel, standardNoise, linearData, exactFilter, steadyVariance, weightRatio, meanEssFraction, sisEssFraction,
  optimalKernel, particleFilter, checkpoints, rmsDistance, filterErrors, decayFactor, proposalStudy,
  benchmarkModel, simulateModel, signSummary } from './method.js'

const VM = loadVM()

// The fitted order of convergence, as the page computes it: minus the slope
// of the least-squares line through the points (log10 n, log10 error) at every n.
const fittedOrder = (points) => VM.numerical.orderFromErrorsVsN(points, 0, 'error', { from: 0 }).order

const seeded = seed => VM.sampling.seededRandom(seed)
const phi = (1 + Math.sqrt(5)) / 2

function mean(values) {
  let sum = 0
  for (const v of values) sum += v
  return sum / values.length
}

test('effectiveSampleSize: N for equal weights, 1 for one particle, k for k equal ones, and scale-free', () => {
  assert.ok(Math.abs(effectiveSampleSize(new Array(50).fill(0.02)) - 50) < 1e-9)
  assert.equal(effectiveSampleSize([0, 0, 1, 0]), 1)
  // k particles sharing the weight equally count as k samples.
  assert.ok(Math.abs(effectiveSampleSize([1, 1, 1, 0, 0, 0, 0]) - 3) < 1e-12)
  // (sum w)^2 / sum w^2 does not change when every weight is multiplied by 7.
  assert.ok(Math.abs(effectiveSampleSize([0.7, 1.4, 4.9]) - effectiveSampleSize([0.1, 0.2, 0.7])) < 1e-12)
})

test('resampleMultinomial: offspring counts are Binomial(N, w_i)', () => {
  const weights = [0.1, 0.5, 0.15, 0.25]
  const n = weights.length
  const rng = seeded(3)
  const reps = 20000
  const sums = [0, 0, 0, 0], squares = [0, 0, 0, 0]
  for (let rep = 0; rep < reps; rep++) {
    const indices = resampleMultinomial(weights, rng)
    assert.equal(indices.length, n)
    for (let k = 1; k < n; k++) assert.ok(indices[k] >= indices[k - 1])
    const counts = offspringCounts(indices, n)
    for (let i = 0; i < n; i++) {
      sums[i] += counts[i]
      squares[i] += counts[i] * counts[i]
    }
  }
  for (let i = 0; i < n; i++) {
    // Binomial(N, w): mean N w, variance N w (1 - w). The mean of `reps`
    // counts is within 4 standard errors; the variance within 6%.
    const m = sums[i] / reps
    const variance = squares[i] / reps - m * m
    const exact = n * weights[i] * (1 - weights[i])
    assert.ok(Math.abs(m - n * weights[i]) < 4 * Math.sqrt(exact / reps), `mean ${i}: ${m}`)
    assert.ok(Math.abs(variance - exact) < 0.06 * exact, `variance ${i}: ${variance}`)
  }
})

test('resampleMultinomial: equal weights lose a fraction (1 - 1/N)^N of the particles, about 1/e', () => {
  const n = 1000
  const weights = new Array(n).fill(1 / n)
  const rng = seeded(5)
  let distinct = 0
  const reps = 200
  for (let rep = 0; rep < reps; rep++) {
    for (const c of offspringCounts(resampleMultinomial(weights, rng), n)) {
      if (c > 0) distinct++
    }
  }
  // Each particle survives with probability 1 - (1 - 1/N)^N = 0.6323. The
  // number of survivors has standard deviation under sqrt(N)/2 = 16 per run,
  // so the mean of 200 runs is within 4 * 16 / sqrt(200) = 4.5 of it.
  assert.ok(Math.abs(distinct / reps - n * (1 - (1 - 1 / n) ** n)) < 4.5, `distinct ${distinct / reps}`)
})

test('resampleSystematic: each count is floor or ceil of N w_i, unbiased, and equal weights lose nobody', () => {
  const weights = [0.1, 0.5, 0.15, 0.25]
  const n = weights.length
  const rng = seeded(4)
  const sums = [0, 0, 0, 0]
  const reps = 20000
  for (let rep = 0; rep < reps; rep++) {
    const counts = offspringCounts(resampleSystematic(weights, rng), n)
    for (let i = 0; i < n; i++) {
      // N evenly spaced pointers land in an interval of length w either
      // floor(N w) or ceil(N w) times.
      assert.ok(counts[i] === Math.floor(n * weights[i]) || counts[i] === Math.ceil(n * weights[i]))
      sums[i] += counts[i]
    }
  }
  // The count is floor(N w) + Bernoulli(frac(N w)): mean N w, variance at most 1/4.
  for (let i = 0; i < n; i++) assert.ok(Math.abs(sums[i] / reps - n * weights[i]) < 4 * 0.5 / Math.sqrt(reps), `mean ${i}`)
  assert.deepEqual(offspringCounts(resampleSystematic(new Array(8).fill(1), rng), 8), [1, 1, 1, 1, 1, 1, 1, 1])
})

test('discreteFilter: the weather example by hand', () => {
  // States (sunny, rainy), observations (dry, wet). From the stationary prior
  // (0.6, 0.4), one wet day gives rain 0.32 / 0.38 = 16/19; predicting gives
  // (7.2, 11.8)/19, and a second wet day gives rain 9.44 / 10.16 = 118/127.
  const steps = discreteFilter([0.6, 0.4], [[0.8, 0.2], [0.3, 0.7]], [[0.9, 0.1], [0.2, 0.8]], [1, 1])
  assert.ok(Math.abs(steps[0].predicted[0] - 0.6) < 1e-12)
  assert.ok(Math.abs(steps[0].filtered[1] - 16 / 19) < 1e-12)
  assert.ok(Math.abs(steps[1].predicted[1] - 11.8 / 19) < 1e-12)
  assert.ok(Math.abs(steps[1].filtered[1] - 118 / 127) < 1e-12)
})

test('exactFilter: Fibonacci gains, the golden ratio, the library filter and the joint density', () => {
  const data = linearData(standardNoise(seeded(1), 50), 1, 1)
  const exact = exactFilter(data.ys, 1, 1)
  // With q = r = 1 and X_0 known, K_t = P_t = F_{2t} / F_{2t+1}: 1/2, 3/5, 8/13, ...
  let a = 1, b = 2
  for (let t = 0; t < 10; t++) {
    assert.ok(Math.abs(exact.gains[t] - a / b) < 1e-12, `gain ${t}`)
    assert.ok(Math.abs(exact.variances[t] - a / b) < 1e-12, `variance ${t}`)
    ;[a, b] = [a + b, a + 2 * b]
  }
  // ... which converge to 1/phi, the fixed point steadyVariance finds.
  assert.ok(Math.abs(exact.gains[49] - 1 / phi) < 1e-12)
  assert.ok(Math.abs(steadyVariance(1, 1) - 1 / phi) < 1e-12)
  // The same recursion as mathviz's scalar Kalman filter.
  const library = VM.filters.kalman1DFilter(data.ys, {R: 1, Q: 1, x0: 0, P0: 0})
  for (let t = 0; t < 50; t++) {
    assert.ok(Math.abs(library.xs[t] - exact.means[t]) < 1e-12)
    assert.ok(Math.abs(library.Ps[t] - exact.variances[t]) < 1e-12)
  }
  // log p(y_1, y_2): (Y_1, Y_2) is normal with covariance [[q + r, q], [q, 2q + r]].
  const q = 0.7, r = 0.3, y1 = 0.4, y2 = -1.1
  const s11 = q + r, s12 = q, s22 = 2 * q + r
  const det = s11 * s22 - s12 * s12
  const direct = -Math.log(2 * Math.PI) - 0.5 * Math.log(det) - 0.5 * (s22 * y1 * y1 - 2 * s12 * y1 * y2 + s11 * y2 * y2) / det
  assert.ok(Math.abs(exactFilter([y1, y2], q, r).logLik[1] - direct) < 1e-12)
})

test('steadyVariance: a fixed point of the Kalman variance update', () => {
  for (const [q, r] of [[1, 1], [1, 0.04], [0.3, 9]]) {
    const P = steadyVariance(q, r)
    assert.ok(P > 0)
    assert.ok(Math.abs(P - (P + q) * r / (P + q + r)) < 1e-12)
  }
})

test('weightRatio and meanEssFraction: the closed forms against weighted samples', () => {
  // N / rho is the large-N effective sample size of N particles from N(0, s2)
  // weighted by N(y; x, r); with 200,000 particles the ratio is within 2%.
  const n = 200000
  for (const [s2, r, y] of [[1, 1, 0], [phi, 1, 0], [1, 0.04, 0], [1, 1, 2]]) {
    const fraction = effectiveSampleSize(oneStepWeights(seeded(8), n, s2, r, y)) / n
    assert.ok(Math.abs(fraction * weightRatio(s2, r, y) - 1) < 0.02, `s2 ${s2}, r ${r}, y ${y}: ${fraction}`)
  }
  // Closed forms the chapter quotes: 2/sqrt(3) and sqrt(phi).
  assert.ok(Math.abs(weightRatio(1, 1) - 2 / Math.sqrt(3)) < 1e-12)
  assert.ok(Math.abs(weightRatio(phi, 1) - Math.sqrt(phi)) < 1e-12)
  // meanEssFraction averages 1 / rho over y ~ N(0, s2 + r): a 4,000-point
  // average of a quantity in (0, 1] is within 4 * 0.5 / sqrt(4000) = 0.03.
  const gaussian = VM.sampling.gaussianRandom(seeded(9))
  for (const [s2, r] of [[1, 1], [phi, 1], [1, 0.04]]) {
    let sum = 0
    for (let k = 0; k < 4000; k++) sum += 1 / weightRatio(s2, r, Math.sqrt(s2 + r) * gaussian())
    assert.ok(Math.abs(sum / 4000 - meanEssFraction(s2, r)) < 0.03, `s2 ${s2}, r ${r}`)
  }
})

test('sisEssFraction: matches importance sampling over paths with many particles', () => {
  // With 200,000 paths the simulated ESS / N is close to its limit
  // E[w]^2 / E[w^2] for the first few steps, before the weights degenerate.
  const data = linearData(standardNoise(seeded(1), 4), 1, 1)
  const exact = sisEssFraction(data.ys, 1, 1)
  const n = 200000
  const run = particleFilter(seeded(12), data.ys, linearModel(1, 1), {n, resample: "never"})
  for (let t = 0; t < 4; t++) {
    assert.ok(Math.abs(run.ess[t] / n / exact[t] - 1) < 0.05, `t ${t + 1}: ${run.ess[t] / n} against ${exact[t]}`)
  }
  // One step from X_0 = 0 is one Gaussian reweighting with s2 = q.
  assert.ok(Math.abs(exact[0] - 1 / weightRatio(1, 1, data.ys[0])) < 1e-12)
})

test('particleFilter: flags, determinism, and collapse without resampling', () => {
  const data = linearData(standardNoise(seeded(1), 50), 1, 1)
  const model = linearModel(1, 1)
  const n = 500
  const run = particleFilter(seeded(2), data.ys, model, {n, record: true})
  assert.equal(run.means.length, 50)
  for (let t = 0; t < 50; t++) {
    // 1 <= ESS <= N, and the adaptive rule resamples exactly when ESS < N/2.
    assert.ok(run.ess[t] >= 1 - 1e-9 && run.ess[t] <= n + 1e-9)
    assert.equal(run.resampled[t], run.ess[t] < n / 2)
    let total = 0
    for (let i = 0; i < n; i++) total += run.weights[t][i]
    assert.ok(Math.abs(total - 1) < 1e-9)
    assert.ok(Math.abs(effectiveSampleSize(run.weights[t]) - run.ess[t]) < 1e-6)
  }
  assert.deepEqual(particleFilter(seeded(2), data.ys, model, {n}).means, run.means)
  const never = particleFilter(seeded(2), data.ys, model, {n, resample: "never"})
  assert.ok(!never.resampled.includes(true))
  // Without resampling the weights degenerate: by t = 50 the limit of ESS / N
  // is below 1e-9, so the 500 particles are worth barely one.
  assert.ok(never.ess[49] < 2, `ESS ${never.ess[49]}`)
  const always = particleFilter(seeded(2), data.ys, model, {n, resample: "always", scheme: "multinomial"})
  assert.ok(!always.resampled.includes(false))
})

test('particleFilter: converges to the Kalman filter, with either proposal', () => {
  const data = linearData(standardNoise(seeded(1), 50), 1, 1)
  const model = linearModel(1, 1)
  const exact = exactFilter(data.ys, 1, 1)
  // The error against the exact means is about 1.3 / sqrt(N): 0.03 at
  // N = 2000 (0.026 over 30 runs). A bound of twice that leaves room for one run.
  for (const options of [{}, {scheme: "multinomial", resample: "always"}, {kernel: optimalKernel(model)}]) {
    const run = particleFilter(seeded(6), data.ys, model, {...options, n: 2000})
    assert.ok(rmsDistance(run.means, exact.means) < 0.06, `${JSON.stringify(options)}: ${rmsDistance(run.means, exact.means)}`)
    // The weighted spread estimates the posterior standard deviation, sqrt(1/phi) = 0.786.
    assert.ok(Math.abs(run.sds[49] - Math.sqrt(1 / phi)) < 0.06, `sd ${run.sds[49]}`)
  }
})

test('filterErrors: order 1/2 with resampling, and far worse without', () => {
  const data = linearData(standardNoise(seeded(1), 50), 1, 1)
  const model = linearModel(1, 1)
  const exact = exactFilter(data.ys, 1, 1)
  const counts = checkpoints(1000)
  assert.deepEqual(counts, [10, 18, 32, 56, 100, 178, 316, 562, 1000])
  const withResampling = filterErrors(seeded(11), data.ys, model, exact.means, counts, 20)
  const without = filterErrors(seeded(11), data.ys, model, exact.means, counts, 20, {resample: "never"})
  // The filter's error is O(N^(-1/2)); the fitted order over 20 runs is 0.55.
  const order = fittedOrder(withResampling)
  assert.ok(Math.abs(order - 0.5) < 0.1, `order ${order}`)
  for (const p of withResampling) assert.ok(p.lo <= p.error && p.error <= p.hi * 1.5)
  // Without resampling, 1000 particles are worth one or two at most steps:
  // the error stays near 1, more than ten times the resampled filter's.
  assert.ok(without[counts.length - 1].error > 10 * withResampling[counts.length - 1].error)
})

test('decayFactor: recovers the ratio of a geometric series', () => {
  const series = []
  for (let t = 1; t <= 30; t++) series.push(5 * 0.8 ** t)
  assert.ok(Math.abs(decayFactor(series, 1, 30) - 0.8) < 1e-12)
})

test('proposalStudy: simulated ESS fractions match the closed form, and the optimal proposal wins', () => {
  const rows = proposalStudy(seeded(21), [0.1, 0.5, 1, 2], 1, 500, 200)
  for (const row of rows) {
    // The closed form assumes the particles are an exact sample of the
    // steady-state filter; with 500 particles over 190 steps it holds to 0.03.
    assert.ok(Math.abs(row.bootstrap - row.bootstrapTheory) < 0.03, `bootstrap at ${row.sd}`)
    assert.ok(Math.abs(row.optimal - row.optimalTheory) < 0.03, `optimal at ${row.sd}`)
    assert.ok(row.optimal > row.bootstrap)
  }
  // A sharp sensor (sd 0.1) leaves the bootstrap filter about a tenth of its
  // particles and the optimal proposal nearly all of them.
  assert.ok(rows[0].bootstrap < 0.15 && rows[0].optimal > 0.95)
})

test('particleFilter: its reported spread is calibrated, on both models', () => {
  // For the exact filter, E[(X_t - mean_t)^2] = E[Var(X_t | y_{1:t})] by the
  // law of total variance, so over many steps the squared errors and the
  // reported variances have the same average. Over 20 paths of 50 steps the
  // ratio is 0.90 (nonlinear) and 0.93 (linear) with 1000 particles.
  const models = [
    {simulate: seed => simulateModel(seeded(seed), benchmarkModel, 50), model: benchmarkModel},
    {simulate: seed => linearData(standardNoise(seeded(seed), 50), 1, 1), model: linearModel(1, 1)}
  ]
  for (const {simulate, model} of models) {
    let squaredError = 0, variance = 0
    for (let seed = 1; seed <= 20; seed++) {
      const data = simulate(seed)
      assert.equal(data.xs.length, 51)
      assert.equal(data.ys.length, 50)
      const run = particleFilter(seeded(seed + 50), data.ys, model, {n: 1000})
      for (let t = 0; t < 50; t++) {
        squaredError += (data.xs[t + 1] - run.means[t]) ** 2
        variance += run.sds[t] ** 2
      }
    }
    assert.ok(squaredError / variance > 0.75 && squaredError / variance < 1.25, `ratio ${squaredError / variance}`)
  }
})

test('benchmarkModel: the observation sees only x^2', () => {
  // The likelihood is even in x, which is what makes the filter bimodal.
  for (const x of [0.5, 3, 12]) assert.equal(benchmarkModel.logLik(4, x), benchmarkModel.logLik(4, -x))
  // The step with no noise: x/2 + 25x/(1 + x^2) + 8 cos(1.2 t) at x = 1, t = 0 is 0.5 + 12.5 + 8.
  assert.ok(Math.abs(benchmarkModel.step(1, 0, () => 0) - 21) < 1e-12)
  assert.ok(Math.abs(mean([benchmarkModel.observe(10, () => 0)]) - 5) < 1e-12)
})

test('signSummary: weighted mean of |x| and the weight on x > 0', () => {
  // Particles -2, 1, 3 with weights 0.5, 0.25, 0.25: mean |x| = 1 + 0.25 + 0.75 = 2, weight on x > 0 is 0.5.
  const summary = signSummary({particles: [[-2, 1, 3]], weights: [[0.5, 0.25, 0.25]]})
  assert.deepEqual(summary, {absMeans: [2], positive: [0.5]})
})

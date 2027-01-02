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
import { standardNoise, coinNoise, walkData, windowMeans, windowVariance, kalmanFilter, steadyVariance, steadyGain,
  varianceSequence, fixedGainFilter, fixedGainError, fixedGainStudy, rmsDistance, coverage, normalizedInnovations,
  whitenessStats, mismatchSteady, matMul, matInverse, matrixKalmanFilter, trackingModel, trackingNoise, trackingData,
  trackingFilter, trackingSteady, squarePosterior, extendedUpdate, ensembleKalmanFilter, unperturbedSpread, checkpoints,
  ensembleErrors } from './method.js'

const VM = loadVM()
const seeded = seed => VM.sampling.seededRandom(seed)
const phi = (1 + Math.sqrt(5)) / 2

function mean(values) {
  let sum = 0
  for (const v of values) sum += v
  return sum / values.length
}

test('walkData: steps have variance q and sensor errors variance r', () => {
  const T = 40000
  const data = walkData(standardNoise(seeded(1), T), 4, 0.25)
  assert.equal(data.xs.length, T + 1)
  assert.equal(data.ys.length, T)
  assert.equal(data.xs[0], 0)
  let steps = 0, errors = 0
  for (let t = 1; t <= T; t++) {
    steps += (data.xs[t] - data.xs[t - 1]) ** 2 / T
    errors += (data.ys[t - 1] - data.xs[t]) ** 2 / T
  }
  // A sample variance of T normals has relative standard error sqrt(2 / T),
  // about 0.7% here; 3% is four of them.
  assert.ok(Math.abs(steps / 4 - 1) < 0.03, `step variance ${steps}`)
  assert.ok(Math.abs(errors / 0.25 - 1) < 0.03, `error variance ${errors}`)
})

test('coinNoise: every step and error is +1 or -1, with mean near 0', () => {
  const noise = coinNoise(seeded(2), 10000)
  for (const v of noise.steps.concat(noise.errors)) assert.ok(v === 1 || v === -1)
  // The mean of 10000 fair coin flips has standard error 0.01.
  assert.ok(Math.abs(mean(noise.steps)) < 0.04)
  assert.ok(Math.abs(mean(noise.errors)) < 0.04)
})

test('windowVariance: the chapter\'s numbers for q = r = 1', () => {
  // q (k - 1)(2k - 1) / (6k) + r / k: 1, 3/4, 8/9, 9/8 for k = 1, ..., 4, so a
  // window of two is best; and 16.19 for the average of all fifty readings.
  assert.ok(Math.abs(windowVariance(1, 1, 1) - 1) < 1e-12)
  assert.ok(Math.abs(windowVariance(2, 1, 1) - 3 / 4) < 1e-12)
  assert.ok(Math.abs(windowVariance(3, 1, 1) - 8 / 9) < 1e-12)
  assert.ok(Math.abs(windowVariance(4, 1, 1) - 9 / 8) < 1e-12)
  assert.ok(Math.abs(windowVariance(50, 1, 1) - 16.19) < 1e-9)
})

test('windowMeans: its simulated mean squared error matches windowVariance', () => {
  const T = 60000
  const data = walkData(standardNoise(seeded(3), T), 1, 1)
  for (const k of [1, 2, 5]) {
    const estimates = windowMeans(data.ys, k)
    let sum = 0
    for (let t = k; t < T; t++) sum += (estimates[t] - data.xs[t + 1]) ** 2
    const mse = sum / (T - k)
    // The squared errors are correlated over about k steps, so the average
    // of T of them is good to a few percent.
    assert.ok(Math.abs(mse / windowVariance(k, 1, 1) - 1) < 0.05, `k = ${k}: ${mse}`)
  }
  // While fewer than k readings exist, the window is all of them.
  assert.deepEqual(windowMeans([2, 4, 9], 2), [2, 3, 6.5])
})

test('kalmanFilter: the variances for q = r = 1 are ratios of Fibonacci numbers', () => {
  // P_t = (P_{t-1} + 1) / (P_{t-1} + 2) from P_0 = 0 gives 1/2, 3/5, 8/13,
  // 21/34: F_{2t} / F_{2t+1}.
  const run = kalmanFilter(new Array(6).fill(0), 1, 1)
  const expected = [1 / 2, 3 / 5, 8 / 13, 21 / 34, 55 / 89, 144 / 233]
  for (let t = 0; t < 6; t++) assert.ok(Math.abs(run.variances[t] - expected[t]) < 1e-12)
  // P_t = K_t r, and the predicted and innovation variances are P + q and
  // P + q + r.
  assert.ok(Math.abs(run.gains[3] - run.variances[3]) < 1e-12)
  assert.ok(Math.abs(run.predicted[3] - (run.variances[2] + 1)) < 1e-12)
  assert.ok(Math.abs(run.innovationVariances[3] - (run.variances[2] + 2)) < 1e-12)
})

test('kalmanFilter: one update is the product of two normal densities', () => {
  // Prior N(m, P^-) with P^- = P0 + q, reading y with variance r: the
  // posterior has precision 1/P^- + 1/r and mean P (m/P^- + y/r).
  const m0 = 1.5, P0 = 2, q = 0.7, r = 0.4, y = -0.3
  const run = kalmanFilter([y], q, r, {m0, P0})
  const Pminus = P0 + q
  const P = 1 / (1 / Pminus + 1 / r)
  assert.ok(Math.abs(run.variances[0] - P) < 1e-12)
  assert.ok(Math.abs(run.means[0] - P * (m0 / Pminus + y / r)) < 1e-12)
  assert.ok(Math.abs(run.innovations[0] - (y - m0)) < 1e-12)
})

test('steadyVariance and steadyGain: golden ratio, fixed point, and K^2 / (1 - K) = q / r', () => {
  assert.ok(Math.abs(steadyVariance(1, 1) - 1 / phi) < 1e-12)
  assert.ok(Math.abs(steadyGain(1, 1) - 1 / phi) < 1e-12)
  for (const [q, r] of [[1, 1], [0.01, 1], [1, 9], [4, 0.25]]) {
    const P = steadyVariance(q, r)
    const K = steadyGain(q, r)
    // P is a fixed point of P -> (P + q) r / (P + q + r), and P = K r.
    assert.ok(Math.abs((P + q) * r / (P + q + r) - P) < 1e-12)
    assert.ok(Math.abs(P - K * r) < 1e-12)
    assert.ok(Math.abs(K * K / (1 - K) - q / r) < 1e-10)
  }
  // For q << r: K is close to sqrt(q / r) and P to sqrt(q r).
  assert.ok(Math.abs(steadyGain(0.01, 1) - 0.1) < 0.006)
  assert.ok(Math.abs(steadyVariance(0.01, 1) - 0.1) < 0.006)
})

test('varianceSequence: converges to the steady variance at least as fast as (r / (q + r))^(2t)', () => {
  for (const P0 of [0, 2, 5]) {
    const sequence = varianceSequence(P0, 1, 1, 12)
    const limit = steadyVariance(1, 1)
    for (let t = 1; t <= 12; t++) {
      assert.ok(Math.abs(sequence[t - 1] - limit) <= 0.25 ** t * Math.abs(P0 - limit) + 1e-15)
    }
  }
  // From P_0 = 0 the variance is within 1e-6 of its limit after 10 readings.
  assert.ok(Math.abs(varianceSequence(0, 1, 1, 10)[9] - 1 / phi) < 1e-6)
})

test('the Kalman filter on simulated data has the error it reports', () => {
  const T = 40000
  const data = walkData(standardNoise(seeded(4), T), 1, 1)
  const run = kalmanFilter(data.ys, 1, 1)
  const truth = data.xs.slice(1)
  // The error settles to sd sqrt(1 / phi) = 0.786; the readings' error is 1.
  assert.ok(Math.abs(rmsDistance(run.means, truth) - Math.sqrt(1 / phi)) < 0.02)
  assert.ok(Math.abs(rmsDistance(data.ys, truth) - 1) < 0.02)
  // The 95% band holds the state 95% of the time.
  assert.ok(Math.abs(coverage(run.means, run.variances, truth) / T - 0.95) < 0.01)
})

test('fixedGainError: minimized at the steady gain, where it equals the steady variance', () => {
  for (const [q, r] of [[1, 1], [0.01, 1], [1, 9]]) {
    const K = steadyGain(q, r)
    assert.ok(Math.abs(fixedGainError(K, q, r) - steadyVariance(q, r)) < 1e-12)
    assert.ok(fixedGainError(K - 0.01, q, r) > fixedGainError(K, q, r))
    assert.ok(fixedGainError(K + 0.01, q, r) > fixedGainError(K, q, r))
  }
  // The chapter's numbers for q = r = 1: M(1) = 1 and M(1/2) = 2/3.
  assert.ok(Math.abs(fixedGainError(1, 1, 1) - 1) < 1e-12)
  assert.ok(Math.abs(fixedGainError(0.5, 1, 1) - 2 / 3) < 1e-12)
})

test('fixedGainFilter: with the steady gain it agrees with the settled Kalman filter', () => {
  const data = walkData(standardNoise(seeded(5), 200), 1, 1)
  const exact = kalmanFilter(data.ys, 1, 1).means
  const fixed = fixedGainFilter(data.ys, steadyGain(1, 1))
  // The Kalman gain is within 1e-6 of its limit after 10 steps, and a
  // difference in the means decays by the factor 1 - K per step.
  for (let t = 40; t < 200; t++) assert.ok(Math.abs(exact[t] - fixed[t]) < 1e-6)
})

test('fixedGainStudy: normal and coin-flip noise both follow M(K)', () => {
  const gains = [0.2, 0.5, 0.618, 1, 1.2]
  const normal = fixedGainStudy(standardNoise(seeded(31), 40000), gains, 1, 1)
  const coin = fixedGainStudy(coinNoise(seeded(32), 40000), gains, 1, 1)
  for (let i = 0; i < gains.length; i++) {
    const exact = fixedGainError(gains[i], 1, 1)
    // M(K) uses only the variances of the noise, so both simulations must
    // match it; 40000 correlated squared errors are good to about 5%.
    assert.ok(Math.abs(normal[i].mse / exact - 1) < 0.06, `normal, K = ${gains[i]}: ${normal[i].mse} vs ${exact}`)
    assert.ok(Math.abs(coin[i].mse / exact - 1) < 0.06, `coin, K = ${gains[i]}: ${coin[i].mse} vs ${exact}`)
  }
})

test('innovations: white with variance 1 under the right model, neither under a wrong one', () => {
  const T = 40000
  const data = walkData(standardNoise(seeded(6), T), 1, 1)
  const right = kalmanFilter(data.ys, 1, 1)
  const rightStats = whitenessStats(normalizedInnovations(right.innovations, right.innovationVariances))
  // Independent standard normals: mean square 1 (standard error sqrt(2 / T),
  // about 0.007) and lag-one correlation 0 (standard error 1 / sqrt(T) = 0.005).
  assert.ok(Math.abs(rightStats.meanSquare - 1) < 0.03)
  assert.ok(Math.abs(rightStats.lagOne) < 0.02)

  // A filter that assumes q = 0.01: its innovations have the variance
  // M(K) + q + r that mismatchSteady computes, not the one it expects.
  const wrong = kalmanFilter(data.ys, 0.01, 1)
  const wrongStats = whitenessStats(normalizedInnovations(wrong.innovations, wrong.innovationVariances))
  const steady = mismatchSteady(1, 1, 0.01)
  assert.ok(Math.abs(wrongStats.meanSquare / (steady.actualInnovation / steady.reportedInnovation) - 1) < 0.1)
  assert.ok(wrongStats.lagOne > 0.5)
  // Its real error is M(K) and not the variance it reports.
  const truth = data.xs.slice(1)
  assert.ok(Math.abs(rmsDistance(wrong.means, truth) ** 2 / steady.actual - 1) < 0.1)
  assert.ok(steady.actual > 40 * steady.reported)
})

test('mismatchSteady: the right model reports its real error', () => {
  const steady = mismatchSteady(1, 1, 1)
  assert.ok(Math.abs(steady.actual - steady.reported) < 1e-12)
  assert.ok(Math.abs(steady.actualInnovation - steady.reportedInnovation) < 1e-12)
})

test('a filter with q = 0 started after the first reading is the running average', () => {
  const ys = [3, -1, 4, 1, -5, 9]
  const r = 2
  const run = kalmanFilter(ys.slice(1), 0, r, {m0: ys[0], P0: r})
  let sum = ys[0]
  for (let t = 2; t <= ys.length; t++) {
    sum += ys[t - 1]
    // P_t = r / t, K_t = 1 / t, m_t = the average of the first t readings.
    assert.ok(Math.abs(run.variances[t - 2] - r / t) < 1e-12)
    assert.ok(Math.abs(run.gains[t - 2] - 1 / t) < 1e-12)
    assert.ok(Math.abs(run.means[t - 2] - sum / t) < 1e-12)
  }
})

test('matInverse: times the matrix is the identity', () => {
  const A = [[2, 1, 0], [1, 3, 1], [0, 1, 4]]
  const product = matMul(A, matInverse(A))
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let expected = 0
      if (i === j) expected = 1
      assert.ok(Math.abs(product[i][j] - expected) < 1e-12)
    }
  }
})

test('matrixKalmanFilter: with d = k = 1 and A = H = 1 it is the scalar filter', () => {
  const data = walkData(standardNoise(seeded(7), 30), 0.5, 2)
  const scalar = kalmanFilter(data.ys, 0.5, 2, {m0: 1, P0: 3})
  const observations = []
  for (const y of data.ys) observations.push([y])
  const matrix = matrixKalmanFilter(observations, {A: [[1]], H: [[1]], Q: [[0.5]], R: [[2]], m0: [1], P0: [[3]]})
  for (let t = 0; t < 30; t++) {
    assert.ok(Math.abs(matrix.means[t][0] - scalar.means[t]) < 1e-10)
    assert.ok(Math.abs(matrix.covariances[t][0][0] - scalar.variances[t]) < 1e-10)
    assert.ok(Math.abs(matrix.innovationCovariances[t][0][0] - scalar.innovationVariances[t]) < 1e-10)
  }
})

test('matrixKalmanFilter: the first tracking step computed by hand', () => {
  // P_0 = diag(0, 1), q = 0.01, r = 1: P^- = [[1, 1], [1, 1.01]], S = 2,
  // K = (1/2, 1/2), and the reading y = 1 moves the mean to (1/2, 1/2).
  const run = matrixKalmanFilter([[1]], trackingModel(0.01, 1, 1))
  assert.deepEqual(run.predictedCovariances[0], [[1, 1], [1, 1.01]])
  assert.ok(Math.abs(run.innovationCovariances[0][0][0] - 2) < 1e-12)
  assert.ok(Math.abs(run.gains[0][0][0] - 0.5) < 1e-12)
  assert.ok(Math.abs(run.gains[0][1][0] - 0.5) < 1e-12)
  assert.ok(Math.abs(run.means[0][0] - 0.5) < 1e-12)
  assert.ok(Math.abs(run.means[0][1] - 0.5) < 1e-12)
  // P = (I - K H) P^- = [[0.5, 0.5], [0.5, 0.51]].
  assert.ok(Math.abs(run.covariances[0][1][1] - 0.51) < 1e-12)
  assert.ok(Math.abs(run.covariances[0][0][1] - 0.5) < 1e-12)
})

test('tracking: the filter has the errors it reports, for the position and for the unmeasured velocity', () => {
  const T = 40000, q = 0.01, r = 9
  const data = trackingData(trackingNoise(seeded(8), T), q, r)
  const run = trackingFilter(data.ys, q, r)
  const steady = trackingSteady(q, r).covariance
  const positions = data.positions.slice(1), velocities = data.velocities.slice(1)
  // Once settled, the mean squared errors are the diagonal of the steady
  // covariance. The errors are correlated over tens of steps, so 40000 of
  // them give the variance to a few percent.
  assert.ok(Math.abs(rmsDistance(run.position, positions) ** 2 / steady[0][0] - 1) < 0.08)
  assert.ok(Math.abs(rmsDistance(run.velocity, velocities) ** 2 / steady[1][1] - 1) < 0.08)
  // Differencing two readings estimates the velocity with variance q + 2r.
  let sum = 0
  for (let t = 1; t < T; t++) sum += (data.ys[t] - data.ys[t - 1] - velocities[t]) ** 2
  assert.ok(Math.abs(sum / (T - 1) / (q + 2 * r) - 1) < 0.03)
  assert.ok(steady[1][1] < (q + 2 * r) / 100)
})

test('squarePosterior: symmetric with two peaks near ±10 for a prior centered at 0', () => {
  const post = squarePosterior(0, 25, 5, 1, -30, 30, 1200)
  // The density is even in x, so its mean is 0 although almost no mass is
  // near 0.
  assert.ok(Math.abs(post.mean) < 1e-9)
  let peak = 0, at = 0, total = 0
  const h = post.xs[1] - post.xs[0]
  for (let i = 0; i < post.xs.length; i++) {
    total += post.posterior[i] * h
    if (post.xs[i] > 0 && post.posterior[i] > peak) {
      peak = post.posterior[i]
      at = post.xs[i]
    }
  }
  assert.ok(Math.abs(total - 1) < 1e-9)
  // The likelihood peaks at x = 10; the prior pulls the peak in a little.
  assert.ok(at > 9 && at < 10, `peak at ${at}`)
  assert.ok(Math.sqrt(post.variance) > 9)
})

test('extendedUpdate: the chapter\'s three updates by hand', () => {
  // Prior N(2, 25), y = 5: H = 0.2, S = 0.04 * 25 + 1 = 2, K = 2.5,
  // mean 2 + 2.5 (5 - 0.2) = 14, variance (1 - 0.5) 25 = 12.5.
  const a = extendedUpdate(2, 25, 5, 1)
  assert.ok(Math.abs(a.slope - 0.2) < 1e-12)
  assert.ok(Math.abs(a.gain - 2.5) < 1e-12)
  assert.ok(Math.abs(a.mean - 14) < 1e-12)
  assert.ok(Math.abs(a.variance - 12.5) < 1e-12)
  // Prior centered at 0: the tangent line is flat, so the reading is ignored.
  const b = extendedUpdate(0, 25, 5, 1)
  assert.equal(b.gain, 0)
  assert.equal(b.mean, 0)
  assert.equal(b.variance, 25)
  // Prior N(10, 1/4), y = 5.5: H = 1, K = 0.25 / 1.25 = 0.2, mean 10.1,
  // variance 0.2.
  const c = extendedUpdate(10, 0.25, 5.5, 1)
  assert.ok(Math.abs(c.mean - 10.1) < 1e-12)
  assert.ok(Math.abs(c.variance - 0.2) < 1e-12)
  // There the exact update on a grid nearly agrees with it.
  const exact = squarePosterior(10, 0.25, 5.5, 1, 6, 14, 1600)
  assert.ok(Math.abs(exact.mean - c.mean) < 0.02)
  assert.ok(Math.abs(exact.variance - c.variance) < 0.02)
})

test('ensembleKalmanFilter: with perturbed readings a large ensemble matches the Kalman filter', () => {
  const data = walkData(standardNoise(seeded(1), 50), 1, 1)
  const exact = kalmanFilter(data.ys, 1, 1)
  const run = ensembleKalmanFilter(seeded(9), data.ys, 1, 1, {n: 20000})
  // Monte Carlo error of order 1 / sqrt(20000) = 0.007 in the mean and the
  // variance.
  assert.ok(rmsDistance(run.means, exact.means) < 0.03)
  assert.ok(rmsDistance(run.variances, exact.variances) < 0.03)
})

test('ensembleKalmanFilter: without perturbations the spread follows (1 - K)^2 (P + q)', () => {
  const data = walkData(standardNoise(seeded(1), 50), 1, 1)
  const run = ensembleKalmanFilter(seeded(10), data.ys, 1, 1, {n: 20000, perturb: false})
  const limit = unperturbedSpread(1, 1, 50)
  // P_1 = 1/4 and P_2 = (4/9)^2 (5/4) = 0.2469; the recursion settles at 0.247.
  assert.ok(Math.abs(limit[0] - 0.25) < 1e-12)
  assert.ok(Math.abs(limit[1] - (16 / 81) * 1.25) < 1e-12)
  assert.ok(Math.abs(limit[49] - 0.247) < 0.0005)
  assert.ok(rmsDistance(run.variances, limit) < 0.01)
  // Far below the true variance 1 / phi = 0.618.
  assert.ok(run.variances[49] < 0.5 / phi)
})

test('ensembleErrors: order 1/2 with perturbed readings, a plateau without', () => {
  const data = walkData(standardNoise(seeded(1), 50), 1, 1)
  const exact = kalmanFilter(data.ys, 1, 1).means
  const counts = checkpoints(1000)
  const perturbed = ensembleErrors(seeded(42), data.ys, 1, 1, exact, counts, 20)
  const order = VM.numerical.orderFromErrorsVsN(perturbed, 0, 'error', { from: 0 }).order
  // A Monte Carlo error: order 1/2, fitted over two decades with 20 runs.
  assert.ok(Math.abs(order - 0.5) < 0.08, `order ${order}`)
  for (const p of perturbed) assert.ok(p.lo <= p.error && p.error <= p.hi * 1.2)
  // Without perturbations the ensemble mean is a filter with the wrong gain,
  // so its distance to the Kalman filter does not go to zero.
  const plain = ensembleErrors(seeded(43), data.ys, 1, 1, exact, counts, 20, { perturb: false })
  const last = counts.length - 1
  assert.ok(plain[last].error > 3 * perturbed[last].error)
})

test('checkpoints: increasing integers from 10 to max', () => {
  const counts = checkpoints(1000)
  assert.equal(counts[0], 10)
  assert.equal(counts[counts.length - 1], 1000)
  for (let i = 1; i < counts.length; i++) assert.ok(counts[i] > counts[i - 1])
})

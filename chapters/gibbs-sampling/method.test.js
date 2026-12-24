/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the Gibbs-sampling methods against theory, with the page's own seeds
// and the installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import {
  jointExponentialDensity, jointExponentialExact, truncatedExponential, densityGrid,
  gibbsJointExponential, chainSummary, staircasePath, tableGibbs,
  normalContours, gibbsAcfTheory, stationaryMeanVariance, checkpoints, gibbsNormalMeanErrors,
  twoSquaresSide, gibbsTwoSquares, twoSquaresSummary, twoSquaresSideMatrix
} from './method.js'

const VM = loadVM()

// The fitted order of convergence, as the page computes it: minus the slope
// of the least-squares line through the points (log10 n, log10 error) with n >= 100.
const fittedOrder = (points) => VM.numerical.orderFromErrorsVsN(points, 0, 'error', { from: 100 }).order

test('truncatedExponential: inverse transform maps [0,1) onto [0,D] with the right cdf', () => {
  // U = 0 -> 0, U -> 1 gives D, and the cdf of the draw at t is
  // (1 - e^{-rate t}) / (1 - e^{-rate D}); check at t = 1 by inverting.
  const rate = 1.7, D = 3
  assert.equal(Math.abs(truncatedExponential(rate, D, 0)), 0)
  assert.ok(Math.abs(truncatedExponential(rate, D, 1 - 1e-15) - D) < 1e-6)
  const u = (1 - Math.exp(-rate * 1)) / (1 - Math.exp(-rate * D))
  assert.ok(Math.abs(truncatedExponential(rate, D, u) - 1) < 1e-12)
  // Rate 0 is uniform on [0, D].
  assert.equal(truncatedExponential(0, D, 0.25), 0.75)
  // Sample mean vs. the truncated-exponential mean 1/r - D e^{-rD} / (1 - e^{-rD}).
  const rng = VM.sampling.seededRandom(4)
  const n = 20000
  let sum = 0, sumSq = 0
  for (let i = 0; i < n; i++) {
    const v = truncatedExponential(rate, D, rng())
    assert.ok(v >= 0 && v <= D)
    sum += v
    sumSq += v * v
  }
  const mean = 1 / rate - D * Math.exp(-rate * D) / (1 - Math.exp(-rate * D))
  const mu = sum / n
  const sd = Math.sqrt(sumSq / n - mu * mu)
  assert.ok(Math.abs(mu - mean) < 4 * sd / Math.sqrt(n), `mean ${mu} vs ${mean}`)
})

test('jointExponentialExact: constant and means against a brute-force double integral', () => {
  // A midpoint rule on a fine grid over the box integrates the smooth density
  // to about 1e-5, and never uses the closed forms being checked.
  for (const [lambda, D1, D2] of [[1, 4, 4], [2, 5, 3]]) {
    const m = 800
    let z = 0, ex = 0, ey = 0
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < m; j++) {
        const x = D1 * (i + 0.5) / m, y = D2 * (j + 0.5) / m
        const f = jointExponentialDensity(x, y, lambda, D1, D2)
        z += f
        ex += f * x
        ey += f * y
      }
    }
    const cell = D1 * D2 / (m * m)
    const exact = jointExponentialExact(lambda, D1, D2)
    assert.ok(Math.abs(exact.c - 1 / (z * cell)) < 1e-4, `c ${exact.c} vs ${1 / (z * cell)}`)
    assert.ok(Math.abs(exact.meanX - ex / z) < 1e-4, `E[X] ${exact.meanX} vs ${ex / z}`)
    assert.ok(Math.abs(exact.meanY - ey / z) < 1e-4, `E[Y] ${exact.meanY} vs ${ey / z}`)
  }
  // The numbers the page quotes for lambda = 1 on [0, 4]^2: c, E[X] = E[Y] by
  // symmetry, and the acceptance rate 1 / (16 c) of rejection from the box.
  const page = jointExponentialExact(1, 4, 4)
  assert.equal(page.c.toFixed(4), '0.2985')
  assert.equal(page.meanX.toFixed(3), '1.119')
  assert.equal(page.meanY.toFixed(3), '1.119')
  assert.equal((1 / (16 * page.c)).toFixed(2), '0.21')
})

test('gibbsJointExponential: determinism, support and the stationary means', () => {
  // The page's chain: lambda = 1 on [0, 4]^2 from (2, 2), seed 1.
  const a = gibbsJointExponential(VM.sampling.seededRandom(1), 5000, 1, 4, 4, 2, 2)
  const b = gibbsJointExponential(VM.sampling.seededRandom(1), 5000, 1, 4, 4, 2, 2)
  assert.deepEqual(a, b)
  assert.equal(a.x.length, 5001)
  assert.deepEqual([a.x[0], a.y[0]], [2, 2])
  for (let i = 0; i <= 5000; i++) {
    assert.ok(a.x[i] >= 0 && a.x[i] <= 4 && a.y[i] >= 0 && a.y[i] <= 4)
  }
  // The sample means against the exact E[X] = E[Y]. The marginal variance is
  // about 1.12 and the chain's effective sample size about half its length,
  // so the standard error is about sqrt(1.12 / 2500) = 0.021; allow 4 of them.
  const exact = jointExponentialExact(1, 4, 4)
  const s = chainSummary(a, 5000)
  assert.ok(Math.abs(s.mx - exact.meanX) < 0.085, `E[X] ${s.mx} vs ${exact.meanX}`)
  assert.ok(Math.abs(s.my - exact.meanY) < 0.085, `E[Y] ${s.my} vs ${exact.meanY}`)
})

test('densityGrid, chainSummary and staircasePath', () => {
  assert.equal(jointExponentialDensity(-0.1, 1, 2, 5, 3), 0)
  assert.equal(jointExponentialDensity(1, 3.1, 2, 5, 3), 0)
  assert.equal(jointExponentialDensity(0, 2, 2, 5, 3), 1)
  const grid = densityGrid((x, y) => x + 10 * y, 0, 3, 0, 6, 4)
  assert.deepEqual(grid.x, [0, 1, 2, 3])
  assert.deepEqual(grid.y, [0, 2, 4, 6])
  assert.deepEqual(grid.z[2], [40, 41, 42, 43])

  const chain = {x: [0, 1, 3, 5], y: [0, 2, 2, 6]}
  const s = chainSummary(chain, 3)
  assert.deepEqual(s.xs, [1, 3, 5])
  assert.equal(s.mx, 3)
  assert.ok(Math.abs(s.my - 10 / 3) < 1e-12)
  assert.ok(Number.isNaN(chainSummary({x: [0, 1, 1], y: [0, 2, 3]}, 2).corr))
  // Each sweep moves horizontally to the new X, then vertically to the new Y.
  const path = staircasePath(chain, 2)
  assert.deepEqual(path.x, [0, 1, 1, 3, 3])
  assert.deepEqual(path.y, [0, 0, 2, 2, 2])
  // It agrees with the corners the library's bivariate normal chain reports.
  const normal = VM.mcmc.gibbsBivariateNormal({rho: 0.9, n: 5, start: [2.5, -2.5], gaussian: VM.sampling.gaussianRandom(VM.sampling.seededRandom(1))})
  const normalPath = staircasePath(normal, 5)
  for (let t = 1; t <= 5; t++) {
    assert.equal(normalPath.x[2 * t - 1], normal.halfX[t])
    assert.equal(normalPath.y[2 * t - 1], normal.halfY[t])
  }
})

test('tableGibbs: each update is reversible, the sweep is stationary but not reversible', () => {
  // The table of the page's exercise: p(0,0), p(0,1), p(1,0), p(1,1).
  const t = tableGibbs([[0.1, 0.2], [0.3, 0.4]])
  assert.deepEqual(t.pi, [0.1, 0.2, 0.3, 0.4])
  // From (0, 0): X is redrawn from p(. | y = 0) = (1/4, 3/4).
  assert.deepEqual(t.updateX[0], [0.1 / 0.4, 0, 0.3 / 0.4, 0])
  // The sweep's first row, by hand: (1/4)(1/3), (1/4)(2/3), (3/4)(3/7), (3/4)(4/7).
  const row = [1 / 12, 1 / 6, 9 / 28, 3 / 7]
  for (let j = 0; j < 4; j++) assert.ok(Math.abs(t.sweep[0][j] - row[j]) < 1e-12)
  for (const P of [t.updateX, t.updateY, t.sweep]) {
    // Rows sum to 1, and pi P = pi: each update keeps the table's
    // distribution, and so does their composition.
    for (let i = 0; i < 4; i++) {
      let total = 0
      for (let j = 0; j < 4; j++) total += P[i][j]
      assert.ok(Math.abs(total - 1) < 1e-12)
    }
    for (let j = 0; j < 4; j++) {
      let flow = 0
      for (let i = 0; i < 4; i++) flow += t.pi[i] * P[i][j]
      assert.ok(Math.abs(flow - t.pi[j]) < 1e-12)
    }
  }
  // Detailed balance pi_i P_ij = pi_j P_ji holds for each single update...
  for (const P of [t.updateX, t.updateY]) {
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) assert.ok(Math.abs(t.pi[i] * P[i][j] - t.pi[j] * P[j][i]) < 1e-12)
    }
  }
  // ...and fails for the sweep: 0.1 * 9/28 against 0.3 * 1/12.
  assert.ok(Math.abs(t.pi[0] * t.sweep[0][2] - 0.1 * 9 / 28) < 1e-12)
  assert.ok(Math.abs(t.pi[2] * t.sweep[2][0] - 0.025) < 1e-12)
})

test('bivariate normal chain: moments, autocorrelation rho^(2k) and effective sample size', () => {
  const rho = 0.5
  const chain = VM.mcmc.gibbsBivariateNormal({
    rho, n: 10000, start: [0, 0], gaussian: VM.sampling.gaussianRandom(VM.sampling.seededRandom(0))
  })
  const s = chainSummary(chain, 10000)
  // Means 0 with sd sqrt(tau / n), tau = (1 + rho^2) / (1 - rho^2) = 1.67 the
  // integrated autocorrelation time of this chain; allow 4 of them.
  const tol = 4 * Math.sqrt(1.67 / 10000)
  assert.ok(Math.abs(s.mx) < tol && Math.abs(s.my) < tol, `means ${s.mx}, ${s.my}`)
  assert.ok(Math.abs(s.corr - rho) < 0.05, `corr ${s.corr}`)
  // The X coordinates are an AR(1) sequence with coefficient rho^2.
  const acf = VM.mcmc.autocorrelation(s.xs, 3)
  const theory = gibbsAcfTheory(rho, 3)
  assert.deepEqual(theory, [1, 0.25, 0.0625, 0.015625])
  assert.ok(Math.abs(acf[1] - theory[1]) < 0.05, `acf1 ${acf[1]}`)
  // Effective sample size n / tau = 6000, within 15%.
  const ess = VM.mcmc.effectiveSampleSize(s.xs)
  assert.ok(Math.abs(ess - 6000) < 900, `ess ${ess}`)
})

test('normalContours: points lie at Mahalanobis radius 1, 2, 3', () => {
  const rho = -0.7
  const c = normalContours(rho)
  let radiusIndex = 0
  for (let i = 0; i < c.x.length; i++) {
    if (c.x[i] === null) {
      radiusIndex++
      continue
    }
    const q = (c.x[i] ** 2 - 2 * rho * c.x[i] * c.y[i] + c.y[i] ** 2) / (1 - rho * rho)
    assert.ok(Math.abs(q - (radiusIndex + 1) ** 2) < 1e-9)
  }
  assert.equal(radiusIndex, 3)
})

test('stationaryMeanVariance: the closed form against the double sum of covariances', () => {
  // Var(mean) = (1/n^2) sum_{s,t} r^|s-t| for a unit-variance sequence.
  for (const [r, n] of [[0.81, 7], [0.25, 40], [0, 5]]) {
    let total = 0
    for (let s = 0; s < n; s++) {
      for (let t = 0; t < n; t++) total += Math.pow(r, Math.abs(s - t))
    }
    assert.ok(Math.abs(stationaryMeanVariance(r, n) - total / (n * n)) < 1e-12)
  }
  // For large n it is tau / n with tau = (1 + r) / (1 - r): at rho = 0.99,
  // tau = 99.5, so 10,000 sweeps are worth about 100 independent samples.
  const r = 0.99 * 0.99
  const tau = (1 + r) / (1 - r)
  assert.equal(tau.toFixed(1), '99.5')
  assert.ok(Math.abs(stationaryMeanVariance(r, 1e6) * 1e6 / tau - 1) < 1e-3)
})

test('gibbsNormalMeanErrors: N^(-1/2) with constant sqrt(tau), and conditioning gains a factor rho', () => {
  assert.deepEqual(checkpoints(100, 4), [10, 18, 32, 56, 100])
  // The page's study: seed 31, 200 runs to N = 10,000.
  const counts = checkpoints(10000)
  const rho = 0.9
  const errors = gibbsNormalMeanErrors(VM.sampling.seededRandom(31), rho, counts, 200)
  const last = counts.length - 1
  // The chain is stationary, so the mean square error of the plain average is
  // stationaryMeanVariance(rho^2, n) exactly. An RMS over 200 runs has
  // relative sd about 1 / sqrt(400) = 5%; allow 15%.
  for (const k of [0, 8, last]) {
    const exact = Math.sqrt(stationaryMeanVariance(rho * rho, counts[k]))
    assert.ok(Math.abs(errors.plain[k].error / exact - 1) < 0.15, `n ${counts[k]}: ${errors.plain[k].error} vs ${exact}`)
  }
  // Both errors fall like N^(-1/2).
  assert.ok(Math.abs(fittedOrder(errors.plain) - 0.5) < 0.05)
  assert.ok(Math.abs(fittedOrder(errors.conditional) - 0.5) < 0.05)
  // The conditional estimator averages rho Y_{t-1}, and the Y's have the same
  // law as the X's, so its standard error is rho times the plain one.
  const ratio = errors.conditional[last].error / errors.plain[last].error
  assert.ok(Math.abs(ratio - rho) < 0.05, `ratio ${ratio}`)
  for (const p of errors.plain) assert.ok(p.lo <= p.error && p.lo <= p.hi)
})

test('two squares: support, the side chain and its eigenvalue 1 - delta', () => {
  const delta = 0.1
  assert.equal(twoSquaresSide(0.5, delta), -1)
  assert.equal(twoSquaresSide(0.95, delta), 0)
  assert.equal(twoSquaresSide(1.5, delta), 1)
  // Rows of the side matrix sum to 1, and (-1, 0, 1) is a right eigenvector
  // with eigenvalue 1 - delta: the chain forgets its square at that rate per
  // coordinate update.
  const K = twoSquaresSideMatrix(delta)
  const s = [-1, 0, 1]
  for (let i = 0; i < 3; i++) {
    let total = 0, image = 0
    for (let j = 0; j < 3; j++) {
      total += K[i][j]
      image += K[i][j] * s[j]
    }
    assert.ok(Math.abs(total - 1) < 1e-12)
    assert.ok(Math.abs(image - (1 - delta) * s[i]) < 1e-12)
  }
  // The page's chain: seed 5 from (0.5, 0.5). Every state lies in one of the
  // two squares.
  const chain = gibbsTwoSquares(VM.sampling.seededRandom(5), 2000, delta, 0.5, 0.5)
  for (let t = 0; t <= 2000; t++) {
    const x = chain.x[t], y = chain.y[t]
    const lower = x >= 0 && x <= 1 && y >= 0 && y <= 1
    const upper = x >= 1 - delta && x <= 2 - delta && y >= 1 - delta && y <= 2 - delta
    assert.ok(lower || upper, `(${x}, ${y}) outside both squares`)
  }
  // The transitions between sides of consecutive Y's follow K^2. From the
  // lower side, P(stay) = (1 - delta)^2 + delta (1 - delta) / (2 - delta) =
  // 0.857; over about 900 such transitions the sd is 0.012, so allow 0.05.
  const summary = twoSquaresSummary(chain, 2000, delta)
  let fromLower = 0, stayed = 0
  for (let t = 0; t + 1 < summary.sides.length; t++) {
    if (summary.sides[t] === -1) {
      fromLower++
      if (summary.sides[t + 1] === -1) stayed++
    }
  }
  const stay = K[0][0] * K[0][0] + K[0][1] * K[1][0]
  assert.ok(fromLower > 500)
  assert.ok(Math.abs(stayed / fromLower - stay) < 0.05, `stay ${stayed / fromLower} vs ${stay}`)
  // The lag-1 autocorrelation of the side is (1 - delta)^2 = 0.81.
  const acf = VM.mcmc.autocorrelation(summary.sides, 1)
  assert.ok(Math.abs(acf[1] - 0.81) < 0.06, `acf1 ${acf[1]}`)
  // E[X] = 1 - delta / 2 by symmetry; with an effective sample size near 200
  // and sd of X about 0.5 the standard error is about 0.035, so allow 0.14.
  assert.ok(Math.abs(summary.meanX - 0.95) < 0.14, `mean ${summary.meanX}`)
})

test('two squares at delta = 0: the chain never leaves the square it starts in', () => {
  const chain = gibbsTwoSquares(VM.sampling.seededRandom(5), 2000, 0, 0.5, 0.5)
  const summary = twoSquaresSummary(chain, 2000, 0)
  assert.equal(summary.crossings, 0)
  for (let t = 0; t <= 2000; t++) assert.ok(chain.x[t] <= 1 && chain.y[t] <= 1)
  // It samples the lower square perfectly, so its mean is 0.5 (sd
  // 0.289 / sqrt(2000) = 0.0065; allow 4), far from the target's E[X] = 1.
  assert.ok(Math.abs(summary.meanX - 0.5) < 0.026, `mean ${summary.meanX}`)
  // A chain started in the upper square stays there.
  const upper = gibbsTwoSquares(VM.sampling.seededRandom(5), 2000, 0, 1.5, 1.5)
  for (let t = 0; t <= 2000; t++) assert.ok(upper.x[t] >= 1 && upper.y[t] >= 1)
})

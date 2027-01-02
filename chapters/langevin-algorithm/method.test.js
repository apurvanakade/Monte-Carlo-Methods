/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the Langevin simulations against theory, with fixed seeds and the
// installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import {
  lineTargets, langevinPaths, meanVariance,
  ESCAPE_RADIUS, unadjustedChain, unadjustedView, unadjustedVariance, unadjustedErrors, unadjustedErrorCurve,
  lineLogRatio, lineChain, normalAcceptance, acceptanceFrom, acceptanceCurve,
  planeTargets, planeChain, planeView,
  normalChain, limitAcceptance, tuningScales, tuningCurve, bestTuning, limitCurve,
  WALK_SCALE, LANGEVIN_SCALE, dimensionStudy
} from './method.js'

const VM = loadVM()
const seeded = seed => VM.sampling.seededRandom(seed)
const gaussianSource = seed => VM.sampling.gaussianRandom(seeded(seed))
const targets = lineTargets()
const normal = targets.get('normal')
const quartic = targets.get('quartic')

// The standard error of a chain's average: sd / sqrt(ESS).
function chainSe(values) {
  return Math.sqrt(meanVariance(values).variance / VM.mcmc.effectiveSampleSize(values, 5000))
}

// The midpoint rule for the integral of f over [lo, hi].
function integrate(f, lo, hi, cells = 200000) {
  const dx = (hi - lo) / cells
  let total = 0
  for (let i = 0; i < cells; i++) total += f(lo + (i + 0.5) * dx)
  return total * dx
}

test('lineTargets: each density is exp(-U) normalized, with the stated variance and gradient', () => {
  for (const [, t] of targets) {
    // The density integrates to 1 and its second moment is the stated variance.
    assert.ok(Math.abs(integrate(t.density, -12, 12) - 1) < 1e-8)
    assert.ok(Math.abs(integrate(x => x * x * t.density(x), -12, 12) - t.variance) < 1e-8)
    for (const x of [-1.7, 0.3, 2.2]) {
      // density is proportional to exp(-U): the ratio to exp(-U) is constant.
      assert.ok(Math.abs(t.density(x) * Math.exp(t.potential(x)) - t.density(0) * Math.exp(t.potential(0))) < 1e-12)
      // gradient is U', by a centered difference.
      const slope = (t.potential(x + 1e-5) - t.potential(x - 1e-5)) / 2e-5
      assert.ok(Math.abs(slope - t.gradient(x)) < 1e-6)
    }
  }
})

test('langevinPaths: for U = x²/2 the paths follow the Ornstein-Uhlenbeck mean and variance', () => {
  // dX = -X/2 dt + dW from x0 = 3 has X(t) ~ N(3 e^(-t/2), 1 - e^(-t)). The
  // Euler-Maruyama step 0.01 changes the variance by a factor of about
  // 1/(1 - 0.0025), far below the sampling error of 4000 paths.
  const run = langevinPaths(gaussianSource(11), x => x, 3, 10, 1000, 4000, 5, [100, 1000])
  assert.equal(run.times.length, 1001)
  assert.equal(run.paths.length, 5)
  assert.equal(run.paths[0].length, 1001)
  assert.equal(run.paths[0][0], 3)
  assert.equal(run.snapshots[0].length, 4000)
  // The snapshots are the paths' values at the marked steps.
  assert.equal(run.snapshots[0][2], run.paths[2][100])
  assert.equal(run.snapshots[1][4], run.paths[4][1000])
  const times = [1, 10]
  for (let k = 0; k < 2; k++) {
    const t = times[k]
    const stats = meanVariance(run.snapshots[k])
    const variance = 1 - Math.exp(-t)
    assert.ok(Math.abs(stats.mean - 3 * Math.exp(-t / 2)) < 4 * Math.sqrt(variance / 4000), `mean at ${t}: ${stats.mean}`)
    // A sample variance of m normals has standard error variance * sqrt(2/m).
    assert.ok(Math.abs(stats.variance - variance) < 4 * variance * Math.sqrt(2 / 4000), `variance at ${t}: ${stats.variance}`)
  }
  // The same seed draws the same paths.
  const again = langevinPaths(gaussianSource(11), x => x, 3, 10, 1000, 10, 5, [100, 1000])
  assert.deepEqual(again.paths, run.paths)
})

test('unadjustedChain: for the normal target the stationary variance is 1/(1 - h/4), not 1', () => {
  // The chain is the AR(1) process x' = (1 - h/2) x + sqrt(h) Z with
  // stationary variance v = 1/(1 - h/4). Its squares have autocorrelations
  // rho^(2k), so the sample variance has standard error about
  // v sqrt(2 (1 + rho²) / ((1 - rho²) N)).
  const n = 200000
  for (const h of [0.5, 1, 2, 3]) {
    const chain = unadjustedChain(normal, h, n, 0, seeded(2))
    assert.equal(chain.escapedAt, null)
    const view = unadjustedView(chain, n)
    const v = unadjustedVariance(h)
    const rho2 = (1 - h / 2) ** 2
    const se = v * Math.sqrt(2 * (1 + rho2) / ((1 - rho2) * n))
    assert.ok(Math.abs(view.variance - v) < 4 * se, `h = ${h}: ${view.variance} vs ${v}`)
    // ... which is well away from the target's variance 1.
    assert.ok(view.variance - 1 > 10 * se)
  }
  assert.equal(unadjustedVariance(2), 2)
})

test('unadjustedChain: leaves for good when h > 4 (normal) and, for the quartic target, from beyond 2/sqrt(h)', () => {
  // Normal target, h = 4.2: x' = -1.1 x + noise, so |x| grows like 1.1^n.
  const wild = unadjustedChain(normal, 4.2, 5000, 0, seeded(1))
  assert.ok(wild.escapedAt !== null)
  assert.equal(wild.samples.length, wild.escapedAt + 1)
  assert.ok(Math.abs(wild.samples[wild.escapedAt]) > ESCAPE_RADIUS)
  // Quartic target, h = 0.5: without noise x' = x (1 - h x²/2), and
  // |x'| > |x| exactly when |x| > 2/sqrt(h) = 2.83. Started at 3.5 the map
  // gives 3.5 -> -7.2 -> 86 -> ..., so the chain is gone within a few steps
  // whatever the noise.
  const far = unadjustedChain(quartic, 0.5, 5000, 3.5, seeded(1))
  assert.ok(far.escapedAt !== null && far.escapedAt < 10, `escaped at ${far.escapedAt}`)
  // Started at 0 with h = 1 (threshold 2, about 3 standard deviations of the
  // target) the noise carries it past the threshold within 5000 steps.
  for (const seed of [1, 2, 3, 4, 5]) {
    const chain = unadjustedChain(quartic, 1, 5000, 0, seeded(seed))
    assert.ok(chain.escapedAt !== null)
    const view = unadjustedView(chain, 5000)
    assert.equal(view.escapedAt, chain.escapedAt)
    assert.ok(view.largest > ESCAPE_RADIUS)
    // A view that ends before the escape does not report it.
    assert.equal(unadjustedView(chain, chain.escapedAt).escapedAt, null)
  }
})

test('unadjustedErrors: the bias is v - 1 and the RMS error is sqrt(bias² + variance)', () => {
  const n = 10000
  const rows = unadjustedErrors(seeded(5), [0.1, 0.5], n, 200)
  for (const row of rows) {
    const v = unadjustedVariance(row.h)
    assert.ok(Math.abs(row.bias - (v - 1)) < 1e-12)
    // Var(X²) = 2 v² and the squares have autocorrelation time
    // (1 + rho²)/(1 - rho²), so the average of n of them has variance
    // 2 v² (1 + rho²) / ((1 - rho²) n).
    const rho2 = (1 - row.h / 2) ** 2
    const rmse = Math.sqrt(row.bias ** 2 + 2 * v * v * (1 + rho2) / ((1 - rho2) * n))
    assert.ok(Math.abs(row.rmse / rmse - 1) < 0.15, `h = ${row.h}: ${row.rmse} vs ${rmse}`)
  }
  // The formula curve is that same expression, and for small h it is close
  // to sqrt(h²/16 + 4/(h n)), smallest near h = (32/n)^(1/3) where it is
  // (sqrt(3)/4) h.
  const curve = unadjustedErrorCurve(n, 0.01, 1, 200)
  assert.equal(curve.length, 201)
  assert.ok(Math.abs(curve[100].h - 0.1) < 1e-12)
  let best = curve[0]
  for (const row of curve) {
    assert.ok(Math.abs(row.rmse ** 2 - row.bias ** 2 - row.sd ** 2) < 1e-15)
    if (row.rmse < best.rmse) best = row
  }
  const predicted = Math.cbrt(32 / n)
  assert.ok(Math.abs(best.h / predicted - 1) < 0.1, `best step ${best.h} vs ${predicted}`)
  assert.ok(Math.abs(best.rmse / (Math.sqrt(3) / 4 * predicted) - 1) < 0.05, `smallest error ${best.rmse}`)
})

test('lineLogRatio: is log of p(y) q(x|y) / (p(x) q(y|x)), and for the normal target -(h/8)(y² - x²)', () => {
  const logQ = (target, h, from, to) => {
    const mean = from - 0.5 * h * target.gradient(from)
    return -((to - mean) ** 2) / (2 * h)
  }
  for (const [x, y, h] of [[0.3, -1.1, 0.5], [2, 2.6, 1.3], [-1.5, 0.2, 3]]) {
    for (const [, t] of targets) {
      const direct = Math.log(t.density(y)) - Math.log(t.density(x)) + logQ(t, h, y, x) - logQ(t, h, x, y)
      assert.ok(Math.abs(lineLogRatio(t, h, x, y) - direct) < 1e-10)
    }
    // The algebra of the page's exercise: the normal target's ratio collapses.
    assert.ok(Math.abs(lineLogRatio(normal, h, x, y) + (h / 8) * (y * y - x * x)) < 1e-12)
  }
})

test('lineChain: MALA samples the target exactly, and accepts at the rate (2/pi) arctan(8 / h^(3/2))', () => {
  const n = 400000
  for (const h of [0.5, 2, 4]) {
    const chain = lineChain(normal, h, n, 0, seeded(3))
    const stats = meanVariance(chain.samples)
    assert.ok(Math.abs(stats.mean) < 4 * chainSe(chain.samples), `mean ${stats.mean}`)
    // The target's variance is 1 whatever the step (unlike the unadjusted chain).
    const squares = []
    for (const x of chain.samples) squares.push(x * x)
    assert.ok(Math.abs(stats.variance - 1) < 4 * chainSe(squares) + 1e-3, `h = ${h}: variance ${stats.variance}`)
    assert.ok(Math.abs(chain.acceptance - normalAcceptance(h)) < 0.004, `h = ${h}: ${chain.acceptance} vs ${normalAcceptance(h)}`)
  }
  // At h = 4 the formula gives exactly 1/2.
  assert.ok(Math.abs(normalAcceptance(4) - 0.5) < 1e-12)
  // The light-tailed target: variance 2 Gamma(3/4) / Gamma(1/4) = 0.676.
  const chain = lineChain(quartic, 0.5, n, 0, seeded(3))
  const squares = []
  for (const x of chain.samples) squares.push(x * x)
  assert.ok(Math.abs(meanVariance(chain.samples).variance - quartic.variance) < 4 * chainSe(squares) + 1e-3)
  assert.equal(chain.proposals[0], null)
  assert.equal(chain.samples.length, n)
})

test('lineChain without the Hastings ratio samples N(0, 1/(2 - h/4)) instead', () => {
  // The proposal kernel is reversible for N(0, v) with v = 1/(1 - h/4), so
  // accepting with min(1, p(y)/p(x)) is in detailed balance with the density
  // proportional to exp(-x²/(2v)) exp(-x²/2), a normal with variance
  // 1/(1/v + 1) = 1/(2 - h/4).
  for (const h of [0.5, 2]) {
    const chain = lineChain(normal, h, 400000, 0, seeded(4), false)
    const squares = []
    for (const x of chain.samples) squares.push(x * x)
    const variance = meanVariance(chain.samples).variance
    assert.ok(Math.abs(variance - 1 / (2 - h / 4)) < 4 * chainSe(squares) + 1e-3, `h = ${h}: ${variance}`)
  }
})

test('acceptanceFrom: averaged over the target it gives the closed-form acceptance rates', () => {
  const phi = x => normal.density(x)
  for (const h of [0.5, 2, 6]) {
    // MALA for the normal target on the line: (2/pi) arctan(8 / h^(3/2)).
    const langevin = integrate(x => phi(x) * acceptanceFrom(normal, h, x, 'langevin').probability, -9, 9, 2000)
    assert.ok(Math.abs(langevin - normalAcceptance(h)) < 1e-5, `h = ${h}: ${langevin} vs ${normalAcceptance(h)}`)
    // The walk with sigma = sqrt(h): (2/pi) arctan(2 / sigma).
    const walk = integrate(x => phi(x) * acceptanceFrom(normal, h, x, 'walk').probability, -9, 9, 2000)
    assert.ok(Math.abs(walk - (2 / Math.PI) * Math.atan(2 / Math.sqrt(h))) < 1e-5)
  }
})

test('acceptanceFrom: far out in light tails MALA is never accepted and the walk half the time', () => {
  // U = x⁴/4, h = 0.25: from x = 5 the proposal's mean is 5 - 125/8 = -10.6,
  // twice as far out on the other side, where the density is smaller by a
  // factor of about exp(-(10.6⁴ - 5⁴)/4).
  const stuck = acceptanceFrom(quartic, 0.25, 5, 'langevin')
  assert.equal(stuck.probability, 0)
  assert.ok(Number.isFinite(stuck.log10) && stuck.log10 < -300)
  // The walk's proposals toward the center, half of them, are all accepted.
  const walk = acceptanceFrom(quartic, 0.25, 5, 'walk')
  assert.ok(walk.probability > 0.5 && walk.probability < 0.52)
  assert.ok(Math.abs(walk.log10 - Math.log10(walk.probability)) < 1e-12)
  // At x = 2/sqrt(h) = 4 the mean of the proposal is exactly -x: the move to
  // the mirror image is proposed as often as its reverse, so about half of
  // the proposals (those that land nearer the center than |x|) are accepted.
  const mirror = acceptanceFrom(quartic, 0.25, 4, 'langevin').probability
  assert.ok(Math.abs(mirror - 0.5) < 0.03, `at the threshold: ${mirror}`)
  const curve = acceptanceCurve(quartic, 0.25, 0, 6, 12)
  assert.equal(curve.length, 13)
  assert.equal(curve[8].x, 4)
  assert.equal(curve[8].langevin, mirror)
  // A chain started at 5 never moves; the same chain with h = 0.1 does.
  assert.equal(lineChain(quartic, 0.25, 20000, 5, seeded(9)).acceptance, 0)
  assert.ok(lineChain(quartic, 0.1, 20000, 5, seeded(9)).acceptance > 0.9)
})

test('planeTargets: gradients, contours and variances match the potentials', () => {
  const plane = planeTargets()
  assert.deepEqual([...plane.keys()], ['standard', 'correlated', 'banana'])
  for (const [name, t] of plane) {
    for (const [x, y] of [[0.4, -1.2], [-2.1, 0.7], t.start]) {
      const g = t.gradient(x, y)
      const gx = (t.potential(x + 1e-5, y) - t.potential(x - 1e-5, y)) / 2e-5
      const gy = (t.potential(x, y + 1e-5) - t.potential(x, y - 1e-5)) / 2e-5
      assert.ok(Math.abs(g[0] - gx) < 1e-6 && Math.abs(g[1] - gy) < 1e-6, name)
    }
    // Three closed curves of 181 points and a null each, on U = 1/2, 2, 4.5.
    assert.equal(t.contour.xs.length, 3 * 182)
    const levels = [0.5, 2, 4.5]
    for (let k = 0; k < 3; k++) {
      for (const i of [0, 37, 120]) {
        const u = t.potential(t.contour.xs[k * 182 + i], t.contour.ys[k * 182 + i])
        assert.ok(Math.abs(u - levels[k]) < 1e-9, `${name}: contour ${k}`)
      }
      assert.equal(t.contour.xs[k * 182 + 181], null)
    }
  }
  // The banana is x ~ N(0, 4), y | x ~ N(-(x² - 4)/4, 1): its potential is
  // x²/8 + (y + (x² - 4)/4)²/2, which at x = 2 is 1/2 + y²/2.
  const banana = plane.get('banana')
  assert.ok(Math.abs(banana.potential(2, 1.5) - (0.5 + 0.5 * 1.5 * 1.5)) < 1e-12)
  assert.equal(banana.varianceX, 4)
})

test('planeChain: both proposals sample the target, from the same random numbers', () => {
  const plane = planeTargets()
  const n = 200000
  for (const [name, h] of [['standard', 1.5], ['correlated', 0.3], ['banana', 1]]) {
    const t = plane.get(name)
    for (const drift of [true, false]) {
      const view = planeView(planeChain(t, h, n, drift, seeded(7)), n)
      // Stationary mean of x is 0 and its variance is t.varianceX; the
      // samples are correlated, so the errors are sd / sqrt(ESS).
      assert.ok(Math.abs(view.meanX) < 4 * chainSe(view.xs), `${name} drift ${drift}: mean ${view.meanX}`)
      const squares = []
      for (const x of view.xs) squares.push(x * x)
      assert.ok(Math.abs(view.varianceX - t.varianceX) < 4 * chainSe(squares) + 0.01, `${name} drift ${drift}: variance ${view.varianceX}`)
      assert.equal(view.acceptedSteps + view.rejectedX.length, n - 1)
    }
  }
  // The first proposal of the two chains is the same noise added to two
  // different centers: the walk's is the start, MALA's the start moved by
  // -(h/2) grad U.
  const t = plane.get('correlated')
  const h = 0.2
  const mala = planeChain(t, h, 500, true, seeded(1))
  const walk = planeChain(t, h, 500, false, seeded(1))
  assert.deepEqual(walk.centers[1], t.start)
  const g = t.gradient(t.start[0], t.start[1])
  assert.ok(Math.abs(mala.centers[1][0] - (t.start[0] - 0.5 * h * g[0])) < 1e-12)
  for (const k of [0, 1]) {
    assert.ok(Math.abs((mala.proposals[1][k] - mala.centers[1][k]) - (walk.proposals[1][k] - walk.centers[1][k])) < 1e-12)
  }
  // A shorter run with the same seed is a prefix of a longer one.
  assert.deepEqual(planeChain(t, h, 100, true, seeded(1)).samples, mala.samples.slice(0, 100))
  assert.equal(mala.centers[0], null)
})

test('planeChain: MALA never moves from the tail of the correlated normal when h is too large', () => {
  // Across the ridge the curvature of U is 1/(1 - 0.9) = 10, so the mean of
  // the proposal is (1 - 5h) times the current offset: at h = 0.8, three
  // times as far out on the other side.
  const t = planeTargets().get('correlated')
  const chain = planeChain(t, 0.8, 5000, true, seeded(1))
  assert.equal(chain.acceptedCount, 0)
  assert.ok(Math.abs(chain.centers[1][0] + 7.5) < 1e-9 && Math.abs(chain.centers[1][1] - 7.5) < 1e-9)
  // The walk with the same noise moves.
  assert.ok(planeChain(t, 0.8, 5000, false, seeded(1)).acceptedCount > 1000)
})

test('normalChain: acceptance and jumps follow the normal approximation in many dimensions', () => {
  const Phi = VM.distributions.normalCdf
  // MALA: the ratio is exp(-(h/8) sum (y_k² - x_k²)); each term has mean h²/4
  // and variance 4h + h⁴/8, so the rate is about
  // 2 Phi(-sqrt(d) (h²/4) / sqrt(4h + h⁴/8)), close to 2 Phi(-sqrt(d) h^(3/2)/8).
  for (const [d, h] of [[100, 0.3], [100, 0.6], [1000, 0.27]]) {
    const chain = normalChain('langevin', d, 20000, h, seeded(8))
    const rate = 2 * Phi(-(Math.sqrt(d) * h * h / 4) / Math.sqrt(4 * h + h ** 4 / 8))
    assert.ok(Math.abs(chain.acceptance - rate) < 0.02, `d = ${d}, h = ${h}: ${chain.acceptance} vs ${rate}`)
    assert.ok(Math.abs(rate - 2 * Phi(-Math.sqrt(d) * h ** 1.5 / 8)) < 0.002)
    // An accepted step moves a coordinate by -(h/2) x + sqrt(h) Z, of mean
    // square h + h²/4, nearly independently of the accept test.
    assert.ok(Math.abs(chain.jump / ((h + h * h / 4) * chain.acceptance) - 1) < 0.03)
    assert.ok(Math.abs(meanVariance(chain.xs).variance - 1) < 0.25)
  }
  // The walk at sigma = 2.38/sqrt(d): acceptance 0.234 and d times the mean
  // squared jump 2.38² * 0.234 = 1.33 (the optimal-scaling limit).
  const d = 100
  const walk = normalChain('walk', d, 40000, WALK_SCALE ** 2 / d, seeded(8))
  assert.ok(Math.abs(walk.acceptance - 0.234) < 0.02, `walk acceptance ${walk.acceptance}`)
  assert.ok(Math.abs(d * walk.jump - 1.33) < 0.12, `walk jump ${d * walk.jump}`)
})

test('normalChain in one dimension agrees with the closed-form acceptance rate', () => {
  // d = 1 uses the shortcut exp(-(h/8)(y² - x²)) for the ratio; the rate it
  // produces must be the (2/pi) arctan(8 / h^(3/2)) of the full formula.
  for (const h of [1, 3]) {
    const chain = normalChain('langevin', 1, 400000, h, seeded(6))
    assert.ok(Math.abs(chain.acceptance - normalAcceptance(h)) < 0.004)
  }
})

test('limit curve: the speed l² 2Phi(-l³/8) peaks at l = 1.65 with acceptance 0.574', () => {
  const rows = limitCurve(0.5, 3, 2500)
  const best = bestTuning(rows)
  assert.ok(Math.abs(best.l - LANGEVIN_SCALE) < 0.005, `l = ${best.l}`)
  assert.ok(Math.abs(best.acceptance - 0.574) < 0.002, `acceptance ${best.acceptance}`)
  assert.ok(Math.abs(best.jump - 1.564) < 0.001)
  assert.ok(Math.abs(limitAcceptance(2) - 2 * VM.distributions.normalCdf(-1)) < 1e-12)
  // The walk's speed l² 2Phi(-l/2) peaks at 2.38 with acceptance 0.234.
  let walkBest = {jump: 0}
  for (let l = 1; l < 4; l += 0.001) {
    const acceptance = 2 * VM.distributions.normalCdf(-l / 2)
    if (l * l * acceptance > walkBest.jump) walkBest = {l, acceptance, jump: l * l * acceptance}
  }
  assert.ok(Math.abs(walkBest.l - WALK_SCALE) < 0.005)
  assert.ok(Math.abs(walkBest.acceptance - 0.234) < 0.001)
})

test('tuningCurve: the simulated curve peaks near the limit, and above it by the factor 1 + h/4', () => {
  const d = 64
  const rows = tuningCurve(seeded(22), d, tuningScales, 4000)
  assert.equal(rows.length, tuningScales.length)
  const best = bestTuning(rows)
  assert.ok(best.acceptance > 0.4 && best.acceptance < 0.72, `best acceptance ${best.acceptance}`)
  for (const row of rows) {
    assert.ok(Math.abs(row.h - row.l * row.l / Math.cbrt(d)) < 1e-12)
    // acceptance: the limit 2 Phi(-l³/8) up to finite-d and sampling error.
    assert.ok(Math.abs(row.acceptance - limitAcceptance(row.l)) < 0.05, `l = ${row.l}: ${row.acceptance}`)
    // d^(1/3) * jump = l² (1 + h/4) * acceptance, up to sampling error.
    assert.ok(Math.abs(row.jump - row.l * row.l * (1 + row.h / 4) * row.acceptance) < 0.12, `l = ${row.l}: ${row.jump}`)
  }
})

test('dimensionStudy: the jump falls like 1/d for the walk and like d^(-1/3) for MALA', () => {
  const dims = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024]
  const rows = dimensionStudy(seeded(31), dims, 200000, 1000)
  const order = key => {
    const points = []
    for (const row of rows) points.push({n: row.d, error: row[key]})
    return VM.numerical.orderFromErrorsVsN(points, 0, 'error', {from: 16}).order
  }
  // Limits: 1.33/d and 1.56 d^(-1/3). MALA's jump carries the extra factor
  // 1 + h/4 with h = 2.72 d^(-1/3), which still shrinks over this range, so
  // its fitted power sits a little above 1/3.
  assert.ok(Math.abs(order('walkJump') - 1) < 0.05, `walk ${order('walkJump')}`)
  assert.ok(order('langevinJump') > 0.33 && order('langevinJump') < 0.42, `MALA ${order('langevinJump')}`)
  const last = rows[rows.length - 1]
  assert.ok(Math.abs(last.walkJump * 1024 / 1.33 - 1) < 0.12)
  const h = LANGEVIN_SCALE ** 2 / Math.cbrt(1024)
  assert.ok(Math.abs(last.langevinJump * Math.cbrt(1024) / (1.564 * (1 + h / 4)) - 1) < 0.12)
})

/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the Metropolis-Hastings simulations against theory, with fixed seeds
// and the installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import {
  makeRegions, regionWalk, regionView, rejectedPoints,
  ballFraction, ballWalk, ballStep, ballEfficiency, dimensionOrder,
  normalWalk, normalView, rejectedSteps, normalAcceptance, limitAcceptance,
  normalTargetWalk, tuningScales, tuningCurve, bestTuning, limitCurve,
  exponentialBoxWalk, exponentialBoxMean,
  metropolisMatrix, withoutRepeats, multiplicativeWalk
} from './method.js'

const VM = loadVM()
const regions = makeRegions()

function meanOf(values) {
  let sum = 0
  for (const v of values) sum += v
  return sum / values.length
}

function sdOf(values) {
  const mean = meanOf(values)
  let sumSq = 0
  for (const v of values) sumSq += (v - mean) * (v - mean)
  return Math.sqrt(sumSq / values.length)
}

// The standard error of a chain's average: sd / sqrt(ESS).
function chainSe(values) {
  return sdOf(values) / Math.sqrt(VM.mcmc.effectiveSampleSize(values, 5000))
}

test('regions: starts lie inside, and the stated box fractions and means are the uniform ones', () => {
  for (const [, r] of regions) {
    assert.ok(r.inside(r.start[0], r.start[1]))
    assert.equal(r.outlineX.length, r.outlineY.length)
  }
  const L = regions.get('L-shape')
  // Area 0.19 = 0.1 + 0.1 - 0.01 (the corner square is in both arms). Uniform
  // draws in the unit square, kept when inside, are rejection sampling: their
  // acceptance rate is the area and their mean is the closed-form centroid.
  assert.equal(L.boxFraction, 0.19)
  const rng = VM.sampling.seededRandom(5)
  let n = 0, sx = 0, sy = 0
  for (let i = 0; i < 400000; i++) {
    const x = rng(), y = rng()
    if (L.inside(x, y)) { n++; sx += x; sy += y }
  }
  assert.ok(Math.abs(n / 400000 - 0.19) < 4 * Math.sqrt(0.19 * 0.81 / 400000))
  assert.ok(Math.abs(L.mean[0] - 0.2868) < 1e-4)
  assert.ok(Math.abs(sx / n - L.mean[0]) < 0.02, `mean x ${sx / n}`)
  assert.ok(Math.abs(sy / n - L.mean[1]) < 0.02)
  // Two unit discs in the 4 x 2 box: 2 pi / 8.
  assert.ok(Math.abs(regions.get('Two discs').boxFraction - Math.PI / 4) < 1e-12)
})

test('regionWalk: never leaves the region, is fixed by its seed, and averages to the centroid', () => {
  const L = regions.get('L-shape')
  const a = regionWalk(L, 200000, 0.5, 'gaussian', VM.sampling.seededRandom(3))
  for (const p of a.samples) assert.ok(L.inside(p[0], p[1]))
  // The walk's stationary distribution is uniform, so its average tends to
  // the centroid (0.2868, 0.2868). The samples are correlated: the standard
  // error is sd / sqrt(ESS), not sd / sqrt(N).
  const v = regionView(a, 200000)
  assert.ok(Math.abs(v.meanX - L.mean[0]) < 4 * chainSe(v.xs), `mean x ${v.meanX}`)
  assert.ok(Math.abs(v.meanY - L.mean[1]) < 4 * chainSe(v.ys), `mean y ${v.meanY}`)
  const b = regionWalk(L, 2000, 0.5, 'gaussian', VM.sampling.seededRandom(3))
  assert.deepEqual(b.samples, a.samples.slice(0, 2000))
})

test('regionWalk: the page\'s quoted readouts (seed 1, N = 5000)', () => {
  const L = regions.get('L-shape')
  // sigma = 0.2: about 19% accepted, and a few dozen effective samples,
  // against the 0.19 * 5000 = 950 independent ones rejection sampling gets
  // from as many proposals.
  const mid = regionView(regionWalk(L, 5000, 0.2, 'gaussian', VM.sampling.seededRandom(1)), 5000)
  assert.ok(Math.abs(mid.acceptedSteps / 4999 - 0.188) < 0.005)
  const ess = VM.mcmc.effectiveSampleSize(mid.xs)
  assert.ok(ess > 20 && ess < 60, `ESS ${ess}`)
  // sigma = 0.01: 93% accepted, and an average nowhere near the centroid,
  // because the walk has not left the corner it started in.
  const tiny = regionView(regionWalk(L, 5000, 0.01, 'gaussian', VM.sampling.seededRandom(1)), 5000)
  assert.ok(tiny.acceptedSteps / 4999 > 0.9)
  assert.ok(tiny.meanX < 0.15, `mean x ${tiny.meanX}`)
  // Two discs, sigma = 0.01: the walk never finds the point where they touch.
  const two = regions.get('Two discs')
  const stuck = regionView(regionWalk(two, 5000, 0.01, 'gaussian', VM.sampling.seededRandom(1)), 5000)
  assert.ok(stuck.meanX < -0.8, `mean x ${stuck.meanX}`)
})

test('regionView / rejectedPoints: counts are consistent with the accepted flags', () => {
  const L = regions.get('L-shape')
  const chain = regionWalk(L, 500, 0.2, 'uniform', VM.sampling.seededRandom(1))
  const v = regionView(chain, 300)
  const rej = rejectedPoints(chain, 300)
  assert.equal(v.xs.length, 300)
  assert.ok(Math.abs(v.meanX - meanOf(v.xs)) < 1e-12)
  assert.ok(Math.abs(v.meanY - meanOf(v.ys)) < 1e-12)
  // 299 proposals (steps 1..299) are each accepted or rejected.
  assert.equal(v.acceptedSteps + rej.xs.length, 299)
  // A rejected proposal is outside the region, and the chain repeats its state.
  for (let i = 0; i < rej.xs.length; i++) assert.ok(!L.inside(rej.xs[i], rej.ys[i]))
  for (let t = 1; t < 300; t++) {
    if (!chain.accepted[t]) assert.deepEqual(chain.samples[t], chain.samples[t - 1])
  }
})

test('ballFraction: V_d / 2^d against the known volumes', () => {
  // V_2 = pi, V_3 = 4 pi / 3, V_20 = pi^10 / 10!.
  assert.ok(Math.abs(ballFraction(2) - Math.PI / 4) < 1e-12)
  assert.ok(Math.abs(ballFraction(3) - Math.PI / 6) < 1e-12)
  let factorial = 1
  for (let k = 2; k <= 10; k++) factorial *= k
  const p20 = Math.PI ** 10 / factorial / 2 ** 20
  assert.ok(Math.abs(ballFraction(20) / p20 - 1) < 1e-12)
  // The opening paragraph's number: about 40 million proposals per sample.
  assert.ok(Math.abs(1 / ballFraction(20) - 4.06e7) < 1e5)
})

test('ballWalk: uniform on the ball, so the first coordinate has mean 0 and variance 1/(d + 2)', () => {
  // For a uniform point of the unit d-ball, E|X|^2 = d / (d + 2) (the radius
  // has density d r^(d-1)), and by symmetry each coordinate gets 1/d of it.
  const d = 10
  const walk = ballWalk(d, 200000, ballStep(d), VM.sampling.seededRandom(2))
  assert.equal(walk.xs.length, 200000)
  for (const x of walk.xs) assert.ok(Math.abs(x) <= 1)
  const se = chainSe(walk.xs)
  assert.ok(Math.abs(meanOf(walk.xs)) < 4 * se, `mean ${meanOf(walk.xs)}`)
  // The variance's own standard error is roughly sqrt(2) var / sqrt(ESS);
  // allow 10% of 1/12.
  assert.ok(Math.abs(sdOf(walk.xs) ** 2 - 1 / (d + 2)) < 0.1 / (d + 2), `var ${sdOf(walk.xs) ** 2}`)
  // The step 2/d keeps the acceptance rate near a third in every dimension.
  for (const dim of [2, 10, 20]) {
    const rate = ballWalk(dim, 20000, ballStep(dim), VM.sampling.seededRandom(2)).acceptance
    assert.ok(rate > 0.28 && rate < 0.36, `d ${dim} rate ${rate}`)
  }
})

test('ballEfficiency: the walk costs about d/0.3 proposals per effective sample, and overtakes rejection between d = 6 and d = 8', () => {
  const dims = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20]
  const rows = ballEfficiency(VM.sampling.seededRandom(12), dims, 20000)
  for (const r of rows) {
    assert.equal(r.fraction, ballFraction(r.d))
    // ESS per proposal falls like 1/d: d * efficiency stays between 0.2 and 0.45.
    assert.ok(r.d * r.efficiency > 0.2 && r.d * r.efficiency < 0.45, `d ${r.d}: ${r.efficiency}`)
    if (r.d <= 6) assert.ok(r.fraction > r.efficiency, `d ${r.d}`)
    if (r.d >= 8) assert.ok(r.fraction < r.efficiency, `d ${r.d}`)
  }
  // The efficiency falls like 1/d: a fitted power of d near -1. An exact
  // power law gives its exponent back.
  assert.ok(Math.abs(dimensionOrder(rows) + 1) < 0.2, `order ${dimensionOrder(rows)}`)
  assert.ok(Math.abs(dimensionOrder([{d: 2, efficiency: 0.5}, {d: 4, efficiency: 0.125}, {d: 8, efficiency: 1 / 32}]) + 2) < 1e-12)
  // At d = 20 the walk gives several hundred thousand times more effective
  // samples per proposal than rejection sampling.
  const last = rows[rows.length - 1]
  assert.ok(last.efficiency / last.fraction > 3e5 && last.efficiency / last.fraction < 1.5e6)
})

test('normalWalk: the stationary distribution is N(0, 1)', () => {
  const chain = normalWalk(20000, 2.4, VM.sampling.seededRandom(1))
  assert.equal(chain.samples.length, 20000)
  assert.equal(chain.samples[0], 0)
  const v = normalView(chain, 20000)
  const ess = VM.mcmc.effectiveSampleSize(v.samples)
  const se = 1 / Math.sqrt(ess)
  assert.ok(Math.abs(v.mean) < 4 * se, `mean ${v.mean}, se ${se}`)
  assert.ok(Math.abs(v.sd - 1) < 0.1, `sd ${v.sd}`)
  // Empirical CDF at 0 and 1 against Phi (0.5, 0.8413), within 4 standard
  // errors sqrt(p(1 - p) / ESS).
  let below0 = 0, below1 = 0
  for (const x of v.samples) { if (x <= 0) below0++; if (x <= 1) below1++ }
  assert.ok(Math.abs(below0 / v.n - 0.5) < 4 * 0.5 / Math.sqrt(ess))
  assert.ok(Math.abs(below1 / v.n - 0.8413) < 4 * 0.37 / Math.sqrt(ess))
})

test('normalView / rejectedSteps: truncation and counts; same seed, same chain', () => {
  const a = normalWalk(1000, 2, VM.sampling.seededRandom(3))
  const b = normalWalk(1000, 2, VM.sampling.seededRandom(3))
  assert.deepEqual(a.samples, b.samples)
  // The view is never longer than the chain.
  assert.equal(normalView(a, 5000).n, 1000)
  const v = normalView(a, 200)
  assert.equal(v.samples.length, 200)
  const rej = rejectedSteps(a, 200)
  assert.equal(v.acceptedSteps + rej.steps.length, 199)
  for (let i = 0; i < rej.steps.length; i++) {
    const t = rej.steps[i]
    assert.equal(a.samples[t], a.samples[t - 1])
    assert.equal(rej.values[i], a.proposals[t][0])
  }
})

test('normalAcceptance: (2/pi) arctan(2/sigma) matches the chain, and its limits', () => {
  // sigma -> 0 accepts everything; sigma = 2 is exactly 1/2 (arctan 1 = pi/4);
  // for large sigma the rate is about 4 / (pi sigma).
  assert.ok(normalAcceptance(1e-9) > 0.999999)
  assert.ok(Math.abs(normalAcceptance(2) - 0.5) < 1e-12)
  assert.ok(Math.abs(normalAcceptance(100) / (4 / (Math.PI * 100)) - 1) < 1e-3)
  // The values the page asks the reader to compute.
  assert.ok(Math.abs(normalAcceptance(0.1) - 0.968) < 5e-4)
  assert.ok(Math.abs(normalAcceptance(2.4) - 0.442) < 5e-4)
  assert.ok(Math.abs(normalAcceptance(10) - 0.126) < 5e-4)
  // A stationary chain of 50,000 steps: the acceptance indicators are
  // correlated, so allow 0.015 where an i.i.d. standard error would be 0.002.
  for (const sigma of [0.5, 2.4, 10]) {
    const walk = normalTargetWalk(1, 50000, sigma, VM.sampling.seededRandom(4))
    assert.ok(Math.abs(walk.acceptance - normalAcceptance(sigma)) < 0.015, `sigma ${sigma}: ${walk.acceptance}`)
  }
  // The app's chain (seed 1, N = 5000) agrees to the two digits the exercise compares.
  const app = normalView(normalWalk(5000, 2.4, VM.sampling.seededRandom(1)), 5000)
  assert.ok(Math.abs(app.acceptedSteps / 4999 - normalAcceptance(2.4)) < 0.02)
})

test('normalTargetWalk: stationary N(0, I_d); lag-1 autocorrelation is 1 - (mean squared jump) / 2', () => {
  const walk = normalTargetWalk(5, 100000, 2.4 / Math.sqrt(5), VM.sampling.seededRandom(6))
  const se = chainSe(walk.xs)
  assert.ok(Math.abs(meanOf(walk.xs)) < 4 * se)
  assert.ok(Math.abs(sdOf(walk.xs) - 1) < 0.05)
  // E[(X_{t+1} - X_t)^2] = 2 Var(X) (1 - rho_1) for a stationary sequence,
  // and Var(X) = 1 here.
  const rho1 = VM.mcmc.autocorrelation(walk.xs, 1)[1]
  assert.ok(Math.abs(rho1 - (1 - walk.jump / 2)) < 0.02, `rho1 ${rho1}, jump ${walk.jump}`)
})

test('limitAcceptance: 2 Phi(-l/2), approached by the chain as d grows', () => {
  // 2 Phi(-1.19) = 0.234, the Roberts-Gelman-Gilks acceptance rate.
  assert.ok(Math.abs(limitAcceptance(2.38) - 0.234) < 5e-4)
  assert.ok(Math.abs(limitAcceptance(0) - 1) < 1e-12)
  const d = 50
  const walk = normalTargetWalk(d, 20000, 2.38 / Math.sqrt(d), VM.sampling.seededRandom(8))
  assert.ok(Math.abs(walk.acceptance - 0.234) < 0.02, `acceptance ${walk.acceptance}`)
  // In the same limit the mean squared jump is l^2 / d times the acceptance
  // rate: 2.38^2 * 0.234 = 1.33 after multiplying by d.
  assert.ok(Math.abs(d * walk.jump - 1.33) < 0.1, `d * jump ${d * walk.jump}`)
})

test('tuningCurve: acceptance falls as the step grows, and the jump peaks near l = 2.4', () => {
  for (const d of [1, 5, 20]) {
    const rows = tuningCurve(VM.sampling.seededRandom(22), d, tuningScales, 10000)
    assert.equal(rows.length, tuningScales.length)
    // Up to simulation noise, which matters only where the rate is nearly 0.
    for (let i = 1; i < rows.length; i++) assert.ok(rows[i].acceptance < rows[i - 1].acceptance + 0.005)
    // Tiny steps: nearly everything is accepted and the squared jump is about
    // sigma^2 = l^2 / d, so d * jump is about l^2 = 0.04.
    assert.ok(rows[0].acceptance > 0.9)
    assert.ok(Math.abs(rows[0].jump - 0.04) < 0.01, `d ${d}: ${rows[0].jump}`)
    const best = bestTuning(rows)
    assert.ok(best.l >= 1.9 && best.l <= 3, `d ${d}: best l ${best.l}`)
    assert.ok(best.jump > rows[0].jump && best.jump > rows[rows.length - 1].jump)
  }
  // In one dimension the best acceptance rate is near 0.44; in twenty it is
  // close to the limiting 0.234.
  const one = bestTuning(tuningCurve(VM.sampling.seededRandom(22), 1, tuningScales, 10000))
  assert.ok(Math.abs(one.acceptance - normalAcceptance(one.l)) < 0.02)
  const twenty = bestTuning(tuningCurve(VM.sampling.seededRandom(22), 20, tuningScales, 10000))
  assert.ok(Math.abs(twenty.acceptance - 0.234) < 0.03, `acceptance ${twenty.acceptance}`)
})

test('limitCurve: l^2 * 2 Phi(-l/2) is largest at l = 2.38, where the acceptance rate is 0.234', () => {
  const rows = limitCurve(0.1, 10, 990)
  const best = bestTuning(rows)
  assert.ok(Math.abs(best.l - 2.38) < 0.011, `l ${best.l}`)
  assert.ok(Math.abs(best.acceptance - 0.234) < 1e-3)
  assert.ok(Math.abs(best.jump - 1.326) < 1e-3)
})

test('exponentialBoxWalk: the mean of X matches quadrature, and quadrature matches the closed form', () => {
  // For lambda = 1 on [0, 5] x [0, 3]: E[X] = (5 - (1 - e^-15) / 3) / Ein(15),
  // with Ein(15) = gamma + ln 15 + E1(15) and E1(15) < 2e-8.
  const closed = (5 - (1 - Math.exp(-15)) / 3) / (0.5772156649015329 + Math.log(15))
  const mean = exponentialBoxMean(1, 5, 3)
  assert.ok(Math.abs(mean - closed) < 1e-6, `${mean} vs ${closed}`)
  assert.ok(Math.abs(mean - 1.42) < 5e-3)
  const walk = exponentialBoxWalk(400000, 1, 1, 5, 3, VM.sampling.seededRandom(2))
  for (let t = 0; t < walk.xs.length; t += 97) {
    assert.ok(walk.xs[t] >= 0 && walk.xs[t] <= 5 && walk.ys[t] >= 0 && walk.ys[t] <= 3)
  }
  assert.ok(Math.abs(meanOf(walk.xs) - mean) < 4 * chainSe(walk.xs), `mean ${meanOf(walk.xs)}`)
})

test('metropolisMatrix: the three-state exercise', () => {
  // Target (1, 2, 3)/6, proposing each of the other two states with
  // probability 1/2.
  const p = [1, 2, 3]
  const Q = [[0, 0.5, 0.5], [0.5, 0, 0.5], [0.5, 0.5, 0]]
  const P = metropolisMatrix(p, Q)
  const expected = [[0, 1 / 2, 1 / 2], [1 / 4, 1 / 4, 1 / 2], [1 / 6, 1 / 3, 1 / 2]]
  for (let x = 0; x < 3; x++) {
    let rowSum = 0
    for (let y = 0; y < 3; y++) {
      assert.ok(Math.abs(P[x][y] - expected[x][y]) < 1e-12)
      rowSum += P[x][y]
      // Detailed balance: p(x) P(x, y) = p(y) P(y, x).
      assert.ok(Math.abs(p[x] * P[x][y] - p[y] * P[y][x]) < 1e-12)
    }
    assert.ok(Math.abs(rowSum - 1) < 1e-12)
  }
  // Stationarity, pushed through the library's finite-chain stepper.
  const next = VM.mcmc.evolveDistribution(P, [1 / 6, 2 / 6, 3 / 6], 1)[1]
  for (let x = 0; x < 3; x++) assert.ok(Math.abs(next[x] - p[x] / 6) < 1e-12)
  // Deleting the repeats leaves (1/4, 3/8, 3/8): p(x) (1 - P(x, x)) is
  // (1/6, 1/4, 1/4), renormalized.
  const dropped = withoutRepeats(p, P)
  const wrong = [1 / 4, 3 / 8, 3 / 8]
  for (let x = 0; x < 3; x++) assert.ok(Math.abs(dropped[x] - wrong[x]) < 1e-12)
  // And that is the stationary distribution of the chain of moves
  // J(x, y) = P(x, y) / (1 - P(x, x)).
  const J = []
  for (let x = 0; x < 3; x++) {
    const row = []
    for (let y = 0; y < 3; y++) {
      if (y === x) row.push(0)
      else row.push(P[x][y] / (1 - P[x][x]))
    }
    J.push(row)
  }
  const moved = VM.mcmc.evolveDistribution(J, dropped, 1)[1]
  for (let x = 0; x < 3; x++) assert.ok(Math.abs(moved[x] - dropped[x]) < 1e-12)
})

test('metropolisMatrix: the walk on three points in a row, and a non-symmetric proposal', () => {
  // Uniform target, proposing a step left or right with probability 1/2 and
  // staying put when the step leaves {0, 1, 2}: a symmetric matrix.
  const P = metropolisMatrix([1, 1, 1], [[0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]])
  assert.deepEqual(P, [[0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]])
  // Proposing again until the step lands inside is the walk
  // [[0, 1, 0], [1/2, 0, 1/2], [0, 1, 0]], whose stationary distribution is
  // (1/4, 1/2, 1/4), not uniform.
  const again = [[0, 1, 0], [0.5, 0, 0.5], [0, 1, 0]]
  const next = VM.mcmc.evolveDistribution(again, [0.25, 0.5, 0.25], 1)[1]
  assert.deepEqual(next, [0.25, 0.5, 0.25])
  // With the Hastings ratio, that same proposal is corrected back to uniform.
  const fixed = metropolisMatrix([1, 1, 1], again)
  const uniform = VM.mcmc.evolveDistribution(fixed, [1 / 3, 1 / 3, 1 / 3], 1)[1]
  for (const u of uniform) assert.ok(Math.abs(u - 1 / 3) < 1e-12)
})

test('multiplicativeWalk: with the Hastings ratio the mean is 2; without it, 1', () => {
  // The target x e^{-x} is a Gamma(2, 1), mean 2, sd sqrt(2). Dropping the
  // factor y / x samples e^{-x} instead, an Exp(1), mean 1, sd 1.
  const right = multiplicativeWalk(20000, 1, true, VM.sampling.seededRandom(5))
  const wrong = multiplicativeWalk(20000, 1, false, VM.sampling.seededRandom(5))
  assert.equal(right.samples.length, 20000)
  assert.ok(Math.abs(right.mean - 2) < 4 * chainSe(right.samples), `corrected mean ${right.mean}`)
  assert.ok(Math.abs(wrong.mean - 1) < 4 * chainSe(wrong.samples), `uncorrected mean ${wrong.mean}`)
  assert.ok(Math.abs(sdOf(right.samples) - Math.SQRT2) < 0.15)
  assert.ok(Math.abs(sdOf(wrong.samples) - 1) < 0.1)
  for (const x of right.samples) assert.ok(x > 0)
})

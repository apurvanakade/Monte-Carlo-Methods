/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the integrators and the Hamiltonian Monte Carlo simulations against
// theory, with fixed seeds and the installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import {
  potentials, eulerPath, leapfrogPath, oscillatorMatrix, modifiedEnergy, leapfrogAngle, energyErrors,
  integratorChain, correlatedNormal, normalContours, leapfrogTrajectory, hmcChain, chainView,
  rejectedProposals, lagOne, lengthCorrelations, distanceFromStart, lengthEfficiency,
  normalHmc, normalWalk, meanEnergyError, normalAcceptance, tuningCurve, tuningLengths, limitCurve,
  bestTuning, scalingSteps, scalingStudy
} from './method.js'

const VM = loadVM()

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
  return sdOf(values) / Math.sqrt(VM.mcmc.effectiveSampleSize(values))
}

test('eulerPath: for U = x^2/2 every step multiplies the energy by 1 + eps^2', () => {
  // The step is the matrix [[1, eps], [-eps, 1]], which is sqrt(1 + eps^2)
  // times a rotation, so x^2 + v^2 grows by exactly 1 + eps^2.
  const eps = 0.3
  const path = eulerPath(potentials.harmonic, 1, 0, eps, 30)
  for (let n = 0; n <= 30; n++) {
    assert.ok(Math.abs(path.energies[n] / (0.5 * (1 + eps * eps) ** n) - 1) < 1e-12)
  }
})

test('leapfrogPath: for U = x^2/2 a step is a matrix of determinant 1 that conserves the modified energy', () => {
  for (const eps of [0.1, 0.5, 1, 1.9]) {
    const M = oscillatorMatrix(eps)
    // (1 - eps^2/2)^2 + eps^2 (1 - eps^2/4) = 1.
    assert.ok(Math.abs(M[0][0] * M[1][1] - M[0][1] * M[1][0] - 1) < 1e-14)
    const path = leapfrogPath(potentials.harmonic, 0.7, -0.4, eps, 200)
    // The path is the powers of the matrix applied to the start.
    assert.ok(Math.abs(path.xs[1] - (M[0][0] * 0.7 + M[0][1] * -0.4)) < 1e-14)
    assert.ok(Math.abs(path.vs[1] - (M[1][0] * 0.7 + M[1][1] * -0.4)) < 1e-14)
    // ((1 - eps^2/4) x^2 + v^2) / 2 is conserved exactly, so the true energy,
    // which differs from it by eps^2 x^2 / 8, stays within
    // (eps^2 / 8) max x^2 <= (eps^2 / 8) * 2 Htilde / (1 - eps^2/4) of H_0.
    const start = modifiedEnergy(0.7, -0.4, eps)
    const bound = (eps * eps / 8) * 2 * start / (1 - eps * eps / 4)
    for (let n = 0; n <= 200; n++) {
      assert.ok(Math.abs(modifiedEnergy(path.xs[n], path.vs[n], eps) - start) < 1e-11)
      assert.ok(Math.abs(path.energies[n] - path.energies[0]) <= bound + 1e-12)
    }
  }
})

test('leapfrogPath: stable below eps = 2 and unstable above it', () => {
  // The trace of the step matrix is 2 - eps^2: its eigenvalues lie on the
  // unit circle when |trace| < 2, and one of them is outside it otherwise.
  const largest = eps => {
    let max = 0
    for (const x of leapfrogPath(potentials.harmonic, 1, 0, eps, 100).xs) max = Math.max(max, Math.abs(x))
    return max
  }
  assert.ok(largest(1.95) < 5)
  assert.ok(largest(2.05) > 1e6)
})

test('leapfrogAngle: L steps turn (sqrt(1 - eps^2/4) x, v) by L times the angle', () => {
  const eps = 0.4, L = 7
  const c = Math.sqrt(1 - eps * eps / 4)
  const path = leapfrogPath(potentials.harmonic, 1, 0, eps, L)
  const angle = L * leapfrogAngle(eps)
  assert.ok(Math.abs(c * path.xs[L] - c * Math.cos(angle)) < 1e-12)
  assert.ok(Math.abs(path.vs[L] + c * Math.sin(angle)) < 1e-12)
})

test('energyErrors: Euler has order 1 and leapfrog order 2 on a potential that is not quadratic', () => {
  const counts = []
  for (let k = 0; k <= 12; k++) counts.push(Math.round(64 * 2 ** (k / 2)))
  const errors = energyErrors(potentials.quartic, 1, 0, 5, counts)
  // Halving the step halves Euler's error and quarters leapfrog's.
  const euler = VM.numerical.orderFromErrorsVsN(errors.euler, 0, 'error', {from: 500}).order
  const leapfrog = VM.numerical.orderFromErrorsVsN(errors.leapfrog, 0, 'error', {from: 500}).order
  assert.ok(Math.abs(euler - 1) < 0.05, `Euler order ${euler}`)
  assert.ok(Math.abs(leapfrog - 2) < 0.01, `leapfrog order ${leapfrog}`)
})

test('leapfrogTrajectory: reversible, and one step is the Langevin proposal', () => {
  const target = correlatedNormal(0.9)
  const x = [0.3, -1.1], v = [0.8, 0.5]
  const out = leapfrogTrajectory(target, x, v, 0.2, 25)
  assert.equal(out.points.length, 26)
  assert.deepEqual(out.points[0], x)
  // Flip the momentum at the end and integrate again: back at the start,
  // with the starting momentum flipped.
  const end = out.points[25]
  const back = leapfrogTrajectory(target, end, [-out.momentum[0], -out.momentum[1]], 0.2, 25)
  for (let k = 0; k < 2; k++) {
    assert.ok(Math.abs(back.points[25][k] - x[k]) < 1e-10)
    assert.ok(Math.abs(back.momentum[k] + v[k]) < 1e-10)
  }
  // L = 1: x' = x - (eps^2 / 2) grad U(x) + eps v, the Langevin proposal
  // with h = eps^2.
  const eps = 0.3
  const g = [0, 0]
  target.grad(x, g)
  const one = leapfrogTrajectory(target, x, v, eps, 1).points[1]
  for (let k = 0; k < 2; k++) {
    assert.ok(Math.abs(one[k] - (x[k] - 0.5 * eps * eps * g[k] + eps * v[k])) < 1e-14)
  }
})

test('correlatedNormal and normalContours: the gradient matches U, and the contours are level sets', () => {
  const target = correlatedNormal(0.9)
  const p = [0.4, -0.7], g = [0, 0]
  target.grad(p, g)
  const h = 1e-6
  assert.ok(Math.abs(g[0] - (target.U([p[0] + h, p[1]]) - target.U([p[0] - h, p[1]])) / (2 * h)) < 1e-6)
  assert.ok(Math.abs(g[1] - (target.U([p[0], p[1] + h]) - target.U([p[0], p[1] - h])) / (2 * h)) < 1e-6)
  // Mahalanobis radius r is the level U = r^2 / 2.
  const contours = normalContours(0.9)
  assert.ok(Math.abs(target.U([contours.x[5], contours.y[5]]) - 0.5) < 1e-12)
  assert.ok(Math.abs(target.U([contours.x[130], contours.y[130]]) - 2) < 1e-12)
  assert.ok(Math.abs(target.sdLong ** 2 - 1.9) < 1e-12 && Math.abs(target.sdShort ** 2 - 0.1) < 1e-12)
})

test('hmcChain: fixed by its seed, and samples the correlated normal', () => {
  const target = correlatedNormal(0.9)
  const chain = hmcChain({target, start: [-1.5, -1.5], n: 20000, eps: 0.3, L: 7, rng: VM.sampling.seededRandom(1)})
  const again = hmcChain({target, start: [-1.5, -1.5], n: 500, eps: 0.3, L: 7, rng: VM.sampling.seededRandom(1)})
  assert.deepEqual(again.samples, chain.samples.slice(0, 500))
  assert.equal(chain.gradients, 19999 * 7)
  // The same seed gives the same first momentum whatever eps and L are.
  const other = hmcChain({target, start: [-1.5, -1.5], n: 3, eps: 0.1, L: 20, rng: VM.sampling.seededRandom(1)})
  assert.deepEqual(other.momenta[1], chain.momenta[1])
  // Means 0, variances 1 and E[XY] = rho = 0.9; the samples are correlated,
  // so each standard error is sd / sqrt(ESS).
  const view = chainView(chain, 20000)
  const products = []
  for (let t = 0; t < view.n; t++) products.push(view.xs[t] * view.ys[t])
  assert.ok(Math.abs(meanOf(view.xs)) < 4 * chainSe(view.xs), `mean x ${meanOf(view.xs)}`)
  assert.ok(Math.abs(meanOf(view.squares) - 1) < 4 * chainSe(view.squares), `E x^2 ${meanOf(view.squares)}`)
  assert.ok(Math.abs(meanOf(products) - 0.9) < 4 * chainSe(products), `E xy ${meanOf(products)}`)
  // chainView and rejectedProposals count the same iterations.
  assert.equal(view.acceptedSteps, chain.acceptedCount)
  assert.equal(rejectedProposals(chain, 20000).xs.length, 19999 - chain.acceptedCount)
  assert.equal(view.gradients, chain.gradients)
})

test('hmcChain: a step above the stability limit 2 sdShort is almost never accepted', () => {
  // The short direction has standard deviation sqrt(0.1) = 0.316, so the
  // leapfrog step is unstable in it for eps > 0.632.
  const target = correlatedNormal(0.9)
  const below = hmcChain({target, start: [0, 0], n: 2000, eps: 0.5, L: 5, rng: VM.sampling.seededRandom(1)})
  const above = hmcChain({target, start: [0, 0], n: 2000, eps: 0.7, L: 5, rng: VM.sampling.seededRandom(1)})
  assert.ok(below.acceptedCount / 1999 > 0.8)
  assert.ok(above.acceptedCount / 1999 < 0.05)
})

test('hmcChain with jitter: the number of steps is uniform on 1..2L-1, and the target is unchanged', () => {
  const target = correlatedNormal(0.9)
  const chain = hmcChain({target, start: [0, 0], n: 20000, eps: 0.3, L: 8, rng: VM.sampling.seededRandom(2), jitter: true})
  let lo = Infinity, hi = 0
  for (let t = 1; t < 20000; t++) {
    lo = Math.min(lo, chain.steps[t])
    hi = Math.max(hi, chain.steps[t])
  }
  assert.equal(lo, 1)
  assert.equal(hi, 15)
  // Uniform on 1..15 has mean 8 and standard deviation sqrt((15^2 - 1) / 12).
  assert.ok(Math.abs(chain.gradients / 19999 - 8) < 4 * Math.sqrt(224 / 12 / 19999))
  const view = chainView(chain, 20000)
  assert.ok(Math.abs(meanOf(view.squares) - 1) < 4 * chainSe(view.squares))
})

test('lengthCorrelations: the lag-one correlations follow cos(eps L) and cos^2(eps L)', () => {
  // With the exact dynamics x' = x cos T + v sin T for T = eps L, so
  // Corr(x, x') = cos T and Corr(x^2, x'^2) = cos^2 T. At eps = 0.2 the
  // leapfrog angle differs from eps by 0.2% and nearly every proposal is
  // accepted. A sample correlation over n = 4000 pairs has a standard
  // error of at most about 1 / sqrt(n) = 0.016.
  const lengths = [1, 4, 8, 12, 16, 24, 31]
  const rows = lengthCorrelations(VM.sampling.seededRandom(3), 0.2, lengths, 4000)
  for (const row of rows) {
    assert.ok(row.acceptance > 0.99)
    assert.ok(Math.abs(row.x - Math.cos(row.time)) < 0.08, `L ${row.L}: ${row.x}`)
    assert.ok(Math.abs(row.square - Math.cos(row.time) ** 2) < 0.08, `L ${row.L}: ${row.square}`)
  }
  assert.ok(Math.abs(lagOne([1, -1, 1, -1, 1, -1]) + 5 / 6) < 1e-12)
})

test('distanceFromStart: every trajectory starts at distance 0 and turns back', () => {
  const rows = distanceFromStart(VM.sampling.seededRandom(2), correlatedNormal(0.9), [-1.5, -1.5], 0.3, 40, 5)
  assert.equal(rows.length, 5 * 41)
  for (let run = 0; run < 5; run++) {
    assert.equal(rows[run * 41].distance, 0)
    // The largest distance is reached strictly inside the trajectory, or at
    // its very end after an earlier turn; it never exceeds the width of
    // the energy level, which the starting energy bounds.
    let best = 0
    for (let step = 0; step <= 40; step++) best = Math.max(best, rows[run * 41 + step].distance)
    assert.ok(best > 1 && best < 12)
  }
})

test('lengthEfficiency: a trajectory of half the long period is useless for (x + y)^2', () => {
  // The long diagonal has standard deviation sqrt(1.9), so its period is
  // 2 pi sqrt(1.9) = 8.66 and half of it is 14.4 steps of 0.3: at L = 14 the
  // coordinate is mirrored and its square hardly changes, while at L = 7 (a
  // quarter period) it is nearly independent.
  const target = correlatedNormal(0.9)
  const rows = lengthEfficiency(VM.sampling.seededRandom(4), target, 0.3, [7, 14], 3000, false)
  assert.ok(rows[0].long > 0.05, `L = 7: ${rows[0].long}`)
  assert.ok(rows[1].long < 0.005, `L = 14: ${rows[1].long}`)
  assert.ok(rows[0].worst <= rows[0].long && rows[0].worst <= rows[0].short)
})

test('normalHmc: the energy error has mean d eps^4 sin^2(L theta) / 32 / (1 - eps^2/4) and twice that variance', () => {
  // For one coordinate the energy error is (eps^2 / 8)(x_L^2 - x_0^2), whose
  // mean is meanEnergyError exactly; its variance is 2 * mean to leading
  // order in eps. The d coordinates are independent, so both add up.
  for (const [d, eps, L] of [[100, 0.3, 5], [100, 0.6, 1], [1000, 0.3, 5]]) {
    const run = normalHmc(d, 40000, eps, L, VM.sampling.seededRandom(7))
    const mu = d * meanEnergyError(eps, L)
    const se = Math.sqrt(2 * mu / 40000)
    assert.ok(Math.abs(run.meanError - mu) < 5 * se + 0.05 * mu, `mean ${run.meanError} against ${mu}`)
    assert.ok(Math.abs(run.varError / (2 * mu) - 1) < 0.08, `variance ${run.varError} against ${2 * mu}`)
    // A normal energy error with mean mu and variance 2 mu is accepted with
    // probability 2 Phi(-sqrt(mu / 2)).
    assert.ok(Math.abs(run.acceptance - normalAcceptance(mu)) < 0.02, `acceptance ${run.acceptance}`)
  }
})

test('limitCurve: the best acceptance rate is 0.651 for trajectories and 0.574 for one step', () => {
  // Trajectories of time T = pi/2: the efficiency l * 2 Phi(-l^2 / 8) is
  // largest where the acceptance rate is 0.651 (Beskos et al. 2013).
  const best = bestTuning(limitCurve(Math.PI / 2, 0.05, 4, 4000))
  assert.ok(Math.abs(best.acceptance - 0.651) < 0.002, `HMC ${best.acceptance}`)
  assert.ok(Math.abs(best.l - 1.9) < 0.01)
  // One leapfrog step of size c d^(-1/6): the energy error has mean
  // c^6 / 32, the acceptance rate is 2 Phi(-c^3 / 8), and the jump per step
  // c^2 * 2 Phi(-c^3 / 8) is largest where the acceptance rate is 0.574
  // (Roberts and Rosenthal 1998).
  let bestC = 0, bestJump = 0
  for (let c = 0.5; c < 3; c += 0.0005) {
    const jump = c * c * normalAcceptance(c ** 6 / 32)
    if (jump > bestJump) {
      bestJump = jump
      bestC = c
    }
  }
  assert.ok(Math.abs(normalAcceptance(bestC ** 6 / 32) - 0.574) < 0.002)
  assert.ok(Math.abs(bestC - 1.65) < 0.01)
})

test('tuningCurve: the simulated curve in d = 100 follows the limit curve', () => {
  const T = Math.PI / 2
  const lengths = tuningLengths(100, T, 0.6, 3.2)
  assert.deepEqual(lengths, [2, 3, 4, 5, 6, 7, 8])
  const rows = tuningCurve(VM.sampling.seededRandom(11), 100, T, lengths, 4000)
  for (const row of rows) {
    const acceptance = 2 * VM.distributions.normalCdf(-row.l * row.l / 8)
    assert.ok(Math.abs(row.acceptance - acceptance) < 0.05, `l ${row.l}: ${row.acceptance} against ${acceptance}`)
    assert.ok(Math.abs(row.jump / (row.l * acceptance * 4 / Math.PI) - 1) < 0.12, `l ${row.l}: jump ${row.jump}`)
  }
})

test('scalingStudy: the jump per evaluation falls like d^-1, d^-1/3 and d^-1/4', () => {
  const dims = [8, 16, 32, 64, 128, 256, 512, 1024]
  const study = scalingStudy(VM.sampling.seededRandom(13), dims, 200000)
  const order = rows => VM.numerical.orderFromErrorsVsN(rows, 0, 'error', {from: 16}).order
  assert.ok(Math.abs(order(study.walk) - 1) < 0.08, `walk ${order(study.walk)}`)
  assert.ok(Math.abs(order(study.langevin) - 1 / 3) < 0.08, `Langevin ${order(study.langevin)}`)
  assert.ok(Math.abs(order(study.hmc) - 1 / 4) < 0.08, `HMC ${order(study.hmc)}`)
  // The step sizes are the theoretical best ones, so the acceptance rates
  // sit near 0.234, 0.574 and 0.651 in the largest dimension.
  const last = dims.length - 1
  assert.ok(Math.abs(study.walk[last].acceptance - 0.234) < 0.06)
  assert.ok(Math.abs(study.langevin[last].acceptance - 0.574) < 0.06)
  assert.ok(Math.abs(study.hmc[last].acceptance - 0.651) < 0.06)
  assert.equal(scalingSteps(16).L, 2)
  // The random walk itself: acceptance 2 Phi(-2.38 / 2) = 0.234 in the limit.
  const walk = normalWalk(400, 4000, 2.38 / 20, VM.sampling.seededRandom(5))
  assert.ok(Math.abs(walk.acceptance - 0.234) < 0.04)
})

test('integratorChain: with leapfrog the samples have variance 1, with Euler they do not', () => {
  const leapfrog = integratorChain(leapfrogPath, 20000, 0.2, 5, VM.sampling.seededRandom(5))
  const squares = []
  for (const x of leapfrog.samples) squares.push(x * x)
  assert.ok(Math.abs(leapfrog.variance - 1) < 4 * chainSe(squares), `leapfrog variance ${leapfrog.variance}`)
  // Euler's step is neither reversible nor volume preserving, so the accept
  // test no longer gives detailed balance: the chain settles on a wider
  // distribution (variance about 1.4 here).
  const euler = integratorChain(eulerPath, 20000, 0.2, 5, VM.sampling.seededRandom(5))
  assert.ok(euler.variance > 1.25, `Euler variance ${euler.variance}`)
})

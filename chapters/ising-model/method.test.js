/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the Ising methods against exact sums on small lattices, the closed
// forms the chapter quotes, and known limits, with fixed seeds and the
// installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import {
  isingTc, isingSpontaneous, isingNeighbours, isingLattice, isingMagnetization, isingEnergy, isingRows,
  isingGibbsSweep, isingMetropolisSweep, isingSweep, isingWolffStep, isingExactLevels, isingExactAverages,
  isingRun, isingAbsSeries, isingWolffSeries, isingWolffRun, isingTau, isingAverage, isingAutocorrelationStudy,
  isingTransitionStudy, isingSlowingStudy, isingWolffSlowingStudy, isingPowerFit
} from './method.js'

const VM = loadVM()

// E|M| and E[M^2] of the L x L torus at temperature T by a direct sum over all
// 2^n configurations, written independently of method.js: each configuration
// is rebuilt from its bits and its bonds are summed from scratch.
function bruteForceAverages(L, T) {
  const n = L * L
  let Z = 0, absM = 0, m2 = 0
  for (let code = 0; code < 2 ** n; code++) {
    const spin = (i, j) => (((code >> (((i + L) % L) * L + (j + L) % L)) & 1) === 1 ? 1 : -1)
    let bonds = 0, sum = 0
    for (let i = 0; i < L; i++) {
      for (let j = 0; j < L; j++) {
        bonds += spin(i, j) * (spin(i + 1, j) + spin(i, j + 1))
        sum += spin(i, j)
      }
    }
    const w = Math.exp(bonds / T)
    Z += w
    absM += w * Math.abs(sum / n)
    m2 += w * (sum / n) ** 2
  }
  return {absM: absM / Z, m2: m2 / Z}
}

test('helpers: neighbours wrap around, energy and magnetization of known configurations', () => {
  // On the 4 x 4 torus, site (0, 0) = 0 has neighbours (1, 0) = 4, (3, 0) = 12,
  // (0, 1) = 1 and (0, 3) = 3.
  const nbr = isingNeighbours(4)
  assert.deepEqual(Array.from(nbr.subarray(0, 4)), [4, 12, 1, 3])
  assert.equal(isingNeighbours(4), nbr)

  // All spins up: every one of the 2n bonds is satisfied, so H = -2n.
  const up = isingLattice(6, 'up', null)
  assert.equal(isingMagnetization(up), 1)
  assert.equal(isingEnergy(up, 6), -72)
  // A checkerboard (L even) breaks every bond, H = +2n, with M = 0.
  const board = new Int8Array(36)
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 6; j++) board[i * 6 + j] = (i + j) % 2 === 0 ? 1 : -1
  }
  assert.equal(isingEnergy(board, 6), 72)
  assert.equal(isingMagnetization(board), 0)
  // Flipping one spin of the aligned lattice breaks its four bonds: +8.
  up[7] = -1
  assert.equal(isingEnergy(up, 6), -72 + 8)

  const random = isingLattice(6, 'random', VM.sampling.seededRandom(3))
  for (const s of random) assert.ok(s === 1 || s === -1)
  const rows = isingRows(random, 6)
  assert.equal(rows.length, 6)
  assert.equal(rows[2][5], random[2 * 6 + 5])
  assert.equal(isingSweep('gibbs'), isingGibbsSweep)
  assert.equal(isingSweep('metropolis'), isingMetropolisSweep)
})

test('the critical temperature and Yang\'s magnetization', () => {
  // Tc solves sinh(2 / Tc) = 1, and the Wolff probability there is 2 - sqrt 2.
  assert.ok(Math.abs(Math.sinh(2 / isingTc) - 1) < 1e-12)
  assert.ok(Math.abs(isingTc - 2.2692) < 1e-4)
  assert.ok(Math.abs(1 - Math.exp(-2 / isingTc) - (2 - Math.SQRT2)) < 1e-12)
  assert.equal(isingSpontaneous(isingTc), 0)
  assert.equal(isingSpontaneous(3), 0)
  // The values the chapter quotes.
  assert.ok(Math.abs(isingSpontaneous(1) - 0.99928) < 1e-5)
  assert.ok(Math.abs(isingSpontaneous(2) - 0.9113) < 1e-4)
  // At low T, m = 1 - 2 exp(-8 / T) + (higher powers): the next term is of
  // order exp(-12 / T).
  assert.ok(Math.abs(isingSpontaneous(1) - (1 - 2 * Math.exp(-8))) < 10 * Math.exp(-12))
})

test('exact levels: every configuration counted, and the sums match a direct enumeration', () => {
  for (const L of [3, 4]) {
    const exact = isingExactLevels(L)
    let total = 0
    for (const level of exact.levels) total += level.count
    assert.equal(total, 2 ** (L * L))
  }
  // The Gray-code walk against the from-scratch sum on the 3 x 3 torus.
  const exact3 = isingExactLevels(3)
  for (const T of [1.5, 2.5, 4]) {
    const got = isingExactAverages(exact3, T)
    const want = bruteForceAverages(3, T)
    assert.ok(Math.abs(got.absM - want.absM) < 1e-12)
    assert.ok(Math.abs(got.m2 - want.m2) < 1e-12)
  }
  // Flipping every spin keeps the energy, so the distribution of M is
  // symmetric and E[M] = 0 at every temperature.
  const exact4 = isingExactLevels(4)
  for (const T of [1, isingTc, 5]) {
    const {distribution} = isingExactAverages(exact4, T)
    assert.equal(distribution.length, 17)
    let mass = 0, mean = 0
    for (let k = 0; k < 17; k++) {
      assert.ok(Math.abs(distribution[k].p - distribution[16 - k].p) < 1e-12)
      mass += distribution[k].p
      mean += distribution[k].m * distribution[k].p
    }
    assert.ok(Math.abs(mass - 1) < 1e-12)
    assert.ok(Math.abs(mean) < 1e-12)
  }
  // T = infinity: 16 independent fair spins, so E[M^2] = 1/16 and the
  // energy is 0; T -> 0: all the mass on the two aligned configurations.
  const hot = isingExactAverages(exact4, Infinity)
  assert.ok(Math.abs(hot.m2 - 1 / 16) < 1e-12)
  assert.ok(Math.abs(hot.energy) < 1e-12)
  const cold = isingExactAverages(exact4, 0.2)
  assert.ok(Math.abs(cold.absM - 1) < 1e-9)
  assert.ok(Math.abs(cold.energy + 2) < 1e-9)
  // The values the chapter quotes for the 4 x 4 lattice at T = 1.5.
  const quoted = isingExactAverages(exact4, 1.5)
  assert.ok(Math.abs(quoted.distribution[0].p + quoted.distribution[16].p - 0.913) < 1e-3)
})

test('the ring of n spins: the transfer-matrix formulas quoted in the remark', () => {
  // Brute force over the 2^n configurations of a ring, H = -sum s_i s_{i+1}.
  const n = 12, beta = 0.5
  let Z = 0, m2 = 0
  const corr = new Array(n).fill(0)
  for (let code = 0; code < 2 ** n; code++) {
    const s = []
    for (let i = 0; i < n; i++) s.push(((code >> i) & 1) === 1 ? 1 : -1)
    let bonds = 0, sum = 0
    for (let i = 0; i < n; i++) {
      bonds += s[i] * s[(i + 1) % n]
      sum += s[i]
    }
    const w = Math.exp(beta * bonds)
    Z += w
    m2 += w * (sum / n) ** 2
    for (let k = 0; k < n; k++) corr[k] += w * s[0] * s[k]
  }
  // Z = trace of A^n = (2 cosh beta)^n + (2 sinh beta)^n.
  const big = 2 * Math.cosh(beta), small = 2 * Math.sinh(beta)
  assert.ok(Math.abs(Z / (big ** n + small ** n) - 1) < 1e-12)
  // E[s_0 s_k] = (t^k + t^(n - k)) / (1 + t^n) with t = tanh beta, which is
  // t^k up to terms of order t^(n - k).
  const t = Math.tanh(beta)
  for (let k = 0; k < n; k++) {
    assert.ok(Math.abs(corr[k] / Z - (t ** k + t ** (n - k)) / (1 + t ** n)) < 1e-12)
  }
  // n Var(M) = (1 + t) / (1 - t) * (1 - t^n) / (1 + t^n), and (1 + t) / (1 - t)
  // = exp(2 beta): the n spins are worth n exp(-2 beta) independent ones.
  const nVar = n * m2 / Z
  assert.ok(Math.abs(nVar - (1 + t) / (1 - t) * (1 - t ** n) / (1 + t ** n)) < 1e-12)
  assert.ok(Math.abs((1 + t) / (1 - t) - Math.exp(2 * beta)) < 1e-12)
  assert.ok(Math.abs(nVar / Math.exp(2 * beta) - 1) < 1e-3)
})

test('Gibbs, Metropolis and Wolff all reproduce the exact averages of the 4 x 4 lattice', () => {
  // Each update leaves the Boltzmann distribution stationary, so a long run's
  // average of |M| must land within 4 of its own standard errors (which
  // include the autocorrelation time) of the exact sum. T = 2.5 is neither
  // ordered nor disordered on this lattice, so the check is not trivial.
  const T = 2.5
  const exact = isingExactAverages(isingExactLevels(4), T)
  for (const [update, seed] of [['gibbs', 11], ['metropolis', 12]]) {
    const series = isingAbsSeries({L: 4, T, burn: 200, sweeps: 100000, update, rng: VM.sampling.seededRandom(seed)})
    const got = isingAverage(series)
    assert.ok(got.se < 0.005, `${update} se ${got.se}`)
    assert.ok(Math.abs(got.mean - exact.absM) < 4 * got.se, `${update} E|M| ${got.mean} vs ${exact.absM}, se ${got.se}`)
  }
  const wolff = isingWolffSeries({L: 4, T, burn: 200, steps: 200000, rng: VM.sampling.seededRandom(13)})
  const got = isingAverage(wolff.absM)
  assert.ok(Math.abs(got.mean - exact.absM) < 4 * got.se, `wolff E|M| ${got.mean} vs ${exact.absM}, se ${got.se}`)
  // The mean cluster size over n equals E[M^2]: both are the average over
  // pairs of sites of the probability that the two are in one cluster.
  const size = isingAverage(wolff.sizes)
  assert.ok(Math.abs(size.mean / 16 - exact.m2) < 4 * size.se / 16, `cluster/n ${size.mean / 16} vs E[M^2] ${exact.m2}`)
})

test('Gibbs at beta = 0 draws independent fair spins', () => {
  // Every conditional probability is 1/2, so E[M^2] = 1/n exactly and
  // successive sweeps are independent: 4000 sweeps of M^2 (variance about
  // 2/n^2) put the average within 4 * sqrt(2 / 4000) / n of 1/n.
  const L = 10
  const rng = VM.sampling.seededRandom(5)
  const spins = isingLattice(L, 'random', rng)
  let m2 = 0
  for (let s = 0; s < 4000; s++) {
    isingGibbsSweep(spins, L, 0, rng)
    m2 += isingMagnetization(spins) ** 2
  }
  assert.ok(Math.abs(m2 / 4000 - 0.01) < 4 * Math.sqrt(2 / 4000) * 0.01, `E[M^2] ${m2 / 4000}`)
})

test('a Wolff step flips exactly the cluster it reports', () => {
  const L = 16
  const rng = VM.sampling.seededRandom(9)
  const spins = isingLattice(L, 'up', rng)
  for (let step = 0; step < 50; step++) {
    const before = spins.slice()
    const mask = new Uint8Array(L * L)
    const size = isingWolffStep(spins, L, 1 / isingTc, rng, mask)
    let marked = 0
    let old = 0
    for (let k = 0; k < spins.length; k++) {
      if (mask[k] === 1) {
        marked++
        // The cluster is flipped, and all its spins agreed before the flip.
        assert.equal(spins[k], -before[k])
        if (old === 0) old = before[k]
        assert.equal(before[k], old)
      } else {
        assert.equal(spins[k], before[k])
      }
    }
    assert.equal(marked, size)
  }
  // At T = 0 every aligned neighbour joins: from all up, the whole lattice.
  const cold = isingLattice(8, 'up', rng)
  assert.equal(isingWolffStep(cold, 8, Infinity, rng), 64)
  assert.equal(isingMagnetization(cold), -1)
})

test('isingRun and isingWolffRun: shapes, copies and determinism', () => {
  const options = {L: 32, T: 2, sweeps: 300, start: 'random', update: 'gibbs'}
  const a = isingRun({...options, rng: VM.sampling.seededRandom(1)})
  const b = isingRun({...options, rng: VM.sampling.seededRandom(1)})
  assert.deepEqual(a.magnetizations, b.magnetizations)
  assert.equal(a.lattices.length, 301)
  assert.equal(a.magnetizations.length, 301)
  assert.equal(a.energies.length, 301)
  for (const k of [0, 17, 300]) {
    assert.equal(isingMagnetization(a.lattices[k]), a.magnetizations[k])
    assert.equal(isingEnergy(a.lattices[k], 32) / 1024, a.energies[k])
  }
  // The energy per spin lies in [-2, 2], and a random start has it near 0.
  for (const e of a.energies) assert.ok(e >= -2 && e <= 2)
  assert.ok(Math.abs(a.energies[0]) < 0.2)
  // From all spins up at T = 1 the lattice stays ordered: the average of M
  // over the run is 1 - 2 exp(-8) to within a few flipped spins.
  const cold = isingRun({L: 32, T: 1, sweeps: 300, start: 'up', update: 'gibbs', rng: VM.sampling.seededRandom(1)})
  let mean = 0
  for (let k = 1; k <= 300; k++) mean += cold.magnetizations[k] / 300
  assert.ok(Math.abs(mean - isingSpontaneous(1)) < 5e-4, `mean M ${mean}`)
  // The running averages: null before the first sweep, then the mean so far.
  assert.equal(cold.meanM[0], null)
  assert.equal(cold.meanM[1], cold.magnetizations[1])
  assert.ok(Math.abs(cold.meanM[300] - mean) < 1e-12)
  let sumAbs = 0
  for (let k = 1; k <= 300; k++) sumAbs += Math.abs(a.magnetizations[k])
  assert.ok(Math.abs(a.meanAbsM[300] - sumAbs / 300) < 1e-12)

  const w = isingWolffRun({L: 32, T: isingTc, burn: 50, steps: 100, rng: VM.sampling.seededRandom(1)})
  assert.equal(w.lattices.length, 100)
  for (let k = 0; k + 1 < 100; k++) {
    let size = 0
    for (let site = 0; site < 1024; site++) {
      size += w.clusters[k][site]
      // The next lattice is this one with the cluster flipped.
      const flipped = w.clusters[k][site] === 1 ? -w.lattices[k][site] : w.lattices[k][site]
      assert.equal(w.lattices[k + 1][site], flipped)
    }
    assert.equal(size, w.sizes[k])
    assert.equal(isingMagnetization(w.lattices[k]), w.magnetizations[k])
  }
  let sumSize = 0, sumM2 = 0
  for (let k = 0; k < 100; k++) {
    sumSize += w.sizes[k] / 1024
    sumM2 += w.magnetizations[k] ** 2
  }
  assert.ok(Math.abs(w.meanSize[99] - sumSize / 100) < 1e-12)
  assert.ok(Math.abs(w.meanM2[99] - sumM2 / 100) < 1e-12)
  assert.equal(w.meanSize[0], w.sizes[0] / 1024)
})

test('isingTau recovers the autocorrelation time of an AR(1) series', () => {
  // x_k = rho x_{k-1} + noise has autocorrelations rho^k, so
  // tau = 1 + 2 (rho + rho^2 + ...) = (1 + rho) / (1 - rho) = 9 for rho = 0.8.
  const rng = VM.sampling.seededRandom(4)
  const gaussian = VM.sampling.gaussianRandom(rng)
  const series = new Float64Array(200000)
  let x = 0
  for (let k = 0; k < series.length; k++) {
    x = 0.8 * x + gaussian()
    series[k] = x
  }
  assert.ok(Math.abs(isingTau(series) - 9) < 0.9, `tau ${isingTau(series)}`)
  // Independent samples have tau near 1, and the standard error is sd / sqrt N.
  const iid = new Float64Array(50000)
  for (let k = 0; k < iid.length; k++) iid[k] = rng()
  const average = isingAverage(iid)
  assert.ok(Math.abs(average.tau - 1) < 0.1)
  assert.ok(Math.abs(average.se - Math.sqrt(1 / 12 / 50000)) < 2e-4)
  // A series that never moves has no autocorrelation: tau 1, se 0.
  assert.deepEqual(isingAverage(new Float64Array(100).fill(1)), {mean: 1, sd: 0, tau: 1, se: 0})
})

test('the autocorrelation study: slow decay at Tc, fast away from it', () => {
  const study = isingAutocorrelationStudy({L: 16, temperatures: [2, isingTc, 3], burn: 500, sweeps: 8000, update: 'gibbs', maxLag: 100, rng: VM.sampling.seededRandom(21)})
  assert.equal(study.length, 3)
  for (const s of study) {
    assert.equal(s.rho.length, 101)
    assert.equal(s.rho[0], 1)
    // The standard error is the i.i.d. one inflated by sqrt(tau).
    assert.ok(Math.abs(s.se - s.sd * Math.sqrt(s.tau / 8000)) < 1e-12)
  }
  // |M| decorrelates several times more slowly at the critical temperature
  // than on either side of it.
  assert.ok(study[1].tau > 3 * study[0].tau, `tau ${study[0].tau}, ${study[1].tau}`)
  assert.ok(study[1].tau > 3 * study[2].tau, `tau ${study[1].tau}, ${study[2].tau}`)
  assert.ok(study[1].rho[10] > 0.4 && study[0].rho[10] < 0.2 && study[2].rho[10] < 0.2)
})

test('the transition study follows Yang\'s curve below Tc and shrinks with L above it', () => {
  const study = isingTransitionStudy({sizes: [8, 16], temperatures: [1.5, 3.5], burn: 200, sweeps: 1200, rng: VM.sampling.seededRandom(11)})
  assert.equal(study.length, 2)
  for (const s of study) {
    // Well below Tc the finite lattice is within 0.01 of the infinite one.
    assert.ok(Math.abs(s.points[0].mean - isingSpontaneous(1.5)) < 0.01, `L ${s.L}: ${s.points[0].mean}`)
    assert.ok(s.points[0].se < 0.005)
  }
  // Well above Tc, E|M| is of order 1 / L: halving when L doubles.
  const ratio = study[1].points[1].mean / study[0].points[1].mean
  assert.ok(ratio > 0.4 && ratio < 0.6, `ratio ${ratio}`)
})

test('critical slowing down: tau grows like L^2 for Gibbs sweeps and hardly at all for Wolff', () => {
  const gibbs = isingSlowingStudy({sizes: [4, 8, 16], update: 'gibbs', sweepsFor: L => 100 * L * L, rng: VM.sampling.seededRandom(31)})
  // The dynamic exponent of single-spin updates is about 2.17 on large
  // lattices; on these small ones the fitted value is near 2.
  const z = isingPowerFit(gibbs).exponent
  assert.ok(z > 1.6 && z < 2.5, `z ${z}`)
  const wolff = isingWolffSlowingStudy({sizes: [4, 8, 16], stepsFor: () => 20000, rng: VM.sampling.seededRandom(41)})
  const zWolff = isingPowerFit(wolff).exponent
  assert.ok(zWolff > 0 && zWolff < 0.6, `Wolff z ${zWolff}`)
  // In sweeps (n spin flips), Wolff at L = 16 decorrelates at least ten times
  // faster than Gibbs.
  assert.ok(wolff[2].tau * 10 < gibbs[2].tau, `wolff ${wolff[2].tau}, gibbs ${gibbs[2].tau}`)
  // Its mean cluster at Tc fills a fraction E[M^2] of the lattice, about a half.
  assert.ok(wolff[2].meanSize / 256 > 0.4 && wolff[2].meanSize / 256 < 0.7)
})

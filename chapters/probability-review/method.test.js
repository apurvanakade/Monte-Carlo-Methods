/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the appendix's simulations against the closed forms its exercises
// derive, with fixed seeds and the installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import { rollDie, diceSumPmf, diceAverageTail, twoDice, shuffleMatches, matchCounts, distributions, runningSums, averagesSummary, standardizedHistogram,
  coinCoverage, checkpoints, averageErrors, powerSample, pluginVarianceMoments, pluginVarianceCurve, chainAverageVariance,
  chainAverageErrors, convergenceFit } from './method.js'

const VM = loadVM()

test('diceSumPmf: a probability distribution with mean 3.5 n and variance 35 n / 12', () => {
  // Two dice: 6 of the 36 outcomes sum to 7, and one sums to 2.
  const two = diceSumPmf(2)
  assert.ok(Math.abs(two[7] - 6 / 36) < 1e-15)
  assert.ok(Math.abs(two[2] - 1 / 36) < 1e-15)
  assert.equal(two[1], 0)
  // Means and variances of independent dice add: one die has mean 7/2 and
  // variance 35/12.
  for (const n of [1, 3, 10]) {
    const pmf = diceSumPmf(n)
    let total = 0, mean = 0, second = 0
    for (let s = 0; s < pmf.length; s++) {
      total += pmf[s]
      mean += s * pmf[s]
      second += s * s * pmf[s]
    }
    assert.ok(Math.abs(total - 1) < 1e-12)
    assert.ok(Math.abs(mean - 3.5 * n) < 1e-10)
    assert.ok(Math.abs(second - mean * mean - 35 * n / 12) < 1e-9)
  }
})

test('diceAverageTail: the opening question, against the central limit theorem', () => {
  // The average of 100 dice has standard deviation sqrt(35/1200) = 0.1708 and
  // moves in steps of 0.01, so P(|average - 3.5| >= 0.3) is close to the
  // normal probability of |Z| >= 0.295 / 0.1708 (a continuity correction of
  // half a step): 0.0841.
  const sd = Math.sqrt(35 / 1200)
  const normal = 2 * (1 - VM.distributions.normalCdf(0.295 / sd))
  assert.ok(Math.abs(diceAverageTail(100, 0.3) - normal) < 0.001)
  // One die is always at least 0.5 away from 3.5.
  assert.ok(Math.abs(diceAverageTail(1, 0.3) - 1) < 1e-12)
  // Two dice average exactly 3.5 with probability 6/36.
  assert.ok(Math.abs(diceAverageTail(2, 0.3) - 30 / 36) < 1e-12)
})

test('twoDice: conditional moments of the sum and the maximum, and the law of total variance', () => {
  // Given the first die, the sum is that die plus a fresh one: mean d1 + 7/2,
  // variance 35/12, whatever d1 is.
  const sum = twoDice('sum')
  for (const row of sum.conditional) {
    assert.ok(Math.abs(row.mean - (row.d1 + 3.5)) < 1e-12)
    assert.ok(Math.abs(row.variance - 35 / 12) < 1e-12)
  }
  assert.ok(Math.abs(sum.mean - 7) < 1e-12)
  assert.ok(Math.abs(sum.variance - 35 / 6) < 1e-12)
  assert.ok(Math.abs(sum.explained - 35 / 12) < 1e-12)
  // P(max <= m) = m^2 / 36, so the maximum has mean 161/36 and variance
  // 2555/1296. Given d1 = 6 the maximum is 6 for sure.
  const max = twoDice('max')
  assert.ok(Math.abs(max.mean - 161 / 36) < 1e-12)
  assert.ok(Math.abs(max.variance - 2555 / 1296) < 1e-12)
  assert.equal(max.conditional[5].mean, 6)
  assert.ok(Math.abs(max.conditional[5].variance) < 1e-12)
  // Var(Y) = Var(E[Y | X]) + E[Var(Y | X)], and each first die's counts
  // add up to the six second dice.
  for (const dice of [sum, max]) {
    assert.ok(Math.abs(dice.explained + dice.unexplained - dice.variance) < 1e-12)
    const perDie = [0, 0, 0, 0, 0, 0, 0]
    for (const p of dice.points) perDie[p.d1] += p.count
    assert.deepEqual(perDie.slice(1), [6, 6, 6, 6, 6, 6])
  }
})

test('matchCounts: the number of matches has mean 1 and variance 1 for every deck size', () => {
  const runs = 10000
  for (const n of [2, 5, 52]) {
    const c = matchCounts(VM.sampling.seededRandom(11), n, runs)
    // Indicators: n cards each match with probability 1/n, so the mean is 1;
    // their covariances make the variance 1 too. The mean of 10,000 runs has
    // standard error 0.01. The sample variance's is about sqrt(3 / runs) =
    // 0.017 (fourth central moment 4, as for a Poisson(1) count).
    assert.ok(Math.abs(c.mean - 1) < 0.04, `mean, n = ${n}`)
    assert.ok(Math.abs(c.variance - 1) < 0.07, `variance, n = ${n}`)
    let total = 0
    for (const f of c.frequency) total += f
    assert.ok(Math.abs(total - 1) < 1e-9)
    // If all but one card are in place, so is the last.
    assert.equal(c.frequency[n - 1], 0)
  }
  // The largest count is the deck size.
  const rng = VM.sampling.seededRandom(3)
  for (let i = 0; i < 200; i++) {
    const m = shuffleMatches(rng, 4)
    assert.ok(Number.isInteger(m) && m >= 0 && m <= 4 && m !== 3)
  }
})

test('distributions: each sampler has the mean and variance it states', () => {
  const n = 200000
  for (const key of Object.keys(distributions)) {
    const d = distributions[key]
    const rng = VM.sampling.seededRandom(5)
    let sum = 0, sumSquares = 0
    for (let i = 0; i < n; i++) {
      const x = d.sample(rng)
      sum += x
      sumSquares += x * x
    }
    const mean = sum / n
    const variance = sumSquares / n - mean * mean
    // The mean of n draws is within 4 standard errors of the stated mean; the
    // variance, whose own standard error is at most 2% of it here, within 8%.
    assert.ok(Math.abs(mean - d.mean) < 4 * Math.sqrt(d.variance / n), key)
    assert.ok(Math.abs(variance / d.variance - 1) < 0.08, key)
  }
  const rng = VM.sampling.seededRandom(6)
  for (let i = 0; i < 100; i++) assert.ok([1, 2, 3, 4, 5, 6].includes(rollDie(rng)))
})

test('runningSums and averagesSummary: the averages have standard deviation sigma / sqrt(n), and the intervals cover as predicted', () => {
  const runs = 2000
  const die = runningSums(VM.sampling.seededRandom(1), distributions.die, runs, 100)
  // Prefix sums: each step adds one die roll and its square.
  for (let n = 1; n <= 100; n++) {
    const x = die.sums[n] - die.sums[n - 1]
    assert.ok([1, 2, 3, 4, 5, 6].includes(x))
    assert.equal(die.squares[n] - die.squares[n - 1], x * x)
  }
  // Var(average) = sigma^2 / n. The standard deviation of 2000 averages has
  // relative standard error 1 / sqrt(4000) = 1.6%; allow four of them.
  for (const n of [10, 100]) {
    const s = averagesSummary(die, distributions.die, n)
    const theory = Math.sqrt(35 / 12 / n)
    assert.ok(Math.abs(s.sd / theory - 1) < 0.065, `sd, n = ${n}`)
    assert.ok(Math.abs(s.mean - 3.5) < 4 * theory / Math.sqrt(runs), `mean, n = ${n}`)
  }
  // At n = 100 the central limit theorem is accurate for a die, so the 95%
  // interval with the true sigma covers 95% of the time. A fraction of 2000
  // runs has standard error sqrt(0.95 * 0.05 / 2000) = 0.005.
  const s100 = averagesSummary(die, distributions.die, 100)
  assert.ok(Math.abs(s100.coverage - 0.95) < 0.02)
  assert.ok(Math.abs(s100.coverageS - 0.95) < 0.03)
  // A rare event at n = 50: the interval built from S misses whenever no
  // success is seen. The simulated coverage matches the exact binomial sum
  // (standard error sqrt(0.64 * 0.36 / 2000) = 0.011).
  const rare = runningSums(VM.sampling.seededRandom(1), distributions.rare, runs, 50)
  const s50 = averagesSummary(rare, distributions.rare, 50)
  assert.ok(Math.abs(s50.coverageS - coinCoverage(50, 0.02)) < 0.045)
  assert.ok(s50.coverage > 0.88)
})

test('standardizedHistogram: area 1, and a discrete distribution gets a whole number of its steps per bar', () => {
  const runs = 2000
  for (const key of Object.keys(distributions)) {
    const d = distributions[key]
    const running = runningSums(VM.sampling.seededRandom(1), d, runs, 100)
    for (const n of [2, 10, 100]) {
      const h = standardizedHistogram(running, d, n)
      // Densities: the bars' total area is 1, and no center is outside [-4, 4].
      let area = 0
      for (const density of h.densities) area += density * h.width
      assert.ok(Math.abs(area - 1) < 1e-9, `${key}, n = ${n}`)
      assert.ok(h.centers[0] >= -4 - 1e-9 && h.centers[h.centers.length - 1] <= 4 + 1e-9)
      for (let j = 1; j < h.centers.length; j++) assert.ok(Math.abs(h.centers[j] - h.centers[j - 1] - h.width) < 1e-9)
      if (d.lattice === null) {
        assert.equal(h.width, 0.25)
        assert.equal(h.centers.length, 32)
      } else {
        // The standardized average moves in steps of lattice / (sd sqrt(n)).
        const perBar = h.width * Math.sqrt(d.variance * n) / d.lattice
        assert.ok(Math.abs(perBar - Math.round(perBar)) < 1e-9 && perBar >= 1 - 1e-9)
      }
    }
  }
  // Ten dice: each value of the sum has its own bar (the step, 0.185, is the
  // whole number of steps nearest 0.25), so the bar at the sum 35 holds
  // P(sum = 35) = 0.0727 of the runs, up to sampling error
  // (4 sqrt(0.0727 * 0.9273 / 2000) = 0.023).
  const die = runningSums(VM.sampling.seededRandom(1), distributions.die, runs, 10)
  const h = standardizedHistogram(die, distributions.die, 10)
  let middle = 0
  for (let j = 0; j < h.centers.length; j++) {
    if (Math.abs(h.centers[j]) < 1e-9) middle = h.densities[j] * h.width
  }
  assert.ok(Math.abs(middle - diceSumPmf(10)[35]) < 0.023)
})

test('coinCoverage: with p = 0.02 and n = 50 the interval misses exactly when it sees no success, up to a far tail', () => {
  // With no success the interval is the single point 0, which misses p. With
  // k >= 1 successes it contains p unless k is far above its mean of 1. So the
  // coverage is just under 1 - 0.98^50 = 0.6358.
  const noSuccess = 0.98 ** 50
  const coverage = coinCoverage(50, 0.02)
  assert.ok(coverage <= 1 - noSuccess)
  assert.ok(coverage > 1 - noSuccess - 0.001)
  // With 20 expected successes (n = 1000) the normal approximation is good.
  assert.ok(Math.abs(coinCoverage(1000, 0.02) - 0.95) < 0.01)
  // A fair coin flipped 100 times: |k - 50| <= 9 is covered (the interval's
  // half-width is about 9.8 flips), and the binomial puts 0.943 there.
  let central = 0
  for (let k = 41; k <= 59; k++) central += VM.distributions.binomialPmf(k, 100, 0.5)
  assert.ok(Math.abs(coinCoverage(100, 0.5) - central) < 1e-12)
})

test('checkpoints: increasing integers from 10 to the maximum', () => {
  const counts = checkpoints(10000)
  assert.equal(counts[0], 10)
  assert.equal(counts[counts.length - 1], 10000)
  for (let k = 1; k < counts.length; k++) assert.ok(counts[k] > counts[k - 1])
})

test('averageErrors: a finite variance gives the N^(-1/2) rate and honest intervals', () => {
  const counts = checkpoints(10000)
  const die = averageErrors(VM.sampling.seededRandom(51), rollDie, 3.5, counts, 200)
  // The RMS error of the average of n dice is sqrt(35 / (12 n)). An RMS over
  // 200 runs has relative standard error 1 / sqrt(400) = 5%; allow four.
  for (const p of die.points) {
    assert.ok(Math.abs(p.rms / Math.sqrt(35 / 12 / p.n) - 1) < 0.2, `n = ${p.n}`)
    assert.ok(p.lo <= p.median && p.median <= p.hi)
  }
  assert.ok(Math.abs(convergenceFit(die.points, 'rms').order - 0.5) < 0.06)
  // 95% intervals at n = 10,000: a fraction of 200 runs has standard error
  // 0.015.
  assert.ok(Math.abs(die.coverage - 0.95) < 0.06)
})

test('powerSample: U^(-1/3) has mean 3/2; U^(-2/3) has mean 3, an infinite variance, and an error of order N^(-1/3)', () => {
  // E[U^(-a)] = 1 / (1 - a). For a = 1/3 the variance is 3 - 9/4 = 3/4.
  const rng = VM.sampling.seededRandom(8)
  const light = powerSample(1 / 3)
  const n = 200000
  let sum = 0
  for (let i = 0; i < n; i++) sum += light(rng)
  assert.ok(Math.abs(sum / n - 1.5) < 4 * Math.sqrt(0.75 / n))

  // For a = 2/3 the largest of n draws is of order n^(2/3), and alone moves
  // the average by n^(-1/3): the median error falls at that order, not 1/2.
  const counts = checkpoints(10000)
  const heavy = averageErrors(VM.sampling.seededRandom(62), powerSample(2 / 3), 3, counts, 200)
  const order = convergenceFit(heavy.points, 'median').order
  assert.ok(order > 0.25 && order < 0.42, `order ${order}`)
  // The interval built from S, which has no limit, covers far less than 95%.
  assert.ok(heavy.coverage < 0.9)
  const lightErrors = averageErrors(VM.sampling.seededRandom(52), light, 1.5, counts, 200)
  assert.ok(Math.abs(convergenceFit(lightErrors.points, 'median').order - 0.5) < 0.07)
})

test('pluginVarianceMoments: the bias is exactly -p(1 - p)/n, and the delta method fails only at p = 1/2', () => {
  // E[phat (1 - phat)] = p (1 - p) (n - 1) / n, for every n and p.
  for (const [n, p] of [[10, 0.3], [100, 0.1], [1000, 0.5]]) {
    assert.ok(Math.abs(pluginVarianceMoments(n, p).bias + p * (1 - p) / n) < 1e-12)
  }
  // At p = 1/2, phat (1 - phat) = 1/4 - (phat - 1/2)^2 has variance
  // (n - 1) / (8 n^3), from the binomial's fourth central moment.
  for (const n of [10, 100, 1000]) {
    const exact = Math.sqrt((n - 1) / (8 * n ** 3))
    assert.ok(Math.abs(pluginVarianceMoments(n, 0.5).stdError / exact - 1) < 1e-8)
  }
  // Away from 1/2 the delta method's |1 - 2p| sqrt(p (1 - p) / n) is the
  // leading term: within 1% at n = 10,000, p = 0.1.
  const curve = pluginVarianceCurve(0.1, checkpoints(10000))
  const last = curve[curve.length - 1]
  assert.ok(Math.abs(last.stdError / last.delta - 1) < 0.01)
  // Orders: the bias falls like 1/n; the standard error like n^(-1/2), except
  // at p = 1/2 where it falls like 1/n too.
  assert.ok(Math.abs(convergenceFit(curve, 'bias').order - 1) < 1e-6)
  assert.ok(Math.abs(convergenceFit(curve, 'stdError').order - 0.5) < 0.01)
  assert.ok(Math.abs(convergenceFit(pluginVarianceCurve(0.5, checkpoints(10000)), 'stdError').order - 1) < 0.01)
})

test('chainAverageVariance: independent, two-sample and long-chain cases', () => {
  // rho = 0 is the i.i.d. sigma^2 / n.
  assert.ok(Math.abs(chainAverageVariance(0, 50) - 1 / 50) < 1e-15)
  // Two samples: Var((X + Y) / 2) = (1 + rho) / 2.
  assert.ok(Math.abs(chainAverageVariance(0.3, 2) - 0.65) < 1e-15)
  // Long chains: the geometric series gives (1 + rho) / ((1 - rho) n).
  for (const rho of [-0.5, 0.5, 0.9]) {
    const limit = (1 + rho) / (1 - rho) / 10000
    assert.ok(Math.abs(chainAverageVariance(rho, 10000) / limit - 1) < 0.01)
  }
})

test('chainAverageErrors: the chain average has the exact variance, and the naive interval is too narrow', () => {
  const counts = checkpoints(10000)
  const Phi = x => VM.distributions.normalCdf(x)
  for (const rho of [0, 0.9]) {
    const chain = chainAverageErrors(VM.sampling.seededRandom(61), rho, counts, 200)
    // An RMS over 200 runs has relative standard error 5%; allow four.
    for (const p of chain.points) {
      assert.ok(Math.abs(p.rms / Math.sqrt(chainAverageVariance(rho, p.n)) - 1) < 0.2, `rho = ${rho}, n = ${p.n}`)
    }
    assert.ok(Math.abs(convergenceFit(chain.points, 'rms').order - 0.5) < 0.06)
    // The naive interval is too narrow by sqrt((1 + rho) / (1 - rho)), so it
    // covers with probability 2 Phi(1.96 / that) - 1: 0.95 at rho = 0, 0.347
    // at rho = 0.9. A fraction of 200 runs has standard error at most 0.035.
    const predicted = 2 * Phi(1.96 / Math.sqrt((1 + rho) / (1 - rho))) - 1
    assert.ok(Math.abs(chain.coverage - predicted) < 0.14, `coverage, rho = ${rho}`)
  }
})

test('convergenceFit: recovers the order of an exact power law', () => {
  const points = []
  for (const n of checkpoints(10000)) points.push({n, error: 3 * n ** -0.75})
  const fit = convergenceFit(points, 'error')
  assert.ok(Math.abs(fit.order - 0.75) < 1e-9)
  assert.ok(Math.abs(10 ** fit.intercept - 3) < 1e-9)
  assert.equal(convergenceFit([{n: 1000, error: 1}], 'error'), null)
})

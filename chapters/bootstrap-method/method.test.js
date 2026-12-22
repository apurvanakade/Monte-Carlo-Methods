/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the bootstrap methods against theory, with fixed seeds and the
// installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import {
  exponentialSample, lifetimes, mean, median, maximum, plugInVariance, statistics, exponentialTruth, freshReplicates,
  resampleCounts, resampleFromCounts, bootstrapReplicates, quantile, bootstrapSummary,
  binomialUpperTail, medianBootstrapPmf, exactMedianBootstrap, medianPercentileIndices, orderIntervalCoverage,
  checkpoints, runningMedianSE, monteCarloErrors, statisticalErrors, medianSERatios, convergenceFit,
  maxAtom, uniformSample, maxBootstrap, maxParametricBootstrap, maxTruthCdf, empiricalCdf
} from './method.js'

const VM = loadVM()

function close(actual, expected, tolerance, label) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} vs ${expected} (tolerance ${tolerance})`)
}

test('the statistics on a small example', () => {
  assert.equal(mean([1, 2, 6]), 3)
  assert.equal(median([5, 1, 3]), 3)
  // An even count averages the two middle values.
  assert.equal(median([4, 1, 3, 2]), 2.5)
  assert.equal(maximum([2, 7, 3]), 7)
  // Deviations -2, -1, 3 from the mean 3: (4 + 1 + 9) / 3.
  close(plugInVariance([1, 2, 6]), 14 / 3, 1e-12, 'plug-in variance')
  assert.equal(quantile([0, 10], 0.25), 2.5)
})

test('lifetimes: the 25 numbers the page prints', () => {
  const data = lifetimes()
  assert.deepEqual(data, [0.01, 0.04, 0.06, 0.12, 0.14, 0.15, 0.21, 0.23, 0.34, 0.39, 0.44, 0.46, 0.55,
    0.69, 0.77, 0.87, 1, 1.12, 1.33, 1.52, 1.54, 1.8, 2.08, 2.47, 3.56])
  // The summaries quoted in the text.
  close(mean(data), 0.8756, 1e-10, 'mean')
  assert.equal(median(data), 0.55)
  close(VM.distributions.sampleStats(data).sd, 0.8860, 5e-5, 'sample sd')
  close(plugInVariance(data), 0.7536, 5e-5, 'plug-in variance')
})

test('exponentialSample: moments of Exp(1)', () => {
  const x = exponentialSample(VM.sampling.seededRandom(1), 40000)
  const s = VM.distributions.sampleStats(x)
  // Exp(1) has mean 1 and sd 1; the mean's standard error is 1 / sqrt(N),
  // and the sd's is sqrt((kurtosis - 1) / (4N)) = sqrt(2 / N).
  close(s.mean, 1, 4 / Math.sqrt(40000), 'mean')
  close(s.sd, 1, 4 * Math.sqrt(2 / 40000), 'sd')
})

test('exponentialTruth: the closed forms match fresh samples', () => {
  // n = 25, the median is the 13th smallest: mean sum 1/i and variance
  // sum 1/i^2 over i = 13, ..., 25.
  close(exponentialTruth('Median', 25).mean, 0.71275, 1e-5, 'median mean')
  close(exponentialTruth('Median', 25).se, 0.20186, 1e-5, 'median se')
  assert.throws(() => exponentialTruth('Median', 24), RangeError)
  const R = 20000
  let seed = 10
  for (const name of Object.keys(statistics)) {
    const truth = exponentialTruth(name, 25)
    const s = VM.distributions.sampleStats(freshReplicates(VM.sampling.seededRandom(seed++), 25, statistics[name], R))
    // The simulated mean is within 4 of its standard errors, and the
    // simulated sd within 4% (its relative standard error is under 1%).
    close(s.mean, truth.mean, 4 * truth.se / Math.sqrt(R), `${name} mean`)
    close(s.sd / truth.se, 1, 0.04, `${name} se`)
  }
})

test('resampleCounts: n draws, and about 1 - (1 - 1/n)^n of the points used', () => {
  const rng = VM.sampling.seededRandom(3)
  const n = 25
  const data = lifetimes()
  const distinct = []
  for (let r = 0; r < 4000; r++) {
    const counts = resampleCounts(rng, n)
    let total = 0
    for (const c of counts) total += c
    assert.equal(total, n)
    const resample = resampleFromCounts(data, counts)
    assert.equal(resample.values.length, n)
    assert.equal(resample.distinct + resample.leftOut, n)
    distinct.push(resample.distinct)
  }
  // Each point is left out with probability (1 - 1/n)^n, so by linearity the
  // expected number of distinct points is n (1 - (1 - 1/n)^n) = 15.99.
  const s = VM.distributions.sampleStats(distinct)
  close(s.mean, n * maxAtom(n), 4 * s.sd / Math.sqrt(4000), 'distinct points')
  close(n * maxAtom(n), 15.99, 0.005, 'expected distinct')
})

test('bootstrap of the mean: centered at xbar with variance (plug-in variance) / n', () => {
  const data = lifetimes()
  const B = 20000
  const reps = bootstrapReplicates(data, mean, B, VM.sampling.seededRandom(4))
  const s = VM.distributions.sampleStats(reps)
  // A resample is n i.i.d. draws from the empirical distribution, which has
  // mean xbar and variance the plug-in variance: so the ideal bootstrap
  // standard error of the mean is sqrt(plug-in variance / n) = 0.1736.
  const ideal = Math.sqrt(plugInVariance(data) / data.length)
  close(ideal, 0.1736, 5e-5, 'ideal se')
  close(s.mean, mean(data), 4 * ideal / Math.sqrt(B), 'bootstrap mean')
  close(s.sd / ideal, 1, 4 / Math.sqrt(2 * B), 'bootstrap se')
  const summary = bootstrapSummary(reps, B, mean(data))
  assert.equal(summary.se, s.sd)
  close(summary.bias, s.mean - mean(data), 1e-12, 'bias')
  assert.ok(summary.lo < mean(data) && mean(data) < summary.hi)
})

test('bootstrap bias of the plug-in variance is -(plug-in variance) / n', () => {
  const data = lifetimes()
  const v = plugInVariance(data)
  const B = 40000
  const reps = bootstrapReplicates(data, plugInVariance, B, VM.sampling.seededRandom(5))
  const s = VM.distributions.sampleStats(reps)
  // In the bootstrap world the population variance is v, and a plug-in
  // variance of n draws has expectation (n - 1)/n times the population's.
  close(s.mean - v, -v / data.length, 4 * s.sd / Math.sqrt(B), 'bootstrap bias')
})

test('medianBootstrapPmf: brute force over every resample', () => {
  // n = 3: the median is the smallest point when at least 2 of the 3 draws
  // pick it, 3 (1/3)^2 (2/3) + (1/3)^3 = 7/27.
  const three = medianBootstrapPmf(3)
  close(three[0], 7 / 27, 1e-12, 'n = 3 smallest')
  close(three[1], 13 / 27, 1e-12, 'n = 3 middle')
  close(three[2], 7 / 27, 1e-12, 'n = 3 largest')
  // n = 5: enumerate all 5^5 = 3125 equally likely resamples of 1, ..., 5.
  const counts = [0, 0, 0, 0, 0]
  for (let code = 0; code < 3125; code++) {
    const resample = []
    let rest = code
    for (let i = 0; i < 5; i++) {
      resample.push(rest % 5 + 1)
      rest = Math.floor(rest / 5)
    }
    counts[median(resample) - 1]++
  }
  const five = medianBootstrapPmf(5)
  for (let k = 0; k < 5; k++) close(five[k], counts[k] / 3125, 1e-12, `n = 5, k = ${k + 1}`)
  let total = 0
  for (const p of medianBootstrapPmf(25)) total += p
  close(total, 1, 1e-12, 'n = 25 total')
  assert.throws(() => medianBootstrapPmf(4), RangeError)
})

test('exactMedianBootstrap: what resampling converges to', () => {
  const data = lifetimes()
  const exact = exactMedianBootstrap(data)
  // The numbers quoted in the text.
  close(exact.se, 0.2146, 5e-5, 'ideal se')
  close(exact.mean - median(data), 0.0534, 5e-5, 'ideal bias')
  const B = 40000
  const s = VM.distributions.sampleStats(bootstrapReplicates(data, median, B, VM.sampling.seededRandom(6)))
  close(s.mean, exact.mean, 4 * exact.se / Math.sqrt(B), 'mean')
  // The replicates' kurtosis is 3.75, so their sd has relative standard
  // error sqrt(2.75 / (4B)).
  close(s.sd / exact.se, 1, 4 * Math.sqrt(2.75 / (4 * B)), 'se')
})

test('runningMedianSE: the same draws as bootstrapReplicates', () => {
  const data = lifetimes()
  const counts = [10, 100, 500]
  const running = runningMedianSE(VM.sampling.seededRandom(7), data, counts, 2)
  const reps = bootstrapReplicates(data, median, 1000, VM.sampling.seededRandom(7))
  for (let k = 0; k < counts.length; k++) {
    close(running[0][k], VM.distributions.sampleStats(reps.slice(0, counts[k])).sd, 1e-10, `first run, B = ${counts[k]}`)
  }
  // The second run continues the same generator.
  close(running[1][2], VM.distributions.sampleStats(reps.slice(500, 1000)).sd, 1e-10, 'second run')
})

test('Monte Carlo error falls like B^(-1/2), with the delta-method constant', () => {
  const data = lifetimes()
  const exact = exactMedianBootstrap(data)
  const counts = checkpoints(5000)
  assert.equal(counts[0], 10)
  assert.equal(counts[counts.length - 1], 5000)
  const errors = monteCarloErrors(runningMedianSE(VM.sampling.seededRandom(11), data, counts, 100), counts, exact.se)
  const fit = convergenceFit(errors)
  close(fit.order, 0.5, 0.06, 'order')
  // SD(se_B) = se sqrt((kurtosis - 1) / (4B)), kurtosis 3.75: 8.3% at B = 100.
  let at100 = null
  for (const p of errors) {
    if (p.n === 100) at100 = p
  }
  close(at100.error / exact.se, Math.sqrt(2.75 / 400), 0.02, 'relative error at B = 100')
  assert.ok(at100.lo <= at100.error && at100.error <= at100.hi * 1.5)
})

test('the percentile interval for the median: order statistics with exact coverage', () => {
  // n = 25: the exact bootstrap CDF is 0.0096 at x_(7) and 0.0299 at x_(8),
  // 0.9701 at x_(17) and 0.9904 at x_(18).
  assert.deepEqual(medianPercentileIndices(25), {a: 8, b: 18})
  // Coverage is P(8 <= K <= 17) for K ~ Binomial(25, 1/2), summed directly.
  let direct = 0
  for (let k = 8; k <= 17; k++) direct += VM.distributions.binomialPmf(k, 25, 0.5)
  close(orderIntervalCoverage(25, 8, 18), direct, 1e-10, 'coverage')
  close(direct, 0.9567, 5e-5, 'quoted coverage')
  close(1 - binomialUpperTail(25, 0.5, 8), 0.0216, 5e-5, 'P(K <= 7)')
  // And by simulation: fresh Exp(1) samples, true median ln 2.
  const rng = VM.sampling.seededRandom(8)
  const R = 8000
  let covered = 0
  for (let r = 0; r < R; r++) {
    const sample = exponentialSample(rng, 25).sort((a, b) => a - b)
    if (sample[7] <= Math.LN2 && Math.LN2 <= sample[17]) covered++
  }
  close(covered / R, direct, 4 * Math.sqrt(direct * (1 - direct) / R), 'simulated coverage')
})

test('statistical error: n^(-1/2) for the mean, slower for the median', () => {
  const sizes = [11, 23, 47, 101, 215, 465, 1001]
  const errors = statisticalErrors(VM.sampling.seededRandom(21), sizes, 300)
  // The mean's bootstrap SE is the plug-in sd over sqrt(n); the sd of n
  // Exp(1) draws (kurtosis 9) has relative standard error sqrt(2 / n).
  close(errors.mean[3].error / Math.sqrt(2 / 101), 1, 0.15, 'mean at n = 101')
  const meanOrder = convergenceFit(errors.mean).order
  const medianOrder = convergenceFit(errors.median).order
  close(meanOrder, 0.5, 0.08, 'mean order')
  // Hall and Martin (1988): the bootstrap variance of a quantile converges
  // at relative rate n^(-1/4).
  close(medianOrder, 0.25, 0.08, 'median order')
  const ratios = medianSERatios(VM.sampling.seededRandom(22), 25, 2000)
  assert.equal(ratios.length, 2000)
  // The bootstrap SE is right on average to within 15%, and scattered by
  // about a third from sample to sample.
  const s = VM.distributions.sampleStats(ratios)
  close(s.mean, 1, 0.15, 'mean ratio')
  assert.ok(s.sd > 0.25 && s.sd < 0.5, `sd of ratios ${s.sd}`)
})

test('convergenceFit: recovers an exact power law', () => {
  const points = []
  for (const n of [10, 100, 1000]) points.push({n, error: 3 * n ** -0.75})
  const fit = convergenceFit(points)
  close(fit.order, 0.75, 1e-10, 'order')
  close(10 ** fit.intercept, 3, 1e-9, 'constant')
  assert.equal(convergenceFit([{n: 10, error: 1}]), null)
})

test('the maximum: an atom of 1 - (1 - 1/n)^n, which the fitted model does not have', () => {
  close(maxAtom(25), 0.6396, 5e-5, 'n = 25')
  close(maxAtom(1e6), 1 - Math.exp(-1), 1e-6, 'limit')
  const n = 50
  const data = uniformSample(VM.sampling.seededRandom(31), n, 1)
  assert.ok(maximum(data) < 1)
  const B = 4000
  const grid = [0, 0.5, 1, 2, 3, 4]
  // Non-parametric: the resample's maximum is the data's with probability
  // maxAtom(n), so the scaled gap is exactly 0 that often.
  const nonparametric = empiricalCdf(maxBootstrap(VM.sampling.seededRandom(32), data, B), grid)
  const atom = maxAtom(n)
  close(nonparametric[0], atom, 4 * Math.sqrt(atom * (1 - atom) / B), 'atom')
  // Parametric: n (thetaHat - T*) / thetaHat has exactly the distribution of
  // n (theta - T) / theta, with CDF 1 - (1 - t/n)^n.
  const parametric = empiricalCdf(maxParametricBootstrap(VM.sampling.seededRandom(33), data, B), grid)
  for (let i = 0; i < grid.length; i++) {
    const p = maxTruthCdf(grid[i], n)
    close(parametric[i], p, 4 * Math.sqrt(p * (1 - p) / B) + 1e-12, `parametric CDF at ${grid[i]}`)
  }
  assert.equal(maxTruthCdf(-1, n), 0)
  assert.equal(maxTruthCdf(n + 1, n), 1)
  assert.deepEqual(empiricalCdf([3, 1, 2, 2], [0, 1, 2, 5]), [0, 0.25, 0.75, 1])
})

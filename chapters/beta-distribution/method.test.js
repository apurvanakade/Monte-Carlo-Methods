/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import {
  betaMoments, betaCdfBinomial, sortedUniforms, orderStatisticSamples, gammaRatioPair, gammaRatioSamples,
  halfIntegerBetaSamples, stackedHistogram, sampleMoments
} from './method.js'

const VM = loadVM()
const rng = seed => VM.sampling.seededRandom(seed)

// The largest gap between the empirical CDF of `samples` and the CDF `cdf`:
// the Kolmogorov-Smirnov statistic. For N samples of the right distribution
// it exceeds 1.95 / sqrt(N) with probability about 0.001.
function ksDistance(samples, cdf) {
  const sorted = samples.slice().sort((x, y) => x - y)
  const n = sorted.length
  let worst = 0
  for (let i = 0; i < n; i++) {
    const f = cdf(sorted[i])
    worst = Math.max(worst, Math.abs(f - i / n), Math.abs(f - (i + 1) / n))
  }
  return worst
}

// A sample mean of N values should be within 4 standard errors of the mean.
function assertMean(xs, mean, variance, label) {
  const m = sampleMoments(xs, xs.length)
  const se = Math.sqrt(variance / xs.length)
  assert.ok(Math.abs(m.mean - mean) < 4 * se, `${label}: mean ${m.mean} vs ${mean} (SE ${se})`)
}

test('the Beta CDF for integer parameters is a binomial tail', () => {
  // P(U_(a) <= x) = P(at least a of a + b - 1 uniforms are below x), against
  // the library's incomplete beta function.
  for (const [a, b] of [[1, 1], [3, 8], [2, 2], [5, 1], [1, 6]]) {
    for (const x of [0.05, 0.3, 0.5, 0.9]) {
      const exact = VM.distributions.regularizedBeta(a, b, x).lower
      assert.ok(Math.abs(betaCdfBinomial(x, a, b) - exact) < 1e-12)
    }
  }
  // Beta(2, 2): F(x) = 3x^2 - 2x^3, the cubic of the page's first exercise.
  assert.ok(Math.abs(betaCdfBinomial(0.3, 2, 2) - (3 * 0.09 - 2 * 0.027)) < 1e-12)
})

test('the Beta density of the opening question has constant 360', () => {
  // 10! / (2! 7!) = 360, so the density of Beta(3, 8) is 360 x^2 (1 - x)^7.
  const x = 0.2
  assert.ok(Math.abs(VM.distributions.betaPdf(x, 3, 8) - 360 * x * x * (1 - x) ** 7) < 1e-10)
  assert.ok(Math.abs(betaMoments(3, 8).mean - 3 / 11) < 1e-15)
  assert.ok(Math.abs(betaMoments(3, 8).variance - 24 / (121 * 12)) < 1e-15)
})

test('sortedUniforms returns n increasing numbers in [0, 1)', () => {
  const us = sortedUniforms(rng(3), 10)
  assert.equal(us.length, 10)
  for (let i = 1; i < 10; i++) assert.ok(us[i - 1] <= us[i])
  assert.ok(us[0] >= 0 && us[9] < 1)
})

test('the a-th smallest of a + b - 1 uniforms is Beta(a, b)', () => {
  for (const [a, b, seed] of [[3, 8, 1], [1, 5, 2], [4, 1, 3], [6, 6, 4]]) {
    const out = orderStatisticSamples(rng(seed), a, b, 4000)
    assert.equal(out.uniformsPerSample, a + b - 1)
    assert.equal(out.first.length, a + b - 1)
    // The first sample is the a-th smallest of the first experiment.
    assert.equal(out.samples[0], out.first[a - 1])
    const exact = betaMoments(a, b)
    assertMean(out.samples, exact.mean, exact.variance, `Beta(${a}, ${b})`)
    // The whole distribution, not only its mean: Kolmogorov-Smirnov against
    // the Beta(a, b) CDF.
    const ks = ksDistance(out.samples, x => VM.distributions.regularizedBeta(a, b, x).lower)
    assert.ok(ks < 1.95 / Math.sqrt(4000), `KS ${ks}`)
  }
})

test('the page\'s order-statistics readouts at the default settings', () => {
  // Seed 1, Beta(3, 8), the first 1000 of 5000 samples: the numbers the app
  // shows on load.
  const out = orderStatisticSamples(rng(1), 3, 8, 5000)
  const m = sampleMoments(out.samples, 1000)
  assert.equal(m.mean.toFixed(4), '0.2712')
  assert.equal(m.variance.toFixed(4), '0.0175')
})

test('the gamma ratio is Beta(a, b), by either formula while nothing underflows', () => {
  for (const [a, b, seed] of [[3, 8, 5], [1, 1, 6], [30, 80, 7]]) {
    const out = gammaRatioSamples(rng(seed), a, b, 4000)
    assert.equal(out.uniformsPerSample, a + b)
    assert.equal(out.broken, 0)
    const cdf = x => VM.distributions.regularizedBeta(a, b, x).lower
    assert.ok(ksDistance(out.logSum, cdf) < 1.95 / Math.sqrt(4000))
    // The two formulas are the same number up to rounding.
    for (let i = 0; i < 4000; i++) assert.ok(Math.abs(out.product[i] - out.logSum[i]) < 1e-9)
  }
})

test('the product formula returns 0 once the product underflows; the sum of logs does not', () => {
  // A product of 1100 uniforms is about e^-1100, far below the smallest
  // double (about e^-745), so its logarithm is -Infinity and every ratio is 0.
  const out = gammaRatioSamples(rng(5), 300, 800, 500)
  assert.equal(out.broken, 500)
  for (const x of out.product) assert.equal(x, 0)
  // The sum of logs still samples Beta(300, 800).
  const exact = betaMoments(300, 800)
  assertMean(out.logSum, exact.mean, exact.variance, 'Beta(300, 800)')
  const cdf = x => VM.distributions.regularizedBeta(300, 800, x).lower
  assert.ok(ksDistance(out.logSum, cdf) < 1.95 / Math.sqrt(500))
  // One sample directly.
  const pair = gammaRatioPair(rng(9), 300, 800)
  assert.equal(pair.product, 0)
  assert.ok(pair.logSum > 0.2 && pair.logSum < 0.35)
})

test('sums of Z^2 / 2 give Beta variables with half-integer parameters', () => {
  for (const [twoA, twoB, seed] of [[1, 1, 7], [3, 5, 8], [1, 10, 9], [4, 2, 10]]) {
    const a = twoA / 2, b = twoB / 2
    const samples = halfIntegerBetaSamples(rng(seed), twoA, twoB, 4000)
    const ks = ksDistance(samples, x => VM.distributions.regularizedBeta(a, b, x).lower)
    assert.ok(ks < 1.95 / Math.sqrt(4000), `Beta(${a}, ${b}): KS ${ks}`)
  }
  // Beta(1/2, 1/2) is the arcsine distribution, with CDF (2 / pi) asin(sqrt x),
  // and cos^2(2 pi U) has it too.
  const arcsine = x => 2 / Math.PI * Math.asin(Math.sqrt(x))
  assert.ok(ksDistance(halfIntegerBetaSamples(rng(11), 1, 1, 4000), arcsine) < 1.95 / Math.sqrt(4000))
  const r = rng(12)
  const direct = []
  for (let i = 0; i < 4000; i++) direct.push(Math.cos(2 * Math.PI * r()) ** 2)
  assert.ok(ksDistance(direct, arcsine) < 1.95 / Math.sqrt(4000))
})

test('stackedHistogram splits a density histogram by label', () => {
  const xs = [0.05, 0.15, 0.15, 0.95, 1.7, -3]
  const labels = [0, 0, 1, 1, 1, 0]
  const h = stackedHistogram(xs, labels, 6, 2, 0, 1, 10)
  assert.equal(h.edges.length, 11)
  assert.ok(Math.abs(h.centers[0] - 0.05) < 1e-12)
  // Each sample adds 1 / (count * width) = 1 / 0.6 to its bin; samples beyond
  // the range go to the end bins.
  const unit = 1 / 0.6
  assert.ok(Math.abs(h.parts[0][0] - 2 * unit) < 1e-12)
  assert.ok(Math.abs(h.parts[0][1] - unit) < 1e-12)
  assert.ok(Math.abs(h.parts[1][1] - unit) < 1e-12)
  assert.ok(Math.abs(h.parts[1][9] - 2 * unit) < 1e-12)
  // Total area 1.
  let area = 0
  for (const part of h.parts) for (const density of part) area += density * h.width
  assert.ok(Math.abs(area - 1) < 1e-12)
  // Only the first `count` samples are used, and labels are optional.
  const one = stackedHistogram(xs, null, 2, 1, 0, 1, 10)
  assert.ok(Math.abs(one.parts[0][0] - 5) < 1e-12 && Math.abs(one.parts[0][1] - 5) < 1e-12)
})

test('sampleMoments is the sample mean and the unbiased variance of a prefix', () => {
  const m = sampleMoments([1, 2, 3, 4, 100], 4)
  assert.equal(m.mean, 2.5)
  assert.ok(Math.abs(m.variance - 5 / 3) < 1e-12)
})

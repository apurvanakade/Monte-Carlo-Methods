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
  productUnderflowRate, underflowStudy, halfIntegerBetaSamples, mixtureDensity, mixtureMoments, weightedSumMoments,
  pickLabel, twoNormalMixtureSample, twoNormalCurves, countModes, compositionWeights, compositionSample,
  stackedHistogram, sampleMoments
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

test('products of n uniforms underflow near n = 1075 ln 2 = 745', () => {
  // -ln(product) is Gamma(n), with mean n and standard deviation sqrt(n), and
  // a double rounds to 0 below 2^-1075. So no product of 600 uniforms
  // underflows (the threshold is 5.9 standard deviations away), every product
  // of 900 does, and about half do at n = 745.
  assert.equal(productUnderflowRate(rng(1), 600, 200), 0)
  assert.equal(productUnderflowRate(rng(2), 900, 200), 1)
  const mid = productUnderflowRate(rng(3), 745, 2000)
  assert.ok(Math.abs(mid - 0.5) < 0.06, `rate at 745: ${mid}`)
  // The study's prediction is the Gamma(n) tail beyond the threshold, and the
  // simulated rates follow it: within 4 binomial standard errors (and 0.02
  // for the rounding of the last few products near the threshold).
  const points = underflowStudy(rng(6), [650, 700, 720, 745, 770, 800, 850], 1000)
  for (const p of points) {
    const se = Math.sqrt(p.predicted * (1 - p.predicted) / 1000)
    assert.ok(Math.abs(p.rate - p.predicted) < 4 * se + 0.02, `n = ${p.n}: ${p.rate} vs ${p.predicted}`)
  }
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

test('mixture moments: the variance is within plus between', () => {
  // w N(-d/2, 1) + (1 - w) N(d/2, 1) has mean (1 - 2w) d / 2 and variance
  // 1 + w (1 - w) d^2. At w = 0.7, d = 4: -0.8 and 4.36.
  const m = mixtureMoments([0.7, 0.3], [-2, 2], [1, 1])
  assert.ok(Math.abs(m.mean - -0.8) < 1e-12)
  assert.ok(Math.abs(m.within - 1) < 1e-12)
  assert.ok(Math.abs(m.between - 0.7 * 0.3 * 16) < 1e-12)
  assert.ok(Math.abs(m.variance - 4.36) < 1e-12)
  // The weighted sum has the same mean and variance w^2 + (1 - w)^2 = 0.58.
  const s = weightedSumMoments([0.7, 0.3], [-2, 2], [1, 1])
  assert.ok(Math.abs(s.mean - m.mean) < 1e-12)
  assert.ok(Math.abs(s.variance - 0.58) < 1e-12)
  // Unequal component variances: sum w_i (sd_i^2 + mu_i^2) - mean^2.
  const u = mixtureMoments([0.7, 0.3], [-2, 2], [1, 0.5])
  assert.ok(Math.abs(u.variance - (0.7 * 5 + 0.3 * 4.25 - 0.64)) < 1e-12)
})

test('the mixture and weighted-sum curves are densities with those moments', () => {
  const c = twoNormalCurves(0.7, 4, -12, 12, 4800)
  const h = c.xs[1] - c.xs[0]
  const integrate = ys => {
    let mass = 0, mean = 0, second = 0
    for (let i = 0; i < ys.length; i++) {
      mass += ys[i] * h
      mean += c.xs[i] * ys[i] * h
      second += c.xs[i] * c.xs[i] * ys[i] * h
    }
    return {mass, mean, variance: second - mean * mean}
  }
  const mix = integrate(c.mixture)
  const sum = integrate(c.weightedSum)
  assert.ok(Math.abs(mix.mass - 1) < 1e-6 && Math.abs(sum.mass - 1) < 1e-6)
  assert.ok(Math.abs(mix.mean - -0.8) < 1e-6 && Math.abs(sum.mean - -0.8) < 1e-6)
  assert.ok(Math.abs(mix.variance - 4.36) < 1e-6)
  assert.ok(Math.abs(sum.variance - 0.58) < 1e-6)
  // The two parts carry the weights and add up to the mixture.
  assert.ok(Math.abs(integrate(c.left).mass - 0.7) < 1e-6)
  assert.ok(Math.abs(integrate(c.right).mass - 0.3) < 1e-6)
  assert.ok(Math.abs(c.mixture[1000] - mixtureDensity(c.xs[1000], [0.7, 0.3], [-2, 2], [1, 1])) < 1e-15)
})

test('an equal mixture of two unit normals is bimodal exactly when d > 2', () => {
  // f''(0) has the sign of (d/2)^2 - 1, so the middle is a maximum up to
  // d = 2 and a minimum beyond. The weighted sum is normal: always one mode.
  for (const d of [0, 1, 1.9, 2]) assert.equal(countModes(twoNormalCurves(0.5, d, -6, 6, 2400).mixture), 1)
  for (const d of [2.1, 3, 4]) assert.equal(countModes(twoNormalCurves(0.5, d, -6, 6, 2400).mixture), 2)
  assert.equal(countModes(twoNormalCurves(0.5, 4, -6, 6, 2400).weightedSum), 1)
  // Unequal weights need more separation: at w = 0.9, d = 3 is still unimodal.
  assert.equal(countModes(twoNormalCurves(0.9, 3, -6, 6, 2400).mixture), 1)
})

test('pickLabel inverts the cumulative weights', () => {
  assert.equal(pickLabel(0, [0.2, 0.3, 0.5]), 0)
  assert.equal(pickLabel(0.1999, [0.2, 0.3, 0.5]), 0)
  assert.equal(pickLabel(0.2, [0.2, 0.3, 0.5]), 1)
  assert.equal(pickLabel(0.4999, [0.2, 0.3, 0.5]), 1)
  assert.equal(pickLabel(0.5, [0.2, 0.3, 0.5]), 2)
  assert.equal(pickLabel(0.9999, [0.2, 0.3, 0.5]), 2)
})

test('the two-step sampler draws from the mixture', () => {
  const w = 0.7, d = 4, n = 5000
  const s = twoNormalMixtureSample(rng(1), w, d, n)
  // The labels are Bernoulli: the left count is within 4 standard errors of w n.
  let left = 0
  for (const label of s.labels) if (label === 0) left++
  assert.ok(Math.abs(left - w * n) < 4 * Math.sqrt(n * w * (1 - w)))
  const exact = mixtureMoments([w, 1 - w], [-d / 2, d / 2], [1, 1])
  assertMean(s.xs, exact.mean, exact.variance, 'mixture')
  const cdf = x => w * VM.distributions.normalCdf(x, -d / 2, 1) + (1 - w) * VM.distributions.normalCdf(x, d / 2, 1)
  assert.ok(ksDistance(s.xs, cdf) < 1.95 / Math.sqrt(n))
  // Given its label, a sample is normal about that component's mean.
  const leftXs = []
  for (let i = 0; i < n; i++) if (s.labels[i] === 0) leftXs.push(s.xs[i])
  assert.ok(ksDistance(leftXs, x => VM.distributions.normalCdf(x, -d / 2, 1)) < 1.95 / Math.sqrt(leftXs.length))
})

test('the same seed keeps the same points when w or d changes', () => {
  const base = twoNormalMixtureSample(rng(4), 0.5, 2, 200)
  const shifted = twoNormalMixtureSample(rng(4), 0.5, 3, 200)
  const reweighted = twoNormalMixtureSample(rng(4), 0.8, 2, 200)
  for (let i = 0; i < 200; i++) {
    // A new d moves each point by half the change, away from the middle.
    assert.equal(shifted.labels[i], base.labels[i])
    let shift = 0.5
    if (base.labels[i] === 0) shift = -0.5
    assert.ok(Math.abs(shifted.xs[i] - base.xs[i] - shift) < 1e-12)
    // A larger w only moves points from the right component to the left.
    assert.ok(reweighted.labels[i] <= base.labels[i])
  }
})

test('the page\'s mixture readouts at the default settings', () => {
  // Seed 1, w = 0.7, d = 4, the first 1000 of 5000 samples.
  const s = twoNormalMixtureSample(rng(1), 0.7, 4, 5000)
  let left = 0
  for (let i = 0; i < 1000; i++) if (s.labels[i] === 0) left++
  const m = sampleMoments(s.xs, 1000)
  assert.equal(left, 690)
  assert.equal(m.mean.toFixed(3), '-0.783')
  assert.equal(m.variance.toFixed(3), '4.372')
})

test('composition samples a polynomial density', () => {
  // f(x) = (1 + 2x + 3x^2) / 3 = (1/3) 1 + (1/3) 2x + (1/3) 3x^2: equal
  // weights on Beta(1, 1), Beta(2, 1) and Beta(3, 1); F(x) = (x + x^2 + x^3) / 3.
  const coeffs = [1 / 3, 2 / 3, 1]
  const weights = compositionWeights(coeffs)
  for (const w of weights) assert.ok(Math.abs(w - 1 / 3) < 1e-15)
  const n = 6000
  const s = compositionSample(rng(8), coeffs, n)
  assert.ok(ksDistance(s.xs, x => (x + x * x + x * x * x) / 3) < 1.95 / Math.sqrt(n))
  // One uniform for the label and i for the maximum: 1 + (1 + 2 + 3) / 3 = 3
  // on average, with variance 2/3 per sample.
  assert.ok(Math.abs(s.uniforms / n - 3) < 4 * Math.sqrt(2 / 3 / n))
  // Given its label, a sample is the maximum of that many uniforms: CDF x^i.
  for (let label = 0; label < 3; label++) {
    const part = []
    for (let j = 0; j < n; j++) if (s.labels[j] === label) part.push(s.xs[j])
    assert.ok(ksDistance(part, x => x ** (label + 1)) < 1.95 / Math.sqrt(part.length))
  }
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

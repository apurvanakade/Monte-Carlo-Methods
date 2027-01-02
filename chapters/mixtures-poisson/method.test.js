/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import {
  mixtureDensity, mixtureMoments, weightedSumMoments, pickLabel, twoNormalMixtureSample, twoNormalCurves,
  countModes, compositionWeights, compositionSample, poissonByGaps, poissonKnuth, poissonInversion,
  poissonStream, countSummary, countFrequencies, knuthMeans, stackedHistogram, sampleMoments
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

// A uniform on the open interval (0, 1): a 0 is drawn again.
function openUniform(r) {
  let u = r()
  while (u === 0) u = r()
  return u
}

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

test('poissonByGaps: mean and variance are the rate, and a count of N uses N + 1 uniforms', () => {
  for (const rate of [0.5, 4, 20]) {
    const n = 20000
    const r = rng(1)
    const runs = [], counts = []
    for (let i = 0; i < n; i++) {
      runs.push(poissonByGaps(r, rate))
      counts.push(runs[i].count)
    }
    const stats = countSummary(counts)
    // The mean of n Poisson counts has standard error sqrt(rate / n); the
    // sample variance's is about rate * sqrt(2 / n) plus a kurtosis term.
    assert.ok(Math.abs(stats.mean - rate) < 4 * Math.sqrt(rate / n), `mean at rate ${rate}`)
    assert.ok(Math.abs(stats.variance - rate) < 0.06 * rate + 0.03, `variance at rate ${rate}`)
    // P(N = 0) = exp(-rate), a proportion with standard error below 0.5 / sqrt(n).
    assert.ok(Math.abs(stats.zeroFraction - Math.exp(-rate)) < 2 / Math.sqrt(n), `zeros at rate ${rate}`)
    for (const run of runs) {
      // Each run draws one uniform per arrival and one for the gap past 1.
      assert.equal(run.uniforms, run.count + 1)
      // Its arrival times are increasing and in (0, 1].
      assert.equal(run.times.length, run.count)
      for (let j = 0; j < run.times.length; j++) {
        assert.ok(run.times[j] <= 1)
        if (j > 0) assert.ok(run.times[j] > run.times[j - 1])
      }
    }
  }
})

test('poissonStream: the counts per unit of time are independent Poisson samples', () => {
  for (const rate of [0.5, 4]) {
    const n = 20000
    const stream = poissonStream(rng(2), rate, n)
    const stats = countSummary(stream.counts)
    // The same bounds as for poissonByGaps: the gaps are memoryless, so it
    // does not matter that a unit of time starts in the middle of one.
    assert.ok(Math.abs(stats.mean - rate) < 4 * Math.sqrt(rate / n), `mean at rate ${rate}`)
    assert.ok(Math.abs(stats.variance - rate) < 0.06 * rate + 0.03, `variance at rate ${rate}`)
    assert.ok(Math.abs(stats.zeroFraction - Math.exp(-rate)) < 2 / Math.sqrt(n), `zeros at rate ${rate}`)
    // Neighboring counts are uncorrelated: a sample correlation of
    // independent pairs has standard error 1 / sqrt(n).
    let products = 0
    for (let m = 1; m < n; m++) products += (stream.counts[m] - stats.mean) * (stream.counts[m - 1] - stats.mean)
    assert.ok(Math.abs(products / (n - 1) / stats.variance) < 4 / Math.sqrt(n), `correlation at rate ${rate}`)
    // Every arrival is counted once.
    let total = 0
    for (const c of stream.counts) total += c
    assert.equal(total, stream.times.length)
  }
})

test('poissonKnuth: the same counts as adding up the gaps, from the same uniforms', () => {
  // S_n <= 1 exactly when U_1 ... U_n >= exp(-rate), so the two samplers
  // agree draw for draw (up to a rounding tie, which this seed never hits).
  const a = rng(3), b = rng(3)
  for (let i = 0; i < 20000; i++) {
    const gaps = poissonByGaps(a, 4)
    const knuth = poissonKnuth(b, 4)
    assert.equal(knuth.count, gaps.count)
    assert.equal(knuth.uniforms, gaps.uniforms)
  }
})

test('poissonInversion: the frequencies match the Poisson probabilities', () => {
  const r = rng(4)
  const n = 50000
  const counts = []
  for (let i = 0; i < n; i++) counts.push(poissonInversion(openUniform(r), 4))
  const frequencies = countFrequencies(counts, 12)
  for (let k = 0; k <= 12; k++) {
    // A proportion's standard error is at most sqrt(p / n).
    const p = VM.distributions.poissonPmf(k, 4)
    assert.ok(Math.abs(frequencies[k] - p) < 4 * Math.sqrt(p / n) + 1e-4, `k = ${k}`)
  }
  // The smallest u gives 0, and the median of Poisson(4) is 4.
  assert.equal(poissonInversion(0.01, 4), 0)
  assert.equal(poissonInversion(0.5, 4), 4)
})

test('knuthMeans: right below the underflow, stuck near 745 above it', () => {
  // exp(-rate) is 0 in double precision for rate > 745.2, and the loop then
  // stops only when the product of uniforms underflows, after about 745
  // factors (-ln of the smallest double is 744.4), whatever the rate.
  assert.equal(Math.exp(-746), 0)
  const points = knuthMeans(rng(11), [200, 600, 1000, 1500], 40)
  // Below: the mean of 40 Poisson(rate) counts, standard error sqrt(rate / 40).
  assert.ok(Math.abs(points[0].mean - 200) < 4 * Math.sqrt(200 / 40))
  assert.ok(Math.abs(points[1].mean - 600) < 4 * Math.sqrt(600 / 40))
  // Above: about 745 at both rates, far below the true means.
  assert.ok(Math.abs(points[2].mean - 745) < 20)
  assert.ok(Math.abs(points[3].mean - 745) < 20)
  for (const p of points) assert.ok(p.lo <= p.mean && p.mean <= p.hi)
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

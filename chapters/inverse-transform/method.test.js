/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import {
  openUniform, triangularPdf, triangularCdf, triangularQuantile, distributions, inverseTransformSample,
  sampleSummary, histogram, discreteQuantile, geometricQuantile, geometricQuantileSearch, mixedCdf, mixedQuantile,
  truncatedQuantile, normalQuantileNewton, boxMuller, boxMullerSample, poissonByGaps, poissonKnuth,
  poissonInversion, poissonStream, countSummary, countFrequencies, knuthMeans
} from './method.js'

const VM = loadVM()
const seeded = seed => VM.sampling.seededRandom(seed)

test('triangularPdf: integrates to 1, peaks at the mode, zero outside', () => {
  // A density must have total mass 1; its peak is 2 / (b - a).
  const a = 0, b = 1, c = 0.25, m = 100000
  let total = 0
  for (let i = 0; i < m; i++) total += triangularPdf(a + (b - a) * (i + 0.5) / m, a, b, c) * (b - a) / m
  assert.ok(Math.abs(total - 1) < 1e-6)
  assert.ok(Math.abs(triangularPdf(c, a, b, c) - 2 / (b - a)) < 1e-12)
  assert.equal(triangularPdf(-0.1, a, b, c), 0)
  assert.equal(triangularPdf(1.1, a, b, c), 0)
})

test('triangular: the CDF is F(c) = (c - a) / (b - a) at the mode, and the quantile inverts it', () => {
  // The exercise's numbers for c = 1/4: F^{-1}(0.1) = sqrt(0.025) and the
  // median 1 - sqrt(3/8).
  assert.ok(Math.abs(triangularCdf(0.25, 0, 1, 0.25) - 0.25) < 1e-12)
  assert.ok(Math.abs(triangularQuantile(0.1, 0, 1, 0.25) - Math.sqrt(0.025)) < 1e-12)
  assert.ok(Math.abs(triangularQuantile(0.5, 0, 1, 0.25) - (1 - Math.sqrt(0.375))) < 1e-12)
  // A general triangle, on both sides of the mode.
  for (let i = 1; i < 100; i++) {
    const u = i / 100
    assert.ok(Math.abs(triangularCdf(triangularQuantile(u, -1, 3, 2), -1, 3, 2) - u) < 1e-12)
  }
})

test('distributions: each quantile inverts its CDF, the density is the CDF\'s derivative, the median is F^{-1}(1/2)', () => {
  for (const key of Object.keys(distributions)) {
    const d = distributions[key]
    for (let i = 1; i < 200; i++) {
      const u = i / 200
      // F(F^{-1}(u)) = u for a continuous, strictly increasing F.
      assert.ok(Math.abs(d.cdf(d.quantile(u)) - u) < 1e-9, `${key}: F(F^-1(${u}))`)
    }
    // f = F': a central difference of the CDF, away from the triangular's kink.
    for (const u of [0.1, 0.4, 0.6, 0.9]) {
      const x = d.quantile(u)
      const h = 1e-5
      const slope = (d.cdf(x + h) - d.cdf(x - h)) / (2 * h)
      assert.ok(Math.abs(slope - d.pdf(x)) < 1e-5, `${key}: F' = f at ${x}`)
    }
    assert.ok(Math.abs(d.quantile(0.5) - d.median) < 1e-9, `${key}: median`)
  }
})

test('openUniform: never returns 0', () => {
  // A source that returns 0 twice and then 0.25: the zeros are drawn again.
  const values = [0, 0, 0.25]
  let i = 0
  assert.equal(openUniform(() => values[i++]), 0.25)
})

test('inverseTransformSample: F(X) is uniform, and the sample mean is within 4 standard errors', () => {
  // If X = F^{-1}(U) has CDF F, the empirical CDF of the samples stays within
  // the Kolmogorov-Smirnov distance 1.95 / sqrt(n) of F (exceeded with
  // probability about 0.001).
  const n = 20000
  for (const key of Object.keys(distributions)) {
    const d = distributions[key]
    const sample = inverseTransformSample(seeded(7), d.quantile, n)
    const sorted = sample.xs.slice().sort((a, b) => a - b)
    let distance = 0
    for (let i = 0; i < n; i++) {
      const f = d.cdf(sorted[i])
      distance = Math.max(distance, Math.abs(f - i / n), Math.abs(f - (i + 1) / n))
    }
    assert.ok(distance < 1.95 / Math.sqrt(n), `${key}: KS distance ${distance}`)
  }
  // Exponential(1) has mean 1 and standard deviation 1.
  const exponential = inverseTransformSample(seeded(8), distributions.exponential.quantile, n)
  assert.ok(Math.abs(sampleSummary(exponential.xs, n).mean - 1) < 4 / Math.sqrt(n))
})

test('sampleSummary and histogram: small cases by hand', () => {
  const xs = [3, 1, 2, 10, 4]
  assert.deepEqual(sampleSummary(xs, 3), {n: 3, mean: 2, median: 2, max: 3})
  assert.deepEqual(sampleSummary(xs, 4), {n: 4, mean: 4, median: 2.5, max: 10})
  // Over [0, 4) in 2 bins: 1 falls in the first bin, 2 and 3 in the second,
  // 10 outside. Densities are count / (n * width) with n = 4.
  const bars = histogram(xs, 4, 0, 4, 2)
  assert.deepEqual(bars.centers, [1, 3])
  assert.deepEqual(bars.densities, [1 / 8, 2 / 8])
})

test('-ln U and -ln(1 - U) have correlation 1 - pi^2 / 6', () => {
  // E[ln U ln(1 - U)] = 2 - pi^2 / 6, and both are Exponential(1), so the
  // covariance (and the correlation) is 1 - pi^2 / 6 = -0.645.
  const rng = seeded(5)
  const n = 200000
  let sx = 0, sy = 0, sxy = 0
  for (let i = 0; i < n; i++) {
    const u = openUniform(rng)
    const x = -Math.log(u)
    const y = -Math.log(1 - u)
    sx += x
    sy += y
    sxy += x * y
  }
  const covariance = sxy / n - (sx / n) * (sy / n)
  assert.ok(Math.abs(covariance - (1 - Math.PI * Math.PI / 6)) < 0.02)
})

test('sqrt(U) and max(U1, U2) both have CDF x^2', () => {
  // Both have mean 2/3 and P(X <= 1/2) = 1/4. Standard errors at n = 50,000
  // are about 0.001 and 0.002.
  const rng = seeded(6)
  const n = 50000
  let rootSum = 0, maxSum = 0, rootBelow = 0, maxBelow = 0
  for (let i = 0; i < n; i++) {
    const root = Math.sqrt(rng())
    const max = Math.max(rng(), rng())
    rootSum += root
    maxSum += max
    if (root <= 0.5) rootBelow++
    if (max <= 0.5) maxBelow++
  }
  assert.ok(Math.abs(rootSum / n - 2 / 3) < 0.005)
  assert.ok(Math.abs(maxSum / n - 2 / 3) < 0.005)
  assert.ok(Math.abs(rootBelow / n - 0.25) < 0.01)
  assert.ok(Math.abs(maxBelow / n - 0.25) < 0.01)
})

test('discreteQuantile: returns x_i for F_{i-1} < u <= F_i', () => {
  const values = [1, 2, 3], probs = [0.2, 0.3, 0.5]
  assert.equal(discreteQuantile(0.1, values, probs), 1)
  assert.equal(discreteQuantile(0.2, values, probs), 1)
  assert.equal(discreteQuantile(0.21, values, probs), 2)
  assert.equal(discreteQuantile(0.5, values, probs), 2)
  assert.equal(discreteQuantile(0.51, values, probs), 3)
  assert.equal(discreteQuantile(0.999, values, probs), 3)
})

test('geometricQuantile: the closed form agrees with walking up the CDF', () => {
  // ceil(ln(1 - u) / ln(1 - p)) is min{k : 1 - (1 - p)^k >= u}.
  const rng = seeded(9)
  for (const p of [0.05, 1 / 6, 0.3, 0.9]) {
    for (let i = 0; i < 2000; i++) {
      const u = openUniform(rng)
      assert.equal(geometricQuantile(u, p), geometricQuantileSearch(u, p))
    }
  }
  // The exercise's die: u = 0.9 becomes 13 rolls, since (5/6)^12 > 0.1 > (5/6)^13.
  assert.equal(geometricQuantile(0.9, 1 / 6), 13)
})

test('mixedQuantile: F^{-1}(u) <= x exactly when u <= F(x)', () => {
  // The equivalence that makes the generalized inverse work, on a grid that
  // includes the jump at 0, the flat stretch [0, 1] and the height 0.3.
  for (let i = 1; i < 100; i++) {
    const u = i / 100
    for (let j = -10; j <= 50; j++) {
      const x = j / 20
      // Where u equals F(x) on the rising stretch (u = 0.44, x = 1.2), the
      // two sides are computed by different roundings; skip those ties.
      if (x > 1 && x < 2 && Math.abs(u - mixedCdf(x)) < 1e-12) continue
      assert.equal(mixedQuantile(u) <= x, u <= mixedCdf(x), `u = ${u}, x = ${x}`)
    }
  }
  // The jump collects every u <= 0.3; nothing lands inside the flat stretch.
  assert.equal(mixedQuantile(0.3), 0)
  assert.ok(mixedQuantile(0.3001) > 1)
})

test('truncatedQuantile: the exponential is memoryless, and the normal tail beyond 4 has the right mean', () => {
  // Exponential given X > a is a + a fresh exponential: a - ln(1 - u).
  const e = distributions.exponential
  for (const u of [0.1, 0.5, 0.9]) {
    assert.ok(Math.abs(truncatedQuantile(u, e.cdf, e.quantile, 5, Infinity) - (5 - Math.log(1 - u))) < 1e-8)
  }
  // Z given Z > 4 has mean phi(4) / (1 - Phi(4)) = 4.2256; its standard
  // deviation is about 0.21, so 4 standard errors at n = 20,000 is 0.006.
  const z = distributions.normal
  const rng = seeded(10)
  const n = 20000
  let sum = 0
  for (let i = 0; i < n; i++) {
    const x = truncatedQuantile(openUniform(rng), z.cdf, z.quantile, 4, Infinity)
    assert.ok(x > 4)
    sum += x
  }
  const mean = VM.distributions.normalPdf(4, 0, 1) / VM.distributions.normalCdf(-4)
  assert.ok(Math.abs(sum / n - mean) < 0.006)
  // The exercise's median, Phi^{-1}(1 - (1 - Phi(4)) / 2) = 4.16.
  assert.ok(Math.abs(truncatedQuantile(0.5, z.cdf, z.quantile, 4, Infinity) - 4.1611) < 1e-3)
})

test('normalQuantileNewton: converges to the library quantile, in the step counts the page quotes', () => {
  // Newton from 0 increases to the root for u > 1/2 (Phi is concave there).
  const expected = [[0.6, 4], [0.9, 6], [0.975, 8], [0.999, 11], [1 - 1e-6, 18]]
  for (const [u, steps] of expected) {
    const result = normalQuantileNewton(u)
    assert.ok(Math.abs(result.x - VM.distributions.normalQuantile(u)) < 1e-9, `u = ${u}`)
    assert.equal(result.steps, steps, `steps at u = ${u}`)
  }
  // By symmetry, the lower tail mirrors the upper one.
  assert.ok(Math.abs(normalQuantileNewton(0.025).x + 1.959964) < 1e-6)
})

test('boxMuller: two independent standard normals', () => {
  // The radius is sqrt(-2 ln(1 - u1)): u1 = 1/2 gives sqrt(2 ln 2), the
  // median radius, at angle 2 pi u2.
  const [x, y] = boxMuller(0.5, 0.25)
  assert.ok(Math.abs(x) < 1e-12)
  assert.ok(Math.abs(y - Math.sqrt(2 * Math.log(2))) < 1e-12)

  // Means 0, variances 1, covariance 0, P(X <= 1) = Phi(1), each within 4
  // standard errors at n = 100,000 (about 0.013 for the variances).
  const n = 100000
  const s = boxMullerSample(seeded(2), n)
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, below = 0
  for (let i = 0; i < n; i++) {
    sx += s.xs[i]
    sy += s.ys[i]
    sxx += s.xs[i] * s.xs[i]
    syy += s.ys[i] * s.ys[i]
    sxy += s.xs[i] * s.ys[i]
    if (s.xs[i] <= 1) below++
  }
  assert.ok(Math.abs(sx / n) < 0.013)
  assert.ok(Math.abs(sy / n) < 0.013)
  assert.ok(Math.abs(sxx / n - 1) < 0.018)
  assert.ok(Math.abs(syy / n - 1) < 0.018)
  assert.ok(Math.abs(sxy / n) < 0.013)
  assert.ok(Math.abs(below / n - VM.distributions.normalCdf(1)) < 0.005)
})

test('poissonByGaps: mean and variance are the rate, and a count of N uses N + 1 uniforms', () => {
  for (const rate of [0.5, 4, 20]) {
    const n = 20000
    const rng = seeded(1)
    const runs = [], counts = []
    for (let i = 0; i < n; i++) {
      runs.push(poissonByGaps(rng, rate))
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
    const stream = poissonStream(seeded(2), rate, n)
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
  const a = seeded(3), b = seeded(3)
  for (let i = 0; i < 20000; i++) {
    const gaps = poissonByGaps(a, 4)
    const knuth = poissonKnuth(b, 4)
    assert.equal(knuth.count, gaps.count)
    assert.equal(knuth.uniforms, gaps.uniforms)
  }
})

test('poissonInversion: the frequencies match the Poisson probabilities', () => {
  const rng = seeded(4)
  const n = 50000
  const counts = []
  for (let i = 0; i < n; i++) counts.push(poissonInversion(openUniform(rng), 4))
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
  const points = knuthMeans(seeded(11), [200, 600, 1000, 1500], 40)
  // Below: the mean of 40 Poisson(rate) counts, standard error sqrt(rate / 40).
  assert.ok(Math.abs(points[0].mean - 200) < 4 * Math.sqrt(200 / 40))
  assert.ok(Math.abs(points[1].mean - 600) < 4 * Math.sqrt(600 / 40))
  // Above: about 745 at both rates, far below the true means.
  assert.ok(Math.abs(points[2].mean - 745) < 20)
  assert.ok(Math.abs(points[3].mean - 745) < 20)
  for (const p of points) assert.ok(p.lo <= p.mean && p.mean <= p.hi)
})

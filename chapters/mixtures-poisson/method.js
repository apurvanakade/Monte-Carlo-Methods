/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/mixtures-poisson/index.qmd: samplers that run
// the random experiment a distribution comes from, instead of inverting its
// CDF. Mixtures of normals, the composition method for a polynomial density,
// and Poisson counts from exponential gaps, with Knuth's product. Imported by
// the page's OJS cells and by method.test.js. Pure functions of numbers and a
// random source `rng` (a function returning uniforms on [0, 1), e.g. from
// VM.sampling.seededRandom); the library is read only as globalThis.VM; no
// DOM, no OJS.

// A uniform on (0, 1]: 1 - rng(), so that its logarithm is finite.
function positiveUniform(rng) {
  return 1 - rng()
}

// A standard normal by the Box-Muller transform, from two uniforms.
function standardNormal(rng) {
  const radius = Math.sqrt(-2 * Math.log(positiveUniform(rng)))
  return radius * Math.cos(2 * Math.PI * rng())
}

// ---------------------------------------------------------------------------
// Mixtures

// The density sum_i weights[i] N(means[i], sds[i]^2) at x.
export function mixtureDensity(x, weights, means, sds) {
  const VM = globalThis.VM
  let sum = 0
  for (let i = 0; i < weights.length; i++) sum += weights[i] * VM.distributions.normalPdf(x, means[i], sds[i] * sds[i])
  return sum
}

// The moments of a mixture with the given component weights, means and
// standard deviations: mean sum w_i mu_i, and variance = within + between,
// within = sum w_i sd_i^2 and between = sum w_i (mu_i - mean)^2.
export function mixtureMoments(weights, means, sds) {
  let mean = 0
  for (let i = 0; i < weights.length; i++) mean += weights[i] * means[i]
  let within = 0, between = 0
  for (let i = 0; i < weights.length; i++) {
    within += weights[i] * sds[i] * sds[i]
    between += weights[i] * (means[i] - mean) * (means[i] - mean)
  }
  return {mean, within, between, variance: within + between}
}

// The moments of the weighted sum sum_i weights[i] X_i of independent
// X_i ~ N(means[i], sds[i]^2), which is normal: mean sum w_i mu_i, variance
// sum w_i^2 sd_i^2. Not the mixture.
export function weightedSumMoments(weights, means, sds) {
  let mean = 0, variance = 0
  for (let i = 0; i < weights.length; i++) {
    mean += weights[i] * means[i]
    variance += weights[i] * weights[i] * sds[i] * sds[i]
  }
  return {mean, variance}
}

// The index i with probability weights[i], from one uniform u: the first i
// whose cumulative weight exceeds u.
export function pickLabel(u, weights) {
  let cumulative = 0
  for (let i = 0; i < weights.length - 1; i++) {
    cumulative += weights[i]
    if (u < cumulative) return i
  }
  return weights.length - 1
}

// `count` samples of the two-component mixture w N(-d/2, 1) + (1 - w) N(d/2, 1),
// each from three uniforms: one for the label (0 for the left component,
// with probability w), two for a standard normal z, and x = z -+ d/2. The
// uniforms do not depend on w or d, so with the same seed a new w only
// relabels points and a new d only shifts them.
export function twoNormalMixtureSample(rng, w, d, count) {
  const xs = [], labels = []
  for (let i = 0; i < count; i++) {
    const label = pickLabel(rng(), [w, 1 - w])
    const z = standardNormal(rng)
    labels.push(label)
    if (label === 0) xs.push(z - d / 2)
    else xs.push(z + d / 2)
  }
  return {xs, labels}
}

// The density of the mixture in twoNormalMixtureSample, its two weighted
// parts, and the density of the weighted sum w X_1 + (1 - w) X_2 of
// independent X_1 ~ N(-d/2, 1), X_2 ~ N(d/2, 1), at steps + 1 points of
// [lo, hi].
export function twoNormalCurves(w, d, lo, hi, steps) {
  const VM = globalThis.VM
  const weights = [w, 1 - w], means = [-d / 2, d / 2], sds = [1, 1]
  const sum = weightedSumMoments(weights, means, sds)
  const xs = [], mixture = [], left = [], right = [], weightedSum = []
  for (let i = 0; i <= steps; i++) {
    const x = lo + (hi - lo) * i / steps
    xs.push(x)
    left.push(w * VM.distributions.normalPdf(x, means[0], 1))
    right.push((1 - w) * VM.distributions.normalPdf(x, means[1], 1))
    mixture.push(left[i] + right[i])
    weightedSum.push(VM.distributions.normalPdf(x, sum.mean, sum.variance))
  }
  return {xs, mixture, left, right, weightedSum}
}

// The number of local maxima of the values ys of a curve.
export function countModes(ys) {
  let modes = 0
  for (let i = 1; i < ys.length - 1; i++) {
    if (ys[i] > ys[i - 1] && ys[i] >= ys[i + 1]) modes++
  }
  return modes
}

// ---------------------------------------------------------------------------
// Composition

// The density sum_i coeffs[i] x^i on [0, 1] (coeffs[i] >= 0) as a mixture:
// weight coeffs[i] / (i + 1) on the density (i + 1) x^i of Beta(i + 1, 1).
export function compositionWeights(coeffs) {
  const weights = []
  for (let i = 0; i < coeffs.length; i++) weights.push(coeffs[i] / (i + 1))
  return weights
}

// `count` samples of the density sum_i coeffs[i] x^i on [0, 1] by
// composition: a label i with the weights of compositionWeights, then the
// largest of i + 1 uniforms, which is Beta(i + 1, 1). labels[j] is sample j's
// label; `uniforms` counts every uniform used.
export function compositionSample(rng, coeffs, count) {
  const weights = compositionWeights(coeffs)
  const xs = [], labels = []
  let uniforms = 0
  for (let j = 0; j < count; j++) {
    const label = pickLabel(rng(), weights)
    let largest = 0
    for (let k = 0; k <= label; k++) largest = Math.max(largest, rng())
    uniforms += label + 2
    xs.push(largest)
    labels.push(label)
  }
  return {xs, labels, uniforms}
}

// ---------------------------------------------------------------------------
// Poisson counts

// A Poisson(rate) count as the number of arrivals in [0, 1] when the gaps
// between arrivals are independent Exponential(rate), each -ln(U) / rate with
// U uniform on (0, 1]. Returns the count, the arrival times, and the number
// of uniforms used (count + 1).
export function poissonByGaps(rng, rate) {
  const times = []
  let time = 0
  let uniforms = 0
  for (;;) {
    time += -Math.log(1 - rng()) / rate
    uniforms++
    if (time > 1) return {count: times.length, times, uniforms}
    times.push(time)
  }
}

// Knuth's version of the same sampler: multiply uniforms until the product
// drops to exp(-rate) or below, with no logarithm in the loop. For rate above
// about 745, exp(-rate) is 0 in double precision, and the loop then runs
// until the product itself underflows: the count returned is wrong.
export function poissonKnuth(rng, rate) {
  const limit = Math.exp(-rate)
  let product = 1
  let uniforms = 0
  for (;;) {
    product *= 1 - rng()
    uniforms++
    if (product <= limit) return {count: uniforms - 1, uniforms}
  }
}

// Poisson(rate) by the inverse transform, from one uniform u: walk up the
// CDF, using P(N = k + 1) = P(N = k) * rate / (k + 1).
export function poissonInversion(u, rate) {
  let k = 0
  let mass = Math.exp(-rate)
  let cumulative = mass
  while (cumulative < u) {
    k++
    mass *= rate / k
    cumulative += mass
    // Past the bulk the masses fall below rounding, and the sum can stall
    // just under u.
    if (mass === 0 && k > rate) break
  }
  return k
}

// One long stream of arrivals with exponential gaps, for the app: the arrival
// times up to time `end` (a whole number), and counts[m], the number of
// arrivals in [m, m + 1). Gaps run across the whole numbers; since they are
// memoryless, the counts are still independent Poisson(rate) samples.
export function poissonStream(rng, rate, end) {
  const times = [], counts = []
  for (let m = 0; m < end; m++) counts.push(0)
  let time = -Math.log(1 - rng()) / rate
  while (time < end) {
    times.push(time)
    counts[Math.floor(time)]++
    time += -Math.log(1 - rng()) / rate
  }
  return {times, counts}
}

// The mean, variance (dividing by n), fraction of zeros and largest of a
// list of counts.
export function countSummary(counts) {
  const n = counts.length
  let sum = 0, sumSquares = 0, zeros = 0, max = 0
  for (const c of counts) {
    sum += c
    sumSquares += c * c
    if (c === 0) zeros++
    max = Math.max(max, c)
  }
  const mean = sum / n
  return {n, mean, variance: sumSquares / n - mean * mean, zeroFraction: zeros / n, max}
}

// The fraction of `counts` equal to each k = 0, ..., max.
export function countFrequencies(counts, max) {
  const frequencies = []
  for (let k = 0; k <= max; k++) frequencies.push(0)
  for (const c of counts) {
    if (c <= max) frequencies[c] += 1 / counts.length
  }
  return frequencies
}

// The mean of `samples` counts from Knuth's sampler at each rate, with the
// 10% and 90% quantiles of the counts (lo, hi).
export function knuthMeans(rng, rates, samples) {
  const points = []
  for (const rate of rates) {
    const counts = []
    let sum = 0
    for (let i = 0; i < samples; i++) {
      const count = poissonKnuth(rng, rate).count
      counts.push(count)
      sum += count
    }
    counts.sort((a, b) => a - b)
    points.push({
      rate, mean: sum / samples,
      lo: counts[Math.floor(0.1 * (samples - 1))],
      hi: counts[Math.ceil(0.9 * (samples - 1))]
    })
  }
  return points
}

// ---------------------------------------------------------------------------
// Histograms

// A histogram of the first `count` of xs over `bins` equal bins of [lo, hi],
// split by label: parts[k][i] is the density contributed to bin i by the
// samples with labels[j] === k (count / (total count * bin width)), so the
// parts stack to a histogram of total area 1. Samples outside [lo, hi] go to
// the end bins. Without labels there is one part.
export function stackedHistogram(xs, labels, count, parts, lo, hi, bins) {
  const width = (hi - lo) / bins
  const densities = []
  for (let k = 0; k < parts; k++) densities.push(new Array(bins).fill(0))
  for (let j = 0; j < count; j++) {
    let bin = Math.floor((xs[j] - lo) / width)
    if (!(bin >= 0)) bin = 0
    if (bin > bins - 1) bin = bins - 1
    let k = 0
    if (labels) k = labels[j]
    densities[k][bin] += 1 / (count * width)
  }
  const edges = [], centers = []
  for (let i = 0; i <= bins; i++) edges.push(lo + i * width)
  for (let i = 0; i < bins; i++) centers.push(lo + (i + 0.5) * width)
  return {edges, centers, width, parts: densities}
}

// The mean and variance (dividing by count - 1) of the first `count` of xs.
export function sampleMoments(xs, count) {
  let sum = 0
  for (let j = 0; j < count; j++) sum += xs[j]
  const mean = sum / count
  let squares = 0
  for (let j = 0; j < count; j++) squares += (xs[j] - mean) * (xs[j] - mean)
  return {mean, variance: squares / (count - 1)}
}

/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/other-distributions/index.qmd: samplers that
// run the random experiment a distribution comes from, instead of inverting
// its CDF. Beta variables as order statistics of uniforms and as ratios of
// gamma variables, mixtures of normals, and the composition method for a
// polynomial density. Imported by the page's OJS cells and by method.test.js.
// Pure functions of numbers and a random source `rng` (a function returning
// uniforms on [0, 1), e.g. from VM.sampling.seededRandom); the library is
// read only as globalThis.VM; no DOM, no OJS.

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
// The Beta distribution

// The mean a / (a + b) and variance a b / ((a + b)^2 (a + b + 1)) of Beta(a, b).
export function betaMoments(a, b) {
  const mean = a / (a + b)
  const variance = a * b / ((a + b) * (a + b) * (a + b + 1))
  return {mean, variance, sd: Math.sqrt(variance)}
}

// The CDF of Beta(a, b) for integers a, b as a binomial tail: with
// n = a + b - 1, the probability that at least a of n uniforms are below x.
export function betaCdfBinomial(x, a, b) {
  const VM = globalThis.VM
  const n = a + b - 1
  let sum = 0
  for (let i = a; i <= n; i++) sum += VM.distributions.binomialPmf(i, n, x)
  return sum
}

// One experiment: n = a + b - 1 uniforms, sorted. Its a-th smallest,
// sorted[a - 1], is a Beta(a, b) sample (a, b positive integers).
export function sortedUniforms(rng, n) {
  const us = []
  for (let i = 0; i < n; i++) us.push(rng())
  us.sort((x, y) => x - y)
  return us
}

// `count` Beta(a, b) samples by order statistics, for positive integers a, b:
// each is the a-th smallest of a + b - 1 fresh uniforms. `first` is the first
// experiment's uniforms, sorted, for drawing.
export function orderStatisticSamples(rng, a, b, count) {
  const n = a + b - 1
  const samples = []
  let first = []
  for (let i = 0; i < count; i++) {
    const us = sortedUniforms(rng, n)
    if (i === 0) first = us
    samples.push(us[a - 1])
  }
  return {samples, first, uniformsPerSample: n}
}

// One Beta(a, b) sample as a ratio of gamma variables, for positive integers
// a, b, from a + b uniforms: G_a / (G_a + G_b) with G_a = -ln(U_1 ... U_a).
// Computed twice from the same uniforms:
//   product: ln(U_1 ... U_a) / ln(U_1 ... U_{a+b}), two logarithms. The long
//            product underflows to 0 once a + b is in the hundreds, and the
//            ratio is then 0 (or NaN when the short product is 0 too);
//   logSum:  the same ratio with each logarithm taken before adding, a + b
//            logarithms, which cannot underflow.
export function gammaRatioPair(rng, a, b) {
  let product = 1
  let logSum = 0
  for (let i = 0; i < a; i++) {
    const u = positiveUniform(rng)
    product *= u
    logSum += Math.log(u)
  }
  const topProduct = product
  const topLogSum = logSum
  for (let i = 0; i < b; i++) {
    const u = positiveUniform(rng)
    product *= u
    logSum += Math.log(u)
  }
  return {product: Math.log(topProduct) / Math.log(product), logSum: topLogSum / logSum}
}

// `count` gamma-ratio samples of Beta(a, b) by both formulas of
// gammaRatioPair. `broken` counts the product-formula samples that are 0 or
// not a number, which a Beta variable never is.
export function gammaRatioSamples(rng, a, b, count) {
  const product = [], logSum = []
  let broken = 0
  for (let i = 0; i < count; i++) {
    const pair = gammaRatioPair(rng, a, b)
    product.push(pair.product)
    logSum.push(pair.logSum)
    if (!(pair.product > 0)) broken++
  }
  return {product, logSum, broken, uniformsPerSample: a + b}
}

// The fraction of `count` products of n uniforms that underflow to exactly 0
// in double precision.
export function productUnderflowRate(rng, n, count) {
  let zeros = 0
  for (let i = 0; i < count; i++) {
    let product = 1
    for (let j = 0; j < n; j++) product *= positiveUniform(rng)
    if (product === 0) zeros++
  }
  return zeros / count
}

// productUnderflowRate at each n in `sizes`, with the prediction
// P(Gamma(n) > 1075 ln 2): -ln of the product is a sum of n Exp(1) variables,
// and a double rounds to 0 below 2^-1075.
export function underflowStudy(rng, sizes, count) {
  const VM = globalThis.VM
  const threshold = 1075 * Math.LN2
  const points = []
  for (const n of sizes) {
    points.push({n, rate: productUnderflowRate(rng, n, count), predicted: VM.distributions.regularizedGamma(n, threshold).upper})
  }
  return points
}

// `count` Beta(a, b) samples for half-integer parameters a = twoA / 2 and
// b = twoB / 2: G_a / (G_a + G_b), where G_a is a sum of twoA independent
// Z^2 / 2, Z standard normal, each of which is Gamma(1/2).
export function halfIntegerBetaSamples(rng, twoA, twoB, count) {
  const samples = []
  for (let i = 0; i < count; i++) {
    let top = 0
    for (let j = 0; j < twoA; j++) {
      const z = standardNormal(rng)
      top += z * z / 2
    }
    let rest = 0
    for (let j = 0; j < twoB; j++) {
      const z = standardNormal(rng)
      rest += z * z / 2
    }
    samples.push(top / (top + rest))
  }
  return samples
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

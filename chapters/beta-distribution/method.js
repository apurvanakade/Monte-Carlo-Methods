/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/beta-distribution/index.qmd: two experiments
// that end in a Beta distribution. Beta variables as order statistics of
// uniforms, and as ratios of gamma variables (sums of exponentials, or of
// squared normals for half-integer parameters). Imported by the page's OJS
// cells and by method.test.js. Pure functions of numbers and a random source
// `rng` (a function returning uniforms on [0, 1), e.g. from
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

/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the discrete samplers against the distributions they should
// produce and the chapter's cost formulas, with fixed seeds and the
// installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import {
  examples, zipf, harmonic, searchOrder, cumulative, linearSearch, binarySearch, expectedLinearCost, expectedBinaryCost, entropy,
  inversionSample, largestFrequencyError, aliasTable, aliasProbabilities, aliasDraw, aliasSample, shuffledOrder, sizes, zipfSearchCosts,
  binomialBernoulli, binomialFromZero, binomialMode, binomialFromMode, binomialModeCost, geometricTrials, geometricInverse,
  binomialGeometric, binomialCosts, growthFit
} from './method.js'

const VM = loadVM()

// Pearson's chi-square statistic of counts against probabilities.
function chiSquare(counts, probs, n) {
  let total = 0
  for (let k = 0; k < probs.length; k++) {
    if (probs[k] > 0) total += (counts[k] - n * probs[k]) ** 2 / (n * probs[k])
  }
  return total
}

// The mean and the standard deviation of a list.
function moments(values) {
  const s = VM.distributions.sampleStats(values)
  return {mean: s.mean, sd: s.sd}
}

test('examples and zipf: probabilities are positive and sum to 1', () => {
  for (const key of Object.keys(examples)) {
    let total = 0
    for (const p of examples[key].probs) {
      assert.ok(p > 0, key)
      total += p
    }
    assert.ok(Math.abs(total - 1) < 1e-12, key)
  }
  const z = zipf(1000)
  let total = 0
  for (const p of z) total += p
  assert.ok(Math.abs(total - 1) < 1e-12)
  // p_k is proportional to 1 / k, so p_1 / p_10 = 10 and p_1 = 1 / H_n.
  assert.ok(Math.abs(z[0] / z[9] - 10) < 1e-9)
  assert.ok(Math.abs(z[0] - 1 / harmonic(1000)) < 1e-12)
})

test('searchOrder: sorts by probability, ties in the given order', () => {
  const p = examples.die.probs
  assert.deepEqual(searchOrder(p, 'given'), [0, 1, 2, 3, 4, 5])
  assert.deepEqual(searchOrder(p, 'decreasing'), [2, 5, 3, 0, 4, 1])
  assert.deepEqual(searchOrder(p, 'increasing'), [1, 0, 4, 3, 5, 2])
})

test('linearSearch and binarySearch: both find the smallest i with u <= F_i', () => {
  // Brute force: the definition itself, on a distribution with unequal pieces.
  const cdf = cumulative(zipf(37))
  assert.equal(cdf[36], 1)
  const rng = VM.sampling.seededRandom(5)
  for (let t = 0; t < 2000; t++) {
    const u = rng()
    let expected = 0
    while (u > cdf[expected]) expected++
    const linear = linearSearch(cdf, u)
    const binary = binarySearch(cdf, u)
    assert.equal(linear.index, expected)
    assert.equal(binary.index, expected)
    // A linear search that stops at piece i (from 0) has examined i + 1.
    assert.equal(linear.comparisons, expected + 1)
    // Bisection of 37 candidates takes floor(log2 37) = 5 or 6 comparisons.
    assert.ok(binary.comparisons === 5 || binary.comparisons === 6)
  }
  // A boundary belongs to the piece on its left.
  assert.equal(linearSearch([0.2, 0.5, 1], 0.2).index, 0)
  assert.equal(binarySearch([0.2, 0.5, 1], 0.2).index, 0)
  assert.equal(binarySearch([0.2, 0.5, 1], 0.5).index, 1)
})

test('expected costs: the closed forms the chapter quotes', () => {
  // 1(0.2) + 2(0.3) + 3(0.5) = 2.3, and 1(0.5) + 2(0.3) + 3(0.2) = 1.7.
  assert.ok(Math.abs(expectedLinearCost([0.2, 0.3, 0.5]) - 2.3) < 1e-12)
  assert.ok(Math.abs(expectedLinearCost([0.5, 0.3, 0.2]) - 1.7) < 1e-12)
  // The loaded die: 3.7 as given, 2.45 in decreasing and 4.55 in increasing order.
  const die = examples.die.probs
  const decreasing = [], increasing = []
  for (const k of searchOrder(die, 'decreasing')) decreasing.push(die[k])
  for (const k of searchOrder(die, 'increasing')) increasing.push(die[k])
  assert.ok(Math.abs(expectedLinearCost(die) - 3.7) < 1e-12)
  assert.ok(Math.abs(expectedLinearCost(decreasing) - 2.45) < 1e-12)
  assert.ok(Math.abs(expectedLinearCost(increasing) - 4.55) < 1e-12)
  // Reversing the order turns position i into n + 1 - i.
  assert.ok(Math.abs(expectedLinearCost(decreasing) + expectedLinearCost(increasing) - 7) < 1e-12)
  // n equally likely outcomes: (n + 1) / 2.
  assert.ok(Math.abs(expectedLinearCost(examples.fair.probs) - 3.5) < 1e-12)
  // Zipf in decreasing order: the sum of k / (k H_n) is n / H_n, 8271 at n = 100,000.
  const n = 100000
  const z = zipf(n)
  assert.ok(Math.abs(expectedLinearCost(z) - n / harmonic(n)) < 1e-6)
  assert.equal(Math.round(n / harmonic(n)), 8271)
  // Binary search: between floor(log2 n) = 16 and ceil(log2 n) = 17 comparisons.
  const binary = expectedBinaryCost(z)
  assert.ok(binary > 16 && binary < 17, `binary ${binary}`)
  // Pieces 1/2, 1/4, ..., 2^-20, 2^-20: the sum of P(C > k) = 2^-k over
  // k = 0, ..., 20 is 2 - 2^-20.
  const halves = []
  for (let i = 1; i <= 20; i++) halves.push(2 ** -i)
  halves.push(2 ** -20)
  assert.ok(Math.abs(expectedLinearCost(halves) - (2 - 2 ** -20)) < 1e-12)
  // Entropy: a fair die has log2 6 bits, and 1/2, 1/4, ..., 1/32, 1/32 has 31/16.
  assert.ok(Math.abs(entropy(examples.fair.probs) - Math.log2(6)) < 1e-12)
  assert.ok(Math.abs(entropy(examples.halving.probs) - 31 / 16) < 1e-12)
})

test('inversionSample: frequencies match the probabilities in every order, and the points do not move', () => {
  const probs = examples.die.probs
  const n = 5000
  const given = inversionSample(VM.sampling.seededRandom(1), probs, 'given', n)
  for (const order of ['given', 'decreasing', 'increasing']) {
    const s = inversionSample(VM.sampling.seededRandom(1), probs, order, n)
    // Equal seeds give the same uniform numbers whatever the order.
    assert.deepEqual(s.us, given.us)
    // The pieces tile [0, 1] and have the outcomes' probabilities as lengths.
    assert.equal(s.pieces[0].lo, 0)
    assert.equal(s.pieces[5].hi, 1)
    for (let j = 0; j < 6; j++) {
      assert.ok(Math.abs(s.pieces[j].hi - s.pieces[j].lo - probs[s.pieces[j].outcome]) < 1e-12)
      if (j > 0) assert.equal(s.pieces[j].lo, s.pieces[j - 1].hi)
    }
    const counts = []
    let total = 0
    for (let k = 0; k < 6; k++) {
      counts.push(s.counts[k][n])
      total += s.counts[k][n]
    }
    assert.equal(total, n)
    // Chi-square with 5 degrees of freedom: its 99.9% point is 20.5.
    assert.ok(chiSquare(counts, probs, n) < 20.5, `${order}: chi-square ${chiSquare(counts, probs, n)}`)
    const worst = largestFrequencyError(counts, probs, n)
    assert.ok(worst.error < 4 * Math.sqrt(0.25 / n))
    // The outcome it names is the one with that gap.
    assert.equal(Math.abs(counts[worst.outcome] / n - probs[worst.outcome]), worst.error)
    // Mean pieces examined: within 4 standard errors of sum of i p_i. A
    // position lies in 1..6, so its standard deviation is at most 2.5.
    const ordered = []
    for (const piece of s.pieces) ordered.push(probs[piece.outcome])
    const mean = s.comparisons[n] / n
    assert.ok(Math.abs(mean - expectedLinearCost(ordered)) < 4 * 2.5 / Math.sqrt(n), `${order}: mean ${mean}`)
  }
})

test('aliasTable: the table reproduces the distribution exactly', () => {
  // The hand computation of the chapter: columns of 0.2, 0.3, 0.5 times 3.
  const three = aliasTable(examples.three.probs)
  assert.deepEqual(three.alias, [2, 2, 2])
  assert.ok(Math.abs(three.keep[0] - 0.6) < 1e-12 && Math.abs(three.keep[1] - 0.9) < 1e-12 && three.keep[2] === 1)
  // A uniform distribution needs no aliases.
  assert.deepEqual(aliasTable(examples.fair.probs).alias, [0, 1, 2, 3, 4, 5])
  const cases = [examples.three.probs, examples.die.probs, examples.fair.probs, examples.halving.probs, zipf(1000)]
  for (const probs of cases) {
    const table = aliasTable(probs)
    const implied = aliasProbabilities(table)
    for (let i = 0; i < probs.length; i++) {
      assert.ok(table.keep[i] >= 0 && table.keep[i] <= 1 + 1e-12)
      // Column heights add up to n p_i: the table is the same distribution.
      assert.ok(Math.abs(implied[i] - probs[i]) < 1e-12)
    }
  }
})

test('aliasDraw and aliasSample: frequencies match the probabilities', () => {
  const probs = examples.die.probs
  const table = aliasTable(probs)
  const n = 5000
  // One uniform number per sample.
  const rng = VM.sampling.seededRandom(2)
  const counts = [0, 0, 0, 0, 0, 0]
  for (let i = 0; i < n; i++) counts[aliasDraw(table, rng())]++
  assert.ok(chiSquare(counts, probs, n) < 20.5, `one uniform: chi-square ${chiSquare(counts, probs, n)}`)
  // aliasDraw on a grid of u reproduces the probabilities to the grid's width.
  const grid = [0, 0, 0, 0, 0, 0]
  for (let i = 0; i < 60000; i++) grid[aliasDraw(table, (i + 0.5) / 60000)]++
  for (let k = 0; k < 6; k++) assert.ok(Math.abs(grid[k] / 60000 - probs[k]) < 1e-3)
  // The app's two-uniform sample: points in the 6 by 1 rectangle.
  const s = aliasSample(VM.sampling.seededRandom(1), table, n)
  const appCounts = []
  for (let k = 0; k < 6; k++) appCounts.push(s.counts[k][n])
  for (let i = 0; i < n; i++) {
    assert.ok(s.xs[i] >= 0 && s.xs[i] < 6 && s.ys[i] >= 0 && s.ys[i] < 1)
    const column = Math.floor(s.xs[i])
    if (s.ys[i] < table.keep[column]) assert.equal(s.outcomes[i], column)
    else assert.equal(s.outcomes[i], table.alias[column])
  }
  // A sample returns an alias with probability sum of (1 - keep_j) / n, 0.3
  // for the loaded die: a fraction within 4 standard errors of it.
  let aliasProbability = 0
  for (let j = 0; j < 6; j++) aliasProbability += (1 - table.keep[j]) / 6
  assert.ok(Math.abs(aliasProbability - 0.3) < 1e-12)
  assert.ok(Math.abs(s.aliased[n] / n - 0.3) < 4 * Math.sqrt(0.21 / n), `aliased ${s.aliased[n]}`)
  assert.ok(chiSquare(appCounts, probs, n) < 20.5, `two uniforms: chi-square ${chiSquare(appCounts, probs, n)}`)
})

test('shuffledOrder and sizes', () => {
  const order = shuffledOrder(VM.sampling.seededRandom(3), 100)
  const sorted = order.slice().sort((a, b) => a - b)
  for (let i = 0; i < 100; i++) assert.equal(sorted[i], i)
  assert.deepEqual(sizes(1000, 2), [10, 32, 100, 316, 1000])
})

test('zipfSearchCosts: simulated costs agree with their expectations', () => {
  // The page's seed and settings.
  const points = zipfSearchCosts(VM.sampling.seededRandom(11), sizes(1e5), 10, 2000)
  for (const p of points) {
    assert.ok(Math.abs(p.sortedExact - p.n / harmonic(p.n)) < 1e-6)
    // 20,000 samples: the sorted cost has relative standard deviation about
    // sqrt(H_n / 2) < 2.5, so its mean is within 4 * 2.5 / sqrt(20000) = 7%.
    assert.ok(Math.abs(p.sorted / p.sortedExact - 1) < 0.07, `n = ${p.n}: sorted ${p.sorted}`)
    // Over random orders the position is uniform, mean (n + 1) / 2; with only
    // 10 orders the heaviest outcome's position dominates: p_1 * n / sqrt(12)
    // / sqrt(10) is under 6% of (n + 1) / 2 for n = 10, and 4 of those is 25%.
    assert.ok(Math.abs(p.unsorted / p.unsortedExact - 1) < 0.25, `n = ${p.n}: unsorted ${p.unsorted}`)
    assert.ok(Math.abs(p.binary - p.binaryExact) < 0.05, `n = ${p.n}: binary ${p.binary}`)
    assert.ok(p.binaryExact <= Math.ceil(Math.log2(p.n)))
    assert.equal(p.alias, 1)
  }
  // The unsorted cost grows like n; the sorted one like n / log n, a fitted
  // order a little under 1.
  assert.ok(Math.abs(growthFit(points, 'unsorted').order - 1) < 0.05)
  const sortedOrder = growthFit(points, 'sorted').order
  assert.ok(sortedOrder > 0.8 && sortedOrder < 0.95, `sorted order ${sortedOrder}`)
})

test('binomial samplers: each has mean n p and variance n p q', () => {
  const n = 40, p = 0.3, draws = 4000
  const mean = n * p
  const sd = Math.sqrt(n * p * (1 - p))
  const rng = VM.sampling.seededRandom(4)
  const samples = {trials: [], zero: [], mode: [], gaps: []}
  let gapUniforms = 0
  for (let i = 0; i < draws; i++) {
    const trial = binomialBernoulli(rng, n, p)
    assert.equal(trial.uniforms, n)
    samples.trials.push(trial.value)
    const u = rng()
    const zero = binomialFromZero(u, n, p)
    // A search from 0 that stops at k has examined k + 1 pieces.
    assert.equal(zero.comparisons, zero.value + 1)
    samples.zero.push(zero.value)
    samples.mode.push(binomialFromMode(u, n, p).value)
    const gaps = binomialGeometric(rng, n, p)
    assert.equal(gaps.uniforms, gaps.value + 1)
    gapUniforms += gaps.uniforms
    samples.gaps.push(gaps.value)
  }
  for (const key of Object.keys(samples)) {
    const m = moments(samples[key])
    // The mean within 4 standard errors; the sample SD of 4000 draws has
    // relative error about 1 / sqrt(8000) = 1.1%, so within 6%.
    assert.ok(Math.abs(m.mean - mean) < 4 * sd / Math.sqrt(draws), `${key}: mean ${m.mean}`)
    assert.ok(Math.abs(m.sd / sd - 1) < 0.06, `${key}: sd ${m.sd}`)
  }
  // The gap method uses X + 1 geometric draws, n p + 1 = 13 on average.
  assert.ok(Math.abs(gapUniforms / draws - (mean + 1)) < 4 * sd / Math.sqrt(draws))
})

test('binomialFromZero and binomialFromMode: the exact distribution, by brute force over u', () => {
  // On a fine grid of u, each search returns k for a fraction P(X = k) of the grid.
  const n = 12, p = 0.3, grid = 200000
  const zero = [], mode = []
  for (let k = 0; k <= n; k++) {
    zero.push(0)
    mode.push(0)
  }
  let modeComparisons = 0
  for (let i = 0; i < grid; i++) {
    const u = (i + 0.5) / grid
    zero[binomialFromZero(u, n, p).value]++
    const found = binomialFromMode(u, n, p)
    mode[found.value]++
    modeComparisons += found.comparisons
  }
  for (let k = 0; k <= n; k++) {
    const exact = VM.distributions.binomialPmf(k, n, p)
    assert.ok(Math.abs(zero[k] / grid - exact) < 1e-4, `from zero, k = ${k}`)
    assert.ok(Math.abs(mode[k] / grid - exact) < 1e-4, `from mode, k = ${k}`)
  }
  // The search from the mode visits outcomes in decreasing probability, so
  // its mean cost is the expected rank in that order.
  assert.ok(Math.abs(modeComparisons / grid - binomialModeCost(n, p)) < 1e-3)
  assert.equal(binomialMode(12, 0.3), 3)
  assert.equal(binomialMode(1000, 0.3), 300)
})

test('binomial costs: n p + 1 from zero, about 1 + 2 sd sqrt(2 / pi) from the mode', () => {
  // Binomial(1000, 0.3): 301 from zero; from the mode 23.6 exactly, which the
  // normal approximation 1 + 2 sd sqrt(2 / pi) = 24.1 overshoots by half a piece.
  const exact = binomialModeCost(1000, 0.3)
  assert.ok(Math.abs(exact - 23.63) < 0.01, `exact ${exact}`)
  const approx = 1 + 2 * Math.sqrt(210) * Math.sqrt(2 / Math.PI)
  assert.ok(Math.abs(approx - 24.12) < 0.01)
  assert.ok(Math.abs(exact - approx) < 0.6)
  // The page's seed and settings at p = 0.3.
  const points = binomialCosts(VM.sampling.seededRandom(12), sizes(1000, 8), 0.3, 2000)
  for (const pt of points) {
    const sd = Math.sqrt(pt.n * 0.21)
    assert.equal(pt.trials, pt.n)
    assert.ok(Math.abs(pt.fromZero - (0.3 * pt.n + 1)) < 4 * sd / Math.sqrt(2000), `n = ${pt.n}: from zero ${pt.fromZero}`)
    // The rank is about 2 |X - mode|, with standard deviation about 1.2 sd.
    assert.ok(Math.abs(pt.fromMode - binomialModeCost(pt.n, 0.3)) < 4 * 1.3 * sd / Math.sqrt(2000) + 0.05, `n = ${pt.n}: from mode ${pt.fromMode}`)
  }
  // Fitted orders over n >= 100: 1 for the trials, nearly 1 for n p + 1 and
  // nearly 1/2 for 1 + 1.6 sqrt(n p q); the constant 1 pulls both down a little.
  assert.ok(Math.abs(growthFit(points, 'trials').order - 1) < 1e-9)
  assert.ok(Math.abs(growthFit(points, 'fromZero').order - 1) < 0.03)
  assert.ok(Math.abs(growthFit(points, 'fromMode').order - 0.5) < 0.04)
})

test('underflow: the search from zero fails silently once q^n rounds to 0', () => {
  // 2^-1074 is the smallest positive double, and 2^-1075 rounds to 0.
  assert.ok(0.5 ** 1074 > 0)
  assert.equal(0.5 ** 1075, 0)
  // Every probability is then 0, and every sample is n.
  for (const u of [0.01, 0.4, 0.99]) assert.equal(binomialFromZero(u, 1075, 0.5).value, 1075)
  // The search from the mode starts from a probability computed in logs.
  const rng = VM.sampling.seededRandom(6)
  const values = []
  for (let i = 0; i < 2000; i++) values.push(binomialFromMode(rng(), 1075, 0.5).value)
  const m = moments(values)
  const sd = Math.sqrt(1075 / 4)
  assert.ok(Math.abs(m.mean - 537.5) < 4 * sd / Math.sqrt(2000), `mean ${m.mean}`)
  assert.ok(Math.abs(m.sd / sd - 1) < 0.08, `sd ${m.sd}`)
})

test('geometric samplers: P(X = k) = q^(k - 1) p, mean 1 / p', () => {
  const p = 0.2
  // The closed form is the smallest k with u <= 1 - q^k: check it against a search.
  const rng = VM.sampling.seededRandom(7)
  for (let t = 0; t < 2000; t++) {
    const u = rng()
    let k = 1
    while (u > 1 - (1 - p) ** k) k++
    assert.equal(geometricInverse(u, p), k)
  }
  assert.equal(geometricInverse(0, p), 1)
  const inverse = [], trials = []
  let uniforms = 0
  for (let i = 0; i < 4000; i++) {
    inverse.push(geometricInverse(rng(), p))
    const t = geometricTrials(rng, p)
    assert.equal(t.uniforms, t.value)
    uniforms += t.uniforms
    trials.push(t.value)
  }
  // Mean 1 / p = 5 and standard deviation sqrt(q) / p = 4.47.
  const sd = Math.sqrt(1 - p) / p
  for (const values of [inverse, trials]) {
    const m = moments(values)
    assert.ok(Math.abs(m.mean - 1 / p) < 4 * sd / Math.sqrt(4000), `mean ${m.mean}`)
    assert.ok(Math.abs(m.sd / sd - 1) < 0.1, `sd ${m.sd}`)
  }
  // Simulating the trials uses 1 / p uniform numbers per sample on average.
  assert.ok(Math.abs(uniforms / 4000 - 1 / p) < 4 * sd / Math.sqrt(4000))
})

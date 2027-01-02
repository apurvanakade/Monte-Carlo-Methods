/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the cross-entropy methods against theory, with the page's own seeds
// and the installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import {
  median, eliteCount, normalTail, shiftRelativeVariance, shiftCrossEntropy, shiftMinimumVariance, ceShift,
  sumTail, sumConditionalMeans, sumRelativeVariance, sumCrude, sumImportance, ceSum, ceSumErrors, cePaddingStudy,
  twoPeaks, ceNormal, eliteShift, eliteShrink, flatScore, ceNormalStudy,
  randomGraph, cutValue, largestCut, ceBernoulli, cutStudy,
  rastrigin, ceMinimize, annealMinimize, inCentralBasin, compareStudy
} from './method.js'

const VM = loadVM()
const seeded = (seed) => VM.sampling.seededRandom(seed)

// The page's example: five exponential stages with these means, and the
// probability that they add up to more than 80.
const means = [1, 2, 3, 4, 5]
const gamma = 80

// P(sum > t) for exponentials with distinct means, by partial fractions:
// sum_i exp(-t / u_i) prod_{j != i} u_i / (u_i - u_j).
function distinctTail(us, t) {
  let total = 0
  for (let i = 0; i < us.length; i++) {
    let coefficient = 1
    for (let j = 0; j < us.length; j++) {
      if (j !== i) coefficient *= us[i] / (us[i] - us[j])
    }
    total += coefficient * Math.exp(-t / us[i])
  }
  return total
}

test('eliteCount: rho * n rounded up, at least 2', () => {
  assert.equal(eliteCount(1000, 0.1), 100)
  assert.equal(eliteCount(100, 0.1), 10)
  assert.equal(eliteCount(105, 0.1), 11)
  assert.equal(eliteCount(10, 0.01), 2)
})

test('sumTail: agrees with the gamma tail and with partial fractions', () => {
  // Five exponentials of mean 1 add up to a Gamma(5, 1) variable.
  const gammaTail = VM.distributions.regularizedGamma(5, 25).upper
  assert.ok(Math.abs(sumTail([1, 1, 1, 1, 1], 25) / gammaTail - 1) < 1e-10)
  // Distinct means: the closed form by partial fractions.
  for (const t of [10, 40, 80]) {
    assert.ok(Math.abs(sumTail(means, t) / distinctTail(means, t) - 1) < 1e-9, `t = ${t}`)
  }
  // One exponential: P(X > t) = exp(-t / u).
  assert.ok(Math.abs(sumTail([2], 7) / Math.exp(-3.5) - 1) < 1e-12)
  assert.equal(sumTail(means, 0), 1)
  // The page's number.
  assert.ok(Math.abs(sumTail(means, gamma) - 2.8427e-6) < 1e-10)
})

test('sumConditionalMeans: the conditional means add up to E[S | S > gamma]', () => {
  // E[S | S > gamma] = gamma + (integral of the tail beyond gamma) / tail,
  // and the tail integrates in closed form: each term exp(-t / u) gives u exp(-gamma / u).
  const v = sumConditionalMeans(means, gamma)
  let total = 0
  for (const x of v) total += x
  let integral = 0
  for (let i = 0; i < means.length; i++) {
    let coefficient = 1
    for (let j = 0; j < means.length; j++) {
      if (j !== i) coefficient *= means[i] / (means[i] - means[j])
    }
    integral += coefficient * means[i] * Math.exp(-gamma / means[i])
  }
  const expected = gamma + integral / sumTail(means, gamma)
  assert.ok(Math.abs(total - expected) < 1e-6, `${total} vs ${expected}`)
  // Conditioning on a large sum raises every mean.
  for (let j = 0; j < means.length; j++) assert.ok(v[j] > means[j])
  // The page's numbers.
  const page = [1.247, 3.313, 7.362, 17.94, 55.17]
  for (let j = 0; j < 5; j++) assert.ok(Math.abs(v[j] / page[j] - 1) < 1e-3, `v[${j}] = ${v[j]}`)
})

test('sumConditionalMeans: one exponential is memoryless', () => {
  // E[X | X > gamma] = gamma + u.
  assert.ok(Math.abs(sumConditionalMeans([2], 7)[0] - 9) < 1e-9)
})

test('sumRelativeVariance: crude Monte Carlo, one exponential, and a simulation', () => {
  const tail = sumTail(means, gamma)
  // v = u is crude Monte Carlo: an indicator, with relative variance (1 - l) / l.
  assert.ok(Math.abs(sumRelativeVariance(means, means, gamma) / ((1 - tail) / tail) - 1) < 1e-9)
  // One exponential of mean 1 sampled with mean v: the second moment is
  // v^2 / (2v - 1) * exp(-gamma (2 - 1/v)), by direct integration.
  const v = 3, g = 6
  const direct = v * v / (2 * v - 1) * Math.exp(-g * (2 - 1 / v)) / Math.exp(-2 * g) - 1
  assert.ok(Math.abs(sumRelativeVariance([1], [v], g) / direct - 1) < 1e-9)
  // A sampling mean at or below half the original mean: infinite variance.
  assert.equal(sumRelativeVariance([1, 2], [0.5, 2], 5), Infinity)
  // The page's numbers: the best parameters in the Kullback-Leibler sense,
  // and all the means scaled by 80 / 15.
  const best = sumConditionalMeans(means, gamma)
  assert.ok(Math.abs(sumRelativeVariance(means, best, gamma) - 14.04) < 0.01)
  const scaled = []
  for (const u of means) scaled.push(u * gamma / 15)
  assert.ok(Math.abs(sumRelativeVariance(means, scaled, gamma) - 179.6) < 0.1)
})

test('sumImportance: unbiased, with the exact relative variance', () => {
  // 20,000 samples at the best parameters: the estimate is within 4 exact
  // standard errors of the exact tail, and the estimated standard error is
  // close to the exact one, sqrt(relative variance / n) * l.
  const tail = sumTail(means, gamma)
  const best = sumConditionalMeans(means, gamma)
  const n = 20000
  const exactError = tail * Math.sqrt(sumRelativeVariance(means, best, gamma) / n)
  const run = sumImportance(seeded(3), means, best, gamma, n)
  assert.ok(Math.abs(run.estimate - tail) < 4 * exactError, `estimate ${run.estimate}`)
  assert.ok(Math.abs(run.stdError / exactError - 1) < 0.2, `se ${run.stdError} vs ${exactError}`)
  assert.ok(run.ess >= 1 && run.ess <= run.hits)
})

test('sumCrude: a common event is estimated within 4 standard errors', () => {
  // P(sum > 20) is about 0.21, so 20,000 samples see it often.
  const tail = sumTail(means, 20)
  const run = sumCrude(seeded(4), means, 20, 20000)
  assert.ok(Math.abs(run.estimate - tail) < 4 * Math.sqrt(tail * (1 - tail) / 20000), `estimate ${run.estimate}`)
  // Every weight is 1, so the effective sample size is the number of hits.
  assert.ok(Math.abs(run.ess - run.hits) < 1e-6)
})

test('ceSum: the levels climb to gamma and the estimate is close', () => {
  const tail = sumTail(means, gamma)
  const run = ceSum(seeded(1), means, gamma, 1000, 0.1)
  assert.equal(run.reached, true)
  // The page's run: three iterations.
  assert.equal(run.steps.length, 3)
  assert.equal(run.work, 4000)
  for (let t = 1; t < run.steps.length; t++) assert.ok(run.steps[t].level > run.steps[t - 1].level)
  assert.equal(run.steps[run.steps.length - 1].level, gamma)
  // The first level is the 90% quantile of the sum under the original means,
  // which is 24.9 (sumTail(means, 24.9) = 0.100).
  assert.ok(Math.abs(sumTail(means, 24.9) - 0.1) < 0.002)
  assert.ok(Math.abs(run.steps[0].level - 24.9) < 1.5, `level ${run.steps[0].level}`)
  // With the fitted parameters the estimator has exact relative variance
  // about 14 to 20, so 1000 samples give a relative error of about 0.13:
  // within 4 of those.
  const relativeVariance = sumRelativeVariance(means, run.v, gamma)
  assert.ok(relativeVariance < 30, `relative variance ${relativeVariance}`)
  assert.ok(Math.abs(run.estimate / tail - 1) < 4 * Math.sqrt(relativeVariance / 1000), `estimate ${run.estimate}`)
})

test('ceSum: the fitted parameters approach the conditional means', () => {
  // With 20,000 samples per iteration the noise in the update is small, and
  // the last update estimates E[X_j | S >= gamma].
  const best = sumConditionalMeans(means, gamma)
  const run = ceSum(seeded(2), means, gamma, 20000, 0.1)
  for (let j = 0; j < 5; j++) assert.ok(Math.abs(run.v[j] / best[j] - 1) < 0.15, `v[${j}] = ${run.v[j]} vs ${best[j]}`)
})

test('ceSumErrors: the relative error falls like work^(-1/2), near the exact constant', () => {
  const points = ceSumErrors(seeded(5), means, gamma, [100, 200, 500, 1000, 2000, 5000], 0.1, 60)
  const order = VM.numerical.orderFromErrorsVsN(points, 0, 'error', { from: 100 }).order
  assert.ok(Math.abs(order - 0.5) < 0.15, `order ${order}`)
  // At 5000 samples per iteration the parameters are close to the best ones,
  // whose relative error is sqrt(14.04 / 5000) = 0.053.
  const last = points[points.length - 1]
  assert.ok(Math.abs(last.error / Math.sqrt(14.04 / 5000) - 1) < 0.3, `error ${last.error}`)
  assert.ok(Math.abs(last.n - 20000) < 1000, `work ${last.n}`)
})

test('cePaddingStudy: parameters the score ignores destroy the effective sample size', () => {
  // The hits of the final sample number about the same, but their weights
  // become unequal as coordinates are added.
  const rows = cePaddingStudy(seeded(6), means, gamma, 500, 0.1, [0, 10, 20, 45], 40)
  assert.deepEqual(rows.map(r => r.parameters), [5, 15, 25, 50])
  for (let k = 1; k < rows.length; k++) assert.ok(rows[k].ess < rows[k - 1].ess, `ess ${rows[k].ess}`)
  assert.ok(rows[0].ess > 20 && rows[3].ess < 8)
  assert.ok(rows[3].error > 2 * rows[0].error)
  for (const row of rows) assert.ok(Math.abs(row.hits - 215) < 30, `hits ${row.hits}`)
})

test('shift: the cross-entropy mean is E[Z | Z > gamma], near the minimum of the variance', () => {
  // E[Z | Z > gamma] = phi(gamma) / P(Z > gamma); for large gamma it is
  // about gamma + 1 / gamma.
  const mu = shiftCrossEntropy(4.5)
  assert.ok(Math.abs(mu - 4.7043) < 1e-4)
  assert.ok(mu > 4.5 && mu < 4.5 + 1 / 4.5)
  // The variance-minimizing mean is a stationary point of
  // e^(mu^2) P(Z > gamma + mu): 2 mu P(Z > gamma + mu) = phi(gamma + mu).
  const best = shiftMinimumVariance(4.5)
  const residual = 2 * best * normalTail(4.5 + best) - Math.exp(-((4.5 + best) ** 2) / 2) / Math.sqrt(2 * Math.PI)
  assert.ok(Math.abs(residual) / normalTail(4.5 + best) < 1e-6)
  assert.ok(Math.abs(best - 4.6073) < 1e-3)
  // The page's numbers: relative variances 5.090 at mu = gamma, 5.084 at the
  // cross-entropy mean, 5.055 at the best mean.
  assert.ok(Math.abs(shiftRelativeVariance(4.5, 4.5) - 5.090) < 0.001)
  assert.ok(Math.abs(shiftRelativeVariance(4.5, mu) - 5.084) < 0.001)
  assert.ok(Math.abs(shiftRelativeVariance(4.5, best) - 5.055) < 0.001)
  // mu = 0 is crude Monte Carlo.
  const tail = normalTail(4.5)
  assert.ok(Math.abs(shiftRelativeVariance(4.5, 0) / ((1 - tail) / tail) - 1) < 1e-9)
})

test('ceShift: finds the one-sided tail, and stalls on the two-sided one', () => {
  // One-sided: the mean climbs to about E[Z | Z > 4.5] = 4.70 and the
  // estimate is within 4 standard errors of P(Z > 4.5).
  const one = ceShift(seeded(1), x => x, 4.5, 1000, 0.1)
  assert.equal(one.reached, true)
  assert.ok(Math.abs(one.mu - 4.70) < 0.15, `mu ${one.mu}`)
  assert.ok(Math.abs(one.estimate - normalTail(4.5)) < 4 * one.stdError)
  // Two-sided, {|x| >= 4.5}: the weighted mean of the elite samples estimates
  // E[Z | |Z| >= level] = 0, so the level stays near the 95% quantile 1.645.
  // Over 100 runs of 30 iterations, fewer than a third reach the level 4.5,
  // and those that do have left one tail and report about half of
  // P(|Z| > 4.5) = 6.80e-6.
  const rng = seeded(11)
  const truth = 2 * normalTail(4.5)
  let reached = 0
  for (let r = 0; r < 100; r++) {
    const run = ceShift(rng, Math.abs, 4.5, 1000, 0.1, 30)
    if (run.reached) {
      reached++
      assert.ok(Math.abs(run.estimate / truth - 0.5) < 0.1, `estimate ${run.estimate}`)
    } else {
      // The median level of a stalled run is close to 1.645.
      assert.ok(Math.abs(median(run.levels) - 1.68) < 0.1, `level ${median(run.levels)}`)
    }
  }
  assert.equal(reached, 18)
})

test('twoPeaks: the global maximum is near 2, the local one near -2', () => {
  assert.ok(twoPeaks(2) > twoPeaks(-2))
  assert.ok(Math.abs(twoPeaks(2) - 1) < 1e-6)
  assert.ok(Math.abs(twoPeaks(-2) - 0.8) < 1e-6)
  assert.ok(twoPeaks(0) < twoPeaks(-2))
})

test('ceNormal: converges to the global maximum from a wide start', () => {
  const run = ceNormal(seeded(1), twoPeaks, {mu: 0, sigma: 3, n: 100, rho: 0.1, iterations: 30})
  assert.equal(run.steps.length, 30)
  assert.equal(run.mus.length, 31)
  assert.ok(Math.abs(run.mu - 2) < 0.01, `mu ${run.mu}`)
  assert.ok(run.sigma < 1e-6)
  // Each iteration keeps exactly 10 elite samples, all at or above the level.
  for (const step of run.steps) {
    let count = 0
    for (let i = 0; i < 100; i++) {
      if (step.isElite[i]) {
        count++
        assert.ok(step.scores[i] >= step.level)
      }
    }
    assert.equal(count, 10)
  }
})

test('ceNormal: from a narrow start far from the peak, it stalls', () => {
  // To the right of 2 the score decreases, so the elite samples are the
  // smallest. The mean can travel about eliteShift / (1 - eliteShrink) = 2.98
  // standard deviations, and stops near 8 - 2.98 = 5.0 instead of 2.
  const rng = seeded(71)
  const finals = []
  for (let r = 0; r < 100; r++) {
    finals.push(ceNormal(rng, twoPeaks, {mu: 8, sigma: 1, n: 1000, rho: 0.1, iterations: 40, keep: false}).mu)
  }
  assert.ok(Math.abs(median(finals) - 5.05) < 0.1, `median ${median(finals)}`)
})

test('eliteShift, eliteShrink: the mean and SD of the top fraction rho of a bell', () => {
  // rho = 1/2: the half-normal, with mean sqrt(2 / pi) and variance 1 - 2 / pi.
  assert.ok(Math.abs(eliteShift(0.5) - Math.sqrt(2 / Math.PI)) < 1e-9)
  assert.ok(Math.abs(eliteShrink(0.5) - Math.sqrt(1 - 2 / Math.PI)) < 1e-9)
  // The page's numbers at rho = 0.1.
  assert.ok(Math.abs(eliteShift(0.1) - 1.7550) < 1e-4)
  assert.ok(Math.abs(eliteShrink(0.1) - 0.4113) < 1e-4)
  // Against a sample: the top 10% of 200,000 standard normals.
  const gaussian = VM.sampling.gaussianRandom(seeded(9))
  const xs = []
  for (let i = 0; i < 200000; i++) xs.push(gaussian())
  xs.sort((a, b) => b - a)
  let sum = 0, squares = 0
  for (let i = 0; i < 20000; i++) {
    sum += xs[i]
    squares += xs[i] * xs[i]
  }
  const mean = sum / 20000
  const sd = Math.sqrt(squares / 20000 - mean * mean)
  assert.ok(Math.abs(mean - eliteShift(0.1)) < 0.01, `mean ${mean}`)
  assert.ok(Math.abs(sd - eliteShrink(0.1)) < 0.01, `sd ${sd}`)
})

test('ceNormalStudy on a constant score: the variance decays and the mean spreads', () => {
  // With 10 elite samples chosen at random, E[sigma_t^2] = 0.9^t, and
  // sigma_t^2 + mu_t^2 is a martingale, so Var(mu_t) = 1 - 0.9^t. The
  // standard error of the mean of sigma_5^2 over 1000 runs is
  // sqrt((0.99^5 - 0.81^5) / 1000) = 0.025.
  const study = ceNormalStudy(seeded(21), flatScore, {n: 100, rho: 0.1, iterations: 30}, 1000)
  assert.equal(study.rows.length, 31)
  assert.equal(study.rows[0].variance, 1)
  assert.ok(Math.abs(study.rows[1].variance - 0.9) < 4 * Math.sqrt((0.99 - 0.81) / 1000), `${study.rows[1].variance}`)
  assert.ok(Math.abs(study.rows[5].variance - 0.9 ** 5) < 4 * 0.025, `${study.rows[5].variance}`)
  for (const t of [5, 10, 30]) {
    assert.ok(Math.abs(study.rows[t].muVariance / (1 - 0.9 ** t) - 1) < 0.2, `t = ${t}: ${study.rows[t].muVariance}`)
    // The martingale: the two averages add up to about 1.
    assert.ok(Math.abs(study.rows[t].variance + study.rows[t].muVariance + study.rows[t].mu ** 2 - 1) < 0.15)
  }
})

test('ceNormalStudy on an increasing score: the mean stops after 2.98 standard deviations', () => {
  const shift = eliteShift(0.1), shrink = eliteShrink(0.1)
  const limit = shift / (1 - shrink)
  assert.ok(Math.abs(limit - 2.981) < 0.001)
  const identity = x => x
  // Plain: mu_1 = shift, sigma_2 / sigma_1 = shrink, and mu_30 is near the limit
  // (a little below it: 40 elite samples underestimate the SD).
  const plain = ceNormalStudy(seeded(22), identity, {n: 400, rho: 0.1, iterations: 30}, 40)
  assert.ok(Math.abs(plain.rows[1].mu - shift) < 0.05, `mu_1 ${plain.rows[1].mu}`)
  assert.ok(Math.abs(plain.rows[2].sigma / plain.rows[1].sigma - shrink) < 0.02)
  assert.ok(Math.abs(plain.rows[30].mu - limit) < 0.1, `mu_30 ${plain.rows[30].mu}`)
  // Smoothing the mean and the SD alike leaves the limit where it was.
  const both = ceNormalStudy(seeded(22), identity, {n: 400, rho: 0.1, iterations: 30, alpha: 0.5, beta: 0.5}, 40)
  assert.ok(Math.abs(both.rows[30].mu - limit) < 0.1, `mu_30 ${both.rows[30].mu}`)
  assert.ok(Math.abs(both.rows[2].sigma / both.rows[1].sigma - (1 - 0.5 * (1 - shrink))) < 0.02)
  // Smoothing the SD only doubles it.
  const sdOnly = ceNormalStudy(seeded(22), identity, {n: 400, rho: 0.1, iterations: 30, alpha: 1, beta: 0.5}, 40)
  assert.ok(Math.abs(sdOnly.rows[30].mu - 2 * limit) < 0.2, `mu_30 ${sdOnly.rows[30].mu}`)
  // Injected variance: sigma settles at inject / sqrt(1 - shrink^2) and the mean keeps moving.
  const injected = ceNormalStudy(seeded(22), identity, {n: 400, rho: 0.1, iterations: 30, inject: 0.1}, 40)
  assert.ok(Math.abs(injected.rows[30].sigma / (0.1 / Math.sqrt(1 - shrink * shrink)) - 1) < 0.05, `sigma ${injected.rows[30].sigma}`)
  assert.ok(injected.rows[30].mu - injected.rows[29].mu > 0.15)
})

test('largestCut and cutValue: a triangle, a square, and the page graph', () => {
  const triangle = [[0, 1], [1, 2], [0, 2]]
  assert.equal(cutValue(triangle, [1, 0, 0]), 2)
  assert.equal(largestCut(triangle, 3).best, 2)
  // A square is bipartite: every edge can be cut.
  const square = [[0, 1], [1, 2], [2, 3], [0, 3]]
  assert.equal(largestCut(square, 4).best, 4)
  // The page's graph: 16 nodes, 41 edges, largest cut 30.
  const edges = randomGraph(seeded(4), 16, 0.4)
  assert.equal(edges.length, 41)
  const optimum = largestCut(edges, 16)
  assert.equal(optimum.best, 30)
  assert.equal(cutValue(edges, optimum.x), 30)
  // A cut and its complement are equal.
  const flipped = []
  for (const side of optimum.x) flipped.push(1 - side)
  assert.equal(cutValue(edges, flipped), 30)
})

test('ceBernoulli: finds the largest cut of the page graph', () => {
  const edges = randomGraph(seeded(4), 16, 0.4)
  const score = x => cutValue(edges, x)
  const run = ceBernoulli(seeded(1), score, 16, {n: 100, rho: 0.1, iterations: 12, fixFirst: true})
  // Brute force says 30.
  assert.equal(run.best, 30)
  assert.equal(run.evaluations, 1200)
  assert.equal(run.ps.length, 13)
  // The probabilities end at 0 or 1, on a cut of size 30.
  const x = []
  for (const p of run.p) {
    assert.ok(p === 0 || p === 1)
    x.push(p)
  }
  assert.equal(cutValue(edges, x), 30)
  assert.equal(x[0], 1)
  // The levels never exceed the optimum and do not decrease here.
  for (let t = 1; t < run.levels.length; t++) assert.ok(run.levels[t] >= run.levels[t - 1] && run.levels[t] <= 30)
})

test('ceBernoulli: a probability at 0 or 1 never moves again without smoothing', () => {
  const edges = randomGraph(seeded(4), 16, 0.4)
  const run = ceBernoulli(seeded(2), x => cutValue(edges, x), 16, {n: 50, rho: 0.1, iterations: 20, fixFirst: true})
  for (let j = 0; j < 16; j++) {
    for (let t = 1; t < run.ps.length; t++) {
      if (run.ps[t - 1][j] === 0) assert.equal(run.ps[t][j], 0)
      if (run.ps[t - 1][j] === 1) assert.equal(run.ps[t][j], 1)
    }
  }
})

test('cutStudy: more samples find the largest cut more often', () => {
  const edges = randomGraph(seeded(4), 16, 0.4)
  const rows = cutStudy(seeded(81), edges, 16, 30, [25, 200], [1], 0.1, 20, 60)
  assert.equal(rows.length, 2)
  assert.ok(rows[0].fraction < 0.4, `${rows[0].fraction}`)
  assert.ok(rows[1].fraction > 0.55, `${rows[1].fraction}`)
})

test('rastrigin: zero at the origin, local minima near whole numbers', () => {
  assert.equal(rastrigin([0, 0, 0]), 0)
  // Near (1, 0): the value is about 1, above the global minimum.
  assert.ok(Math.abs(rastrigin([0.995, 0]) - 0.995) < 0.001)
  assert.ok(rastrigin([0.5, 0]) > 20)
  assert.equal(inCentralBasin([0.49, -0.49]), true)
  assert.equal(inCentralBasin([0.49, 0.51]), false)
})

test('ceMinimize and annealMinimize: both solve the two-dimensional problem', () => {
  // In two dimensions 2000 evaluations are enough for both in most runs.
  const rng = seeded(50)
  let ceHits = 0, saHits = 0
  for (let r = 0; r < 50; r++) {
    const ce = ceMinimize(rng, rastrigin, 2, {start: 3, spread: 3, n: 100, rho: 0.1, iterations: 20})
    assert.equal(ce.evaluations, 2000)
    assert.ok(Math.abs(rastrigin(ce.bestX) - ce.best) < 1e-12)
    if (inCentralBasin(ce.bestX)) ceHits++
    const sa = annealMinimize(rng, rastrigin, 2, {start: 3, step: 1, t0: 3, t1: 0.03, evaluations: 2000})
    assert.ok(Math.abs(rastrigin(sa.bestX) - sa.best) < 1e-12)
    if (inCentralBasin(sa.bestX)) saHits++
  }
  assert.ok(ceHits >= 30, `ce ${ceHits}`)
  assert.ok(saHits >= 40, `sa ${saHits}`)
})

test('ceMinimize: a narrow start three standard deviations away never arrives', () => {
  // The travel limit again: the optimum is at distance 3 sigma_0 in every coordinate.
  const rng = seeded(52)
  let hits = 0
  for (let r = 0; r < 30; r++) {
    if (inCentralBasin(ceMinimize(rng, rastrigin, 2, {start: 3, spread: 1, n: 100, rho: 0.1, iterations: 40}).bestX)) hits++
  }
  assert.ok(hits <= 3, `hits ${hits}`)
})

test('compareStudy: the page figure', () => {
  // The page's settings and seed. In five dimensions, simulated annealing
  // that moves one coordinate at a time is far ahead, the cross-entropy
  // method catches up by 10,000 evaluations, and simulated annealing that
  // moves every coordinate at once almost never finds the basin.
  const rows = compareStudy(seeded(61), 5, [500, 1000, 2000, 5000, 10000], 40,
    {start: 3, spread: 3, rho: 0.1, iterations: 30, step: 1, t0: 3, t1: 0.03})
  assert.equal(rows.length, 5)
  assert.ok(rows[1].saOne > 0.9 && rows[4].saOne === 1)
  assert.ok(rows[1].ce < 0.1 && rows[4].ce > 0.6)
  for (const row of rows) assert.ok(row.saAll < 0.1)
})

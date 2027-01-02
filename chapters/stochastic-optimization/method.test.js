/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the stochastic optimization methods against theory, with the page's
// own seeds and the installed mathviz generator. The newsstand has cost 1,
// price 4 and exponential demand with mean 1, so its best order is ln 4, the
// curvature there is 1 and the gradient sample has variance 3.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import {
  drawDemand, drawDemands, dayCost, dayGradient, expectedCost, newsvendorOptimum, sampleAverage, sampleMinimizer,
  checkpoints, sampleAverageStudy, stepSize, stochasticGradientPath, stochasticGradientErrors, quadraticModelErrors,
  constantStepVariance, robbinsMonroConstant, finiteDifferenceErrors, bumpyCost, bumpyGradient, bumpyRuns
} from './method.js'

const VM = loadVM()
const cost = 1
const price = 4
const best = newsvendorOptimum(cost, price)
const counts = checkpoints(10000, 8)

// The fitted order of convergence, as the page computes it: minus the slope
// of the least-squares line through the points (log10 n, log10 error) with n >= 100.
const fittedOrder = (points) => VM.numerical.orderFromErrorsVsN(points, 0, 'error', { from: 100 }).order

test('drawDemand: exponential with mean 1 and variance 1', () => {
  // The mean of 100,000 draws has standard error 1/sqrt(1e5) = 0.0032; the
  // sample variance of an exponential has standard error sqrt(8/n) = 0.009.
  const demands = drawDemands(VM.sampling.seededRandom(1), 100000)
  let sum = 0, sumSquares = 0
  for (const d of demands) {
    assert.ok(d >= 0)
    sum += d
    sumSquares += d * d
  }
  const mean = sum / demands.length
  assert.ok(Math.abs(mean - 1) < 4 * 0.0032)
  assert.ok(Math.abs(sumSquares / demands.length - mean * mean - 1) < 4 * 0.009)
})

test('newsvendorOptimum: the closed forms of the best order', () => {
  // P(D > theta*) = cost / price gives theta* = ln 4; f(theta*) = ln 4 - 3;
  // f'' = price * exp(-theta*) = cost; the gradient sample is -3 with
  // probability 1/4 and 1 otherwise, so its variance is 9/4 + 3/4 = 3.
  assert.ok(Math.abs(best.theta - Math.log(4)) < 1e-12)
  assert.ok(Math.abs(best.value - (Math.log(4) - 3)) < 1e-12)
  assert.equal(best.curvature, 1)
  assert.equal(best.gradientVariance, 3)
  assert.equal(best.thirdDerivative, -1)
})

test('expectedCost: matches its finite-difference derivatives and is smallest at theta*', () => {
  const h = 1e-4
  const f = (t) => expectedCost(t, cost, price)
  // f'(theta*) = 0, f''(theta*) = 1 and f'''(theta*) = -1, by central differences.
  assert.ok(Math.abs((f(best.theta + h) - f(best.theta - h)) / (2 * h)) < 1e-7)
  assert.ok(Math.abs((f(best.theta + h) - 2 * f(best.theta) + f(best.theta - h)) / (h * h) - 1) < 1e-6)
  const h3 = 1e-2
  const third = (f(best.theta + 2 * h3) - 2 * f(best.theta + h3) + 2 * f(best.theta - h3) - f(best.theta - 2 * h3)) / (2 * h3 ** 3)
  assert.ok(Math.abs(third - best.thirdDerivative) < 1e-3)
  for (const t of [0, 0.5, 1, 2, 3]) assert.ok(f(t) > best.value)
  // A negative order sells theta on every day.
  assert.equal(f(-1), (cost - price) * -1)
})

test('dayCost and dayGradient: sample averages match f and f\' within 4 standard errors', () => {
  // E[F(theta, D)] = f(theta) and E[dF/dtheta] = f'(theta) = cost - price * exp(-theta).
  const demands = drawDemands(VM.sampling.seededRandom(2), 100000)
  for (const theta of [0.5, best.theta, 2.5]) {
    let sumF = 0, sumF2 = 0, sumG = 0, sumG2 = 0
    for (const d of demands) {
      const F = dayCost(theta, d, cost, price)
      const g = dayGradient(theta, d, cost, price)
      sumF += F
      sumF2 += F * F
      sumG += g
      sumG2 += g * g
    }
    const n = demands.length
    const meanF = sumF / n
    const meanG = sumG / n
    const seF = Math.sqrt((sumF2 / n - meanF * meanF) / n)
    const seG = Math.sqrt((sumG2 / n - meanG * meanG) / n)
    assert.ok(Math.abs(meanF - expectedCost(theta, cost, price)) < 4 * seF)
    assert.ok(Math.abs(meanG - (cost - price * Math.exp(-theta))) < 4 * seG)
  }
})

test('newsvendorOptimum: the variance of one day\'s cost at theta*', () => {
  // Var(F(theta*, D)) = price^2 Var(min(theta*, D)) = 3.9096...; the sample
  // variance of 100,000 draws is within a few percent of it.
  const demands = drawDemands(VM.sampling.seededRandom(3), 100000)
  let sum = 0, sumSquares = 0
  for (const d of demands) {
    const F = dayCost(best.theta, d, cost, price)
    sum += F
    sumSquares += F * F
  }
  const mean = sum / demands.length
  assert.ok(Math.abs(sumSquares / demands.length - mean * mean - best.costVariance) < 0.05 * best.costVariance)
})

test('sampleMinimizer: the order statistic beats every point of a fine grid', () => {
  // A brute-force check of the sorting shortcut: the sample average is convex
  // and piecewise linear, so no grid point can lie below its value at the
  // ceil(3N/4)-th smallest demand.
  for (const n of [7, 12, 20, 101]) {
    const demands = drawDemands(VM.sampling.seededRandom(10 + n), n)
    const fit = sampleMinimizer(demands, cost, price)
    assert.equal(fit.rank, Math.ceil(0.75 * n))
    const sorted = Array.from(demands).sort((a, b) => a - b)
    assert.equal(fit.theta, sorted[fit.rank - 1])
    for (let k = 0; k <= 2000; k++) {
      assert.ok(sampleAverage(6 * k / 2000, demands, cost, price) >= fit.value - 1e-12)
    }
  }
})

test('sampleAverageStudy: N^(-1/2) for the minimizer, 1/N for the optimism and the excess cost', () => {
  // The delta-method expansion: Var(thetaHat) = sigma^2 / (N mu^2) = 3 / N,
  // and both f* - E[vHat] and E[f(thetaHat)] - f* are sigma^2 / (2 N mu) = 1.5 / N.
  // Over 200 samples the RMS is within about 10% and the two means within 30%.
  const sizes = []
  for (const n of checkpoints(3162, 4)) sizes.push(4 * Math.round(n / 4))
  const study = sampleAverageStudy(VM.sampling.seededRandom(11), sizes, 200, cost, price)
  const last = sizes.length - 1
  const n = sizes[last]
  assert.ok(Math.abs(study.minimizer[last].error * Math.sqrt(n) - Math.sqrt(3)) < 0.1 * Math.sqrt(3))
  assert.ok(Math.abs(study.optimism[last].error * n - 1.5) < 0.3 * 1.5)
  assert.ok(Math.abs(study.excess[last].error * n - 1.5) < 0.3 * 1.5)
  assert.ok(Math.abs(fittedOrder(study.minimizer) - 0.5) < 0.05)
  assert.ok(Math.abs(fittedOrder(study.optimism) - 1) < 0.1)
  assert.ok(Math.abs(fittedOrder(study.excess) - 1) < 0.1)
  // The optimism is never negative: min fHat <= fHat(theta*) for every sample.
  for (const p of study.optimism) assert.ok(p.lo >= 0)
  for (const p of study.excess) assert.ok(p.lo >= 0)
})

test('stepSize: constant, 1/n and a power in between', () => {
  assert.equal(stepSize(0.3, 0, 50), 0.3)
  assert.equal(stepSize(2, 1, 50), 0.04)
  assert.ok(Math.abs(stepSize(1, 0.5, 100) - 0.1) < 1e-15)
})

test('stochasticGradientPath: follows the newsstand\'s rule step by step', () => {
  // Each step moves up by 3 a_n after a sell-out and down by a_n otherwise,
  // with the same demands as drawDemands draws from the same seed.
  const steps = 200
  const path = stochasticGradientPath(VM.sampling.seededRandom(1), {a: 1, alpha: 1, start: 0, steps, cost, price})
  const demands = drawDemands(VM.sampling.seededRandom(1), steps)
  assert.equal(path.length, steps + 1)
  assert.equal(path[0], 0)
  for (let n = 1; n <= steps; n++) {
    let expected = path[n - 1] - (1 / n)
    if (demands[n - 1] > path[n - 1]) expected = path[n - 1] + 3 / n
    assert.ok(Math.abs(path[n] - expected) < 1e-12)
  }
})

test('stochasticGradientErrors: with steps 1/n, n times the MSE is near sigma^2 / mu^2 = 3', () => {
  // a = 1 / f''(theta*): the limit of n * MSE is a^2 sigma^2 / (2 a mu - 1) = 3.
  // The MSE over 200 runs has a relative standard error of about 10%, and the
  // newsstand is only locally quadratic, so allow 30%; the order is near 1/2.
  const errors = stochasticGradientErrors(VM.sampling.seededRandom(51), counts, 200, {a: 1, alpha: 1, start: 0, cost, price}).last
  const last = errors[errors.length - 1]
  assert.ok(Math.abs(last.n * last.error ** 2 - 3) < 0.9)
  assert.ok(Math.abs(fittedOrder(errors) - 0.5) < 0.1)
})

test('stochasticGradientErrors: a step constant below 1/(2 mu) gives the order a mu', () => {
  // With a = 0.25 and mu = 1 the error falls like n^(-0.25), not n^(-0.5).
  const errors = stochasticGradientErrors(VM.sampling.seededRandom(1001), counts, 200, {a: 0.25, alpha: 1, start: 0, cost, price}).last
  assert.ok(Math.abs(fittedOrder(errors) - 0.25) < 0.05)
})

test('stochasticGradientErrors: a constant step levels off near the quadratic model\'s floor', () => {
  // b_infinity = a sigma^2 / (mu (2 - a mu)); for a = 0.02 its square root is
  // 0.174. The newsstand is not a parabola, so allow 15%.
  const errors = stochasticGradientErrors(VM.sampling.seededRandom(42), counts, 200, {a: 0.02, alpha: 0, start: 0, cost, price}).last
  const floor = Math.sqrt(constantStepVariance(0.02, 1, Math.sqrt(3)))
  assert.ok(Math.abs(floor - 0.1741) < 1e-4)
  for (const p of errors) {
    if (p.n >= 1000) assert.ok(Math.abs(p.error - floor) < 0.15 * floor)
  }
  assert.ok(Math.abs(fittedOrder(errors)) < 0.05)
})

test('stochasticGradientErrors: averaging steps 1/n^(2/3) attains sigma^2 / (mu^2 n)', () => {
  // Polyak-Juditsky: n * MSE of the average tends to sigma^2 / mu^2 = 3, while
  // the iterates themselves have MSE about a_n sigma^2 / (2 mu) = 1.5 n^(-2/3),
  // an RMS order of 1/3.
  const errors = stochasticGradientErrors(VM.sampling.seededRandom(52), counts, 200, {a: 1, alpha: 2 / 3, start: 0, cost, price})
  const average = errors.averaged[errors.averaged.length - 1]
  const iterate = errors.last[errors.last.length - 1]
  assert.ok(Math.abs(average.n * average.error ** 2 - 3) < 0.9)
  assert.ok(Math.abs(iterate.error ** 2 - 1.5 * iterate.n ** (-2 / 3)) < 0.3 * 1.5 * iterate.n ** (-2 / 3))
  assert.ok(Math.abs(fittedOrder(errors.last) - 1 / 3) < 0.05)
  assert.ok(average.error < iterate.error / 2)
})

test('quadraticModelErrors: with a = 1/mu the error is exactly sigma / (mu sqrt(n))', () => {
  // The iterate is then minus the mean of the first n noise terms over mu,
  // whatever the starting error.
  const points = quadraticModelErrors(counts, {a: 0.5, alpha: 1, mu: 2, sigma: 3, startError: 7})
  for (const p of points) assert.ok(Math.abs(p.error - 3 / (2 * Math.sqrt(p.n))) < 1e-12)
})

test('quadraticModelErrors: the constant a^2 sigma^2 / (2 a mu - 1) and the order a mu below the threshold', () => {
  const sigma = Math.sqrt(3)
  for (const a of [1, 2, 4]) {
    const points = quadraticModelErrors(counts, {a, alpha: 1, mu: 1, sigma, startError: -Math.log(4)})
    const last = points[points.length - 1]
    // n * b_n tends to the constant; at n = 10,000 it is within 1%.
    assert.ok(Math.abs(last.n * last.error ** 2 - robbinsMonroConstant(a, 1, sigma)) < 0.01 * robbinsMonroConstant(a, 1, sigma))
  }
  // sigma^2 is 3 only up to rounding, since sigma = sqrt(3).
  assert.ok(Math.abs(robbinsMonroConstant(1, 1, sigma) - 3) < 1e-12)
  assert.equal(robbinsMonroConstant(0.5, 1, sigma), Infinity)
  const slow = quadraticModelErrors(counts, {a: 0.25, alpha: 1, mu: 1, sigma, startError: -Math.log(4)})
  assert.ok(Math.abs(fittedOrder(slow) - 0.25) < 0.01)
})

test('quadraticModelErrors: a constant step tends to constantStepVariance', () => {
  // The fixed point of b = (1 - a mu)^2 b + a^2 sigma^2.
  const points = quadraticModelErrors(counts, {a: 0.1, alpha: 0, mu: 1, sigma: 2, startError: 5})
  const last = points[points.length - 1]
  assert.ok(Math.abs(last.error ** 2 - constantStepVariance(0.1, 1, 2)) < 1e-12)
  assert.ok(Math.abs(constantStepVariance(0.1, 1, 2) - 0.4 / 1.9) < 1e-15)
})

test('finiteDifferenceErrors: independent samples are slower than common random numbers', () => {
  // Independent draws with widths n^(-1/6): the RMS error falls like n^(-1/3).
  // A common draw with widths n^(-1/2): the n^(-1/2) rate, and n * MSE near
  // sigma^2 / mu^2 = 3, as for the gradient sample it tends to.
  const independent = finiteDifferenceErrors(VM.sampling.seededRandom(61), counts, 200, {a: 1, h: 2, gamma: 1 / 6, common: false, start: 0, cost, price})
  const common = finiteDifferenceErrors(VM.sampling.seededRandom(62), counts, 200, {a: 1, h: 2, gamma: 1 / 2, common: true, start: 0, cost, price})
  assert.ok(Math.abs(fittedOrder(independent) - 1 / 3) < 0.08)
  assert.ok(Math.abs(fittedOrder(common) - 0.5) < 0.08)
  const last = common[common.length - 1]
  assert.ok(Math.abs(last.n * last.error ** 2 - 3) < 0.9)
  assert.ok(independent[independent.length - 1].error > 2 * last.error)
})

test('bumpyCost: local minima at 0 and near 2 and 4, the lowest at 0', () => {
  // f'(theta) = theta/4 + pi sin(pi theta) vanishes at the minima found by
  // Newton's method, and matches a central difference of f.
  const h = 1e-5
  for (const t of [-3.3, 0.4, 2.2]) {
    assert.ok(Math.abs((bumpyCost(t + h) - bumpyCost(t - h)) / (2 * h) - bumpyGradient(t)) < 1e-6)
  }
  assert.equal(bumpyGradient(0), 0)
  assert.ok(Math.abs(bumpyGradient(1.9503953741918894)) < 1e-9)
  assert.ok(Math.abs(bumpyGradient(3.8995646378361104)) < 1e-9)
  assert.ok(bumpyCost(0) < bumpyCost(1.9503953741918894))
  assert.ok(bumpyCost(1.9503953741918894) < bumpyCost(3.8995646378361104))
})

test('bumpyRuns: each run ends at the minimum of the valley it starts in', () => {
  // With steps 0.2/n the noise cannot carry a run over a hill, so a start
  // strictly between two odd integers ends at the minimum between them.
  const starts = []
  for (let i = 0; i <= 40; i++) starts.push(-5 + 10 * i / 40)
  const gaussian = VM.sampling.gaussianRandom(VM.sampling.seededRandom(71))
  const runs = bumpyRuns(gaussian, starts, 10000, 0.2, 1)
  const minima = [-3.8995646378361104, -1.9503953741918894, 0, 1.9503953741918894, 3.8995646378361104]
  let atGlobal = 0
  for (const run of runs) {
    let nearest = minima[0]
    for (const m of minima) {
      if (Math.abs(run.end - m) < Math.abs(run.end - nearest)) nearest = m
    }
    assert.ok(Math.abs(run.end - nearest) < 0.05)
    if (nearest === 0) atGlobal++
    const valley = 2 * Math.round(run.start / 2)
    if (Math.abs(run.start - valley) < 0.99) assert.ok(Math.abs(nearest - valley) < 0.2)
  }
  // The 7 starts strictly inside (-1, 1) must end at 0; the two on the
  // hilltops at -1 and 1 are pushed to one side by the noise.
  assert.ok(atGlobal >= 7 && atGlobal <= 9)
})

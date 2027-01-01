/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the variance-reduction methods against closed forms, with the page's
// own seeds and the installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import {
  integrands, integrandMoments, antitheticSample, antitheticEstimate, controls, controlSample, controlEstimate, estimatedBetaBias,
  checkpoints, estimatorErrors, queueWaitingTimes, drawMany, queueStudy, expMean, derivativeTheory, derivativeErrors
} from './method.js'

const VM = loadVM()

// The fitted order of convergence: minus the slope of the least-squares
// line through the points (log10 n, log10 error) with n >= 100.
const fittedOrder = (points) => VM.numerical.orderFromErrorsVsN(points, 0, 'error', { from: 100 }).order

const E = Math.E

function close(actual, expected, tolerance, label) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} vs ${expected}`)
}

test('integrands: each exact value is the integral of f over [0, 1]', () => {
  for (const key of Object.keys(integrands)) {
    close(integrandMoments(integrands[key].f).mean, integrands[key].exact, 1e-10, key)
  }
})

test('integrandMoments: e^x against its closed forms', () => {
  const m = integrandMoments(integrands.exp.f)
  // Var(e^U) = (e^2 - 1)/2 - (e - 1)^2.
  close(m.variance, (E * E - 1) / 2 - (E - 1) ** 2, 1e-10, 'variance')
  // E[e^U e^(1 - U)] = e, so Cov(e^U, e^(1 - U)) = e - (e - 1)^2.
  close(m.antitheticCov, E - (E - 1) ** 2, 1e-10, 'antithetic covariance')
  // E[U e^U] = 1, so Cov(e^U, U) = 1 - (e - 1)/2.
  close(m.controlCov, 1 - (E - 1) / 2, 1e-10, 'control covariance')
  // The even and odd parts about 1/2 are uncorrelated, so their variances add
  // up to Var(f), and the pair average (the even part) has variance
  // (Var + Cov)/2.
  close(m.evenVariance + m.oddVariance, m.variance, 1e-12, 'even + odd')
  // The numbers the page quotes.
  close(m.antitheticCov / m.variance, -0.9677, 5e-5, 'rho')
  close(12 * m.controlCov, 1.6903, 5e-5, 'beta*')
  close(1 / (1 - 12 * m.controlCov ** 2 / m.variance), 61.4, 0.05, 'control factor')
})

test('integrandMoments: sin(pi x) is symmetric about 1/2', () => {
  const m = integrandMoments(integrands.sin.f)
  // f(1 - x) = f(x): the pair is two copies of one value (correlation 1), the
  // odd part vanishes, and f is uncorrelated with U.
  close(m.antitheticCov, m.variance, 1e-10, 'cov = var')
  close(m.oddVariance, 0, 1e-10, 'odd variance')
  close(m.controlCov, 0, 1e-10, 'control covariance')
})

test('antitheticEstimate: unbiased, with the predicted variance and correlation', () => {
  const sample = antitheticSample(VM.sampling.seededRandom(1), integrands.exp.f, 1000)
  const r = antitheticEstimate(sample, 1000)
  const m = integrandMoments(integrands.exp.f)
  // Within 4 standard errors of e - 1, both ways.
  close(r.estimate, integrands.exp.exact, 4 * r.stdError, 'antithetic')
  close(r.crudeEstimate, integrands.exp.exact, 4 * r.crudeStdError, 'crude')
  // SE of n pair averages: sqrt(evenVariance / n). Crude with 2n evaluations:
  // sqrt(variance / (2n)). Sample versions within 10%.
  close(r.stdError / Math.sqrt(m.evenVariance / 1000), 1, 0.1, 'antithetic SE')
  close(r.crudeStdError / Math.sqrt(m.variance / 2000), 1, 0.1, 'crude SE')
  close(r.correlation, m.antitheticCov / m.variance, 0.01, 'correlation')
  // The cumulative sums give the same answer as a direct computation.
  let sum = 0
  for (let i = 0; i < 50; i++) sum += (sample.fu[i] + sample.fm[i]) / 2
  close(antitheticEstimate(sample, 50).estimate, sum / 50, 1e-12, 'n = 50')
})

test('antitheticEstimate: for a symmetric integrand the pairs are worse than crude', () => {
  const sample = antitheticSample(VM.sampling.seededRandom(1), integrands.sin.f, 1000)
  const r = antitheticEstimate(sample, 1000)
  close(r.correlation, 1, 1e-9, 'correlation')
  // Each pair is one value counted twice: n values instead of 2n, so the
  // standard error is sqrt(2) times crude's (within sampling noise).
  close(r.stdError / r.crudeStdError, Math.SQRT2, 0.1, 'SE ratio')
})

test('controlEstimate: unbiased for every beta, variance quadratic in beta with minimum at betaHat', () => {
  const sample = controlSample(VM.sampling.seededRandom(1), integrands.exp.f, 2000)
  const m = integrandMoments(integrands.exp.f)
  const betaStar = 12 * m.controlCov
  for (const beta of [0, 1, betaStar, 3]) {
    const r = controlEstimate(sample, 1000, beta)
    close(r.estimate, integrands.exp.exact, 4 * r.stdError, `beta ${beta}`)
  }
  // beta = 0 is crude Monte Carlo.
  close(controlEstimate(sample, 1000, 0).estimate, sample.sums.f[1000] / 1000, 1e-12, 'beta 0')
  const r = controlEstimate(sample, 1000, betaStar)
  // betaHat estimates beta* = Cov(f, U) / Var(U) = 12 Cov(f, U).
  close(r.betaHat, betaStar, 0.05, 'betaHat')
  // SE at beta*: sqrt(variance (1 - rho^2) / n), within 10%.
  close(r.stdError / Math.sqrt((m.variance - 12 * m.controlCov ** 2) / 1000), 1, 0.1, 'SE at beta*')
  // The sample variance is a parabola in beta with vertex betaHat: the SE at
  // betaHat is the smallest, and beta = 2 betaHat gives back crude's SE.
  const atHat = controlEstimate(sample, 1000, r.betaHat).stdError
  assert.ok(atHat <= r.stdError + 1e-15)
  assert.ok(atHat < controlEstimate(sample, 1000, r.betaHat + 0.3).stdError)
  close(controlEstimate(sample, 1000, 2 * r.betaHat).stdError, controlEstimate(sample, 1000, 0).stdError, 1e-12, 'beta = 2 betaHat')
})

test('controls: each known mean is the integral of h over [0, 1]', () => {
  for (const key of Object.keys(controls)) {
    close(VM.numerical.simpsonEstimate(controls[key].h, 0, 1, 2000), controls[key].mean, 1e-10, key)
  }
})

test('controlEstimate: U(1 - U) is nearly perfectly correlated with sin(pi U)', () => {
  const sample = controlSample(VM.sampling.seededRandom(1), integrands.sin.f, 2000, controls.parabola)
  // E[U(1 - U) sin(pi U)] = 4/pi^3, E[C] = 1/6, Var(C) = 1/180.
  const cov = 4 / Math.PI ** 3 - 1 / (3 * Math.PI)
  const variance = 1 / 2 - 4 / Math.PI ** 2
  const betaStar = 180 * cov
  close(betaStar, 4.1225, 5e-5, 'beta*')
  const factor = 1 / (1 - 180 * cov ** 2 / variance)
  close(factor, 317.8, 0.05, 'variance reduction factor')
  const r = controlEstimate(sample, 1000, betaStar)
  close(r.estimate, integrands.sin.exact, 4 * r.stdError, 'estimate')
  close(r.betaHat, betaStar, 0.05, 'betaHat')
  // The ratio of standard errors is the square root of the factor.
  close(controlEstimate(sample, 1000, 0).stdError / r.stdError / Math.sqrt(factor), 1, 0.1, 'SE ratio')
})

test('estimatedBetaBias: estimating beta from the same sample biases the estimator, by O(1/N)', () => {
  // The page quotes a bias of about -0.007 at N = 10 for e^x. With 20,000
  // runs the bias is known to +-0.0002, so it is clearly nonzero, and well
  // below the estimator's standard deviation (about 0.024).
  const r = estimatedBetaBias(VM.sampling.seededRandom(5), integrands.exp, 10, 20000)
  assert.ok(r.bias < -5 * r.stdError, `bias ${r.bias} +- ${r.stdError}`)
  close(r.bias, -0.0073, 0.001, 'bias at N = 10')
  assert.ok(Math.abs(r.bias) < r.sd / 2)
})

test('checkpoints: even, increasing, from 10 to max', () => {
  const counts = checkpoints(10000)
  assert.equal(counts[0], 10)
  assert.equal(counts[counts.length - 1], 10000)
  for (let i = 0; i < counts.length; i++) {
    assert.equal(counts[i] % 2, 0)
    if (i > 0) assert.ok(counts[i] > counts[i - 1])
  }
})

test('estimatorErrors: three N^(-1/2) rates whose constants are in the predicted ratios', () => {
  const m = integrandMoments(integrands.exp.f)
  const counts = checkpoints(10000)
  const e = estimatorErrors(VM.sampling.seededRandom(51), integrands.exp, 12 * m.controlCov, counts, 200)
  const last = counts.length - 1
  for (const key of ['crude', 'antithetic', 'control']) {
    close(fittedOrder(e[key]), 0.5, 0.06, `${key} order`)
  }
  // RMS error at N evaluations: sqrt(variance / N) for crude,
  // sqrt(2 evenVariance / N) for N/2 pairs, sqrt(variance (1 - rho^2) / N)
  // for the control. 200 runs give each RMS to about 5%.
  close(e.crude[last].error / Math.sqrt(m.variance / 10000), 1, 0.15, 'crude RMS')
  close(e.antithetic[last].error / Math.sqrt(2 * m.evenVariance / 10000), 1, 0.15, 'antithetic RMS')
  close(e.control[last].error / Math.sqrt((m.variance - 12 * m.controlCov ** 2) / 10000), 1, 0.15, 'control RMS')
})

test('queueWaitingTimes: Lindley recursion on a hand-worked example', () => {
  // Arrivals at 1, 2, 4; service times 1.5, 1, 1 (rate 1). Customer 1 waits 0
  // and leaves at 2.5; customer 2 waits 0.5 and leaves at 3.5; customer 3
  // arrives at 4 after that, so waits 0.
  assert.deepEqual(queueWaitingTimes([1, 1, 2], [1.5, 1, 1], 1), [0, 0.5, 0])
  // Doubling the rate halves the service times, so no wait can increase.
  const slow = queueWaitingTimes([1, 1, 2], [1.5, 1, 1], 1)
  const fast = queueWaitingTimes([1, 1, 2], [1.5, 1, 1], 2)
  for (let i = 0; i < 3; i++) assert.ok(fast[i] <= slow[i])
})

test('queueWaitingTimes: long-run mean wait matches lambda / (mu (mu - lambda))', () => {
  // Stationary M/M/1 theory with lambda = 1, mu = 2 gives 0.5. The queue
  // starts empty and successive waits correlate, so allow a loose 20% band
  // at 50000 customers.
  const draw = VM.sampling.exponentialRandom(VM.sampling.seededRandom(3), 1)
  const waits = queueWaitingTimes(drawMany(draw, 50000), drawMany(draw, 50000), 2)
  close(VM.distributions.sampleStats(waits).mean, 0.5, 0.1, 'mean wait')
})

test('queueStudy: common random numbers correlate the servers and cut the variance of the difference', () => {
  const r = queueStudy(VM.sampling.seededRandom(42), 1000, 100, 1, 1.5, 2)
  // Long-run mean waits are 4/3 and 1/2, a difference of 5/6. A run of 1000
  // customers from an empty queue is close to that: allow 4 standard errors
  // of the 100-run mean plus 0.05.
  close(r.commonStats.mean, 5 / 6, 4 * r.commonStats.sd / 10 + 0.05, 'common mean')
  close(r.independentStats.mean, 5 / 6, 4 * r.independentStats.sd / 10 + 0.05, 'independent mean')
  // Both waits increase with every service requirement and decrease with
  // every gap, so with the same customers they are positively correlated;
  // with independent customers the correlation is noise (|r| < 4 / sqrt(100)).
  assert.ok(r.commonStats.correlation > 0.7, `rho ${r.commonStats.correlation}`)
  assert.ok(Math.abs(r.independentStats.correlation) < 0.4)
  assert.ok(r.independentStats.variance / r.commonStats.variance > 1.5)
  // The same server on the same customers: every run's fast wait is below its slow wait.
  for (let i = 0; i < 100; i++) assert.ok(r.common[i] <= r.slow[i])
  // Var(A - B) = Var(A) + Var(B) - 2 rho sd(A) sd(B), exactly, for the sample moments.
  close(r.commonStats.variance, r.slowSd ** 2 + r.fastSd ** 2 - 2 * r.commonStats.correlation * r.slowSd * r.fastSd, 1e-12, 'variance identity')
})

test('queueStudy: the closer the two servers, the larger the gain', () => {
  const near = queueStudy(VM.sampling.seededRandom(42), 1000, 100, 1, 1.5, 1.6)
  const far = queueStudy(VM.sampling.seededRandom(42), 1000, 100, 1, 1.5, 3)
  const gain = r => r.independentStats.variance / r.commonStats.variance
  assert.ok(gain(near) > 5 && gain(far) < 2, `${gain(near)} ${gain(far)}`)
})

test('derivativeTheory: closed forms and their limits', () => {
  // g(theta) = (e^theta - 1)/theta has g'(1) = 1, g(1) = e - 1.
  close(expMean(1), E - 1, 1e-14, 'g(1)')
  close(expMean(0), 1, 1e-14, 'g(0)')
  const small = derivativeTheory(0.01)
  // Central difference: bias g'''(1) h^2 / 6 with g'''(1) = 6 - 2e.
  close(small.bias, (6 - 2 * E) * 1e-4 / 6, 1e-8, 'bias')
  // Independent: (Var e^((1+h)U) + Var e^((1-h)U)) / (4 h^2) ≈ Var(e^U) / (2 h^2).
  close(small.independentVariance * 2e-4 / ((E * E - 1) / 2 - (E - 1) ** 2), 1, 1e-3, 'independent')
  // Common: tends to Var(U e^U) = (e^2 - 1)/4 - 1 as h -> 0.
  close(small.commonVariance, (E * E - 1) / 4 - 1, 1e-4, 'common')
  // At h = 1 the lower evaluation is the constant 1, so the two coincide.
  close(derivativeTheory(1).independentVariance, derivativeTheory(1).commonVariance, 1e-12, 'h = 1')
})

test('derivativeErrors: simulated RMS errors match sqrt(bias^2 + variance / n)', () => {
  const hs = [0.01, 0.1, 0.5]
  const points = derivativeErrors(VM.sampling.seededRandom(61), hs, 1000, 100)
  for (const p of points) {
    const t = derivativeTheory(p.h)
    // 100 runs give an RMS to about 7%; allow 25%.
    close(p.independent / Math.sqrt(t.bias ** 2 + t.independentVariance / 1000), 1, 0.25, `independent h ${p.h}`)
    close(p.common / Math.sqrt(t.bias ** 2 + t.commonVariance / 1000), 1, 0.25, `common h ${p.h}`)
  }
})

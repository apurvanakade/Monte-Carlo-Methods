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
  integrands, integrandMoments, antitheticSample, antitheticEstimate, controlSample, controlEstimate, estimatedBetaBias,
  checkpoints, estimatorErrors, queueWaitingTimes, drawMany, queueStudy, expMean, derivativeTheory, derivativeErrors,
  normalTail, tailSample, tailEstimate, tailRelativeVariance, exponentialTailRelativeVariance, tailWeightStudy,
  ballVolume, ballWeightBound, ballSecondMoment, ballErrors, ballWeightStudy, scaleSecondMoment, scaleRuns, median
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

test('normalTail and the tail variances: closed forms', () => {
  close(normalTail(4.5) / 3.3977e-6, 1, 1e-4, 'P(Z > 4.5)')
  // mu = 0 is crude Monte Carlo: relative variance (1 - l) / l.
  const l = normalTail(3)
  close(tailRelativeVariance(3, 0), (1 - l) / l, 1e-9 / l, 'crude')
  // The numbers the page quotes at gamma = 4.5.
  close(tailRelativeVariance(4.5, 4.5), 5.09, 0.005, 'shifted normal')
  close(exponentialTailRelativeVariance(4.5), 0.00717, 5e-5, 'shifted exponential')
  // Second moment by Simpson's rule on the weight squared times the proposal
  // density, for the shifted normal: int_gamma^inf phi(y)^2 / phi(y - mu) dy.
  const gamma = 2, mu = 1.5
  const pdf = y => VM.distributions.normalPdf(y, 0, 1)
  const numeric = VM.numerical.simpsonEstimate(y => pdf(y) ** 2 / pdf(y - mu), gamma, gamma + 20, 20000)
  close(numeric / normalTail(gamma) ** 2 - 1, tailRelativeVariance(gamma, mu), 1e-6, 'shifted normal, numeric')
  // And for the shifted exponential: int_gamma^inf phi(y)^2 / (gamma e^(-gamma (y - gamma))) dy.
  const numericExp = VM.numerical.simpsonEstimate(y => pdf(y) ** 2 / (gamma * Math.exp(-gamma * (y - gamma))), gamma, gamma + 20, 20000)
  close(numericExp / normalTail(gamma) ** 2 - 1, exponentialTailRelativeVariance(gamma), 1e-6, 'shifted exponential, numeric')
})

test('tailEstimate: crude misses the tail, the shifted proposal finds it', () => {
  const zs = tailSample(VM.sampling.seededRandom(1), 10000)
  // 10,000 crude samples expect 0.034 points beyond 4.5: none, and then the
  // estimate and its reported standard error are both zero.
  const crude = tailEstimate(zs, 10000, 4.5, 0)
  assert.equal(crude.hits, 0)
  assert.equal(crude.estimate, 0)
  assert.equal(crude.stdError, 0)
  // Shifted to mu = gamma, about half the points land in the tail and the
  // estimate is within 4 reported standard errors of the truth, with relative
  // standard error near sqrt(5.09 / N).
  const shifted = tailEstimate(zs, 1000, 4.5, 4.5)
  assert.ok(shifted.hits > 450 && shifted.hits < 550)
  close(shifted.estimate, shifted.trueValue, 4 * shifted.stdError, 'shifted estimate')
  close(shifted.stdError / shifted.estimate, Math.sqrt(tailRelativeVariance(4.5, 4.5) / 1000), 0.01, 'relative SE')
  // At a visible threshold both work, and crude is a count: hits / n.
  const easy = tailEstimate(zs, 10000, 1, 0)
  close(easy.estimate, easy.hits / 10000, 1e-15, 'crude is a fraction')
  close(easy.estimate, normalTail(1), 4 * easy.stdError, 'crude at gamma = 1')
})

test('tailWeightStudy: sample relative variances match the closed forms', () => {
  for (const gamma of [1, 3, 6]) {
    const r = tailWeightStudy(VM.sampling.seededRandom(71), gamma, 20000)
    close(r.normal / tailRelativeVariance(gamma, gamma), 1, 0.05, `normal ${gamma}`)
    close(r.exponential / exponentialTailRelativeVariance(gamma), 1, 0.08, `exponential ${gamma}`)
  }
})

test('ball: volume, weight bound and second moment', () => {
  close(ballVolume(2), Math.PI, 1e-12, 'disk')
  close(ballVolume(3), 4 * Math.PI / 3, 1e-12, 'ball')
  // V_20 = pi^10 / 10!.
  close(ballVolume(20), Math.PI ** 10 / 3628800, 1e-14, 'V_20')
  // E[W^2] <= max W * E[W] = max W * V, so the second moment over V^2 is at
  // most max W / V, which Stirling puts near sqrt(pi d).
  for (const d of [2, 10, 20, 40]) {
    const second = ballSecondMoment(d, 1 / d)
    assert.ok(second > 1 && second < ballWeightBound(d), `d ${d}: ${second}`)
    close(ballWeightBound(d) / Math.sqrt(Math.PI * d), 1, 0.1, `Stirling d ${d}`)
  }
  // In two dimensions with s^2 = 1/2 the radial integral is elementary:
  // E[W^2] / V^2 = (pi * 2 pi int_0^1 r e^(r^2) dr) / pi^2 = e - 1.
  close(ballSecondMoment(2, 0.5), E - 1, 1e-9, 'd = 2')
  // The numbers the page quotes for d = 20.
  close(ballSecondMoment(20, 1 / 20), 4.10, 0.005, 'd = 20')
  close(ballWeightStudy(VM.sampling.seededRandom(83), 20, 20000) / ballSecondMoment(20, 1 / 20), 1, 0.05, 'sampled d = 20')
})

test('ballErrors: N^(-1/2) with the predicted constant in 20 dimensions', () => {
  const counts = checkpoints(2000)
  const errors = ballErrors(VM.sampling.seededRandom(81), 20, counts, 40)
  close(fittedOrder(errors), 0.5, 0.1, 'order')
  const last = errors[errors.length - 1]
  // Relative RMS error sqrt((E[W^2]/V^2 - 1) / N); 40 runs give it to about 11%.
  close(last.error / Math.sqrt((ballSecondMoment(20, 1 / 20) - 1) / 2000), 1, 0.3, 'relative RMS')
})

test('scaleSecondMoment: 3 s^6 / (2 s^2 - 1)^(5/2), infinite for s^2 <= 1/2', () => {
  // s = 1 is crude Monte Carlo: E[X^4] = 3.
  close(scaleSecondMoment(1), 3, 1e-12, 's = 1')
  // The minimum is at s^2 = 3: 81 / 5^(5/2).
  close(scaleSecondMoment(Math.sqrt(3)), 81 / Math.pow(5, 2.5), 1e-12, 's = sqrt 3')
  assert.ok(scaleSecondMoment(Math.sqrt(3)) < scaleSecondMoment(1.6) && scaleSecondMoment(Math.sqrt(3)) < scaleSecondMoment(1.9))
  assert.equal(scaleSecondMoment(0.7), Infinity)
  assert.equal(scaleSecondMoment(0.5), Infinity)
  // Against Simpson's rule on y^4 phi(y)^2 / q(y) for s = 1.5.
  const s = 1.5
  const numeric = VM.numerical.simpsonEstimate(y => y ** 4 * VM.distributions.normalPdf(y, 0, 1) ** 2 / VM.distributions.normalPdf(y, 0, s * s), -30, 30, 20000)
  close(numeric, scaleSecondMoment(s), 1e-8, 's = 1.5, numeric')
})

test('scaleRuns: a wide proposal works, a narrow one is confidently wrong', () => {
  const counts = checkpoints(10000, 24)
  // s = 1.7: finite variance. The reported standard errors are honest: about
  // 95% of the 200 intervals cover 1, and the median reported SE is the true
  // one, sqrt((second moment - 1) / N).
  const wide = scaleRuns(VM.sampling.seededRandom(91), 1.7, counts, 200, 8)
  assert.equal(wide.running.length, 8)
  assert.equal(wide.running[0].length, counts.length)
  let covered = 0
  for (const f of wide.final) if (Math.abs(f.estimate - 1) < 1.96 * f.stdError) covered++
  assert.ok(covered >= 180, `covered ${covered}`)
  const ses = []
  for (const f of wide.final) ses.push(f.stdError)
  close(median(ses) / Math.sqrt((scaleSecondMoment(1.7) - 1) / 10000), 1, 0.05, 'median SE')
  // s = 1 has equal weights, so the effective sample size is N.
  const crude = scaleRuns(VM.sampling.seededRandom(91), 1, counts, 5, 0)
  close(crude.final[0].ess, 10000, 1e-6, 'ESS at s = 1')
  // s = 0.5: infinite variance. Most runs sit below 1 (the mass of x^2 phi(x)
  // far out is almost never sampled), and far fewer than 95% of the reported
  // intervals cover 1.
  const narrow = scaleRuns(VM.sampling.seededRandom(91), 0.5, counts, 200, 8)
  let below = 0, narrowCovered = 0
  for (const f of narrow.final) {
    if (f.estimate < 1) below++
    if (Math.abs(f.estimate - 1) < 1.96 * f.stdError) narrowCovered++
    assert.ok(f.ess >= 1 && f.ess <= 10000)
  }
  assert.ok(below > 140, `below ${below}`)
  assert.ok(narrowCovered < 140, `covered ${narrowCovered}`)
})

test('median: the middle value, or the mean of the two middle ones', () => {
  assert.equal(median([3, 1, 2]), 2)
  assert.equal(median([4, 1, 3, 2]), 2.5)
})

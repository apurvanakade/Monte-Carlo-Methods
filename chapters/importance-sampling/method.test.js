/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the importance-sampling methods against closed forms, with the page's
// own seeds and the installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import {
  checkpoints, normalTail, tailSample, tailEstimate, tailRelativeVariance, exponentialTailRelativeVariance, tailWeightStudy,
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

test('checkpoints: even, increasing, from 10 to max', () => {
  const counts = checkpoints(10000)
  assert.equal(counts[0], 10)
  assert.equal(counts[counts.length - 1], 10000)
  for (let i = 0; i < counts.length; i++) {
    assert.equal(counts[i] % 2, 0)
    if (i > 0) assert.ok(counts[i] > counts[i - 1])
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

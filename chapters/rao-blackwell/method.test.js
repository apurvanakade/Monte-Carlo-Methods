/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the appendix's simulation against the closed forms its exercises
// derive, with fixed seeds and the installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import { checkpoints, endpointEstimates, endpointErrors } from './method.js'

const VM = loadVM()

test('endpointEstimates: the five numbers of the introduction', () => {
  // 1.2 + 0.4 + 5.1 + 0.9 + 1.4 = 9 and the largest is 5.1: twice the average
  // is 3.6, below the maximum, and (6/5) 5.1 = 6.12.
  const estimates = endpointEstimates(5, 1.2 + 0.4 + 5.1 + 0.9 + 1.4, 5.1)
  assert.ok(Math.abs(estimates.doubledMean - 3.6) < 1e-12)
  assert.ok(Math.abs(estimates.scaledMax - 6.12) < 1e-12)
})

test('endpointErrors: RMS errors match the exact variances', () => {
  // Var(2 average) = 1/(3n) and Var((n + 1)/n max) = 1/(n (n + 2)) for theta = 1.
  // The relative standard error of an RMS over R runs is sqrt((kurtosis - 1)/(4R)).
  // The kurtosis is below 3 for the average and tends to 9 for the maximum
  // (whose gap to theta is nearly exponential), so with R = 20,000 the relative
  // standard errors are at most 0.5% and 1%; allow four of them.
  const counts = [5, 100]
  const errors = endpointErrors(VM.sampling.seededRandom(1), counts, 20000)
  for (let k = 0; k < counts.length; k++) {
    const n = counts[k]
    assert.ok(Math.abs(errors.doubledMean[k].error * Math.sqrt(3 * n) - 1) < 0.02)
    assert.ok(Math.abs(errors.scaledMax[k].error * Math.sqrt(n * (n + 2)) - 1) < 0.04)
  }
})

test("endpointErrors: the figure's fitted orders are 1/2 and 1", () => {
  const errors = endpointErrors(VM.sampling.seededRandom(71), checkpoints(10000), 200)
  const order = points => VM.numerical.orderFromErrorsVsN(points, 0, 'error', { from: 100 }).order
  assert.ok(Math.abs(order(errors.doubledMean) - 0.5) < 0.1)
  assert.ok(Math.abs(order(errors.scaledMax) - 1) < 0.1)
})

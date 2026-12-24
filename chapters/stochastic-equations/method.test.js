/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the chapter's simulations against theory, with fixed seeds and the
// installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import { brownianPaths, brownianEndpoints, coarsen, increments, endpointSummary, pathVariation, endpointSums,
  gbmValue, gbmPath, gbmTheory, sampleSummary, eulerMaruyama, milstein, gbmStrongErrors,
  emMean, emSecondMoment, emStrongRms, milsteinStrongRms, emWeakErrors, strongRmsPoints, budgetCurve } from './method.js'

const VM = loadVM()

// The fitted order of convergence, as the page computes it: minus the slope
// of the least-squares line through the points (log10 n, log10 error) with n >= 16.
const fittedOrder = (points) => VM.numerical.orderFromErrorsVsN(points, 0, 'error', { from: 16 }).order

const gaussianFor = seed => VM.sampling.gaussianRandom(VM.sampling.seededRandom(seed))

// Every power of two from 2^lo to 2^hi.
function powersOfTwo(lo, hi) {
  const out = []
  for (let k = lo; k <= hi; k++) out.push(2 ** k)
  return out
}

test('brownianPaths: starts at 0, on the time grid, deterministic', () => {
  const a = brownianPaths(gaussianFor(1), 2, 200, 5)
  assert.equal(a.times.length, 201)
  assert.equal(a.times[0], 0)
  assert.ok(Math.abs(a.times[200] - 2) < 1e-12)
  assert.equal(a.paths.length, 5)
  for (const w of a.paths) {
    assert.equal(w.length, 201)
    assert.equal(w[0], 0)
  }
  assert.deepEqual(a, brownianPaths(gaussianFor(1), 2, 200, 5))
})

test('brownianPaths: W(T) ~ N(0, T), increments have variance dt, Cov(W(s), W(t)) = min(s, t)', () => {
  const T = 2, N = 64, M = 4000
  const {paths} = brownianPaths(gaussianFor(5), T, N, M)
  const ends = [], incs = []
  let cross = 0
  for (const w of paths) {
    ends.push(w[N])
    incs.push(w[1] - w[0])
    cross += w[N / 4] * w[N]
  }
  const e = VM.distributions.sampleStats(ends)
  // Var(W(T)) = T, so the sample mean has standard error sqrt(T / M); a
  // normal sample's variance has relative standard error sqrt(2 / M).
  assert.ok(Math.abs(e.mean) < 4 * Math.sqrt(T / M), `mean ${e.mean}`)
  assert.ok(Math.abs(e.variance / T - 1) < 4 * Math.sqrt(2 / M), `var ${e.variance}`)
  const inc = VM.distributions.sampleStats(incs)
  assert.ok(Math.abs(inc.variance / (T / N) - 1) < 4 * Math.sqrt(2 / M), `inc var ${inc.variance}`)
  // Cov(W(s), W(t)) = min(s, t) = T / 4 here. The product W(s) W(t) has
  // variance s t + 2 s^2 = 3 T^2 / 8.
  assert.ok(Math.abs(cross / M - T / 4) < 4 * Math.sqrt(3 * T * T / 8 / M), `cov ${cross / M}`)
})

test('coarsen and increments: the same path on a coarser grid', () => {
  const {times, paths} = brownianPaths(gaussianFor(2), 1, 64, 1)
  const coarse = coarsen(paths[0], 16)
  assert.deepEqual(coarse, [paths[0][0], paths[0][16], paths[0][32], paths[0][48], paths[0][64]])
  assert.deepEqual(coarsen(times, 16), [0, 0.25, 0.5, 0.75, 1])
  // The increments add back up to the endpoint.
  let sum = 0
  for (const dw of increments(coarse)) sum += dw
  assert.ok(Math.abs(sum - paths[0][64]) < 1e-12)
})

test('endpointSummary: the page\'s default sample, and P(|W(1)| > 2) = 4.55%', () => {
  // Seed 1, 1024 steps, 200 paths: the Brownian-motion app on page load.
  const {paths} = brownianPaths(gaussianFor(1), 1, 1024, 200)
  const s = endpointSummary(paths, 1)
  assert.equal(s.count, 200)
  assert.ok(Math.abs(s.mean) < 4 / Math.sqrt(200), `mean ${s.mean}`)
  assert.ok(Math.abs(s.variance - 1) < 4 * Math.sqrt(2 / 199), `var ${s.variance}`)
  // The count outside +-2 is Binomial(200, 0.0455): mean 9.1, sd 2.9.
  assert.ok(Math.abs(s.outside - 9.1) < 4 * 2.95, `outside ${s.outside}`)
})

test('pathVariation: the sum of dW^2 is near T, the sum of |dW| near sqrt(2 N T / pi)', () => {
  const T = 1, N = 4096
  const {paths} = brownianPaths(gaussianFor(2), T, N, 1)
  const v = pathVariation(paths[0])
  assert.equal(v.squares.length, N + 1)
  assert.equal(v.squares[0], 0)
  assert.equal(v.squares[N], v.sumSquares)
  // E = T and Var = 2 T^2 / N, from E[Z^4] = 3.
  assert.ok(Math.abs(v.sumSquares - T) < 4 * Math.sqrt(2 / N) * T, `sum of squares ${v.sumSquares}`)
  // E|Z| = sqrt(2 / pi) and Var|Z| = 1 - 2 / pi, each step scaled by sqrt(dt).
  assert.ok(Math.abs(v.sumAbs - Math.sqrt(2 * N * T / Math.PI)) < 4 * Math.sqrt(T * (1 - 2 / Math.PI)), `sum of |dW| ${v.sumAbs}`)
  // The page quotes W(1) = -0.242 for its figures' path: seed 6, 2^14 steps.
  const fine = brownianPaths(gaussianFor(6), 1, 16384, 1).paths[0]
  assert.ok(Math.abs(fine[16384] + 0.2417) < 1e-3, `W(1) ${fine[16384]}`)
  // A coarser grid's running sum has fewer, larger terms, but the same limit.
  const coarse = pathVariation(coarsen(paths[0], 16))
  assert.ok(Math.abs(coarse.sumSquares - T) < 4 * Math.sqrt(2 / 256) * T)
})

test('endpointSums: right - left is the sum of dW^2, right + left is W(T)^2', () => {
  // The telescoping identity W_{n+1}^2 - W_n^2 = (W_{n+1} + W_n) dW_n, exact
  // on every path and grid.
  const {paths} = brownianPaths(gaussianFor(7), 1, 512, 3)
  for (const w of paths) {
    const s = endpointSums(w)
    const v = pathVariation(w)
    const end = w[w.length - 1]
    assert.ok(Math.abs(s.right - s.left - v.sumSquares) < 1e-10)
    assert.ok(Math.abs(s.right + s.left - end * end) < 1e-10)
    assert.ok(Math.abs(s.average - end * end / 2) < 1e-10)
  }
})

test('endpointSums: the left sum has mean 0 and the right sum mean T', () => {
  // W_n is independent of dW_n, so E[W_n dW_n] = 0; the right sum adds
  // E[dW^2] = dt per step. Var(left) = sum of t_n dt < T^2 / 2.
  const T = 1, M = 4000
  const {paths} = brownianPaths(gaussianFor(8), T, 32, M)
  let left = 0, right = 0
  for (const w of paths) {
    const s = endpointSums(w)
    left += s.left
    right += s.right
  }
  assert.ok(Math.abs(left / M) < 4 * Math.sqrt(0.5 / M), `left ${left / M}`)
  // Var(right) = Var(left) + Var(sum dW^2) + covariance terms < 2 T^2.
  assert.ok(Math.abs(right / M - T) < 4 * Math.sqrt(2 / M), `right ${right / M}`)
})

test('gbmValue and gbmPath: the exact solution', () => {
  // With no noise it is the ODE's solution.
  assert.ok(Math.abs(gbmValue(0.3, 2, 0.5, 0, 3) - 3 * Math.E) < 1e-12)
  assert.equal(gbmValue(0, 0, 1, 2, 5), 5)
  const {times, paths} = brownianPaths(gaussianFor(3), 1, 20, 1)
  const x = gbmPath(paths[0], times, 1, 0.5, 2)
  assert.equal(x.length, 21)
  assert.equal(x[0], 2)
  assert.ok(Math.abs(x[20] - 2 * Math.exp((1 - 0.125) + 0.5 * paths[0][20])) < 1e-12)
  for (const value of x) assert.ok(value > 0)
})

test('gbmTheory: the opening question\'s numbers', () => {
  // mu = 1, sigma = 2, T = 5: mean e^5, median e^(-5), P(X < x0) = Phi(sqrt(5) / 2).
  const th = gbmTheory(1, 2, 1, 5)
  assert.ok(Math.abs(th.mean - Math.exp(5)) < 1e-9)
  assert.ok(Math.abs(th.median - Math.exp(-5)) < 1e-12)
  assert.ok(Math.abs(th.below - 0.8682) < 1e-4)
  assert.ok(Math.abs(th.sd / th.mean - Math.sqrt(Math.exp(20) - 1)) < 1e-6)
  // Without noise the path is e^(mu t): never below its start when mu > 0.
  assert.equal(gbmTheory(1, 0, 1, 5).below, 0)
  assert.equal(gbmTheory(1, 0, 1, 5).sd, 0)
})

test('sampleSummary: mean, median and fraction below, against gbmTheory', () => {
  const small = sampleSummary([4, 1, 3, 2], 2.5)
  assert.equal(small.mean, 2.5)
  assert.equal(small.median, 2.5)
  assert.equal(small.below, 0.5)
  assert.equal(sampleSummary([5, 1, 3], 2).median, 3)
  // mu = 1, sigma = 0.5, T = 1 keeps the lognormal's tail light, so the sample
  // mean is within 4 theoretical standard errors of e^mu.
  const M = 5000
  const values = []
  for (const w of brownianEndpoints(gaussianFor(3), 1, M)) values.push(gbmValue(w, 1, 1, 0.5, 1))
  const s = sampleSummary(values, 1)
  const th = gbmTheory(1, 0.5, 1, 1)
  assert.ok(Math.abs(s.mean - th.mean) < 4 * th.sd / Math.sqrt(M), `mean ${s.mean}`)
  assert.ok(Math.abs(s.stdError / (th.sd / Math.sqrt(M)) - 1) < 0.15, `se ${s.stdError}`)
  // The fraction below x0 is a binomial proportion.
  assert.ok(Math.abs(s.below - th.below) < 4 * Math.sqrt(th.below * (1 - th.below) / M), `below ${s.below}`)
  // The sample median of M values has standard error about 1 / (2 f sqrt(M)),
  // f the density at the median: for a lognormal, median * sigma * sqrt(pi / 2) / sqrt(M).
  assert.ok(Math.abs(s.median - th.median) < 4 * th.median * 0.5 * Math.sqrt(Math.PI / 2 / M), `median ${s.median}`)
})

test('sampleSummary: with mu = 1, sigma = 2, T = 5 the sample mean misses e^5 with a small standard error', () => {
  // The failure the page shows (seed 3, the app's sample on page load): the
  // first 30 endpoints come from full paths of 200 steps, the rest are drawn
  // directly. The mean e^5 = 148.4 is carried by paths with W(5) near
  // sigma T = 10, 4.5 standard deviations out, which 1000 draws do not reach.
  const gaussian = gaussianFor(3)
  const ends = []
  for (const w of brownianPaths(gaussian, 5, 200, 30).paths) ends.push(w[200])
  for (const end of brownianEndpoints(gaussian, 5, 970)) ends.push(end)
  const values = []
  for (const end of ends) values.push(gbmValue(end, 5, 1, 2, 1))
  const s = sampleSummary(values, 1)
  assert.ok(s.mean < 0.2 * Math.exp(5), `mean ${s.mean}`)
  // The page quotes these two readouts: a mean near 13, a standard error near 5.
  assert.ok(Math.abs(s.mean - 13.05) < 0.1, `mean ${s.mean}`)
  assert.ok(Math.abs(s.stdError - 4.95) < 0.1, `se ${s.stdError}`)
  assert.ok(Math.exp(5) - s.mean > 10 * s.stdError, `mean ${s.mean} se ${s.stdError}`)
  // The median and the fraction below the start are easy: they do not depend
  // on the tail.
  assert.ok(Math.abs(s.below - 0.8682) < 4 * Math.sqrt(0.8682 * 0.1318 / 1000), `below ${s.below}`)
})

test('eulerMaruyama: Euler\'s method without noise, the Brownian path without drift', () => {
  const N = 50, T = 1, dt = T / N
  const zeros = []
  for (let n = 0; n < N; n++) zeros.push(0)
  // b = 0: y_N = (1 + lambda dt)^N.
  const ode = eulerMaruyama(x => 1.5 * x, () => 0, 2, dt, zeros)
  assert.ok(Math.abs(ode[N] - 2 * (1 + 1.5 * dt) ** N) < 1e-12)
  // a = 0, b = 1: X_n = W_n exactly.
  const {paths} = brownianPaths(gaussianFor(4), T, N, 1)
  const walk = eulerMaruyama(() => 0, () => 1, 0, dt, increments(paths[0]))
  for (let n = 0; n <= N; n++) assert.ok(Math.abs(walk[n] - paths[0][n]) < 1e-12)
  // The time argument is the left end of each step: dX = t dt gives the
  // left-endpoint Riemann sum of t, dt^2 N (N - 1) / 2.
  const time = eulerMaruyama((x, t) => t, () => 0, 0, dt, zeros)
  assert.ok(Math.abs(time[N] - dt * dt * N * (N - 1) / 2) < 1e-12)
})

test('milstein: Euler-Maruyama when b is constant; the product formula on geometric Brownian motion', () => {
  const N = 64, dt = 1 / N
  const {paths} = brownianPaths(gaussianFor(4), 1, N, 1)
  const dW = increments(paths[0])
  // b' = 0: the correction vanishes.
  const a = x => -x
  assert.deepEqual(milstein(a, () => 0.7, () => 0, 1, dt, dW), eulerMaruyama(a, () => 0.7, 1, dt, dW))
  // On dX = mu X dt + sigma X dW each step multiplies X by
  // 1 + mu dt + sigma dW + (sigma^2 / 2)(dW^2 - dt).
  const mu = 1, sigma = 0.8
  const x = milstein(v => mu * v, v => sigma * v, () => sigma, 1, dt, dW)
  let product = 1
  for (const dw of dW) product *= 1 + mu * dt + sigma * dw + 0.5 * sigma * sigma * (dw * dw - dt)
  assert.ok(Math.abs(x[N] - product) < 1e-12)
})

test('gbmStrongErrors: agrees with the general steppers', () => {
  const mu = 1, sigma = 1, T = 1
  const {paths} = brownianPaths(gaussianFor(5), T, 64, 1)
  const r = gbmStrongErrors(paths, T, mu, sigma, [16])
  const dW = increments(coarsen(paths[0], 4))
  const exact = gbmValue(paths[0][64], T, mu, sigma, 1)
  const em = eulerMaruyama(v => mu * v, v => sigma * v, 1, T / 16, dW)
  const mil = milstein(v => mu * v, v => sigma * v, () => sigma, 1, T / 16, dW)
  // One path, so the RMS error is that path's error.
  assert.ok(Math.abs(r.em[0].error - Math.abs(em[16] - exact)) < 1e-12)
  assert.ok(Math.abs(r.milstein[0].error - Math.abs(mil[16] - exact)) < 1e-12)
})

test('emMean and emSecondMoment: the moments of the Euler-Maruyama product, against simulation', () => {
  const mu = 1, sigma = 0.5, T = 1, N = 8, M = 20000
  const {paths} = brownianPaths(gaussianFor(6), T, N, M)
  const ends = [], squares = []
  for (const w of paths) {
    const x = eulerMaruyama(v => mu * v, v => sigma * v, 1, T / N, increments(w))
    ends.push(x[N])
    squares.push(x[N] * x[N])
  }
  const first = VM.distributions.sampleStats(ends)
  const second = VM.distributions.sampleStats(squares)
  // Each within 4 estimated standard errors of its closed form.
  assert.ok(Math.abs(first.mean - emMean(mu, T, N)) < 4 * first.sd / Math.sqrt(M), `mean ${first.mean}`)
  assert.ok(Math.abs(second.mean - emSecondMoment(mu, sigma, T, N)) < 4 * second.sd / Math.sqrt(M), `second ${second.mean}`)
  // As N grows they approach the solution's e^(mu T) and e^((2 mu + sigma^2) T).
  assert.ok(Math.abs(emMean(mu, T, 1e6) - Math.exp(mu * T)) < 1e-5)
  assert.ok(Math.abs(emSecondMoment(mu, sigma, T, 1e6) - Math.exp((2 * mu + sigma * sigma) * T)) < 1e-4)
})

test('emStrongRms and milsteinStrongRms: the closed forms, against simulation and the ODE', () => {
  // sigma = 0: both are Euler's method, with error e^(mu T) - (1 + mu dt)^N.
  assert.ok(Math.abs(emStrongRms(1, 0, 1, 10) - (Math.E - 1.1 ** 10)) < 1e-9)
  assert.ok(Math.abs(milsteinStrongRms(1, 0, 1, 10) - (Math.E - 1.1 ** 10)) < 1e-9)
  // sigma = 0.5: the mean of the squared error over M paths, within 4
  // estimated standard errors of the closed form's square.
  const mu = 1, sigma = 0.5, T = 1, N = 16, M = 20000
  const {paths} = brownianPaths(gaussianFor(9), T, N, M)
  const emSq = [], milSq = []
  for (const w of paths) {
    const dW = increments(w)
    const exact = gbmValue(w[N], T, mu, sigma, 1)
    const em = eulerMaruyama(v => mu * v, v => sigma * v, 1, T / N, dW)
    const mil = milstein(v => mu * v, v => sigma * v, () => sigma, 1, T / N, dW)
    emSq.push((em[N] - exact) ** 2)
    milSq.push((mil[N] - exact) ** 2)
  }
  const em = VM.distributions.sampleStats(emSq)
  const mil = VM.distributions.sampleStats(milSq)
  assert.ok(Math.abs(em.mean - emStrongRms(mu, sigma, T, N) ** 2) < 4 * em.sd / Math.sqrt(M), `em ${em.mean}`)
  assert.ok(Math.abs(mil.mean - milsteinStrongRms(mu, sigma, T, N) ** 2) < 4 * mil.sd / Math.sqrt(M), `milstein ${mil.mean}`)
  // The leading term sigma^2 sqrt(T dt / 2) e^((mu + sigma^2 / 2) T), within 5% at N = 100.
  const leading = Math.sqrt(0.5 / 100) * Math.exp(1.5)
  assert.ok(Math.abs(emStrongRms(1, 1, 1, 100) / leading - 1) < 0.05)
})

test('orders: Euler-Maruyama is strong 1/2 and weak 1, Milstein strong 1', () => {
  const counts = powersOfTwo(2, 10)
  // From the closed forms.
  assert.ok(Math.abs(fittedOrder(strongRmsPoints('em', 1, 1, 1, counts)) - 0.5) < 0.05)
  assert.ok(Math.abs(fittedOrder(strongRmsPoints('milstein', 1, 1, 1, counts)) - 1) < 0.05)
  assert.ok(Math.abs(fittedOrder(emWeakErrors(1, 1, counts)) - 1) < 0.05)
  // Without noise Euler-Maruyama is Euler's method: order 1.
  assert.ok(Math.abs(fittedOrder(strongRmsPoints('em', 1, 0, 1, counts)) - 1) < 0.05)
  // From simulation, as the page's figure runs it: seed 5, 1000 paths.
  const {paths} = brownianPaths(gaussianFor(5), 1, 1024, 1000)
  const r = gbmStrongErrors(paths, 1, 1, 1, counts)
  assert.ok(Math.abs(fittedOrder(r.em) - 0.5) < 0.1, `em ${fittedOrder(r.em)}`)
  assert.ok(Math.abs(fittedOrder(r.milstein) - 1) < 0.1, `milstein ${fittedOrder(r.milstein)}`)
  for (const p of r.em) assert.ok(p.lo <= p.hi)
})

test('budgetCurve: bias^2 + variance, minimized near N = (2 c^2 K / v)^(1/3)', () => {
  const counts = []
  for (let n = 2; n <= 1000; n++) counts.push(n)
  const K = 1e6
  const curve = budgetCurve(1, 1, 1, K, counts)
  let best = curve[0]
  for (const p of curve) {
    assert.ok(Math.abs(p.rmse ** 2 - p.bias ** 2 - p.sd ** 2) < 1e-12)
    assert.ok(Math.abs(p.m * p.n - K) < 1e-6)
    if (p.rmse < best.rmse) best = p
  }
  // With bias c / N and variance v / M, M N = K: c = mu^2 T e^(mu T) / 2 = e / 2,
  // v = Var(X(1)) = e^2 (e - 1), and the minimizer is (2 c^2 K / v)^(1/3) = 66.3.
  const predicted = (2 * (Math.E / 2) ** 2 * K / (Math.E ** 2 * (Math.E - 1))) ** (1 / 3)
  assert.ok(Math.abs(best.n - predicted) < 4, `best N ${best.n}, predicted ${predicted}`)
  // At the minimum the variance is about twice the squared bias.
  assert.ok(Math.abs(best.sd ** 2 / best.bias ** 2 - 2) < 0.4)
})

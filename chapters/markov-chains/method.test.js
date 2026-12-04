/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the Markov-chain computations against theory, with the page's own
// seeds and the installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import { transitionMatrix, twoStateChain, walkMixing, worstCaseMixing, makeWalkGraphs, symmetrizedWalkMatrix, bottleneckRatio,
  stayProbability, cycleWalk, cycleMatrix, cycleEigenvalue, cycleMode, vertexIndicator, valuesAlong, stationaryMoments,
  exactAutocorrelation, autocorrelationTime, geometricTime, thinnedTime, startBias, chainAverage, checkpoints,
  cycleAverageErrors, independentAverageErrors, convergenceFit, autoregressiveLaw } from './method.js'

const VM = loadVM()

const states = ['A', 'B', 'C', 'D']
const edges = [['A', 'B', 1], ['B', 'C', 1 / 3], ['B', 'A', 1 / 3], ['B', 'D', 1 / 3],
  ['C', 'B', 1 / 2], ['C', 'D', 1 / 2], ['D', 'B', 1 / 2], ['D', 'C', 1 / 2]]
const stationary = [1 / 8, 3 / 8, 2 / 8, 2 / 8]

function close(actual, expected, tolerance, label = '') {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label} ${actual} vs ${expected}`)
}

function uniform(n) {
  return new Array(n).fill(1 / n)
}

test('transitionMatrix: rows sum to 1 and pi = deg/(2|E|) is stationary', () => {
  const P = transitionMatrix(states, edges)
  assert.equal(P[0][1], 1)
  assert.equal(P[1][3], 1 / 3)
  for (const row of P) {
    let sum = 0
    for (const p of row) sum += p
    close(sum, 1, 1e-12)
  }
  // The chain is the simple walk on a graph with 4 edges, so pi_i = deg(i) / 8.
  for (let j = 0; j < 4; j++) {
    let value = 0
    for (let i = 0; i < 4; i++) value += stationary[i] * P[i][j]
    close(value, stationary[j], 1e-12)
  }
})

test('twoStateChain: the closed form matches pushing the distribution through P', () => {
  const chain = twoStateChain(0.3, 0.1, 0, 25)
  // pi P = pi has the solution (b, a) / (a + b), and the trace of P is
  // 1 + lambda, so lambda = 1 - a - b.
  close(chain.stationary[0], 0.25, 1e-12)
  close(chain.stationary[1], 0.75, 1e-12)
  close(chain.lambda, 0.6, 1e-12)
  const evolution = VM.mcmc.evolveDistribution(chain.P, [1, 0], 25)
  for (let n = 0; n <= 25; n++) close(chain.atOne[n], evolution[n][1], 1e-12, `n = ${n}`)
  // a = b = 1 swaps the states at every step: lambda = -1 and no convergence.
  const flip = twoStateChain(1, 1, 0, 6)
  assert.deepEqual(flip.atOne, [0, 1, 0, 1, 0, 1, 0])
  // Started from state 1 the chain reads the same formula from the other side.
  close(twoStateChain(0.3, 0.1, 1, 1).atOne[1], 0.9, 1e-12)
  // a = b = 0 never moves: no unique stationary distribution to report.
  const frozen = twoStateChain(0, 0, 1, 3)
  assert.equal(frozen.stationary, null)
  assert.deepEqual(frozen.atOne, [1, 1, 1, 1])
})

test('walkMixing: distance to stationarity never increases; known values', () => {
  const P = transitionMatrix(states, edges)
  const run = walkMixing(P, stationary, 0, 15, 0.25)
  assert.equal(run.tv.length, 16)
  // pi_t P - pi P has L1 norm at most that of pi_t - pi, so TV is non-increasing.
  for (let t = 0; t < 15; t++) assert.ok(run.tv[t + 1] <= run.tv[t] + 1e-12)
  // From A: pi_4 = (2/9, 1/6, 11/36, 11/36), at distance 5/24 from (1, 3, 2, 2)/8,
  // and pi_3 = (0, 2/3, 1/6, 1/6), at distance 7/24.
  close(run.tv[3], 7 / 24, 1e-12)
  close(run.tv[4], 5 / 24, 1e-12)
  assert.equal(run.mixingTime, 4)
  assert.equal(walkMixing(P, stationary, 0, 15, -1).mixingTime, null)
  // The lazy walk on K_n has eigenvalues 1 and (n - 2) / (2 (n - 1)), and from
  // a vertex its distance to uniform is (1 - 1/n) lambda^t exactly.
  const g = makeWalkGraphs().get('Complete graph (n = 15)')
  const lazy = VM.discreteMath.randomWalkMatrix(g.nodeCount, g.edges, {lazy: true})
  const complete = walkMixing(lazy.P, lazy.stationary, 0, 10, 0.25)
  for (let t = 0; t <= 10; t++) close(complete.tv[t], (14 / 15) * (13 / 28) ** t, 1e-12, `t = ${t}`)
  assert.equal(complete.mixingTime, 2)
})

test('worstCaseMixing: the maximum over starts, and the first time it is at most 1/4', () => {
  const P = transitionMatrix(states, edges)
  const worst = worstCaseMixing(P, stationary, 30, 0.25)
  // A, the vertex of degree 1, is the slowest start; from it the time is 4.
  assert.equal(worst.mixingTime, 4)
  assert.equal(worst.worstStart, 0)
  for (let start = 0; start < 4; start++) {
    const run = walkMixing(P, stationary, start, 30, 0.25)
    for (let t = 0; t <= 30; t++) assert.ok(worst.distance[t] >= run.tv[t] - 1e-12)
  }
  // A rotation of the cycle maps one start to any other, so every start has
  // the same distance and the worst case is the walk from vertex 0.
  const cycle = cycleMatrix(15)
  const fromZero = walkMixing(cycle, uniform(15), 0, 100, 0.25)
  const cycleWorst = worstCaseMixing(cycle, uniform(15), 100, 0.25)
  for (let t = 0; t <= 100; t++) close(cycleWorst.distance[t], fromZero.tv[t], 1e-12)
  assert.equal(cycleWorst.mixingTime, 43)
  // The simple walk on a path is periodic: from any start, half the vertices
  // have probability zero at each time, so the distance never drops below 1/2.
  const path = makeWalkGraphs().get('Path (n = 21)')
  const simple = VM.discreteMath.randomWalkMatrix(path.nodeCount, path.edges)
  const periodic = worstCaseMixing(simple.P, simple.stationary, 200, 0.25)
  assert.equal(periodic.mixingTime, null)
  assert.ok(periodic.distance[200] >= 0.5 - 1e-9)
})

test('makeWalkGraphs: vertex and edge counts of each family', () => {
  const g = makeWalkGraphs()
  assert.equal(g.size, 11)
  const barbell = g.get('Barbell (bottleneck)')
  // Two K_8 (28 edges each) plus the two edges through the middle vertex.
  assert.equal(barbell.nodeCount, 17)
  assert.equal(barbell.edges.length, 58)
  assert.equal(g.get('Complete graph (n = 15)').edges.length, 105)
  assert.equal(g.get('Cycle (n = 15)').edges.length, 15)
  assert.equal(g.get('Path (n = 21)').edges.length, 20)
  assert.equal(g.get('Binary tree (depth 4)').nodeCount, 31)
  assert.equal(g.get('Grid 5 × 5').edges.length, 40)
  assert.equal(g.get('Star (n = 15)').nodeCount, 15)
  assert.equal(g.get('Lollipop').edges.length, 28 + 8)
  assert.equal(g.get('3 cliques (3 bottlenecks, cyclic)').edges.length, 3 * 36 + 3)
  assert.equal(g.get('4 cliques (3 bottlenecks)').edges.length, 4 * 36 + 3)
  for (const [, graph] of g) {
    for (const [u, v] of graph.edges) assert.ok(u !== v && u < graph.nodeCount && v < graph.nodeCount)
  }
})

test('every lazy walk in the app mixes within the app\'s 300 steps', () => {
  for (const [name, g] of makeWalkGraphs()) {
    const {P, stationary: pi} = VM.discreteMath.randomWalkMatrix(g.nodeCount, g.edges, {lazy: true})
    const worst = worstCaseMixing(P, pi, 300, 0.25)
    assert.ok(worst.mixingTime !== null, name)
  }
})

test('walk spectrum: the cycle has eigenvalues cos(2 pi j / n); laziness maps lambda to (1 + lambda) / 2', () => {
  const g = makeWalkGraphs().get('Cycle (n = 15)')
  const expected = []
  for (let j = 0; j < 15; j++) expected.push(cycleEigenvalue(15, j))
  expected.sort((a, b) => b - a)
  const simple = VM.discreteMath.randomWalkMatrix(g.nodeCount, g.edges)
  const ev = VM.numerical.symmetricEigenvalues(symmetrizedWalkMatrix(simple.P, simple.degrees))
  for (let j = 0; j < 15; j++) close(ev[j], expected[j], 1e-8, `eigenvalue ${j}`)
  const lazy = VM.discreteMath.randomWalkMatrix(g.nodeCount, g.edges, {lazy: true})
  const lazyEv = VM.numerical.symmetricEigenvalues(symmetrizedWalkMatrix(lazy.P, lazy.degrees))
  for (let j = 0; j < 15; j++) close(lazyEv[j], (1 + expected[j]) / 2, 1e-8, `lazy eigenvalue ${j}`)
  // The symmetrized matrix is symmetric, which is what detailed balance gives.
  const S = symmetrizedWalkMatrix(transitionMatrix(states, edges), [1, 3, 2, 2])
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) close(S[i][j], S[j][i], 1e-12)
  }
})

test('bottleneckRatio: the barbell\'s bell, and Cheeger\'s inequality', () => {
  const g = makeWalkGraphs().get('Barbell (bottleneck)')
  const bell = [0, 1, 2, 3, 4, 5, 6, 7]
  // The bell holds 7 vertices of degree 7 and one of degree 8, of 2|E| = 116:
  // pi(S) = 57/116. Only the degree-8 vertex has an edge out, with flow
  // (8/116)(1/8) = 1/116 for the simple walk and half that for the lazy one.
  const simple = VM.discreteMath.randomWalkMatrix(g.nodeCount, g.edges)
  close(bottleneckRatio(simple.P, simple.stationary, bell), 1 / 57, 1e-12)
  const lazy = VM.discreteMath.randomWalkMatrix(g.nodeCount, g.edges, {lazy: true})
  const phi = bottleneckRatio(lazy.P, lazy.stationary, bell)
  close(phi, 1 / 114, 1e-12)
  // phi^2 / 2 <= 1 - lambda_2 <= 2 phi for any set of stationary mass <= 1/2
  // on the right, and for the best such set on the left; this set is good
  // enough for both.
  const ev = VM.numerical.symmetricEigenvalues(symmetrizedWalkMatrix(lazy.P, lazy.degrees))
  const gap = 1 - ev[1]
  assert.ok(phi * phi / 2 <= gap && gap <= 2 * phi, `gap ${gap}, phi ${phi}`)
})

test('stayProbability: a geometric law for one state, and 1 for the whole space', () => {
  const chain = twoStateChain(0.3, 0.1, 0, 0)
  // Staying at state 0 for n steps means n failures to leave: (1 - a)^n.
  close(stayProbability(chain.P, [0], 0, 7), 0.7 ** 7, 1e-12)
  close(stayProbability(chain.P, [0, 1], 0, 7), 1, 1e-12)
  // The page quotes 0.46 for the lazy walk staying in a bell of the barbell
  // for 100 steps; the rough rate exp(-100 phi) = exp(-100/114) is 0.42.
  const g = makeWalkGraphs().get('Barbell (bottleneck)')
  const lazy = VM.discreteMath.randomWalkMatrix(g.nodeCount, g.edges, {lazy: true})
  const stay = stayProbability(lazy.P, [0, 1, 2, 3, 4, 5, 6, 7], 0, 100)
  close(stay, 0.4578, 5e-4)
  assert.ok(stay > Math.exp(-100 / 114))
})

test('cycleWalk: steps are +-1 mod n, frequencies near uniform, deterministic', () => {
  const n = 15
  const walk = cycleWalk(VM.sampling.seededRandom(3), n, 5000)
  assert.equal(walk.length, 5001)
  assert.equal(walk[0], 0)
  for (let i = 0; i < 5000; i++) {
    const d = (walk[i + 1] - walk[i] + n) % n
    assert.ok(d === 1 || d === n - 1)
  }
  // The fraction of time at a vertex has mean 1/15 and standard error
  // sqrt((1/15)(14/15) tau / 5000) with tau = 13/3, about 0.0073: allow 4 of them.
  const se = Math.sqrt((14 / 225) * (13 / 3) / 5000)
  for (let v = 0; v < n; v++) {
    const frequency = chainAverage(valuesAlong(walk, vertexIndicator(n, v))).mean
    close(frequency, 1 / n, 4 * se, `vertex ${v}`)
  }
  assert.deepEqual(cycleWalk(VM.sampling.seededRandom(3), n, 5000), walk)
  assert.equal(cycleWalk(VM.sampling.seededRandom(3), n, 10, 4)[0], 4)
})

test('cycleMode: an eigenfunction of the walk with mean 0 and variance 1/2', () => {
  const n = 15
  const P = cycleMatrix(n)
  for (const j of [1, 7]) {
    const g = cycleMode(n, j)
    const lambda = cycleEigenvalue(n, j)
    // (P g)(x) = (g(x - 1) + g(x + 1)) / 2 = cos(2 pi j / n) g(x), by the sum
    // formula for cosines.
    for (let x = 0; x < n; x++) {
      const applied = (g[(x + 1) % n] + g[(x + n - 1) % n]) / 2
      close(applied, lambda * g[x], 1e-12)
      let row = 0
      for (let y = 0; y < n; y++) row += P[x][y] * g[y]
      close(row, applied, 1e-12)
    }
    const moments = stationaryMoments(uniform(n), g)
    close(moments.mean, 0, 1e-12)
    close(moments.variance, 0.5, 1e-12)
  }
})

test('exactAutocorrelation: lambda^k for an eigenfunction, and (n - 2) / 3 for a vertex', () => {
  const n = 15
  const P = cycleMatrix(n)
  for (const j of [1, 7]) {
    const lambda = cycleEigenvalue(n, j)
    const rho = exactAutocorrelation(P, uniform(n), cycleMode(n, j), 3000)
    for (let k = 0; k <= 40; k++) close(rho[k], lambda ** k, 1e-10, `mode ${j}, lag ${k}`)
    // 1 + 2 (lambda + lambda^2 + ...) = (1 + lambda) / (1 - lambda) = cot^2(pi j / n).
    close(autocorrelationTime(rho), geometricTime(lambda), 1e-8)
    close(geometricTime(lambda), 1 / Math.tan(Math.PI * j / n) ** 2, 1e-10)
  }
  close(geometricTime(cycleEigenvalue(n, 1)), 22.1335, 1e-4)
  // The indicator of a vertex weighs the n - 1 non-constant modes equally, so
  // its time is the mean of cot^2(pi j / n), which is (n - 2) / 3.
  const rho = exactAutocorrelation(P, uniform(n), vertexIndicator(n, 0), 3000)
  close(autocorrelationTime(rho), (n - 2) / 3, 1e-8)
  // One step from the vertex never returns to it: rho_1 = -pi(0) / (1 - pi(0)).
  close(rho[1], -1 / 14, 1e-12)
})

test('chainAverage: the page\'s walk against the theory', () => {
  const n = 15
  const walk = cycleWalk(VM.sampling.seededRandom(3), n, 5000).slice(1)
  const slow = chainAverage(valuesAlong(walk, cycleMode(n, 1)))
  assert.equal(slow.n, 5000)
  // The true standard error is sqrt(0.5 * 22.13 / 5000) = 0.047; allow 4.
  close(slow.mean, 0, 4 * Math.sqrt(0.5 * 22.1335 / 5000))
  // The naive one ignores the correlation: about sqrt(0.5 / 5000) = 0.01.
  close(slow.naiveError, 0.01, 0.001)
  // The lag-1 autocorrelation of an eigenfunction is its eigenvalue.
  close(slow.lagOne, cycleEigenvalue(n, 1), 0.02)
  const fast = chainAverage(valuesAlong(walk, cycleMode(n, 7)))
  close(fast.lagOne, cycleEigenvalue(n, 7), 0.02)
  close(fast.mean, 0, 4 * Math.sqrt(0.5 * 0.011047 / 5000))
  assert.deepEqual(chainAverage([2, 2, 2]), {n: 3, mean: 2, naiveError: 0, lagOne: 0})
})

test('thinnedTime: thinning never shortens the time, checked against the exact autocorrelations', () => {
  const lambda = cycleEigenvalue(15, 1)
  close(thinnedTime(lambda, 1), geometricTime(lambda), 1e-12)
  let previous = thinnedTime(lambda, 1)
  for (let k = 2; k <= 60; k++) {
    const time = thinnedTime(lambda, k)
    assert.ok(time > previous, `k = ${k}`)
    previous = time
  }
  // Every k-th sample has autocorrelations rho_(jk), so its time in units of
  // kept samples is 1 + 2 (rho_k + rho_2k + ...); times k in units of steps.
  const rho = exactAutocorrelation(cycleMatrix(15), uniform(15), cycleMode(15, 1), 4000)
  for (const k of [5, 20]) {
    let total = 0
    for (let lag = k; lag < rho.length; lag += k) total += rho[lag]
    close(thinnedTime(lambda, k), k * (1 + 2 * total), 1e-8, `k = ${k}`)
  }
  close(thinnedTime(lambda, 20) / geometricTime(lambda), 1.258, 1e-3)
})

test('startBias: the mean of the average from a fixed start, against the exact distributions', () => {
  const n = 15
  const g = cycleMode(n, 1)
  const lambda = cycleEigenvalue(n, 1)
  const p0 = vertexIndicator(n, 0)
  const evolution = VM.mcmc.evolveDistribution(cycleMatrix(n), p0, 200)
  for (const steps of [1, 10, 200]) {
    let total = 0
    for (let t = 1; t <= steps; t++) {
      for (let x = 0; x < n; x++) total += evolution[t][x] * g[x]
    }
    close(startBias(lambda, g[0], steps), total / steps, 1e-12, `n = ${steps}`)
  }
  // For large n the bias is g0 lambda / ((1 - lambda) n): 10.57 / n here.
  close(5000 * startBias(lambda, 1, 5000), lambda / (1 - lambda), 1e-9)
  close(lambda / (1 - lambda), 10.5668, 1e-4)
})

test('checkpoints: increasing, from 10 to the maximum', () => {
  const counts = checkpoints(10000)
  assert.equal(counts[0], 10)
  assert.equal(counts[counts.length - 1], 10000)
  for (let k = 1; k < counts.length; k++) assert.ok(counts[k] > counts[k - 1])
})

test('error studies: N^(-1/2) with the constant sigma sqrt(tau), for the chain and for independent samples', () => {
  const n = 15
  const counts = checkpoints(10000)
  const sigma = Math.sqrt(0.5)
  const studies = [
    {name: 'slow mode', errors: cycleAverageErrors(VM.sampling.seededRandom(11), n, cycleMode(n, 1), 0, counts, 400), time: geometricTime(cycleEigenvalue(n, 1))},
    {name: 'fast mode', errors: cycleAverageErrors(VM.sampling.seededRandom(12), n, cycleMode(n, 7), 0, counts, 400), time: geometricTime(cycleEigenvalue(n, 7))},
    {name: 'independent', errors: independentAverageErrors(VM.sampling.seededRandom(13), n, cycleMode(n, 1), 0, counts, 400), time: 1}
  ]
  for (const study of studies) {
    assert.equal(study.errors.length, counts.length)
    const last = study.errors[study.errors.length - 1]
    // The RMS error at 10,000 steps is sigma sqrt(tau / 10000). An RMS over
    // 400 runs has relative standard error about 1 / sqrt(800) = 3.5%; allow 4.
    close(last.error / (sigma * Math.sqrt(study.time / 10000)), 1, 0.15, study.name)
    assert.ok(last.lo <= last.error && last.error <= last.hi * 2)
    // The slope of the log-log fit is the Monte Carlo rate 1/2.
    close(convergenceFit(study.errors).order, 0.5, 0.05, study.name)
  }
})

test('convergenceFit: recovers the order and constant of an exact power law', () => {
  const points = []
  for (const n of [10, 100, 1000, 10000]) points.push({n, error: 3 / n})
  const fit = convergenceFit(points)
  close(fit.order, 1, 1e-9)
  close(10 ** fit.intercept, 3, 1e-9)
  assert.equal(convergenceFit([{n: 100, error: 1}]), null)
})

test('autoregressiveLaw: follows the one-step recursion and tends to N(0, 1)', () => {
  const rho = 0.9
  assert.deepEqual(autoregressiveLaw(rho, 3, 0), {mean: 3, variance: 0})
  // X' = rho X + sqrt(1 - rho^2) Z maps N(m, v) to N(rho m, rho^2 v + 1 - rho^2).
  let mean = 3, variance = 0
  for (let k = 1; k <= 50; k++) {
    mean = rho * mean
    variance = rho * rho * variance + 1 - rho * rho
    const law = autoregressiveLaw(rho, 3, k)
    close(law.mean, mean, 1e-12)
    close(law.variance, variance, 1e-12)
  }
  const late = autoregressiveLaw(rho, 3, 400)
  close(late.mean, 0, 1e-12)
  close(late.variance, 1, 1e-12)
})

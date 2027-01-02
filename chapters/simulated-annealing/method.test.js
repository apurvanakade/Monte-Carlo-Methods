/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the simulated-annealing methods against theory, with fixed seeds and
// the installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import {
  acceptance, boltzmann, fixedSchedule, logSchedule, geometricSchedule, coolingRate,
  threeStates, lineMatrix, lineStep, matrixPower, successCurve, fixedSuccessCurve,
  lineChain, simulatedSuccess, geometricFailures, bestFixedFailures, lineDepths,
  randomCities, distanceMatrix, tourLength, randomTour, neighborCount, validPair,
  twoOptDelta, reverseSegment, randomPair, twoOptDescent, greedyStudy,
  annealTour, annealBest, restartBest, budgetStudy, uphillMoves,
  allTourLengths, tourDistribution, tourLandscape, logCounts, tourProblem
} from './method.js'

const VM = loadVM()

function close(actual, expected, tolerance, message) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} vs ${expected} (tolerance ${tolerance})`)
}

function citiesAndDistances(n, seed) {
  const cities = randomCities(n, VM.sampling.seededRandom(seed))
  return {cities, dist: distanceMatrix(cities)}
}

// ---------------------------------------------------------------------------
// Temperatures
// ---------------------------------------------------------------------------

test('acceptance: 1 downhill, e^(-delta/T) uphill, greedy at T = 0', () => {
  assert.equal(acceptance(-0.3, 0.5), 1)
  assert.equal(acceptance(0, 0.5), 1)
  close(acceptance(0.1, 0.1), Math.exp(-1), 1e-15, 'uphill')
  assert.equal(acceptance(0.1, 0), 0)
  assert.equal(acceptance(0.1, Infinity), 1)
})

test('boltzmann: ratios are e^(-difference/T); limits are uniform', () => {
  const f = [1, 2, 0, 0, 5]
  const p = boltzmann(f, 0.7)
  let sum = 0
  for (const v of p) sum += v
  close(sum, 1, 1e-14, 'sums to 1')
  // p_T(x) / p_T(y) = e^(-(f(x) - f(y)) / T): the constant cancels.
  close(p[0] / p[1], Math.exp(1 / 0.7), 1e-12, 'ratio')
  // T -> 0: uniform on the two global minimizers; T -> infinity: uniform.
  assert.deepEqual(boltzmann(f, 0), [0, 0, 0.5, 0.5, 0])
  assert.deepEqual(boltzmann(f, Infinity), [0.2, 0.2, 0.2, 0.2, 0.2])
  close(boltzmann(f, 0.01)[2], 0.5, 1e-12, 'nearly uniform on the minimizers when cold')
})

test('schedules', () => {
  close(logSchedule(2)(1), 2 / Math.log(2), 1e-15, 'log schedule')
  close(geometricSchedule(2, 0.9)(3), 2 * 0.729, 1e-15, 'geometric schedule')
  // T0 * alpha^n = Tend.
  close(2 * Math.pow(coolingRate(2, 0.05, 367), 367), 0.05, 1e-12, 'cooling rate')
  assert.equal(fixedSchedule(0.3)(17), 0.3)
})

// ---------------------------------------------------------------------------
// The three-state landscape
// ---------------------------------------------------------------------------

test('three states: the transition matrix is the one written out in the page', () => {
  const T = 0.4
  const P = lineMatrix(threeStates, T)
  const up1 = 0.5 * Math.exp(-1 / T)   // 1 -> 2 climbs by 1
  const up3 = 0.5 * Math.exp(-2 / T)   // 3 -> 2 climbs by 2
  const expected = [[1 - up1, up1, 0], [0.5, 0, 0.5], [0, up3, 1 - up3]]
  for (let x = 0; x < 3; x++) {
    for (let y = 0; y < 3; y++) close(P[x][y], expected[x][y], 1e-15, `P(${x + 1}, ${y + 1})`)
  }
})

test('three states: detailed balance with the Boltzmann distribution', () => {
  for (const T of [0.15, 0.5, 2]) {
    const P = lineMatrix(threeStates, T)
    const p = boltzmann(threeStates, T)
    for (let x = 0; x < 3; x++) {
      for (let y = 0; y < 3; y++) close(p[x] * P[x][y], p[y] * P[y][x], 1e-15, `flow ${x} <-> ${y} at T = ${T}`)
    }
    // Detailed balance implies stationarity: p P = p.
    const next = lineStep(p, threeStates, T)
    for (let x = 0; x < 3; x++) close(next[x], p[x], 1e-14, 'stationary')
  }
})

test('three states: T = 0 is greedy search, stuck in the local minimum', () => {
  const P = lineMatrix(threeStates, 0)
  assert.deepEqual(P[0], [1, 0, 0])
  assert.deepEqual(P[2], [0, 0, 1])
  assert.equal(lineChain(threeStates, 0, fixedSchedule(0), 1000, VM.sampling.seededRandom(1)), 0)
})

test('exact n-step probabilities: step by step agrees with the matrix power', () => {
  const counts = [1, 2, 5, 10, 50, 200, 1000]
  const stepped = successCurve(threeStates, 0, fixedSchedule(0.25), counts, 2)
  const powered = fixedSuccessCurve(threeStates, 0, 0.25, counts, 2)
  for (let i = 0; i < counts.length; i++) close(stepped[i].p, powered[i].p, 1e-12, `n = ${counts[i]}`)
  // Two steps are needed to get from state 1 to state 3, each with a known
  // probability: (1/2) e^(-1/T) up, then 1/2 down.
  assert.equal(stepped[0].p, 0)
  close(stepped[1].p, 0.25 * Math.exp(-4), 1e-15, 'two steps')
  // In the long run the chain forgets its start and has the Boltzmann distribution.
  const limit = matrixPower(lineMatrix(threeStates, 0.25), 1e6)
  close(limit[0][2], boltzmann(threeStates, 0.25)[2], 1e-10, 'limit')
})

test('three states: the mean time to reach the global minimum is 4 e^(1/T) + 2', () => {
  // Solve the two linear equations m1 = 1 + (1 - q) m1 + q m2, m2 = 1 + m1 / 2
  // (q = e^(-1/T) / 2 the chance of leaving state 1) by hand: m1 = 2/q + 2.
  // Check the formula against the matrix: m = (I - Q)^(-1) 1 on states 1, 2.
  for (const T of [0.25, 1]) {
    const P = lineMatrix(threeStates, T)
    const a = 1 - P[0][0], b = -P[0][1], c = -P[1][0], d = 1 - P[1][1]
    const m1 = (d - b) / (a * d - b * c)
    close(m1, 4 * Math.exp(1 / T) + 2, 1e-9 * m1, `exact, T = ${T}`)
  }
  // And against the simulated chain at T = 1 (mean 12.87): 4000 runs, each
  // stepped until it first sits in state 3.
  const rng = VM.sampling.seededRandom(3)
  const runs = 4000
  let sum = 0, sumSq = 0
  for (let r = 0; r < runs; r++) {
    let x = 0, steps = 0
    while (x !== 2) {
      x = lineChain(threeStates, x, fixedSchedule(1), 1, rng)
      steps++
    }
    sum += steps
    sumSq += steps * steps
  }
  const mean = sum / runs
  const se = Math.sqrt((sumSq / runs - mean * mean) / runs)
  close(mean, 4 * Math.E + 2, 4 * se, 'simulated hitting time')
})

test('log schedule with c = 1/2: the chain never leaves state 1 with probability 0.716', () => {
  // P(never leave) = prod_{k >= 1} (1 - (k + 1)^(-2) / 2). By Euler's product
  // sin(pi z) / (pi z) = prod_{m >= 1} (1 - z^2 / m^2) at z = 1/sqrt(2), with
  // the m = 1 factor (1/2) divided out, this is 2 sin(pi z) / (pi z).
  const z = Math.SQRT1_2
  const euler = 2 * Math.sin(Math.PI * z) / (Math.PI * z)
  let product = 1
  for (let k = 1; k <= 1e6; k++) product *= 1 - 0.5 / ((k + 1) * (k + 1))
  close(product, euler, 1e-6, 'Euler product')
  close(euler, 0.7164, 5e-5, 'value quoted in the page')
  // So the exact chain is still in state 1 with at least this probability,
  // however long it runs: c = 1/2 is below the depth d* = 1.
  const curve = successCurve(threeStates, 0, logSchedule(0.5), [1000, 100000], 2)
  assert.ok(curve[1].error > euler, `failure ${curve[1].error} stays above ${euler}`)
  close(curve[1].error, curve[0].error, 1e-3, 'and has stopped falling')
})

test('log schedule with c above the depth: the failure falls like k^(-1/c)', () => {
  // For c > d* = 1 the chain follows its equilibrium, where the failure is
  // 1 - p_T(3) ~ e^(-1/T) = (k + 1)^(-1/c).
  const counts = []
  for (let e = 0; e <= 5; e++) {
    for (const lead of [1, 2, 5]) {
      if (lead * 10 ** e <= 1e5) counts.push(lead * 10 ** e)
    }
  }
  for (const c of [2, 4]) {
    const curve = successCurve(threeStates, 0, logSchedule(c), counts, 2)
    const order = VM.numerical.orderFromErrorsVsN(curve, 0, 'error', {from: 1000}).order
    close(order, 1 / c, 0.03, `order for c = ${c}`)
    const last = curve[curve.length - 1]
    close(last.error / Math.pow(last.n + 1, -1 / c), 1, 0.05, `error over (k + 1)^(-1/c) for c = ${c}`)
  }
})

test('simulated chains agree with the exact probabilities', () => {
  // Geometric cooling from 2 to 0.05 in 200 steps: the exact failure
  // probability against the fraction of 4000 simulated runs, within 4
  // binomial standard errors.
  const alpha = coolingRate(2, 0.05, 200)
  const schedule = geometricSchedule(2, alpha)
  const exact = successCurve(threeStates, 0, schedule, [200], 2)[0]
  const simulated = simulatedSuccess(threeStates, 0, schedule, 200, 4000, 2, VM.sampling.seededRandom(21))
  close(simulated.p, exact.p, 4 * simulated.se, 'geometric cooling')
  close(geometricFailures(threeStates, 0, 2, 0.05, [200], 2)[0].error, exact.error, 1e-15, 'geometricFailures is the same computation')
  // A fixed temperature, where the answer is a matrix power.
  const fixed = simulatedSuccess(threeStates, 0, fixedSchedule(0.5), 50, 4000, 2, VM.sampling.seededRandom(11))
  close(fixed.p, fixedSuccessCurve(threeStates, 0, 0.5, [50], 2)[0].p, 4 * fixed.se, 'fixed temperature')
})

test('bestFixedFailures: no temperature of the grid does better', () => {
  const temperatures = [0.1, 0.2, 0.3, 0.5, 1]
  const best = bestFixedFailures(threeStates, 0, temperatures, [100, 1000], 2)
  for (let i = 0; i < 2; i++) {
    for (const T of temperatures) {
      const error = fixedSuccessCurve(threeStates, 0, T, [best[i].n], 2)[0].error
      assert.ok(best[i].error <= error + 1e-15)
    }
  }
  // More steps favor a colder chain.
  assert.ok(best[1].T < best[0].T)
})

test('lineDepths: the depth of each local minimum, by hand', () => {
  assert.deepEqual(lineDepths(threeStates), {depths: [1, 0, Infinity], dStar: 1})
  // f = 0, 3, 1, 2, 0.5, 4, 0.2. State 2 (cost 1) reaches state 4 (0.5) over
  // cost 2: depth 1. State 4 (0.5) reaches state 0 over cost 3: depth 2.5.
  // State 6 (0.2) reaches state 0 over cost 4: depth 3.8.
  const {depths, dStar} = lineDepths([0, 3, 1, 2, 0.5, 4, 0.2])
  assert.equal(depths[0], Infinity)
  assert.equal(depths[1], 0)
  close(depths[2], 1, 1e-12, 'state 2')
  close(depths[4], 2.5, 1e-12, 'state 4')
  close(depths[6], 3.8, 1e-12, 'state 6')
  close(dStar, 3.8, 1e-12, 'd*')
})

// ---------------------------------------------------------------------------
// Tours and 2-opt moves
// ---------------------------------------------------------------------------

test('2-opt: the four-distance formula equals the recomputed change in length', () => {
  const n = 30
  const {dist} = citiesAndDistances(n, 1)
  const rng = VM.sampling.seededRandom(4)
  const tour = randomTour(n, rng)
  for (let trial = 0; trial < 500; trial++) {
    const {i, j} = randomPair(n, rng)
    assert.ok(validPair(n, i, j))
    const before = tourLength(dist, n, tour)
    const delta = twoOptDelta(dist, n, tour, i, j)
    reverseSegment(tour, i, j)
    close(tourLength(dist, n, tour) - before, delta, 1e-12, 'delta')
  }
  // Still a tour: every city once.
  assert.deepEqual(tour.slice().sort((a, b) => a - b), Array.from({length: n}, (_, i) => i))
})

test('2-opt: a move is undone by the same move, and there are n(n - 3)/2 of them', () => {
  const n = 12
  const tour = randomTour(n, VM.sampling.seededRandom(6))
  const copy = tour.slice()
  reverseSegment(tour, 2, 7)
  reverseSegment(tour, 2, 7)
  assert.deepEqual(tour, copy)
  let valid = 0
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (validPair(n, i, j)) valid++
    }
  }
  assert.equal(valid, neighborCount(n))
  assert.equal(neighborCount(30), 405)
})

test('randomPair: uniform over the valid pairs', () => {
  // n = 8 has 20 valid pairs; 40,000 draws give each about 2000, with a
  // binomial standard deviation of 43.6. Allow 5 of them.
  const n = 8
  const rng = VM.sampling.seededRandom(8)
  const counts = new Map()
  for (let t = 0; t < 40000; t++) {
    const {i, j} = randomPair(n, rng)
    const key = i * n + j
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  assert.equal(counts.size, 20)
  for (const count of counts.values()) close(count, 2000, 5 * Math.sqrt(40000 * 0.05 * 0.95), 'pair count')
})

test('greedy 2-opt ends at a tour no 2-opt move shortens', () => {
  const n = 30
  const {dist} = citiesAndDistances(n, 1)
  const tour = randomTour(n, VM.sampling.seededRandom(9))
  const startLength = tourLength(dist, n, tour)
  const result = twoOptDescent(dist, n, tour)
  assert.ok(result.finished)
  assert.ok(result.length < startLength)
  close(result.length, tourLength(dist, n, tour), 1e-10, 'tracked length')
  for (let i = 0; i < n - 2; i++) {
    for (let j = i + 2; j < n; j++) {
      if (!validPair(n, i, j)) continue
      assert.ok(twoOptDelta(dist, n, tour, i, j) >= -1e-12, `move (${i}, ${j}) shortens the tour`)
    }
  }
  // The last pass finds nothing, so the work is a whole number of passes.
  assert.equal(result.work % neighborCount(n), 0)
  // A budget cuts the search short.
  const cut = twoOptDescent(dist, n, randomTour(n, VM.sampling.seededRandom(9)), 100)
  assert.equal(cut.work, 100)
  assert.equal(cut.finished, false)
})

test('greedyStudy: the numbers quoted under the histogram', () => {
  const n = 30
  const {dist} = citiesAndDistances(n, 1)
  const study = greedyStudy(dist, n, 500, VM.sampling.seededRandom(2))
  assert.equal(study.lengths.length, 500)
  close(study.bestLength, 4.7420, 1e-4, 'shortest found')
  close(tourLength(dist, n, study.bestTour), study.bestLength, 1e-10, 'best tour has the best length')
  // Greedy search ends in many different local minima.
  assert.ok(study.distinct > 100)
})

// ---------------------------------------------------------------------------
// Every tour of a few cities
// ---------------------------------------------------------------------------

test('allTourLengths: (n - 1)!/2 tours, and the shortest agrees with all n! orders', () => {
  const n = 7
  const {dist} = citiesAndDistances(n, 5)
  const all = allTourLengths(dist, n)
  assert.equal(all.lengths.length, 360)
  // Independent brute force over every order of the 7 cities.
  let shortest = Infinity, longest = 0
  const order = []
  const used = new Array(n).fill(false)
  const visit = () => {
    if (order.length === n) {
      const length = tourLength(dist, n, order)
      shortest = Math.min(shortest, length)
      longest = Math.max(longest, length)
      return
    }
    for (let c = 0; c < n; c++) {
      if (used[c]) continue
      used[c] = true
      order.push(c)
      visit()
      order.pop()
      used[c] = false
    }
  }
  visit()
  close(all.lengths[0], shortest, 1e-12, 'shortest')
  close(all.lengths[359], longest, 1e-12, 'longest')
  close(all.bestLength, tourLength(dist, n, all.bestTour), 1e-12, 'best tour')
})

test('tourDistribution: uniform when hot, on the shortest tour when cold', () => {
  const n = 9
  const {dist} = citiesAndDistances(n, 2)
  const {lengths} = allTourLengths(dist, n)
  assert.equal(lengths.length, 20160)
  const hot = tourDistribution(lengths, Infinity, 2, 4.5, 50)
  close(hot.pBest, 1 / 20160, 1e-15, 'uniform')
  let sum = 0, mean = 0
  for (const b of hot.bins) sum += b.p
  for (const length of lengths) mean += length / 20160
  close(sum, 1, 1e-12, 'bins sum to 1')
  close(hot.mean, mean, 1e-12, 'mean length of all tours')
  // The ratio of the two shortest tours' probabilities is e^(-gap / T).
  const T = 0.05
  const d = tourDistribution(lengths, T, 2, 4.5, 50)
  let total = 0
  for (const length of lengths) total += Math.exp(-(length - lengths[0]) / T)
  close(d.pBest, 1 / total, 1e-15, 'p of the shortest tour')
  assert.ok(tourDistribution(lengths, 0.005, 2, 4.5, 50).pBest > 0.9999)
  // The numbers the page's exercises use.
  close(lengths[0], 2.1658, 1e-4, 'shortest')
  close(lengths[1] - lengths[0], 0.0703, 1e-4, 'gap to the second shortest')
})

test('tourLandscape: neighbors, local minima and depths of the 9 cities', () => {
  const n = 9
  const {dist} = citiesAndDistances(n, 2)
  const land = tourLandscape(dist, n)
  const count = land.tours.length
  assert.equal(count, 20160)
  // Every tour has n(n - 3)/2 = 27 neighbors, and being a neighbor is mutual.
  for (let s = 0; s < count; s += 97) {
    assert.equal(land.neighbors[s].length, 27)
    for (const t of land.neighbors[s]) {
      assert.ok(t !== undefined && t !== s)
      assert.ok(land.neighbors[t].includes(s))
    }
  }
  assert.equal(land.minima.length, 3)
  // Greedy search started at a local minimum stays there.
  for (const s of land.minima) {
    const tour = land.tours[s].slice()
    close(twoOptDescent(dist, n, tour).length, land.lengths[s], 1e-12, 'a local minimum is a fixed point of greedy search')
  }
  // The depth of each local minimum, recomputed independently: the smallest
  // height h such that a shorter tour is reached through tours of length at
  // most h. Grow the set reachable from the minimum, always adding the
  // shortest tour on its boundary, until a shorter tour than the minimum is added.
  for (let m = 0; m < land.minima.length; m++) {
    const source = land.minima[m]
    if (land.depths[m] === Infinity) {
      for (let s = 0; s < count; s++) assert.ok(land.lengths[s] >= land.lengths[source])
      continue
    }
    const inside = new Uint8Array(count)
    const boundary = new Set()
    inside[source] = 1
    for (const t of land.neighbors[source]) boundary.add(t)
    let height = land.lengths[source]
    for (;;) {
      let next = -1
      for (const t of boundary) {
        if (next === -1 || land.lengths[t] < land.lengths[next]) next = t
      }
      height = Math.max(height, land.lengths[next])
      if (land.lengths[next] < land.lengths[source]) break
      boundary.delete(next)
      inside[next] = 1
      for (const t of land.neighbors[next]) {
        if (!inside[t]) boundary.add(t)
      }
    }
    close(land.depths[m], height - land.lengths[source], 1e-12, `depth of minimum ${m}`)
  }
  close(land.dStar, 0.0603, 1e-4, 'd* quoted in the page')
})

// ---------------------------------------------------------------------------
// Annealing a tour
// ---------------------------------------------------------------------------

test('annealTour: bookkeeping', () => {
  const n = 30
  const {dist} = citiesAndDistances(n, 1)
  const start = randomTour(n, VM.sampling.seededRandom(12))
  const run = annealTour(dist, n, start, {T0: 0.2, alpha: 0.98, stages: 300, stageLength: 100, keepTours: true}, VM.sampling.seededRandom(2))
  assert.equal(run.lengths.length, 301)
  assert.equal(run.tours.length, 301)
  assert.deepEqual(run.tours[0], start)
  // The running length (updated by the four-distance formula) is the true length.
  for (const j of [0, 50, 150, 300]) close(run.lengths[j], tourLength(dist, n, run.tours[j]), 1e-9, `length after ${j} stages`)
  close(run.bestLength, tourLength(dist, n, run.bestTour), 1e-9, 'best tour')
  for (let j = 1; j <= 300; j++) {
    assert.ok(run.best[j] <= run.best[j - 1])
    assert.ok(run.best[j] <= run.lengths[j] + 1e-9)
  }
  close(run.temperatures[299], 0.2 * Math.pow(0.98, 299), 1e-15, 'last temperature')
  // The chain freezes: nothing is accepted in the last stage.
  assert.equal(run.accepted[299], 0)
  assert.ok(run.accepted[0] > 0.2)
})

test('annealTour at a fixed temperature samples the Boltzmann distribution', () => {
  // 8 cities, 2520 tours: the mean length under p_T, by summing over every
  // tour, against the average along a Metropolis chain at T = 0.1
  // (alpha = 1). One length is recorded every 20 proposals.
  const n = 8
  const {dist} = citiesAndDistances(n, 7)
  const {lengths} = allTourLengths(dist, n)
  const exact = tourDistribution(lengths, 0.1, 0, 10, 10).mean
  const start = randomTour(n, VM.sampling.seededRandom(13))
  const run = annealTour(dist, n, start, {T0: 0.1, alpha: 1, stages: 20000, stageLength: 20}, VM.sampling.seededRandom(14))
  const samples = run.lengths.slice(200)
  let sum = 0, sumSq = 0
  for (const v of samples) {
    sum += v
    sumSq += v * v
  }
  const mean = sum / samples.length
  const sd = Math.sqrt(sumSq / samples.length - mean * mean)
  const se = sd / Math.sqrt(VM.mcmc.effectiveSampleSize(samples))
  close(mean, exact, 4 * se, 'mean tour length at T = 0.1')
})

test('annealing finds the shortest of all 20,160 tours of 9 cities', () => {
  const n = 9
  const {dist} = citiesAndDistances(n, 2)
  const shortest = allTourLengths(dist, n).bestLength
  let found = 0
  for (let seed = 1; seed <= 20; seed++) {
    const rng = VM.sampling.seededRandom(seed)
    const run = annealTour(dist, n, randomTour(n, rng), {T0: 0.2, alpha: 0.95, stages: 100, stageLength: 100}, rng)
    assert.ok(run.bestLength >= shortest - 1e-12, 'no tour is shorter than the shortest')
    if (run.bestLength < shortest + 1e-9) found++
  }
  assert.ok(found >= 17, `found the optimum in ${found} of 20 runs`)
})

test('restartBest and annealBest: never below the optimum, and restarts find it on 9 cities', () => {
  const n = 9
  const {dist} = citiesAndDistances(n, 2)
  const shortest = allTourLengths(dist, n).bestLength
  // Greedy search finds the shortest tour from about 2/3 of the starts, so
  // 5000 evaluations (dozens of restarts) miss it with negligible probability.
  close(restartBest(dist, n, 5000, VM.sampling.seededRandom(15)), shortest, 1e-9, 'restarts')
  const rng = VM.sampling.seededRandom(16)
  const annealed = annealBest(dist, n, randomTour(n, rng), {T0: 0.2, Tend: 0.005, work: 5000, stageLength: 100}, rng)
  assert.ok(annealed >= shortest - 1e-12)
})

test('budgetStudy: more work gives shorter tours, for both methods', () => {
  const n = 30
  const {dist} = citiesAndDistances(n, 1)
  const study = budgetStudy(dist, n, [1000, 30000], 10, {T0: 1 / Math.sqrt(n), Tend: 0.02 / Math.sqrt(n), stageLength: 100}, VM.sampling.seededRandom(7))
  for (const series of [study.annealing, study.restarts]) {
    assert.equal(series.length, 2)
    assert.ok(series[1].mean < series[0].mean)
    for (const point of series) {
      assert.ok(point.lo <= point.mean && point.mean <= point.hi)
      // 4.742 is the shortest tour of these cities found by any run on the page.
      assert.ok(point.min > 4.7419)
    }
  }
})

test('uphillMoves: agrees with a count over all 405 neighbors', () => {
  const n = 30
  const {dist} = citiesAndDistances(n, 1)
  const tour = randomTour(n, VM.sampling.seededRandom(17))
  let count = 0, sum = 0
  for (let i = 0; i < n - 2; i++) {
    for (let j = i + 2; j < n; j++) {
      if (!validPair(n, i, j)) continue
      const delta = twoOptDelta(dist, n, tour, i, j)
      if (delta > 0) {
        count++
        sum += delta
      }
    }
  }
  const sampled = uphillMoves(dist, n, tour, 40000, VM.sampling.seededRandom(18))
  const p = count / 405
  close(sampled.fraction, p, 4 * Math.sqrt(p * (1 - p) / 40000), 'fraction uphill')
  close(sampled.mean, sum / count, 0.02, 'mean uphill change')
})

// ---------------------------------------------------------------------------
// Helpers for the page
// ---------------------------------------------------------------------------

test('logCounts: increasing whole numbers from 1 to max', () => {
  const counts = logCounts(100000, 12)
  assert.equal(counts[0], 1)
  assert.equal(counts[counts.length - 1], 100000)
  for (let i = 1; i < counts.length; i++) {
    assert.ok(Number.isInteger(counts[i]) && counts[i] > counts[i - 1])
  }
})

test('tourProblem: the numbers the page quotes for the app\'s first problem', () => {
  const n = 30
  const problem = tourProblem(n, VM.sampling.seededRandom(1))
  // The same cities as the figures, which draw them from the same seed.
  assert.deepEqual(problem.cities, randomCities(n, VM.sampling.seededRandom(1)))
  close(problem.startLength, 13.92, 0.005, 'starting tour')
  close(problem.greedyLength, 4.8625, 1e-4, 'greedy search from the start')
  close(problem.greedyLength, tourLength(problem.dist, n, problem.greedyTour), 1e-10, 'greedy tour')
  // The uphill moves of the starting tour, and the cheapest move out of the
  // greedy tour, as quoted in the exercise on choosing temperatures.
  let uphill = 0, sum = 0, cheapest = Infinity
  for (let i = 0; i < n - 2; i++) {
    for (let j = i + 2; j < n; j++) {
      if (!validPair(n, i, j)) continue
      const delta = twoOptDelta(problem.dist, n, problem.start, i, j)
      if (delta > 0) {
        uphill++
        sum += delta
      }
      cheapest = Math.min(cheapest, twoOptDelta(problem.dist, n, problem.greedyTour, i, j))
    }
  }
  assert.equal(uphill, 254)
  close(sum / uphill, 0.40, 0.005, 'mean uphill move')
  close(cheapest, 0.0054, 5e-5, 'cheapest move out of the greedy tour')
  // The default run of the app: annealing ends below greedy search.
  const run = annealTour(problem.dist, n, problem.start, {T0: 0.2, alpha: 0.98, stages: 300, stageLength: 100}, VM.sampling.seededRandom(2))
  close(run.bestLength, 4.7864, 1e-4, 'default run')
  assert.ok(run.bestLength < problem.greedyLength)
})

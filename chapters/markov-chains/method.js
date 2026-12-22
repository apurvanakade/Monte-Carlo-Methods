/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The Markov-chain computations behind chapters/markov-chains/index.qmd: the
// example chain's matrix, the two-state chain, distances to stationarity and
// mixing times, the graph-walk app's graphs and spectrum, the random walk on
// a cycle with its autocorrelations, and the error of an average along a
// chain. Imported by the page's OJS cells and by method.test.js. Pure
// functions of numbers and a random source `rng` (a function returning
// uniforms on [0, 1), e.g. from VM.sampling.seededRandom); the library is
// read as globalThis.VM; no DOM, no OJS.

// The transition matrix of the walk with the given directed, weighted edges
// [from, to, p] on named states: P[i][j] is the probability of i -> j.
export function transitionMatrix(states, edges) {
  const P = []
  for (let i = 0; i < states.length; i++) P.push(new Array(states.length).fill(0))
  for (const [from, to, p] of edges) P[states.indexOf(from)][states.indexOf(to)] = p
  return P
}

// The two-state chain on {0, 1} that leaves 0 with probability a and leaves
// 1 with probability b: its matrix, its stationary distribution (b, a) /
// (a + b), its second eigenvalue 1 - a - b, and P(X_n = 1) for n = 0..steps
// from the given start state, by the closed form
// pi(1) + lambda^n (p0(1) - pi(1)). At a = b = 0 the chain never moves:
// every distribution is stationary, `stationary` is null, and P(X_n = 1)
// stays at the start.
export function twoStateChain(a, b, start, steps) {
  const P = [[1 - a, a], [b, 1 - b]]
  const lambda = 1 - a - b
  const atOne = []
  if (a + b === 0) {
    for (let n = 0; n <= steps; n++) atOne.push(start)
    return {P, stationary: null, lambda, atOne}
  }
  const stationary = [b / (a + b), a / (a + b)]
  let power = 1
  for (let n = 0; n <= steps; n++) {
    atOne.push(stationary[1] + power * (start - stationary[1]))
    power *= lambda
  }
  return {P, stationary, lambda, atOne}
}

// pi_t for t = 0..maxTime from the all-mass-on-`start` distribution, its
// total variation distance to `stationary` at every step, and the first time
// the distance is at most the threshold (null if it never is by maxTime). The
// distance never increases, so it stays below the threshold from then on.
export function walkMixing(P, stationary, start, maxTime, threshold) {
  const VM = globalThis.VM
  const p0 = new Array(P.length).fill(0)
  p0[start] = 1
  const distributions = VM.mcmc.evolveDistribution(P, p0, maxTime)
  const tv = []
  let mixingTime = null
  for (let t = 0; t <= maxTime; t++) {
    const d = VM.mcmc.totalVariation(distributions[t], stationary)
    tv.push(d)
    if (mixingTime === null && d <= threshold) mixingTime = t
  }
  return {distributions, tv, mixingTime}
}

// The worst-case distance d(t) = max over start states of the total variation
// distance to `stationary` after t steps, for t = 0..maxTime, and the mixing
// time: the first t with d(t) <= threshold (null if there is none by
// maxTime). worstStart is a start state that attains the mixing time (or, if
// there is none, the largest distance at maxTime).
export function worstCaseMixing(P, stationary, maxTime, threshold) {
  const distance = new Array(maxTime + 1).fill(0)
  let worstStart = 0
  let worstTime = -1
  let worstFinal = -1
  for (let start = 0; start < P.length; start++) {
    const run = walkMixing(P, stationary, start, maxTime, threshold)
    for (let t = 0; t <= maxTime; t++) distance[t] = Math.max(distance[t], run.tv[t])
    let time = Infinity
    if (run.mixingTime !== null) time = run.mixingTime
    const final = run.tv[maxTime]
    if (time > worstTime || (time === worstTime && final > worstFinal)) {
      worstTime = time
      worstFinal = final
      worstStart = start
    }
  }
  let mixingTime = null
  for (let t = 0; t <= maxTime; t++) {
    if (distance[t] <= threshold) {
      mixingTime = t
      break
    }
  }
  return {distance, mixingTime, worstStart}
}

// The graph-walk app's graphs, as {nodeCount, edges}, keyed by name.
export function makeWalkGraphs() {
  const complete = (offset, size, edges) => {
    for (let i = 0; i < size; i++) {
      for (let j = i + 1; j < size; j++) edges.push([offset + i, offset + j])
    }
  }
  const path = (nodeCount) => {
    const edges = []
    for (let i = 0; i + 1 < nodeCount; i++) edges.push([i, i + 1])
    return {nodeCount, edges}
  }
  const cycle = (nodeCount) => {
    const g = path(nodeCount)
    g.edges.push([nodeCount - 1, 0])
    return g
  }
  const completeGraph = (nodeCount) => {
    const edges = []
    complete(0, nodeCount, edges)
    return {nodeCount, edges}
  }
  const star = (leaves) => {
    const edges = []
    for (let i = 1; i <= leaves; i++) edges.push([0, i])
    return {nodeCount: leaves + 1, edges}
  }
  const grid = (rows, cols) => {
    const edges = []
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c
        if (c + 1 < cols) edges.push([i, i + 1])
        if (r + 1 < rows) edges.push([i, i + cols])
      }
    }
    return {nodeCount: rows * cols, edges}
  }
  const binaryTree = (depth) => {
    const nodeCount = Math.pow(2, depth + 1) - 1
    const edges = []
    for (let i = 1; i < nodeCount; i++) edges.push([Math.floor((i - 1) / 2), i])
    return {nodeCount, edges}
  }
  // Two K_m joined through one middle vertex: m, m + 1, ..., 2m.
  const barbell = (m) => {
    const edges = []
    complete(0, m, edges)
    complete(m + 1, m, edges)
    edges.push([m - 1, m], [m, m + 1])
    return {nodeCount: 2 * m + 1, edges}
  }
  // K_m with a path of `tail` vertices hanging off it.
  const lollipop = (m, tail) => {
    const edges = []
    complete(0, m, edges)
    for (let i = m - 1; i < m + tail - 1; i++) edges.push([i, i + 1])
    return {nodeCount: m + tail, edges}
  }
  // `count` copies of K_size, consecutive ones joined by a single edge
  // (and the last to the first when cyclic).
  const cliqueChain = (count, size, cyclic) => {
    const edges = []
    for (let k = 0; k < count; k++) complete(k * size, size, edges)
    for (let k = 0; k + 1 < count; k++) edges.push([(k + 1) * size - 1, (k + 1) * size])
    if (cyclic) edges.push([count * size - 1, 0])
    return {nodeCount: count * size, edges}
  }

  return new Map([
    ["Barbell (bottleneck)", barbell(8)],
    ["Complete graph (n = 15)", completeGraph(15)],
    ["Cycle (n = 15)", cycle(15)],
    ["Lollipop", lollipop(8, 8)],
    ["3 cliques (2 bottlenecks)", cliqueChain(3, 9, false)],
    ["3 cliques (3 bottlenecks, cyclic)", cliqueChain(3, 9, true)],
    ["4 cliques (3 bottlenecks)", cliqueChain(4, 9, false)],
    ["Path (n = 21)", path(21)],
    ["Binary tree (depth 4)", binaryTree(4)],
    ["Grid 5 × 5", grid(5, 5)],
    ["Star (n = 15)", star(14)]
  ])
}

// P = D^-1 A is not symmetric, but D^(1/2) P D^(-1/2) is, and has the same
// eigenvalues -- which is what lets a symmetric solver find them.
export function symmetrizedWalkMatrix(P, degrees) {
  const S = []
  for (let i = 0; i < P.length; i++) {
    const row = []
    for (let j = 0; j < P.length; j++) row.push(Math.sqrt(degrees[i] / degrees[j]) * P[i][j])
    S.push(row)
  }
  return S
}

// The bottleneck ratio of a set S of states (a list of indices): the
// stationary probability of stepping out of S, divided by the stationary
// probability of S.
export function bottleneckRatio(P, stationary, set) {
  const inside = new Array(P.length).fill(false)
  for (const i of set) inside[i] = true
  let flow = 0
  let mass = 0
  for (const i of set) {
    mass += stationary[i]
    for (let j = 0; j < P.length; j++) {
      if (!inside[j]) flow += stationary[i] * P[i][j]
    }
  }
  return flow / mass
}

// The probability that the chain started at `start` has stayed inside the
// set S (a list of indices) for all of its first `steps` steps, exactly, by
// pushing the distribution through P with the mass that leaves S dropped.
export function stayProbability(P, set, start, steps) {
  const inside = new Array(P.length).fill(false)
  for (const i of set) inside[i] = true
  let p = new Array(P.length).fill(0)
  p[start] = 1
  for (let t = 0; t < steps; t++) {
    const next = new Array(P.length).fill(0)
    for (const i of set) {
      if (p[i] === 0) continue
      for (const j of set) next[j] += p[i] * P[i][j]
    }
    p = next
  }
  let total = 0
  for (const i of set) total += p[i]
  return total
}

// A simple random walk on the n-cycle: `steps` steps from vertex `start`,
// each to one of the two neighbours with probability 1/2. Returns steps + 1
// vertices.
export function cycleWalk(rng, n, steps, start = 0) {
  const walk = [start]
  for (let i = 0; i < steps; i++) {
    let step = 1
    if (rng() < 0.5) step = -1
    walk.push((walk[i] + step + n) % n)
  }
  return walk
}

// The transition matrix of the simple random walk on the n-cycle, n >= 3.
export function cycleMatrix(n) {
  const P = []
  for (let i = 0; i < n; i++) {
    const row = new Array(n).fill(0)
    row[(i + 1) % n] = 1 / 2
    row[(i + n - 1) % n] = 1 / 2
    P.push(row)
  }
  return P
}

// The eigenvalue cos(2 pi j / n) of the walk on the n-cycle, and its
// eigenfunction cos(2 pi j x / n) as a table over the vertices x.
export function cycleEigenvalue(n, j) {
  return Math.cos(2 * Math.PI * j / n)
}

export function cycleMode(n, j) {
  const table = []
  for (let x = 0; x < n; x++) table.push(Math.cos(2 * Math.PI * j * x / n))
  return table
}

// The table of the indicator of one vertex: 1 there, 0 elsewhere.
export function vertexIndicator(n, vertex) {
  const table = new Array(n).fill(0)
  table[vertex] = 1
  return table
}

// g(X_t) along a path, for a function g given as a table over the states.
export function valuesAlong(walk, table) {
  const out = []
  for (const x of walk) out.push(table[x])
  return out
}

// The mean and variance of g (a table over the states) under `stationary`.
export function stationaryMoments(stationary, table) {
  let mean = 0
  for (let i = 0; i < table.length; i++) mean += stationary[i] * table[i]
  let variance = 0
  for (let i = 0; i < table.length; i++) variance += stationary[i] * (table[i] - mean) ** 2
  return {mean, variance}
}

// The exact autocorrelations rho_0..rho_maxLag of g(X_t) for the chain P
// started from `stationary`: rho_k = E[g~(X_0) g~(X_k)] / Var(g), with
// g~ = g - mean, computed by applying P to g~ k times.
export function exactAutocorrelation(P, stationary, table, maxLag) {
  const {mean, variance} = stationaryMoments(stationary, table)
  const centred = []
  for (const v of table) centred.push(v - mean)
  let current = centred.slice()
  const rho = []
  for (let k = 0; k <= maxLag; k++) {
    let cov = 0
    for (let i = 0; i < P.length; i++) cov += stationary[i] * centred[i] * current[i]
    rho.push(cov / variance)
    const next = new Array(P.length).fill(0)
    for (let i = 0; i < P.length; i++) {
      for (let j = 0; j < P.length; j++) {
        if (P[i][j] !== 0) next[i] += P[i][j] * current[j]
      }
    }
    current = next
  }
  return rho
}

// The integrated autocorrelation time 1 + 2 (rho_1 + rho_2 + ...) of a list
// of exact autocorrelations rho_0, rho_1, ..., long enough for the tail to be
// negligible.
export function autocorrelationTime(rho) {
  let total = 0
  for (let k = 1; k < rho.length; k++) total += rho[k]
  return 1 + 2 * total
}

// The same time for autocorrelations rho_k = lambda^k: (1 + lambda) / (1 -
// lambda).
export function geometricTime(lambda) {
  return (1 + lambda) / (1 - lambda)
}

// The integrated autocorrelation time of every k-th sample of a chain whose
// autocorrelations are lambda^k, measured in steps of the original chain:
// k (1 + lambda^k) / (1 - lambda^k). The variance of the thinned average
// over n steps is sigma^2 times this over n.
export function thinnedTime(lambda, k) {
  const power = lambda ** k
  return k * (1 + power) / (1 - power)
}

// The expectation of the average of g(X_1), ..., g(X_n) when g is an
// eigenfunction with eigenvalue lambda (so its stationary mean is 0) and the
// chain starts at a state where g is g0: g0 lambda (1 - lambda^n) / ((1 -
// lambda) n). This is the bias a fixed start leaves in the average.
export function startBias(lambda, g0, n) {
  return g0 * lambda * (1 - lambda ** n) / ((1 - lambda) * n)
}

// The average of a series, its naive standard error s / sqrt(n) (the one
// that would be right for independent samples), and its lag-1 sample
// autocorrelation.
export function chainAverage(values) {
  const n = values.length
  let sum = 0
  for (const v of values) sum += v
  const mean = sum / n
  let squares = 0
  for (const v of values) squares += (v - mean) ** 2
  let sd = 0
  if (n > 1) sd = Math.sqrt(squares / (n - 1))
  const acf = globalThis.VM.mcmc.autocorrelation(values, 1)
  let lagOne = 0
  if (acf.length > 1) lagOne = acf[1]
  return {n, mean, naiveError: sd / Math.sqrt(n), lagOne}
}

// Sample sizes from 10 to max, about perDecade per decade, rounded to
// integers.
export function checkpoints(max, perDecade = 8) {
  const out = []
  const top = Math.log10(max)
  for (let k = 0; ; k++) {
    const e = 1 + k / perDecade
    if (e > top + 1e-9) break
    const n = Math.round(10 ** e)
    if (out.length === 0 || n > out[out.length - 1]) out.push(n)
  }
  if (out[out.length - 1] !== max) out.push(max)
  return out
}

function quantile(sorted, q) {
  const pos = (sorted.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
}

// The RMS and the 10% and 90% quantiles (lo, hi) of each list in errors, where
// errors[k] holds the errors at n = counts[k].
function errorSummary(counts, errors) {
  const points = []
  for (let k = 0; k < counts.length; k++) {
    const sorted = errors[k].slice().sort((a, b) => a - b)
    let sumSquares = 0
    for (const e of sorted) sumSquares += e * e
    points.push({n: counts[k], error: Math.sqrt(sumSquares / sorted.length), lo: quantile(sorted, 0.1), hi: quantile(sorted, 0.9)})
  }
  return points
}

// The error of the average of g(X_1), ..., g(X_n) along the walk on the
// n-cycle, at each n in counts (increasing), over `runs` independent runs
// drawn one after another from rng. Each run starts at a uniformly random
// vertex, so the chain is stationary and the error is all variance. g is a
// table over the vertices and `mean` its stationary mean. Returns the RMS
// error and the 10% and 90% quantiles of |average - mean| (lo, hi).
export function cycleAverageErrors(rng, cycleSize, table, mean, counts, runs) {
  const errors = []
  for (let k = 0; k < counts.length; k++) errors.push([])
  for (let run = 0; run < runs; run++) {
    let x = Math.floor(rng() * cycleSize)
    let sum = 0
    let next = 0
    for (let i = 1; i <= counts[counts.length - 1]; i++) {
      if (rng() < 0.5) x = (x + cycleSize - 1) % cycleSize
      else x = (x + 1) % cycleSize
      sum += table[x]
      if (i === counts[next]) {
        errors[next].push(Math.abs(sum / i - mean))
        next++
      }
    }
  }
  return errorSummary(counts, errors)
}

// The same study for independent uniform vertices in place of the walk.
export function independentAverageErrors(rng, cycleSize, table, mean, counts, runs) {
  const errors = []
  for (let k = 0; k < counts.length; k++) errors.push([])
  for (let run = 0; run < runs; run++) {
    let sum = 0
    let next = 0
    for (let i = 1; i <= counts[counts.length - 1]; i++) {
      sum += table[Math.floor(rng() * cycleSize)]
      if (i === counts[next]) {
        errors[next].push(Math.abs(sum / i - mean))
        next++
      }
    }
  }
  return errorSummary(counts, errors)
}

// The least-squares line through (log10 n, log10 error) over n >= 100:
// error ≈ 10^intercept * n^(-order). null with fewer than two points. Uses
// VM.numerical.linearRegression.
export function convergenceFit(points) {
  const logPoints = []
  for (const p of points) {
    if (p.n >= 100 && p.error > 1e-14) logPoints.push({x: Math.log10(p.n), y: Math.log10(p.error)})
  }
  const fit = globalThis.VM.numerical.linearRegression(logPoints)
  if (!fit) return null
  return {order: -fit.slope, intercept: fit.intercept}
}

// The law of X_n for the autoregressive chain X_(k+1) = rho X_k +
// sqrt(1 - rho^2) Z_k with independent standard normal Z_k, started at x0:
// normal with mean rho^n x0 and variance 1 - rho^(2n).
export function autoregressiveLaw(rho, x0, n) {
  return {mean: rho ** n * x0, variance: 1 - rho ** (2 * n)}
}

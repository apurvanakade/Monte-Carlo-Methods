/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/simulated-annealing/index.qmd: the Metropolis
// chain at a temperature on a small landscape whose transition matrix can be
// written down (so that a cooling schedule's chance of success is computed
// exactly, by multiplying matrices, and the simulation checked against it),
// and simulated annealing with 2-opt moves on a traveling-salesman tour,
// beside greedy 2-opt search.
// Imported by the page's OJS cells and by method.test.js. Functions of
// numbers and a random source `rng` (a function returning uniforms on
// [0, 1), e.g. from VM.sampling.seededRandom); no DOM, no OJS.

// ---------------------------------------------------------------------------
// Temperatures
// ---------------------------------------------------------------------------

// The Metropolis probability of accepting a move that changes the cost by
// `delta` at temperature T: 1 downhill, e^(-delta / T) uphill. T = 0 accepts
// no uphill move (greedy search), T = Infinity accepts every move.
export function acceptance(delta, T) {
  if (delta <= 0) return 1
  if (T === 0) return 0
  return Math.exp(-delta / T)
}

// The Boltzmann distribution p_T(x) proportional to e^(-f(x) / T) on the
// states 0, ..., f.length - 1. The smallest cost is subtracted first, so no
// exponential overflows. T = 0 gives the uniform distribution on the
// minimizers, T = Infinity the uniform distribution on all states.
export function boltzmann(f, T) {
  let lowest = Infinity
  for (const value of f) lowest = Math.min(lowest, value)
  const weights = []
  let total = 0
  for (const value of f) {
    let w = 0
    if (T === 0) {
      if (value === lowest) w = 1
    } else {
      w = Math.exp(-(value - lowest) / T)
    }
    weights.push(w)
    total += w
  }
  const p = []
  for (const w of weights) p.push(w / total)
  return p
}

// Cooling schedules: functions k -> T_k, the temperature of step k = 1, 2, ...
export function fixedSchedule(T) {
  return () => T
}

// T_k = c / ln(k + 1).
export function logSchedule(c) {
  return k => c / Math.log(k + 1)
}

// T_k = T0 * alpha^k.
export function geometricSchedule(T0, alpha) {
  return k => T0 * Math.pow(alpha, k)
}

// The rate alpha of the geometric schedule that cools from T0 to Tend in
// `steps` steps: T0 * alpha^steps = Tend.
export function coolingRate(T0, Tend, steps) {
  return Math.pow(Tend / T0, 1 / steps)
}

// ---------------------------------------------------------------------------
// A landscape on a line
// ---------------------------------------------------------------------------

// The three-state landscape of the page: a local minimum (cost 1), a barrier
// (cost 2) and the global minimum (cost 0), as states 0, 1, 2. The page
// calls them 1, 2, 3.
export const threeStates = [1, 2, 0]

// The Metropolis chain on the states 0, ..., N - 1 in a row with costs f: it
// proposes the left or the right neighbor with probability 1/2 each, rejects
// a proposal that leaves the row, and accepts any other with probability
// `acceptance(f(y) - f(x), T)`. Returns its N x N transition matrix, as an
// array of rows.
export function lineMatrix(f, T) {
  const N = f.length
  const P = []
  for (let x = 0; x < N; x++) {
    const row = new Array(N).fill(0)
    let stay = 1
    for (const y of [x - 1, x + 1]) {
      if (y < 0 || y >= N) continue
      const move = 0.5 * acceptance(f[y] - f[x], T)
      row[y] = move
      stay -= move
    }
    row[x] = stay
    P.push(row)
  }
  return P
}

// One step of that chain applied to a distribution: writes mu P_T into
// `next` (an array of the same length) and returns it, without building the
// matrix.
export function lineStep(mu, f, T, next = new Array(f.length)) {
  const N = f.length
  for (let x = 0; x < N; x++) next[x] = 0
  for (let x = 0; x < N; x++) {
    const mass = mu[x]
    if (mass === 0) continue
    let stay = mass
    if (x > 0) {
      const move = 0.5 * mass * acceptance(f[x - 1] - f[x], T)
      next[x - 1] += move
      stay -= move
    }
    if (x < N - 1) {
      const move = 0.5 * mass * acceptance(f[x + 1] - f[x], T)
      next[x + 1] += move
      stay -= move
    }
    next[x] += stay
  }
  return next
}

// The product A B of two square matrices, and the power A^n by repeated
// squaring.
export function matrixProduct(A, B) {
  const N = A.length
  const C = []
  for (let i = 0; i < N; i++) {
    const row = new Array(N).fill(0)
    for (let k = 0; k < N; k++) {
      if (A[i][k] === 0) continue
      for (let j = 0; j < N; j++) row[j] += A[i][k] * B[k][j]
    }
    C.push(row)
  }
  return C
}

export function matrixPower(A, n) {
  const N = A.length
  let result = []
  for (let i = 0; i < N; i++) {
    const row = new Array(N).fill(0)
    row[i] = 1
    result.push(row)
  }
  let square = A
  let power = n
  while (power > 0) {
    if (power % 2 === 1) result = matrixProduct(result, square)
    square = matrixProduct(square, square)
    power = Math.floor(power / 2)
  }
  return result
}

// The failure probability 1 - P(X_n = target) of a row of a matrix of
// n-step transition probabilities, summed directly so that a tiny one keeps
// its digits.
function missProbability(row, target) {
  let miss = 0
  for (let x = 0; x < row.length; x++) {
    if (x !== target) miss += row[x]
  }
  return miss
}

// The exact probability that the chain, started at `start` and run with the
// temperatures T_1, T_2, ... of `schedule`, is at `target` after k steps,
// for each k in the increasing list `counts`. This is an entry of the
// product P_{T_1} P_{T_2} ... P_{T_k}, computed one factor at a time.
// Returns [{n, p, error}] with error = 1 - p.
export function successCurve(f, start, schedule, counts, target) {
  let mu = new Array(f.length).fill(0)
  let next = new Array(f.length).fill(0)
  mu[start] = 1
  const points = []
  let k = 0
  for (const n of counts) {
    while (k < n) {
      k++
      lineStep(mu, f, schedule(k), next)
      const swap = mu
      mu = next
      next = swap
    }
    points.push({n, p: mu[target], error: missProbability(mu, target)})
  }
  return points
}

// The same at one fixed temperature, where the n-step probabilities are the
// matrix power P_T^n.
export function fixedSuccessCurve(f, start, T, counts, target) {
  const P = lineMatrix(f, T)
  const points = []
  for (const n of counts) {
    const row = matrixPower(P, n)[start]
    points.push({n, p: row[target], error: missProbability(row, target)})
  }
  return points
}

// One run of the chain: n steps from `start` under `schedule`. Each step
// draws one uniform for the direction and, for an uphill proposal inside the
// row, one more to decide whether to accept. Returns the final state.
export function lineChain(f, start, schedule, n, rng) {
  const N = f.length
  let x = start
  for (let k = 1; k <= n; k++) {
    let y = x + 1
    if (rng() < 0.5) y = x - 1
    if (y < 0 || y >= N) continue
    const delta = f[y] - f[x]
    if (delta <= 0) {
      x = y
    } else if (rng() < acceptance(delta, schedule(k))) {
      x = y
    }
  }
  return x
}

// The fraction of `runs` independent runs of n steps that end at `target`,
// with its binomial standard error. Returns {n, p, error, se, lo, hi}:
// error = 1 - p, and [lo, hi] is error -+ 2 se, cut off at 0.
export function simulatedSuccess(f, start, schedule, n, runs, target, rng) {
  let hits = 0
  for (let r = 0; r < runs; r++) {
    if (lineChain(f, start, schedule, n, rng) === target) hits++
  }
  const p = hits / runs
  const se = Math.sqrt(p * (1 - p) / runs)
  return {n, p, error: 1 - p, se, lo: Math.max(0, 1 - p - 2 * se), hi: 1 - p + 2 * se}
}

// The exact failure probability 1 - P(X_n = target) of geometric cooling
// from T0 to Tend in n steps, for each n in `counts`: every n has its own
// rate alpha = (Tend / T0)^(1 / n). Returns [{n, alpha, error}].
export function geometricFailures(f, start, T0, Tend, counts, target) {
  const points = []
  for (const n of counts) {
    const alpha = coolingRate(T0, Tend, n)
    const curve = successCurve(f, start, geometricSchedule(T0, alpha), [n], target)
    points.push({n, alpha, error: curve[0].error})
  }
  return points
}

// The same experiment simulated: `runs` runs for each n in `counts`.
export function simulatedGeometricFailures(f, start, T0, Tend, counts, runs, target, rng) {
  const points = []
  for (const n of counts) {
    const alpha = coolingRate(T0, Tend, n)
    points.push(simulatedSuccess(f, start, geometricSchedule(T0, alpha), n, runs, target, rng))
  }
  return points
}

// For each n in `counts`, the smallest exact failure probability after n
// steps among the fixed temperatures in `temperatures`. Returns
// [{n, T, error}].
export function bestFixedFailures(f, start, temperatures, counts, target) {
  const points = []
  for (const n of counts) points.push({n, T: null, error: Infinity})
  for (const T of temperatures) {
    const curve = fixedSuccessCurve(f, start, T, counts, target)
    for (let i = 0; i < counts.length; i++) {
      if (curve[i].error < points[i].error) {
        points[i].error = curve[i].error
        points[i].T = T
      }
    }
  }
  return points
}

// The depth of each state of a line landscape: the smallest E >= 0 such that
// a state of strictly lower cost can be reached along a path whose costs
// never exceed f(x) + E. A global minimum has depth Infinity. Also returns
// dStar, the largest depth among the states that are not global minima.
export function lineDepths(f) {
  const N = f.length
  let lowest = Infinity
  for (const value of f) lowest = Math.min(lowest, value)
  const depths = []
  let dStar = 0
  for (let x = 0; x < N; x++) {
    if (f[x] === lowest) {
      depths.push(Infinity)
      continue
    }
    // Walk left and right, tracking the highest cost passed on the way to
    // the first lower state.
    let best = Infinity
    for (const direction of [-1, 1]) {
      let highest = f[x]
      for (let y = x + direction; y >= 0 && y < N; y += direction) {
        highest = Math.max(highest, f[y])
        if (f[y] < f[x]) {
          best = Math.min(best, highest - f[x])
          break
        }
      }
    }
    depths.push(best)
    dStar = Math.max(dStar, best)
  }
  return {depths, dStar}
}

// ---------------------------------------------------------------------------
// Tours
// ---------------------------------------------------------------------------

// n cities uniform in the unit square.
export function randomCities(n, rng) {
  const xs = [], ys = []
  for (let i = 0; i < n; i++) {
    xs.push(rng())
    ys.push(rng())
  }
  return {xs, ys}
}

// The n x n matrix of distances between the cities, as a flat array:
// dist[a * n + b].
export function distanceMatrix(cities) {
  const n = cities.xs.length
  const dist = new Float64Array(n * n)
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      dist[a * n + b] = Math.hypot(cities.xs[a] - cities.xs[b], cities.ys[a] - cities.ys[b])
    }
  }
  return dist
}

// The length of the closed tour that visits the cities in the order `tour`.
export function tourLength(dist, n, tour) {
  let length = 0
  for (let i = 0; i < n; i++) length += dist[tour[i] * n + tour[(i + 1) % n]]
  return length
}

// A uniformly random order of the cities 0, ..., n - 1 (Fisher-Yates).
export function randomTour(n, rng) {
  const tour = []
  for (let i = 0; i < n; i++) tour.push(i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const swap = tour[i]
    tour[i] = tour[j]
    tour[j] = swap
  }
  return tour
}

// The number n(n - 3) / 2 of 2-opt neighbors of a tour of n cities.
export function neighborCount(n) {
  return n * (n - 3) / 2
}

// A 2-opt move is a pair of positions i < j: it removes the edges
// (tour[i], tour[i + 1]) and (tour[j], tour[j + 1]) and reverses the stretch
// tour[i + 1 .. j] between them. The pair is valid when the two edges share
// no city: j - i >= 2, and not (i = 0 and j = n - 1).
export function validPair(n, i, j) {
  return j - i >= 2 && !(i === 0 && j === n - 1)
}

// The change in length of that move, from four distances.
export function twoOptDelta(dist, n, tour, i, j) {
  const a = tour[i], b = tour[i + 1], c = tour[j], d = tour[(j + 1) % n]
  return dist[a * n + c] + dist[b * n + d] - dist[a * n + b] - dist[c * n + d]
}

// Reverses tour[i + 1 .. j] in place.
export function reverseSegment(tour, i, j) {
  let lo = i + 1, hi = j
  while (lo < hi) {
    const swap = tour[lo]
    tour[lo] = tour[hi]
    tour[hi] = swap
    lo++
    hi--
  }
}

// A uniformly random valid pair {i, j}: two positions are drawn until they
// form one, so every one of the n(n - 3) / 2 neighbors is equally likely.
export function randomPair(n, rng) {
  for (;;) {
    let i = Math.floor(rng() * n)
    let j = Math.floor(rng() * n)
    if (i > j) {
      const swap = i
      i = j
      j = swap
    }
    if (validPair(n, i, j)) return {i, j}
  }
}

// Greedy 2-opt search, in place: go through the valid pairs in order, make
// every move that shortens the tour as soon as it is found, and stop after a
// whole pass without one (a tour no 2-opt move shortens) or once `maxWork`
// changes in length have been computed. Returns {length, work, finished}.
export function twoOptDescent(dist, n, tour, maxWork = Infinity) {
  let length = tourLength(dist, n, tour)
  let work = 0
  let improved = true
  while (improved) {
    improved = false
    for (let i = 0; i < n - 2; i++) {
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue
        if (work >= maxWork) return {length, work, finished: false}
        work++
        const delta = twoOptDelta(dist, n, tour, i, j)
        if (delta < -1e-12) {
          reverseSegment(tour, i, j)
          length += delta
          improved = true
        }
      }
    }
  }
  return {length, work, finished: true}
}

// Greedy 2-opt from `starts` random tours. Returns the length each search
// ends with, the shortest tour found, and the number of different lengths
// among the results (different local minima).
export function greedyStudy(dist, n, starts, rng) {
  const lengths = []
  let bestLength = Infinity, bestTour = null
  const seen = new Set()
  for (let s = 0; s < starts; s++) {
    const tour = randomTour(n, rng)
    const result = twoOptDescent(dist, n, tour)
    lengths.push(result.length)
    seen.add(result.length.toFixed(9))
    if (result.length < bestLength) {
      bestLength = result.length
      bestTour = tour
    }
  }
  return {lengths, bestLength, bestTour, distinct: seen.size}
}

// Simulated annealing on a tour with 2-opt moves. The temperature is held
// for `stageLength` proposals at a time: stage j = 0, ..., stages - 1 runs
// at T0 * alpha^j. Each proposal draws a uniformly random valid pair (two
// uniforms per attempt) and, if the move lengthens the tour, one more
// uniform to decide. Returns, with index j = 0, ..., stages for "after j
// stages":
//   lengths[j]   the length of the current tour
//   best[j]      the shortest length seen so far
//   tours[j]     the current tour (only with keepTours)
// and temperatures[j], accepted[j] (the fraction of stage j's proposals that
// were accepted), bestTour and bestLength.
export function annealTour(dist, n, start, {T0, alpha, stages, stageLength, keepTours = false}, rng) {
  const tour = start.slice()
  let length = tourLength(dist, n, tour)
  let bestLength = length
  let bestTour = tour.slice()
  const lengths = [length], best = [length], tours = []
  if (keepTours) tours.push(tour.slice())
  const temperatures = [], accepted = []
  let T = T0
  for (let stage = 0; stage < stages; stage++) {
    let moves = 0
    for (let step = 0; step < stageLength; step++) {
      const {i, j} = randomPair(n, rng)
      const delta = twoOptDelta(dist, n, tour, i, j)
      let accept = delta <= 0
      if (!accept) accept = rng() < acceptance(delta, T)
      if (accept) {
        reverseSegment(tour, i, j)
        length += delta
        moves++
        if (length < bestLength - 1e-12) {
          bestLength = length
          bestTour = tour.slice()
        }
      }
    }
    temperatures.push(T)
    accepted.push(moves / stageLength)
    lengths.push(length)
    best.push(bestLength)
    if (keepTours) tours.push(tour.slice())
    T *= alpha
  }
  return {lengths, best, tours, temperatures, accepted, bestTour, bestLength}
}

// The shortest length seen by one annealing run that spends `work`
// proposals cooling from T0 to Tend, in stages of `stageLength`.
export function annealBest(dist, n, start, {T0, Tend, work, stageLength}, rng) {
  const stages = Math.max(2, Math.round(work / stageLength))
  const alpha = coolingRate(T0, Tend, stages - 1)
  return annealTour(dist, n, start, {T0, alpha, stages, stageLength}, rng).bestLength
}

// The shortest length found by greedy 2-opt restarted from new random tours
// until `work` changes in length have been computed. The search that is cut
// off by the budget counts with the tour it has reached.
export function restartBest(dist, n, work, rng) {
  let best = Infinity
  let used = 0
  while (used < work) {
    const tour = randomTour(n, rng)
    const result = twoOptDescent(dist, n, tour, work - used)
    used += result.work
    best = Math.min(best, result.length)
  }
  return best
}

// Annealing against restarted greedy search at equal work: for each budget
// in `works`, `runs` runs of each. Returns {annealing, restarts}, each a
// list of {n: work, mean, lo, hi} with lo and hi the 10% and 90% quantiles
// of the shortest lengths found.
export function budgetStudy(dist, n, works, runs, {T0, Tend, stageLength}, rng) {
  const summarize = (work, values) => {
    values.sort((a, b) => a - b)
    let sum = 0
    for (const v of values) sum += v
    return {n: work, mean: sum / values.length, lo: values[Math.floor(0.1 * (values.length - 1))],
      hi: values[Math.ceil(0.9 * (values.length - 1))], min: values[0]}
  }
  const annealing = [], restarts = []
  for (const work of works) {
    const annealed = [], restarted = []
    for (let r = 0; r < runs; r++) {
      annealed.push(annealBest(dist, n, randomTour(n, rng), {T0, Tend, work, stageLength}, rng))
      restarted.push(restartBest(dist, n, work, rng))
    }
    annealing.push(summarize(work, annealed))
    restarts.push(summarize(work, restarted))
  }
  return {annealing, restarts}
}

// The uphill 2-opt moves of a tour: among `samples` random neighbors, the
// fraction that lengthen the tour and the mean amount by which they do.
export function uphillMoves(dist, n, tour, samples, rng) {
  let count = 0, sum = 0
  for (let s = 0; s < samples; s++) {
    const {i, j} = randomPair(n, rng)
    const delta = twoOptDelta(dist, n, tour, i, j)
    if (delta > 0) {
      count++
      sum += delta
    }
  }
  return {fraction: count / samples, mean: sum / count}
}

// ---------------------------------------------------------------------------
// Every tour of a few cities
// ---------------------------------------------------------------------------

// The lengths of all (n - 1)! / 2 tours of n cities, in increasing order,
// with a shortest tour. Each tour is listed once: it starts at city 0, and
// of its two directions we keep the one whose second city has the smaller
// label than its last. For n up to about 10.
export function allTourLengths(dist, n) {
  const lengths = []
  const tour = [0]
  const used = new Array(n).fill(false)
  used[0] = true
  let bestLength = Infinity, bestTour = null
  const extend = partial => {
    if (tour.length === n) {
      if (tour[1] > tour[n - 1]) return
      const length = partial + dist[tour[n - 1] * n + 0]
      lengths.push(length)
      if (length < bestLength) {
        bestLength = length
        bestTour = tour.slice()
      }
      return
    }
    const last = tour[tour.length - 1]
    for (let c = 1; c < n; c++) {
      if (used[c]) continue
      used[c] = true
      tour.push(c)
      extend(partial + dist[last * n + c])
      tour.pop()
      used[c] = false
    }
  }
  extend(0)
  lengths.sort((a, b) => a - b)
  return {lengths, bestLength, bestTour}
}

// The Boltzmann distribution p_T(tour) proportional to e^(-length / T) on
// the tours whose sorted lengths are `lengths`, summarized: the probability
// of the shortest tour, the mean length, and the probability of each of
// `bins` equal bins of length between lo and hi ([{x1, x2, p}]).
// T = Infinity is the uniform distribution.
export function tourDistribution(lengths, T, lo, hi, bins) {
  const shortest = lengths[0]
  const mass = new Array(bins).fill(0)
  let total = 0, weighted = 0
  for (const length of lengths) {
    let w = 1
    if (T !== Infinity) w = Math.exp(-(length - shortest) / T)
    total += w
    weighted += w * length
    let b = Math.floor((length - lo) / (hi - lo) * bins)
    if (b < 0) b = 0
    if (b >= bins) b = bins - 1
    mass[b] += w
  }
  const rows = []
  for (let b = 0; b < bins; b++) {
    rows.push({x1: lo + (hi - lo) * b / bins, x2: lo + (hi - lo) * (b + 1) / bins, p: mass[b] / total})
  }
  // The shortest tour has weight 1 (T = Infinity included).
  return {pBest: 1 / total, mean: weighted / total, bins: rows}
}

// The whole 2-opt landscape of a few cities: every tour, its length and its
// neighbors. Returns
//   lengths       the length of each tour (in the order of enumeration)
//   tours         the tours themselves
//   minima        the indices of the local minima (no neighbor is shorter)
//   depths        for each local minimum, its depth: how far the length has
//                 to rise above it, at least, on a path of 2-opt moves to a
//                 shorter tour (Infinity for the shortest tour)
//   dStar         the largest depth among the local minima that are not the
//                 shortest tour (0 if there is none)
// The depths come from adding the tours in increasing order of length and
// merging the groups of tours that 2-opt moves connect: a group's lowest
// tour stops being the lowest of its group at the length of the tour whose
// arrival joins it to a group with a lower one.
export function tourLandscape(dist, n) {
  // Tours start at city 0 and are listed in the direction in which the
  // second city has a smaller label than the last. A tour's key is its
  // cities read as the digits of a number in base n.
  const keyOf = tour => {
    let key = 0
    for (let i = 1; i < n; i++) key = key * n + tour[i]
    return key
  }
  const tours = [], lengths = []
  const index = new Map()
  const tour = [0]
  const used = new Array(n).fill(false)
  used[0] = true
  const extend = () => {
    if (tour.length === n) {
      if (tour[1] > tour[n - 1]) return
      index.set(keyOf(tour), tours.length)
      tours.push(tour.slice())
      lengths.push(tourLength(dist, n, tour))
      return
    }
    for (let c = 1; c < n; c++) {
      if (used[c]) continue
      used[c] = true
      tour.push(c)
      extend()
      tour.pop()
      used[c] = false
    }
  }
  extend()

  // neighbors[s]: the indices of the tours one 2-opt move away from tour s.
  const count = tours.length
  const neighbors = []
  for (let s = 0; s < count; s++) {
    const list = []
    for (let i = 0; i < n - 2; i++) {
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue
        const other = tours[s].slice()
        reverseSegment(other, i, j)
        if (other[1] > other[n - 1]) reverseSegment(other, 0, n - 1)
        list.push(index.get(keyOf(other)))
      }
    }
    neighbors.push(list)
  }

  const minima = []
  for (let s = 0; s < count; s++) {
    let lowest = true
    for (const t of neighbors[s]) {
      if (lengths[t] < lengths[s]) lowest = false
    }
    if (lowest) minima.push(s)
  }

  // Add the tours from shortest to longest, keeping the groups in a
  // union-find structure; lowestOf[root] is the shortest tour of a group.
  const order = []
  for (let s = 0; s < count; s++) order.push(s)
  order.sort((a, b) => lengths[a] - lengths[b])
  const parent = new Array(count).fill(-1)
  const lowestOf = new Array(count).fill(-1)
  const find = s => {
    let root = s
    while (parent[root] !== root) root = parent[root]
    while (parent[s] !== root) {
      const next = parent[s]
      parent[s] = root
      s = next
    }
    return root
  }
  const depthOf = new Map()
  for (const s of order) {
    parent[s] = s
    lowestOf[s] = s
    for (const t of neighbors[s]) {
      if (parent[t] === -1) continue
      const a = find(s), b = find(t)
      if (a === b) continue
      // The group whose lowest tour is longer ends here, at height lengths[s].
      let keep = a, end = b
      if (lengths[lowestOf[b]] < lengths[lowestOf[a]]) {
        keep = b
        end = a
      }
      if (lowestOf[end] !== s) depthOf.set(lowestOf[end], lengths[s] - lengths[lowestOf[end]])
      parent[end] = keep
    }
  }
  const depths = []
  let dStar = 0
  for (const s of minima) {
    if (depthOf.has(s)) {
      depths.push(depthOf.get(s))
      dStar = Math.max(dStar, depthOf.get(s))
    } else {
      depths.push(Infinity)
    }
  }
  return {tours, lengths, neighbors, minima, depths, dStar}
}

// ---------------------------------------------------------------------------
// Helpers for the page's figures and app
// ---------------------------------------------------------------------------

// Increasing whole numbers from 1 to max, about `perDecade` of them in each
// power of ten: the step counts at which a curve is drawn on a log axis.
export function logCounts(max, perDecade) {
  const counts = []
  const steps = Math.round(perDecade * Math.log10(max))
  for (let i = 0; i <= steps; i++) {
    const n = Math.round(Math.pow(10, i / perDecade))
    if (counts.length === 0 || n > counts[counts.length - 1]) counts.push(n)
  }
  return counts
}

// The problem the app anneals: n random cities, a random starting tour, and
// the tour greedy 2-opt search reaches from that start. The cities are drawn
// first, so two problems with the same seed and different n share their
// first cities.
export function tourProblem(n, rng) {
  const cities = randomCities(n, rng)
  const dist = distanceMatrix(cities)
  const start = randomTour(n, rng)
  const greedyTour = start.slice()
  const greedy = twoOptDescent(dist, n, greedyTour)
  return {cities, dist, start, startLength: tourLength(dist, n, start), greedyTour, greedyLength: greedy.length}
}

/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/discrete-distributions/index.qmd: sampling a
// discrete distribution by cutting [0, 1] into pieces and searching for the
// piece a uniform number lands in (linear search, binary search, the alias
// method), and the samplers that use the structure of the binomial and
// geometric distributions. Imported by the page's OJS cells and by
// method.test.js. Functions of numbers and a random source `rng` (a function
// returning uniforms on [0, 1), e.g. from VM.sampling.seededRandom); the
// library is read as globalThis.VM; no DOM, no OJS.
//
// Outcomes are indexed from 0 here; the page calls them 1, ..., n. The cost
// of a search is the number of pieces it examines, each by one comparison of
// the uniform number with a cumulative sum.

// ---------------------------------------------------------------------------
// Distributions
// ---------------------------------------------------------------------------

// The distributions of the two apps. Keys are the apps' URL values.
export const examples = {
  three: {label: "0.2, 0.3, 0.5", probs: [0.2, 0.3, 0.5]},
  die: {label: "A loaded die", probs: [0.10, 0.05, 0.40, 0.15, 0.10, 0.20]},
  fair: {label: "A fair die", probs: [1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6]},
  halving: {label: "1/2, 1/4, 1/8, 1/16, 1/32, 1/32", probs: [1 / 2, 1 / 4, 1 / 8, 1 / 16, 1 / 32, 1 / 32]}
}

// Zipf's distribution on n outcomes: p_k proportional to 1 / k, k = 1, ..., n.
export function zipf(n) {
  let total = 0
  for (let k = 1; k <= n; k++) total += 1 / k
  const probs = []
  for (let k = 1; k <= n; k++) probs.push(1 / (k * total))
  return probs
}

// The n-th harmonic number 1 + 1/2 + ... + 1/n.
export function harmonic(n) {
  let total = 0
  for (let k = n; k >= 1; k--) total += 1 / k
  return total
}

// The outcomes in the order a search lays their pieces along [0, 1]:
// "given" (0, 1, ..., n - 1), or by "decreasing" or "increasing" probability,
// ties in the given order.
export function searchOrder(probs, order = "given") {
  const outcomes = []
  for (let i = 0; i < probs.length; i++) outcomes.push(i)
  if (order === "decreasing") outcomes.sort((i, j) => probs[j] - probs[i] || i - j)
  if (order === "increasing") outcomes.sort((i, j) => probs[i] - probs[j] || i - j)
  return outcomes
}

// The cumulative sums F_1, ..., F_n of probs. The last is set to exactly 1,
// which rounding in the sum can miss, so that every u in [0, 1) lands in a
// piece.
export function cumulative(probs) {
  const cdf = []
  let total = 0
  for (const p of probs) {
    total += p
    cdf.push(total)
  }
  cdf[cdf.length - 1] = 1
  return cdf
}

// ---------------------------------------------------------------------------
// Searching for the piece
// ---------------------------------------------------------------------------

// The smallest index i with u <= cdf[i], found from the left, one piece at a
// time. Examines index + 1 pieces.
export function linearSearch(cdf, u) {
  let index = 0
  let comparisons = 1
  while (index < cdf.length - 1 && u > cdf[index]) {
    index++
    comparisons++
  }
  return {index, comparisons}
}

// The same index by bisection: each comparison of u with a middle cumulative
// sum halves the range of candidates.
export function binarySearch(cdf, u) {
  let lo = 0
  let hi = cdf.length - 1
  let comparisons = 0
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    comparisons++
    if (u <= cdf[mid]) hi = mid
    else lo = mid + 1
  }
  return {index: lo, comparisons}
}

// The expected number of pieces a linear search examines when the pieces lie
// in the order of probs: sum of (i + 1) p_i.
export function expectedLinearCost(probs) {
  let total = 0
  for (let i = 0; i < probs.length; i++) total += (i + 1) * probs[i]
  return total
}

// The expected number of comparisons of binarySearch: each piece's count,
// measured by searching for its midpoint, weighted by its probability.
export function expectedBinaryCost(probs) {
  const cdf = cumulative(probs)
  let total = 0
  let left = 0
  for (let i = 0; i < probs.length; i++) {
    if (probs[i] > 0) total += probs[i] * binarySearch(cdf, (left + cdf[i]) / 2).comparisons
    left = cdf[i]
  }
  return total
}

// The entropy of probs in bits: the sum of p log2(1 / p).
export function entropy(probs) {
  let total = 0
  for (const p of probs) {
    if (p > 0) total -= p * Math.log2(p)
  }
  return total
}

// `count` samples by linear search, for the first app. The pieces lie along
// [0, 1] in `order` (see searchOrder); pieces[j] = {outcome, lo, hi} is the
// j-th from the left. us[i] is sample i's uniform number and outcomes[i] the
// outcome whose piece it lands in. comparisons[i] sums the pieces examined
// over the first i samples, and counts[k][i] counts the outcome k among them.
// Equal seeds give equal us whatever the order, so reordering moves the
// pieces under the same points.
export function inversionSample(rng, probs, order, count) {
  const outcomesInOrder = searchOrder(probs, order)
  const ordered = []
  for (const k of outcomesInOrder) ordered.push(probs[k])
  const cdf = cumulative(ordered)
  const pieces = []
  for (let j = 0; j < cdf.length; j++) {
    let lo = 0
    if (j > 0) lo = cdf[j - 1]
    pieces.push({outcome: outcomesInOrder[j], lo, hi: cdf[j]})
  }

  const us = [], outcomes = [], comparisons = [0], counts = []
  for (let k = 0; k < probs.length; k++) counts.push([0])
  for (let i = 0; i < count; i++) {
    const u = rng()
    const found = linearSearch(cdf, u)
    const outcome = outcomesInOrder[found.index]
    us.push(u)
    outcomes.push(outcome)
    comparisons.push(comparisons[i] + found.comparisons)
    for (let k = 0; k < probs.length; k++) {
      let c = counts[k][i]
      if (k === outcome) c++
      counts[k].push(c)
    }
  }
  return {pieces, us, outcomes, comparisons, counts}
}

// The largest |count_k / n - p_k| over the outcomes k, from the counts of
// each outcome among n samples: {error, outcome}, the gap and the (0-based)
// outcome that has it, the first one if several tie.
export function largestFrequencyError(counts, probs, n) {
  let error = 0
  let outcome = 0
  for (let k = 0; k < probs.length; k++) {
    const gap = Math.abs(counts[k] / n - probs[k])
    if (gap > error) {
      error = gap
      outcome = k
    }
  }
  return {error, outcome}
}

// ---------------------------------------------------------------------------
// The alias method
// ---------------------------------------------------------------------------

// The alias table of probs (Walker 1977, in Vose's 1991 form). Column j
// keeps its own outcome j with probability keep[j] and otherwise returns
// alias[j]. Built by repeatedly taking a column with n p < 1 and topping it
// up to height 1 from a column with n p >= 1; each step finishes one column,
// so there are at most n - 1 of them.
export function aliasTable(probs) {
  const n = probs.length
  const scaled = [], keep = [], alias = [], small = [], large = []
  for (let i = 0; i < n; i++) {
    scaled.push(n * probs[i])
    keep.push(1)
    alias.push(i)
    if (scaled[i] < 1) small.push(i)
    else large.push(i)
  }
  while (small.length > 0 && large.length > 0) {
    const s = small.pop()
    const l = large.pop()
    keep[s] = scaled[s]
    alias[s] = l
    scaled[l] = scaled[l] + scaled[s] - 1
    if (scaled[l] < 1) small.push(l)
    else large.push(l)
  }
  // Whatever is left has height 1 up to rounding, and keeps its own outcome.
  return {keep, alias}
}

// The distribution an alias table samples from: each column has probability
// 1 / n, split between its own outcome and its alias.
export function aliasProbabilities(table) {
  const n = table.keep.length
  const probs = []
  for (let i = 0; i < n; i++) probs.push(0)
  for (let j = 0; j < n; j++) {
    probs[j] += table.keep[j] / n
    probs[table.alias[j]] += (1 - table.keep[j]) / n
  }
  return probs
}

// One sample from an alias table with a single uniform number u: the integer
// part of n u picks the column, and its fractional part, which is uniform
// and independent of the column, decides between the column's two outcomes.
export function aliasDraw(table, u) {
  const n = table.keep.length
  const x = n * u
  const column = Math.min(n - 1, Math.floor(x))
  if (x - column < table.keep[column]) return column
  return table.alias[column]
}

// `count` samples from an alias table, for the second app, as points of the
// n by 1 rectangle of columns: xs[i] = n u, uniform across the columns, and
// ys[i] = v, a second uniform number, which gives the height. (aliasDraw
// needs only one uniform; two put the points evenly over the picture.)
// outcomes[i] is the outcome, counts[k][i] counts the outcome k among the
// first i samples, and aliased[i] counts those of the first i samples that
// landed in the upper part of their column and so returned its alias.
export function aliasSample(rng, table, count) {
  const n = table.keep.length
  const xs = [], ys = [], outcomes = [], counts = [], aliased = [0]
  for (let k = 0; k < n; k++) counts.push([0])
  for (let i = 0; i < count; i++) {
    const x = n * rng()
    const y = rng()
    const column = Math.min(n - 1, Math.floor(x))
    let outcome = table.alias[column]
    let viaAlias = aliased[i] + 1
    if (y < table.keep[column]) {
      outcome = column
      viaAlias = aliased[i]
    }
    xs.push(x)
    ys.push(y)
    outcomes.push(outcome)
    aliased.push(viaAlias)
    for (let k = 0; k < n; k++) {
      let c = counts[k][i]
      if (k === outcome) c++
      counts[k].push(c)
    }
  }
  return {xs, ys, outcomes, counts, aliased}
}

// ---------------------------------------------------------------------------
// Comparing the searches
// ---------------------------------------------------------------------------

// A random rearrangement of 0, ..., n - 1 (Fisher-Yates).
export function shuffledOrder(rng, n) {
  const order = []
  for (let i = 0; i < n; i++) order.push(i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor((i + 1) * rng())
    const swap = order[i]
    order[i] = order[j]
    order[j] = swap
  }
  return order
}

// Numbers of outcomes from 10 to max, perDecade per decade, rounded.
export function sizes(max, perDecade = 4) {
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

// The mean number of pieces examined per sample from Zipf's distribution on
// n outcomes, for each n in `ns`:
//   sorted    linear search, pieces in decreasing order of probability;
//   unsorted  linear search, pieces in a random order: `orders` shuffles
//             per n, which stand in for an order that ignores the
//             probabilities, such as the alphabetical one;
//   binary    binary search;
//   alias     the alias method, which examines one column whatever n.
// Each shuffle gets `drawsPerOrder` samples. The exact expectations come
// along as sortedExact, unsortedExact (averaged over all orders, (n + 1) / 2)
// and binaryExact.
// A linear search that stops at the j-th piece examines j pieces, so the
// linear counts are read off the position of the sampled outcome in each
// order, found by binary search, instead of walking up to n pieces per
// sample; linearSearch's test checks the two agree.
export function zipfSearchCosts(rng, ns, orders, drawsPerOrder) {
  const points = []
  for (const n of ns) {
    const probs = zipf(n)
    const cdf = cumulative(probs)
    let sorted = 0, unsorted = 0, binary = 0
    const position = []
    for (let r = 0; r < orders; r++) {
      // position[k]: where outcome k sits in this shuffled order.
      const order = shuffledOrder(rng, n)
      for (let j = 0; j < n; j++) position[order[j]] = j
      for (let i = 0; i < drawsPerOrder; i++) {
        const found = binarySearch(cdf, rng())
        sorted += found.index + 1
        unsorted += position[found.index] + 1
        binary += found.comparisons
      }
    }
    const draws = orders * drawsPerOrder
    points.push({
      n,
      sorted: sorted / draws, unsorted: unsorted / draws, binary: binary / draws, alias: 1,
      sortedExact: expectedLinearCost(probs), unsortedExact: (n + 1) / 2, binaryExact: expectedBinaryCost(probs)
    })
  }
  return points
}

// ---------------------------------------------------------------------------
// The binomial and geometric distributions
// ---------------------------------------------------------------------------

// Binomial(n, p) as the number of successes in n simulated trials: n uniform
// numbers per sample.
export function binomialBernoulli(rng, n, p) {
  let value = 0
  for (let i = 0; i < n; i++) {
    if (rng() < p) value++
  }
  return {value, uniforms: n}
}

// Binomial(n, p), 0 < p < 1, by linear search from 0, with no table: the
// probabilities come one at a time from P(k + 1) = P(k) (n - k) p / ((k + 1) q),
// starting at P(0) = q^n. Examines value + 1 pieces. When q^n underflows to
// 0 every later probability is 0 too, and the search runs to n.
export function binomialFromZero(u, n, p) {
  const ratio = p / (1 - p)
  let value = 0
  let mass = (1 - p) ** n
  let cdf = mass
  let comparisons = 1
  while (value < n && u > cdf) {
    mass *= ratio * (n - value) / (value + 1)
    value++
    cdf += mass
    comparisons++
  }
  return {value, comparisons}
}

// The mode floor((n + 1) p) of Binomial(n, p).
export function binomialMode(n, p) {
  return Math.min(n, Math.floor((n + 1) * p))
}

// Binomial(n, p), 0 < p < 1, by linear search over the outcomes in
// decreasing order of probability, with no table. The search starts at the
// mode and grows the interval of outcomes it has examined by one at a time,
// to whichever side has the larger probability; since the probabilities fall
// away from the mode on both sides, that is the decreasing order.
// `comparisons` counts the pieces examined.
export function binomialFromMode(u, n, p) {
  const ratio = p / (1 - p)
  const mode = binomialMode(n, p)
  let lo = mode, hi = mode
  let massLo = globalThis.VM.distributions.binomialPmf(mode, n, p)
  let massHi = massLo
  let cdf = massLo
  let value = mode
  let comparisons = 1
  while (u > cdf && (lo > 0 || hi < n)) {
    let down = -1, up = -1
    if (lo > 0) down = massLo * lo / ((n - lo + 1) * ratio)
    if (hi < n) up = massHi * ratio * (n - hi) / (hi + 1)
    if (up >= down) {
      hi++
      massHi = up
      cdf += up
      value = hi
    } else {
      lo--
      massLo = down
      cdf += down
      value = lo
    }
    comparisons++
  }
  return {value, comparisons}
}

// The exact expected number of pieces binomialFromMode examines: the
// expected rank of the outcome when the probabilities are sorted in
// decreasing order.
export function binomialModeCost(n, p) {
  const probs = []
  for (let k = 0; k <= n; k++) probs.push(globalThis.VM.distributions.binomialPmf(k, n, p))
  probs.sort((a, b) => b - a)
  return expectedLinearCost(probs)
}

// Geometric(p), the number of trials up to and including the first success,
// by simulating the trials: `value` uniform numbers per sample.
export function geometricTrials(rng, p) {
  let value = 1
  while (rng() >= p) value++
  return {value, uniforms: value}
}

// Geometric(p), 0 < p < 1, from one uniform number u in [0, 1): the smallest
// k >= 1 with u <= 1 - q^k, which is ceil(log(1 - u) / log q).
export function geometricInverse(u, p) {
  return Math.max(1, Math.ceil(Math.log(1 - u) / Math.log(1 - p)))
}

// Binomial(n, p) from the gaps between successes: the waiting times are
// independent Geometric(p), and the value is the number of them that fit in
// n trials. Uses value + 1 uniform numbers.
export function binomialGeometric(rng, n, p) {
  let position = 0
  let value = 0
  let uniforms = 0
  for (;;) {
    position += geometricInverse(rng(), p)
    uniforms++
    if (position > n) break
    value++
  }
  return {value, uniforms}
}

// The mean cost per Binomial(n, p) sample for each n in `ns`, over `draws`
// samples each: `trials` is the n uniform numbers of binomialBernoulli (not
// simulated: it is n every time), `fromZero` and `fromMode` the mean numbers
// of pieces the two searches examine. Each search uses the same uniform
// numbers.
export function binomialCosts(rng, ns, p, draws) {
  const points = []
  for (const n of ns) {
    let fromZero = 0, fromMode = 0
    for (let i = 0; i < draws; i++) {
      const u = rng()
      fromZero += binomialFromZero(u, n, p).comparisons
      fromMode += binomialFromMode(u, n, p).comparisons
    }
    points.push({n, trials: n, fromZero: fromZero / draws, fromMode: fromMode / draws})
  }
  return points
}

// The least-squares line through (log10 n, log10 cost) over n >= from:
// cost ≈ 10^intercept * n^order. `key` names the cost in each point. null
// with fewer than two points. Uses VM.numerical.linearRegression.
export function growthFit(points, key, from = 100) {
  const logPoints = []
  for (const p of points) {
    if (p.n >= from && p[key] > 0) logPoints.push({x: Math.log10(p.n), y: Math.log10(p[key])})
  }
  const fit = globalThis.VM.numerical.linearRegression(logPoints)
  if (!fit) return null
  return {order: fit.slope, intercept: fit.intercept}
}

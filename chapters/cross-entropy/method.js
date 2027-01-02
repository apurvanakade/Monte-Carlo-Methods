/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/cross-entropy/index.qmd: the cross-entropy
// method for a rare event (a sum of exponentials, a normal tail), its exact
// benchmarks, and the cross-entropy method for optimization with a normal and
// a Bernoulli family, with simulated annealing to compare it with. Imported by
// the page's OJS cells and by method.test.js. Functions of numbers and a
// random source `rng` (a function returning uniforms on [0, 1), e.g. from
// VM.sampling.seededRandom); the library is read as globalThis.VM; no DOM, no
// OJS.

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function quantile(sorted, q) {
  const pos = (sorted.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
}

// The median of a list of numbers.
export function median(values) {
  const sorted = values.slice().sort((a, b) => a - b)
  return quantile(sorted, 0.5)
}

// The number of elite samples among n at rarity rho: the smallest whole number
// that is at least rho * n, and at least 2 so that a standard deviation exists.
export function eliteCount(n, rho) {
  return Math.max(2, Math.min(n, Math.ceil(rho * n - 1e-9)))
}

// The indices 0, ..., scores.length - 1 sorted by decreasing score. The sort is
// stable, so tied scores keep the order in which they were drawn.
function byDecreasingScore(scores) {
  const order = []
  for (let i = 0; i < scores.length; i++) order.push(i)
  order.sort((a, b) => scores[b] - scores[a])
  return order
}

// P(Z > x) for a standard normal Z, accurate far into the tail.
export function normalTail(x) {
  return globalThis.VM.distributions.normalCdf(-x)
}

function normalDensity(x) {
  return Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI)
}

// ---------------------------------------------------------------------------
// A normal tail: the family of shifted bells
// ---------------------------------------------------------------------------

// The relative variance of one sample of the importance sampling estimator of
// l = P(Z > gamma) with proposal N(mu, 1): e^(mu^2) P(Z > gamma + mu) / l^2 - 1.
export function shiftRelativeVariance(gamma, mu) {
  const tail = normalTail(gamma)
  return Math.exp(mu * mu) * normalTail(gamma + mu) / (tail * tail) - 1
}

// The mean that minimizes the Kullback-Leibler divergence from the ideal
// proposal: E[Z | Z > gamma] = phi(gamma) / P(Z > gamma).
export function shiftCrossEntropy(gamma) {
  return normalDensity(gamma) / normalTail(gamma)
}

// The mean that minimizes shiftRelativeVariance, by golden-section search on
// [gamma, gamma + 2], where the variance has a single minimum.
export function shiftMinimumVariance(gamma) {
  const ratio = (Math.sqrt(5) - 1) / 2
  let lo = gamma, hi = gamma + 2
  for (let k = 0; k < 80; k++) {
    const a = hi - ratio * (hi - lo)
    const b = lo + ratio * (hi - lo)
    if (shiftRelativeVariance(gamma, a) < shiftRelativeVariance(gamma, b)) hi = b
    else lo = a
  }
  return (lo + hi) / 2
}

// The multilevel cross-entropy method in the family N(mu, 1), started at
// mu = 0, for the event {score(x) >= gamma} under the standard normal density.
// Each iteration draws n samples from N(mu, 1), takes the score of the elite
// sample of lowest score as the level (capped at gamma), and moves mu to the
// mean of the samples at or above the level, weighted by
// w(x) = phi(x) / phi(x - mu) = exp(-mu x + mu^2 / 2). It stops when the level
// reaches gamma, or after maxIterations. Then one more sample of n gives the
// importance sampling estimate.
export function ceShift(rng, score, gamma, n, rho, maxIterations = 30) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const elite = eliteCount(n, rho)
  let mu = 0
  const levels = [], mus = [0]
  let reached = false
  for (let t = 0; t < maxIterations && !reached; t++) {
    const xs = [], scores = []
    for (let i = 0; i < n; i++) {
      const x = mu + gaussian()
      xs.push(x)
      scores.push(score(x))
    }
    const order = byDecreasingScore(scores)
    let level = scores[order[elite - 1]]
    if (level >= gamma) {
      level = gamma
      reached = true
    }
    let weightSum = 0, weightedSum = 0
    for (let i = 0; i < n; i++) {
      if (scores[i] < level) continue
      const weight = Math.exp(-mu * xs[i] + mu * mu / 2)
      weightSum += weight
      weightedSum += weight * xs[i]
    }
    mu = weightedSum / weightSum
    levels.push(level)
    mus.push(mu)
  }
  let sum = 0, sumSquares = 0, hits = 0
  for (let i = 0; i < n; i++) {
    const x = mu + gaussian()
    if (score(x) < gamma) continue
    const weight = Math.exp(-mu * x + mu * mu / 2)
    hits++
    sum += weight
    sumSquares += weight * weight
  }
  const estimate = sum / n
  const stdError = Math.sqrt(Math.max(0, (sumSquares - n * estimate * estimate) / (n - 1)) / n)
  return {levels, mus, reached, mu, estimate, stdError, hits}
}

// ---------------------------------------------------------------------------
// A sum of exponentials: exact benchmarks
// ---------------------------------------------------------------------------

// P(X_1 + ... + X_k > gamma) for independent exponentials with the given
// means, by uniformization: the sum is the time a chain takes to pass through
// k stages, leaving stage j at rate 1 / means[j]. Seen at the jumps of a
// Poisson process of rate L = the largest rate, the chain leaves stage j with
// probability rate_j / L at each jump, so
//   P(sum > gamma) = sum over m of P(Poisson(L gamma) = m) P(not through after m jumps).
// Every term is positive, so a tiny probability keeps its relative accuracy,
// and the means need not be distinct.
export function sumTail(means, gamma) {
  if (gamma <= 0) return 1
  const k = means.length
  let top = 0
  for (const mean of means) top = Math.max(top, 1 / mean)
  const leave = []
  for (const mean of means) leave.push(1 / (mean * top))
  const rate = top * gamma
  // stage[j]: the probability of being in stage j after m jumps.
  let stage = new Array(k).fill(0)
  stage[0] = 1
  let logPoisson = -rate
  let total = 0
  const last = Math.ceil(rate + 40 * Math.sqrt(rate) + 200)
  for (let m = 0; m <= last; m++) {
    let alive = 0
    for (let j = 0; j < k; j++) alive += stage[j]
    total += Math.exp(logPoisson) * alive
    const next = new Array(k).fill(0)
    for (let j = 0; j < k; j++) {
      next[j] += stage[j] * (1 - leave[j])
      if (j + 1 < k) next[j + 1] += stage[j] * leave[j]
    }
    stage = next
    logPoisson += Math.log(rate) - Math.log(m + 1)
  }
  return total
}

// E[X_j | X_1 + ... + X_k > gamma] for each j: the parameters that minimize
// the Kullback-Leibler divergence from the ideal proposal within the family
// of independent exponentials. Since x e^(-x/u) / u is u times the density of
// a sum of two exponentials of mean u, E[X_j 1{sum > gamma}] is means[j] times
// the tail of the sum with a second copy of X_j added.
export function sumConditionalMeans(means, gamma) {
  const tail = sumTail(means, gamma)
  const out = []
  for (let j = 0; j < means.length; j++) {
    out.push(means[j] * sumTail(means.concat([means[j]]), gamma) / tail)
  }
  return out
}

// The relative variance of one sample of the importance sampling estimator of
// l = P(sum > gamma), for independent exponentials with means `means`, when
// the samples are drawn with means `v` instead. The second moment is
//   E_u[1{sum > gamma} w] = prod_j v_j^2 / (u_j (2 v_j - u_j)) * P(sum' > gamma),
// where sum' has exponentials of rates 2 / u_j - 1 / v_j. Infinite when some
// v_j <= u_j / 2.
export function sumRelativeVariance(means, v, gamma) {
  let factor = 1
  const tilted = []
  for (let j = 0; j < means.length; j++) {
    const rate = 2 / means[j] - 1 / v[j]
    if (rate <= 0) return Infinity
    factor *= v[j] / (means[j] * means[j] * rate)
    tilted.push(1 / rate)
  }
  const tail = sumTail(means, gamma)
  return factor * sumTail(tilted, gamma) / (tail * tail) - 1
}

// ---------------------------------------------------------------------------
// A sum of exponentials: the multilevel cross-entropy method
// ---------------------------------------------------------------------------

// n samples of independent exponentials with means v. Returns the samples
// (rows), their scores (the sum of the first `active` coordinates) and their
// weights w(x) = f(x; means) / f(x; v), the density with the original means
// over the density they were drawn from.
function sumSample(rng, means, v, n, active) {
  // log w(x) = logRatio - sum_j tilt[j] * x_j.
  const tilt = []
  let logRatio = 0
  for (let j = 0; j < v.length; j++) {
    tilt.push(1 / means[j] - 1 / v[j])
    logRatio += Math.log(v[j] / means[j])
  }
  const xs = [], scores = [], weights = []
  for (let i = 0; i < n; i++) {
    const row = []
    let score = 0, logWeight = logRatio
    for (let j = 0; j < v.length; j++) {
      const x = -v[j] * Math.log(1 - rng())
      row.push(x)
      if (j < active) score += x
      logWeight -= tilt[j] * x
    }
    xs.push(row)
    scores.push(score)
    weights.push(Math.exp(logWeight))
  }
  return {xs, scores, weights}
}

// The importance sampling estimate of P(score >= gamma) from a weighted
// sample: the mean of the weights of the samples that reach gamma (counting
// the others as zero), its estimated standard error, the number of hits, and
// the effective sample size (sum w)^2 / sum w^2 of the weights of the hits.
function sumEstimate(sample, gamma) {
  const n = sample.scores.length
  let sum = 0, sumSquares = 0, hits = 0
  for (let i = 0; i < n; i++) {
    if (sample.scores[i] < gamma) continue
    hits++
    sum += sample.weights[i]
    sumSquares += sample.weights[i] * sample.weights[i]
  }
  const estimate = sum / n
  const stdError = Math.sqrt(Math.max(0, (sumSquares - n * estimate * estimate) / (n - 1)) / n)
  let ess = 0
  if (sumSquares > 0) ess = sum * sum / sumSquares
  return {estimate, stdError, hits, ess}
}

// Crude Monte Carlo: n samples with the original means.
export function sumCrude(rng, means, gamma, n) {
  return sumEstimate(sumSample(rng, means, means, n, means.length), gamma)
}

// Importance sampling with n samples drawn with means v.
export function sumImportance(rng, means, v, gamma, n) {
  return sumEstimate(sumSample(rng, means, v, n, means.length), gamma)
}

// The multilevel cross-entropy method for l = P(X_1 + ... + X_active >= gamma),
// the X_j independent exponentials with the given means, in the family of
// independent exponentials with means v (one per coordinate, including the
// coordinates past `active`, which the score ignores).
//
// Start from v = means. Each iteration draws n samples with the current v,
// takes the score of the elite sample of lowest score as the level (capped at
// gamma), and sets each v_j to the mean of coordinate j over the samples at or
// above the level, weighted by w. It stops when the level reaches gamma, or
// after maxIterations. Then one more sample of n gives the estimate.
//
// steps[t] holds iteration t's sampling means v, scores, level and new means,
// and `reached` says whether the level got to gamma. The other fields describe
// the last sample: its sampling means v, its scores, and the estimate with its
// stdError, hits and ess. `work` is the number of samples drawn in all.
export function ceSum(rng, means, gamma, n, rho, options = {}) {
  const active = options.active ?? means.length
  const maxIterations = options.maxIterations ?? 40
  const elite = eliteCount(n, rho)
  let v = means.slice()
  const steps = []
  let reached = false
  for (let t = 0; t < maxIterations && !reached; t++) {
    const sample = sumSample(rng, means, v, n, active)
    const order = byDecreasingScore(sample.scores)
    let level = sample.scores[order[elite - 1]]
    if (level >= gamma) {
      level = gamma
      reached = true
    }
    let weightSum = 0, weightSquares = 0
    const weighted = new Array(v.length).fill(0)
    for (let i = 0; i < n; i++) {
      if (sample.scores[i] < level) continue
      const weight = sample.weights[i]
      weightSum += weight
      weightSquares += weight * weight
      for (let j = 0; j < v.length; j++) weighted[j] += weight * sample.xs[i][j]
    }
    const next = []
    for (let j = 0; j < v.length; j++) next.push(weighted[j] / weightSum)
    steps.push({v, scores: sample.scores, level, next, eliteEss: weightSum * weightSum / weightSquares})
    v = next
  }
  const sample = sumSample(rng, means, v, n, active)
  const result = sumEstimate(sample, gamma)
  return {steps, reached, v, scores: sample.scores, work: (steps.length + 1) * n, ...result}
}

// The error of the method against its work. For each n in `ns`, `runs` runs:
// the point's n is the mean number of samples drawn (all iterations and the
// final sample), its error the RMS of |estimate - l| / l, with the 10% and 90%
// quantiles as lo and hi.
export function ceSumErrors(rng, means, gamma, ns, rho, runs) {
  const exact = sumTail(means, gamma)
  const points = []
  for (const n of ns) {
    const errors = []
    let work = 0, squares = 0
    for (let r = 0; r < runs; r++) {
      const run = ceSum(rng, means, gamma, n, rho)
      const error = Math.abs(run.estimate - exact) / exact
      errors.push(error)
      squares += error * error
      work += run.work
    }
    errors.sort((a, b) => a - b)
    points.push({n: work / runs, samples: n, error: Math.sqrt(squares / runs), lo: quantile(errors, 0.1), hi: quantile(errors, 0.9)})
  }
  return points
}

// The method with `extra` more coordinates of mean 1 that the score ignores,
// for each value in `extras`: over `runs` runs, the median effective sample
// size of the final sample's hits, the RMS relative error of the estimate,
// and the fraction of runs whose estimate is below the exact value.
export function cePaddingStudy(rng, means, gamma, n, rho, extras, runs) {
  const exact = sumTail(means, gamma)
  const rows = []
  for (const extra of extras) {
    const padded = means.slice()
    for (let j = 0; j < extra; j++) padded.push(1)
    const sizes = [], fractions = []
    let squares = 0, below = 0
    for (let r = 0; r < runs; r++) {
      const run = ceSum(rng, padded, gamma, n, rho, {active: means.length})
      sizes.push(run.ess)
      fractions.push(run.hits)
      squares += ((run.estimate - exact) / exact) ** 2
      if (run.estimate < exact) below++
    }
    rows.push({extra, parameters: padded.length, ess: median(sizes), hits: median(fractions), error: Math.sqrt(squares / runs), below: below / runs})
  }
  return rows
}

// ---------------------------------------------------------------------------
// Optimization with a normal family
// ---------------------------------------------------------------------------

// A score with a global maximum near x = 2 and a lower local maximum near
// x = -2.
export function twoPeaks(x) {
  return Math.exp(-((x - 2) ** 2)) + 0.8 * Math.exp(-((x + 2) ** 2))
}

// The mean and the standard deviation (divisor: the number of values) of the
// values at the given indices: the normal density of maximum likelihood.
function fitNormal(values, indices) {
  let sum = 0
  for (const i of indices) sum += values[i]
  const mean = sum / indices.length
  let squares = 0
  for (const i of indices) squares += (values[i] - mean) ** 2
  return {mean, sd: Math.sqrt(squares / indices.length)}
}

// The cross-entropy method for maximizing score(x) over the real line with the
// family N(mu, sigma^2). Each iteration draws n samples, keeps the
// eliteCount(n, rho) of highest score, fits a normal density to them, and
// moves towards the fit:
//   mu    <- alpha * (elite mean) + (1 - alpha) * mu,
//   sigma <- beta * sqrt((elite SD)^2 + inject^2) + (1 - beta) * sigma.
// alpha = beta = 1 and inject = 0 is the plain method. steps[t] holds iteration
// t's sampling mean and SD, its samples and scores, which samples are elite,
// the level (the lowest elite score) and the fitted mean and SD; mus and
// sigmas hold the parameters before each iteration and after the last.
export function ceNormal(rng, score, options) {
  const {mu: mu0, sigma: sigma0, n, rho, iterations} = options
  const alpha = options.alpha ?? 1
  const beta = options.beta ?? alpha
  const inject = options.inject ?? 0
  const keep = options.keep ?? true
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const elite = eliteCount(n, rho)
  let mu = mu0, sigma = sigma0
  const steps = [], mus = [mu], sigmas = [sigma]
  let best = -Infinity, bestX = null
  for (let t = 0; t < iterations; t++) {
    const xs = [], scores = []
    for (let i = 0; i < n; i++) {
      const x = mu + sigma * gaussian()
      const s = score(x)
      xs.push(x)
      scores.push(s)
      if (s > best) {
        best = s
        bestX = x
      }
    }
    const order = byDecreasingScore(scores).slice(0, elite)
    const fit = fitNormal(xs, order)
    if (keep) {
      const isElite = new Array(n).fill(false)
      for (const i of order) isElite[i] = true
      steps.push({mu, sigma, xs, scores, isElite, level: scores[order[elite - 1]], fitMean: fit.mean, fitSd: fit.sd})
    }
    mu = alpha * fit.mean + (1 - alpha) * mu
    sigma = beta * Math.sqrt(fit.sd * fit.sd + inject * inject) + (1 - beta) * sigma
    mus.push(mu)
    sigmas.push(sigma)
  }
  return {steps, mus, sigmas, mu, sigma, best, bestX}
}

// For a large sample from N(mu, sigma^2) and an increasing score, the elite
// samples are the part of the bell above mu + z sigma, z the (1 - rho)
// quantile. Their mean is mu + shift * sigma, with shift = phi(z) / rho.
export function eliteShift(rho) {
  const z = globalThis.VM.distributions.normalQuantile(1 - rho)
  return normalDensity(z) / rho
}

// Their standard deviation is shrink * sigma, with
// shrink^2 = 1 + z * shift - shift^2 (the variance of a truncated normal).
export function eliteShrink(rho) {
  const z = globalThis.VM.distributions.normalQuantile(1 - rho)
  const shift = eliteShift(rho)
  return Math.sqrt(1 + z * shift - shift * shift)
}

// The constant score: every sample ties, and the elite samples are the first
// eliteCount(n, rho) drawn, a random subset.
export function flatScore() {
  return 0
}

// `runs` runs of ceNormal from N(0, 1). Returns, for each iteration t, the
// mean over the runs of mu_t, of sigma_t and of sigma_t^2, the variance of
// mu_t over the runs, and the 10% and 90% quantiles of mu_t; and each run's
// path of mu (`paths`, the first `keep` runs only).
export function ceNormalStudy(rng, score, options, runs, keep = 0) {
  const t1 = options.iterations + 1
  const all = []
  const paths = []
  for (let r = 0; r < runs; r++) {
    const run = ceNormal(rng, score, {mu: 0, sigma: 1, ...options, keep: false})
    all.push(run)
    if (r < keep) paths.push(run.mus)
  }
  const rows = []
  for (let t = 0; t < t1; t++) {
    let mu = 0, sigma = 0, variance = 0, muSquares = 0
    const values = []
    for (const run of all) {
      mu += run.mus[t]
      muSquares += run.mus[t] ** 2
      sigma += run.sigmas[t]
      variance += run.sigmas[t] ** 2
      values.push(run.mus[t])
    }
    values.sort((a, b) => a - b)
    const meanMu = mu / runs
    rows.push({t, mu: meanMu, sigma: sigma / runs, variance: variance / runs, muVariance: muSquares / runs - meanMu * meanMu,
      lo: quantile(values, 0.1), hi: quantile(values, 0.9)})
  }
  return {rows, paths}
}

// ---------------------------------------------------------------------------
// Optimization with a Bernoulli family: the largest cut of a graph
// ---------------------------------------------------------------------------

// A random graph on `nodes` nodes: each pair is joined with probability p.
// Returns the edges as pairs [i, j] with i < j.
export function randomGraph(rng, nodes, p) {
  const edges = []
  for (let i = 0; i < nodes; i++) {
    for (let j = i + 1; j < nodes; j++) {
      if (rng() < p) edges.push([i, j])
    }
  }
  return edges
}

// The number of edges whose two ends are on different sides; x[i] is 0 or 1,
// the side of node i.
export function cutValue(edges, x) {
  let cut = 0
  for (const [i, j] of edges) {
    if (x[i] !== x[j]) cut++
  }
  return cut
}

// The largest cut, by trying every assignment with node 0 on side 1.
export function largestCut(edges, nodes) {
  let best = -1, bestX = null
  for (let code = 0; code < 2 ** (nodes - 1); code++) {
    const x = [1]
    for (let i = 1; i < nodes; i++) x.push((code >> (i - 1)) & 1)
    const cut = cutValue(edges, x)
    if (cut > best) {
      best = cut
      bestX = x
    }
  }
  return {best, x: bestX}
}

// The cross-entropy method for maximizing score(x) over x in {0, 1}^d with
// independent Bernoulli(p_j) coordinates, started at p_j = 1/2. Each iteration
// draws n samples, keeps the eliteCount(n, rho) of highest score, and moves
// each p_j towards the fraction of the elite samples with x_j = 1:
//   p_j <- alpha * (elite fraction) + (1 - alpha) * p_j.
// With fixFirst, x_0 = 1 in every sample. steps[t] holds the probabilities
// before iteration t, its level and its best score; ps holds the probabilities
// before each iteration and after the last.
export function ceBernoulli(rng, score, d, options) {
  const {n, rho, iterations} = options
  const alpha = options.alpha ?? 1
  const fixFirst = options.fixFirst ?? false
  const elite = eliteCount(n, rho)
  let p = new Array(d).fill(0.5)
  if (fixFirst) p[0] = 1
  const ps = [p.slice()], levels = [], bests = []
  let best = -Infinity, bestX = null
  for (let t = 0; t < iterations; t++) {
    const xs = [], scores = []
    for (let i = 0; i < n; i++) {
      const x = []
      for (let j = 0; j < d; j++) {
        if (rng() < p[j]) x.push(1)
        else x.push(0)
      }
      const s = score(x)
      xs.push(x)
      scores.push(s)
      if (s > best) {
        best = s
        bestX = x
      }
    }
    const order = byDecreasingScore(scores).slice(0, elite)
    const next = []
    for (let j = 0; j < d; j++) {
      let ones = 0
      for (const i of order) ones += xs[i][j]
      next.push(alpha * ones / elite + (1 - alpha) * p[j])
    }
    p = next
    ps.push(p.slice())
    levels.push(scores[order[elite - 1]])
    bests.push(best)
  }
  return {ps, levels, bests, p, best, bestX, evaluations: iterations * n}
}

// How often the method finds a largest cut: for each sample size in `ns` and
// each smoothing parameter in `alphas`, the fraction of `runs` runs of
// ceBernoulli (node 0 fixed on side 1) whose final probabilities, rounded to 0
// or 1, are a cut of size `best`.
export function cutStudy(rng, edges, nodes, best, ns, alphas, rho, iterations, runs) {
  const score = x => cutValue(edges, x)
  const rows = []
  for (const alpha of alphas) {
    for (const n of ns) {
      let found = 0
      for (let r = 0; r < runs; r++) {
        const run = ceBernoulli(rng, score, nodes, {n, rho, alpha, iterations, fixFirst: true})
        const x = []
        for (const p of run.p) {
          if (p > 0.5) x.push(1)
          else x.push(0)
        }
        if (cutValue(edges, x) === best) found++
      }
      rows.push({n, alpha, fraction: found / runs})
    }
  }
  return rows
}

// ---------------------------------------------------------------------------
// Against simulated annealing
// ---------------------------------------------------------------------------

// Rastrigin's function in d = x.length dimensions: a bowl |x|^2 covered with
// cosine ripples. Its minimum is 0, at the origin, and every point near a
// vector of whole numbers is a local minimum.
export function rastrigin(x) {
  let sum = 0
  for (const xi of x) sum += xi * xi - 10 * Math.cos(2 * Math.PI * xi) + 10
  return sum
}

// The cross-entropy method for minimizing cost(x) over R^d with independent
// normal coordinates N(mu_j, sigma_j^2), started at every mu_j = start and
// sigma_j = spread: the elite samples are those of lowest cost, and each
// coordinate's mean and SD move to the elite samples' (smoothed by alpha for
// the mean and beta for the SD, as in ceNormal). Returns the lowest cost seen
// and the point where it was seen.
export function ceMinimize(rng, cost, d, options) {
  const {start, spread, n, rho, iterations} = options
  const alpha = options.alpha ?? 1
  const beta = options.beta ?? alpha
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const elite = eliteCount(n, rho)
  const mu = new Array(d).fill(start)
  const sigma = new Array(d).fill(spread)
  let best = Infinity, bestX = null
  for (let t = 0; t < iterations; t++) {
    const xs = [], scores = []
    for (let i = 0; i < n; i++) {
      const x = []
      for (let j = 0; j < d; j++) x.push(mu[j] + sigma[j] * gaussian())
      const c = cost(x)
      xs.push(x)
      scores.push(-c)
      if (c < best) {
        best = c
        bestX = x
      }
    }
    const order = byDecreasingScore(scores).slice(0, elite)
    for (let j = 0; j < d; j++) {
      let sum = 0
      for (const i of order) sum += xs[i][j]
      const mean = sum / elite
      let squares = 0
      for (const i of order) squares += (xs[i][j] - mean) ** 2
      mu[j] = alpha * mean + (1 - alpha) * mu[j]
      sigma[j] = beta * Math.sqrt(squares / elite) + (1 - beta) * sigma[j]
    }
  }
  return {best, bestX, evaluations: iterations * n, mu, sigma}
}

// Simulated annealing for minimizing cost(x) over R^d, started at every
// coordinate = start: a Metropolis step proposes x + step * (standard normal
// vector), or with `single` moves one coordinate, chosen at random, by
// step * (standard normal), and accepts the proposal with probability
// min(1, exp(-(increase in cost) / T)).
// The temperature falls geometrically from t0 to t1 over `evaluations`
// evaluations of the cost. Returns the lowest cost seen and the point where it
// was seen.
export function annealMinimize(rng, cost, d, options) {
  const {start, step, t0, t1, evaluations} = options
  const single = options.single ?? false
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  let x = new Array(d).fill(start)
  let current = cost(x)
  let best = current, bestX = x
  const factor = (t1 / t0) ** (1 / Math.max(1, evaluations - 2))
  let temperature = t0
  for (let k = 2; k <= evaluations; k++) {
    let y
    if (single) {
      y = x.slice()
      y[Math.floor(rng() * d)] += step * gaussian()
    } else {
      y = []
      for (let j = 0; j < d; j++) y.push(x[j] + step * gaussian())
    }
    const proposed = cost(y)
    if (proposed <= current || rng() < Math.exp(-(proposed - current) / temperature)) {
      x = y
      current = proposed
    }
    if (current < best) {
      best = current
      bestX = x
    }
    temperature *= factor
  }
  return {best, bestX, evaluations}
}

// Whether x lies in the basin of Rastrigin's global minimum: every coordinate
// rounds to 0.
export function inCentralBasin(x) {
  for (const xi of x) {
    if (Math.abs(xi) >= 0.5) return false
  }
  return true
}

// The cross-entropy method and two versions of simulated annealing on
// Rastrigin's function in d dimensions, each given the same number of
// evaluations, for each budget in `budgets`: the fraction of `runs` runs whose
// best point lies in the basin of the global minimum. The cross-entropy method
// spends a budget as `iterations` iterations of budget / iterations samples.
// Simulated annealing cools over the whole budget, moving either every
// coordinate at once (saAll) or one coordinate at a time (saOne).
export function compareStudy(rng, d, budgets, runs, settings) {
  const rows = []
  for (const budget of budgets) {
    let ceHits = 0, allHits = 0, oneHits = 0
    const n = Math.round(budget / settings.iterations)
    for (let r = 0; r < runs; r++) {
      const ce = ceMinimize(rng, rastrigin, d, {start: settings.start, spread: settings.spread, n, rho: settings.rho,
        iterations: settings.iterations})
      if (inCentralBasin(ce.bestX)) ceHits++
      const anneal = {start: settings.start, step: settings.step, t0: settings.t0, t1: settings.t1, evaluations: budget}
      if (inCentralBasin(annealMinimize(rng, rastrigin, d, anneal).bestX)) allHits++
      if (inCentralBasin(annealMinimize(rng, rastrigin, d, {...anneal, single: true}).bestX)) oneHits++
    }
    rows.push({budget, ce: ceHits / runs, saAll: allHits / runs, saOne: oneHits / runs})
  }
  return rows
}

/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods of the Stochastic Optimization chapter, as plain functions of
// numbers and a seeded rng (a function returning uniforms on [0, 1)). Nothing
// here touches the DOM, OJS or Plotly; method.test.js checks each function
// against theory.
//
// The chapter's problem is the newsvendor: order theta units at `cost` each,
// sell min(theta, D) of them at `price` each, where the demand D is
// exponential with mean 1. The cost of one day is
//   F(theta, D) = cost * theta - price * min(theta, D),
// and we minimize f(theta) = E[F(theta, D)].

// ---------------------------------------------------------------------------
// The newsvendor problem
// ---------------------------------------------------------------------------

// One exponential demand with mean 1, by inverse transform (one uniform).
export function drawDemand(rng) {
  return -Math.log(1 - rng())
}

// n independent demands.
export function drawDemands(rng, n) {
  const demands = new Float64Array(n)
  for (let i = 0; i < n; i++) demands[i] = drawDemand(rng)
  return demands
}

// F(theta, d): the cost of ordering theta on a day with demand d.
export function dayCost(theta, d, cost, price) {
  return cost * theta - price * Math.min(theta, d)
}

// The derivative of F(theta, d) in theta, where it exists (theta != d):
// cost - price on a day that sells out, cost on a day with papers left over.
export function dayGradient(theta, d, cost, price) {
  if (d > theta) return cost - price
  return cost
}

// f(theta) = E[F(theta, D)] for exponential demand with mean 1:
// cost * theta - price * (1 - exp(-theta)) for theta >= 0. A negative order
// "sells" theta on every day, so f is (cost - price) * theta there.
export function expectedCost(theta, cost, price) {
  if (theta < 0) return (cost - price) * theta
  return cost * theta - price * (1 - Math.exp(-theta))
}

// The exact solution: the minimizer theta* = log(price / cost), the minimum
// f(theta*), the curvature f''(theta*) = cost, the variance of the gradient
// sample at theta*, price^2 p (1 - p) with p = cost / price the probability of
// selling out, the third derivative f'''(theta*) = -cost, and the variance of
// one day's cost F(theta*, D).
export function newsvendorOptimum(cost, price) {
  const theta = Math.log(price / cost)
  const q = cost / price // exp(-theta*) = P(D > theta*)
  const meanSold = 1 - q
  const meanSoldSquared = 2 * (1 - q - theta * q)
  return {
    theta,
    value: expectedCost(theta, cost, price),
    curvature: cost,
    gradientVariance: cost * (price - cost),
    thirdDerivative: -cost,
    costVariance: price * price * (meanSoldSquared - meanSold * meanSold)
  }
}

// ---------------------------------------------------------------------------
// The sample average approximation
// ---------------------------------------------------------------------------

// The sample average of F(theta, D_i) over the given demands.
export function sampleAverage(theta, demands, cost, price) {
  let sum = 0
  for (let i = 0; i < demands.length; i++) sum += dayCost(theta, demands[i], cost, price)
  return sum / demands.length
}

// The minimizer of the sample average. The sample average is convex and
// piecewise linear, with slope cost - price * (fraction of demands > theta),
// so it is smallest at the k-th smallest demand, k = ceil(N (1 - cost/price)):
// the first point where the slope stops being negative. Returns that demand
// and the minimum value.
export function sampleMinimizer(demands, cost, price) {
  const sorted = Float64Array.from(demands).sort()
  const n = sorted.length
  // The small shift keeps a product such as 0.75 * 12 = 9 from rounding up.
  let k = Math.ceil(n * (1 - cost / price) - 1e-9)
  k = Math.min(n, Math.max(1, k))
  const theta = sorted[k - 1]
  return {theta, value: sampleAverage(theta, sorted, cost, price), rank: k}
}

// Log-spaced sample sizes from 10 to max, perDecade of them in each decade.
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
// errors[k] holds the absolute errors at n = counts[k].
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

// The mean and the 10% and 90% quantiles of each list in values.
function meanSummary(counts, values) {
  const points = []
  for (let k = 0; k < counts.length; k++) {
    const sorted = values[k].slice().sort((a, b) => a - b)
    let sum = 0
    for (const v of sorted) sum += v
    points.push({n: counts[k], error: sum / sorted.length, lo: quantile(sorted, 0.1), hi: quantile(sorted, 0.9)})
  }
  return points
}

// The sample average approximation at each sample size N in counts, over
// `runs` independent samples per N, drawn one after another from rng. Three
// lists of points {n, error, lo, hi}:
//   minimizer: the RMS of thetaHat_N - theta*, with the 10% and 90% quantiles
//              of its absolute value;
//   optimism:  the mean of fHat_N(theta*) - min fHat_N, which is never
//              negative and whose mean is f* - E[min fHat_N], since
//              fHat_N(theta*) is an unbiased estimate of f*;
//   excess:    the mean of f(thetaHat_N) - f*, the true cost of using the
//              sample's minimizer in place of theta*.
export function sampleAverageStudy(rng, counts, runs, cost, price) {
  const best = newsvendorOptimum(cost, price)
  const minimizer = [], optimism = [], excess = []
  for (let k = 0; k < counts.length; k++) {
    minimizer.push([])
    optimism.push([])
    excess.push([])
    for (let run = 0; run < runs; run++) {
      const demands = drawDemands(rng, counts[k])
      const fit = sampleMinimizer(demands, cost, price)
      minimizer[k].push(Math.abs(fit.theta - best.theta))
      optimism[k].push(sampleAverage(best.theta, demands, cost, price) - fit.value)
      excess[k].push(expectedCost(fit.theta, cost, price) - best.value)
    }
  }
  return {
    minimizer: errorSummary(counts, minimizer),
    optimism: meanSummary(counts, optimism),
    excess: meanSummary(counts, excess)
  }
}

// ---------------------------------------------------------------------------
// Stochastic approximation
// ---------------------------------------------------------------------------

// The step size a_n = a / n^alpha: alpha = 0 is a constant step, alpha = 1
// the Robbins-Monro step a / n.
export function stepSize(a, alpha, n) {
  if (alpha === 0) return a
  if (alpha === 1) return a / n
  return a / Math.pow(n, alpha)
}

// One run of the Robbins-Monro iteration on the newsvendor,
//   theta_{n+1} = theta_n - a_n * dayGradient(theta_n, D_n),  n = 1, ..., steps,
// from theta_1 = start, with one demand per step. Returns theta_1, ...,
// theta_{steps+1} (index n - 1 holds theta_n).
export function stochasticGradientPath(rng, {a, alpha, start, steps, cost, price}) {
  const thetas = new Float64Array(steps + 1)
  let theta = start
  thetas[0] = theta
  for (let n = 1; n <= steps; n++) {
    theta -= stepSize(a, alpha, n) * dayGradient(theta, drawDemand(rng), cost, price)
    thetas[n] = theta
  }
  return thetas
}

// The error of the iteration after n steps, for each n in counts (increasing),
// over `runs` independent runs drawn one after another from rng. Two lists of
// points {n, error, lo, hi}, the RMS error with the 10% and 90% quantiles of
// the absolute error:
//   last:     of the iterate theta_{n+1};
//   averaged: of the average of theta_2, ..., theta_{n+1}.
export function stochasticGradientErrors(rng, counts, runs, {a, alpha, start, cost, price}) {
  const target = Math.log(price / cost)
  const last = [], averaged = []
  for (let k = 0; k < counts.length; k++) {
    last.push([])
    averaged.push([])
  }
  const steps = counts[counts.length - 1]
  for (let run = 0; run < runs; run++) {
    let theta = start
    let sum = 0
    let next = 0
    for (let n = 1; n <= steps; n++) {
      theta -= stepSize(a, alpha, n) * dayGradient(theta, drawDemand(rng), cost, price)
      sum += theta
      if (n === counts[next]) {
        last[next].push(Math.abs(theta - target))
        averaged[next].push(Math.abs(sum / n - target))
        next++
      }
    }
  }
  return {last: errorSummary(counts, last), averaged: errorSummary(counts, averaged)}
}

// The quadratic model: f(theta) = mu (theta - theta*)^2 / 2, seen through
// gradient samples mu (theta - theta*) + sigma Z with E[Z] = 0, Var(Z) = 1.
// With steps a_n = a / n^alpha the error e_n = theta_n - theta* follows
//   e_{n+1} = (1 - a_n mu) e_n - a_n sigma Z_n,
// so its mean square b_n = E[e_n^2] follows the exact recursion
//   b_{n+1} = (1 - a_n mu)^2 b_n + a_n^2 sigma^2.
// Returns the root mean squared error sqrt(b_{n+1}) after n steps, for each n
// in counts (increasing), as points {n, error}, from e_1 = startError.
export function quadraticModelErrors(counts, {a, alpha, mu, sigma, startError}) {
  const points = []
  let b = startError * startError
  let next = 0
  const steps = counts[counts.length - 1]
  for (let n = 1; n <= steps; n++) {
    const step = stepSize(a, alpha, n)
    b = (1 - step * mu) ** 2 * b + step * step * sigma * sigma
    if (n === counts[next]) {
      points.push({n, error: Math.sqrt(b)})
      next++
    }
  }
  return points
}

// The stationary variance of the quadratic model's error with a constant step
// a, 0 < a mu < 2: the fixed point of b = (1 - a mu)^2 b + a^2 sigma^2.
export function constantStepVariance(a, mu, sigma) {
  return a * sigma * sigma / (mu * (2 - a * mu))
}

// The limit of n * E[e_n^2] in the quadratic model with steps a / n, for
// a mu > 1/2: substituting b_n = C / n into the recursion for b_n and keeping
// the terms of order 1 / n^2 gives C = a^2 sigma^2 / (2 a mu - 1). Infinity
// when a mu <= 1/2, where the error falls more slowly than 1 / n.
export function robbinsMonroConstant(a, mu, sigma) {
  if (2 * a * mu <= 1) return Infinity
  return a * a * sigma * sigma / (2 * a * mu - 1)
}

// ---------------------------------------------------------------------------
// Gradients from function values
// ---------------------------------------------------------------------------

// The Kiefer-Wolfowitz iteration on the newsvendor: the gradient is replaced
// by the central difference of two simulated costs,
//   theta_{n+1} = theta_n - a_n (F(theta_n + h_n, D) - F(theta_n - h_n, D')) / (2 h_n),
// with a_n = a / n and h_n = h / n^gamma. With `common` the two costs use the
// same demand (D' = D, one draw per step); without it D' is a second,
// independent demand (two draws per step, D first). Returns the RMS error of
// theta_{n+1} after n steps for each n in counts, with the 10% and 90%
// quantiles of the absolute error, over `runs` runs from theta_1 = start.
export function finiteDifferenceErrors(rng, counts, runs, {a, h, gamma, common, start, cost, price}) {
  const target = Math.log(price / cost)
  const errors = []
  for (let k = 0; k < counts.length; k++) errors.push([])
  const steps = counts[counts.length - 1]
  for (let run = 0; run < runs; run++) {
    let theta = start
    let next = 0
    for (let n = 1; n <= steps; n++) {
      const width = h / Math.pow(n, gamma)
      const up = drawDemand(rng)
      let down = up
      if (!common) down = drawDemand(rng)
      const difference = dayCost(theta + width, up, cost, price) - dayCost(theta - width, down, cost, price)
      theta -= (a / n) * difference / (2 * width)
      if (n === counts[next]) {
        errors[next].push(Math.abs(theta - target))
        next++
      }
    }
  }
  return errorSummary(counts, errors)
}

// ---------------------------------------------------------------------------
// Many minima
// ---------------------------------------------------------------------------

// A function with several local minima, near the even integers:
// f(theta) = theta^2 / 8 - cos(pi theta), with its derivative.
export function bumpyCost(theta) {
  return theta * theta / 8 - Math.cos(Math.PI * theta)
}

export function bumpyGradient(theta) {
  return theta / 4 + Math.PI * Math.sin(Math.PI * theta)
}

// The Robbins-Monro iteration on bumpyCost with gradient samples
// bumpyGradient(theta) + sigma Z (Z standard normal, from `gaussian`) and
// steps a / n, run from each start in turn. Returns {start, end} per run.
export function bumpyRuns(gaussian, starts, steps, a, sigma) {
  const runs = []
  for (const start of starts) {
    let theta = start
    for (let n = 1; n <= steps; n++) {
      theta -= (a / n) * (bumpyGradient(theta) + sigma * gaussian())
    }
    runs.push({start, end: theta})
  }
  return runs
}

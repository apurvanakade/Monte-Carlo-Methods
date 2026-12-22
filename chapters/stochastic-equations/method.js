/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/stochastic-equations/index.qmd: Brownian paths
// and their sums of increments, geometric Brownian motion from its exact
// solution, the Euler-Maruyama and Milstein steppers, and their errors, by
// simulation and in closed form. Imported by the page's OJS cells and by
// method.test.js. Pure functions of numbers and a standard-normal source
// `gaussian` (e.g. VM.sampling.gaussianRandom of a VM.sampling.seededRandom);
// the library is read as globalThis.VM; no DOM, no OJS.

// ---------------------------------------------------------------------------
// Brownian motion
// ---------------------------------------------------------------------------

// `count` Brownian paths on [0, T] with `steps` steps each: W_0 = 0 and
// W_{n+1} = W_n + sqrt(dt) Z_n. Returns the times and one array per path.
export function brownianPaths(gaussian, T, steps, count) {
  const dt = T / steps
  const root = Math.sqrt(dt)
  const times = []
  for (let n = 0; n <= steps; n++) times.push(n * dt)
  const paths = []
  for (let m = 0; m < count; m++) {
    const w = [0]
    for (let n = 0; n < steps; n++) w.push(w[n] + root * gaussian())
    paths.push(w)
  }
  return {times, paths}
}

// Every `every`-th entry of a path (or of its times): the same path seen on a
// coarser grid. `every` must divide the number of steps.
export function coarsen(values, every) {
  const out = []
  for (let n = 0; n < values.length; n += every) out.push(values[n])
  return out
}

// The increments W_{n+1} - W_n of a path.
export function increments(path) {
  const out = []
  for (let n = 0; n + 1 < path.length; n++) out.push(path[n + 1] - path[n])
  return out
}

// The endpoints W(T) of a list of paths: their sample mean and variance, and
// how many lie outside +-2 sqrt(T).
export function endpointSummary(paths, T) {
  const ends = []
  let outside = 0
  for (const w of paths) {
    const end = w[w.length - 1]
    ends.push(end)
    if (Math.abs(end) > 2 * Math.sqrt(T)) outside++
  }
  const stats = globalThis.VM.distributions.sampleStats(ends)
  return {count: ends.length, mean: stats.mean, variance: stats.variance, outside}
}

// Sums of a path's increments dW: squares[n] is the sum of dW^2 over the first
// n steps (the running quadratic variation), sumSquares its last entry, and
// sumAbs the sum of |dW| (the length of the path's up-and-down travel).
export function pathVariation(path) {
  const squares = [0]
  let sumAbs = 0
  for (let n = 0; n + 1 < path.length; n++) {
    const dw = path[n + 1] - path[n]
    squares.push(squares[n] + dw * dw)
    sumAbs += Math.abs(dw)
  }
  return {squares, sumSquares: squares[squares.length - 1], sumAbs}
}

// The Riemann sums for the integral of W dW along a path: W at the left end
// of each step, at the right end, and the average of the two.
export function endpointSums(path) {
  let left = 0, right = 0
  for (let n = 0; n + 1 < path.length; n++) {
    const dw = path[n + 1] - path[n]
    left += path[n] * dw
    right += path[n + 1] * dw
  }
  return {left, right, average: (left + right) / 2}
}

// ---------------------------------------------------------------------------
// Geometric Brownian motion, dX = mu X dt + sigma X dW
// ---------------------------------------------------------------------------

// The exact solution at one time: X(t) = x0 exp((mu - sigma^2 / 2) t + sigma W(t)).
export function gbmValue(w, t, mu, sigma, x0) {
  return x0 * Math.exp((mu - sigma * sigma / 2) * t + sigma * w)
}

// The exact solution along a Brownian path `w` sampled at `times`.
export function gbmPath(w, times, mu, sigma, x0) {
  const x = []
  for (let n = 0; n < times.length; n++) x.push(gbmValue(w[n], times[n], mu, sigma, x0))
  return x
}

// What the solution's formula says about X(T): its mean, median and standard
// deviation, and the probability that X(T) < x0.
export function gbmTheory(mu, sigma, x0, T) {
  const mean = x0 * Math.exp(mu * T)
  const median = x0 * Math.exp((mu - sigma * sigma / 2) * T)
  const sd = mean * Math.sqrt(Math.exp(sigma * sigma * T) - 1)
  let below = 0
  if (sigma > 0) below = globalThis.VM.distributions.normalCdf((sigma * sigma / 2 - mu) * Math.sqrt(T) / sigma)
  else if (mu < 0) below = 1
  return {mean, median, sd, below}
}

// A sample of values of X(T): its mean with the estimated standard error
// s / sqrt(M), its median, and the fraction below x0.
export function sampleSummary(values, x0) {
  const stats = globalThis.VM.distributions.sampleStats(values)
  const sorted = values.slice().sort((a, b) => a - b)
  const half = Math.floor(sorted.length / 2)
  let median = sorted[half]
  if (sorted.length % 2 === 0) median = (sorted[half - 1] + sorted[half]) / 2
  let below = 0
  for (const value of values) {
    if (value < x0) below++
  }
  return {count: values.length, mean: stats.mean, stdError: stats.sd / Math.sqrt(values.length), median, below: below / values.length}
}

// ---------------------------------------------------------------------------
// The steppers
// ---------------------------------------------------------------------------

// The Euler-Maruyama method for dX = a(X, t) dt + b(X, t) dW from X_0 = x0,
// one step of length dt per entry of the Brownian increments dW:
// X_{n+1} = X_n + a(X_n, t_n) dt + b(X_n, t_n) dW_n. Returns X_0, ..., X_N.
export function eulerMaruyama(a, b, x0, dt, dW) {
  const x = [x0]
  for (let n = 0; n < dW.length; n++) {
    const t = n * dt
    x.push(x[n] + a(x[n], t) * dt + b(x[n], t) * dW[n])
  }
  return x
}

// The Milstein method: Euler-Maruyama plus (1/2) b b' (dW^2 - dt), with
// db(x, t) the derivative of b in x.
export function milstein(a, b, db, x0, dt, dW) {
  const x = [x0]
  for (let n = 0; n < dW.length; n++) {
    const t = n * dt
    const bn = b(x[n], t)
    x.push(x[n] + a(x[n], t) * dt + bn * dW[n] + 0.5 * bn * db(x[n], t) * (dW[n] * dW[n] - dt))
  }
  return x
}

// ---------------------------------------------------------------------------
// Errors for geometric Brownian motion with x0 = 1
// ---------------------------------------------------------------------------

function quantile(sorted, q) {
  const pos = (sorted.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
}

// The RMS and the 10% and 90% quantiles (lo, hi) of a list of errors.
function errorSummary(n, errors) {
  const sorted = errors.slice().sort((a, b) => a - b)
  let sumSquares = 0
  for (const e of sorted) sumSquares += e * e
  return {n, error: Math.sqrt(sumSquares / sorted.length), lo: quantile(sorted, 0.1), hi: quantile(sorted, 0.9)}
}

// The strong error at time T of both steppers on dX = mu X dt + sigma X dW,
// X(0) = 1. `walks` are Brownian paths on [0, T] on one fine grid; for each N
// in `counts` (each dividing the fine grid's steps) every walk is coarsened to
// N steps, both steppers run on its increments, and |X_N - X(T)| is measured
// against the exact solution on the same walk. Returns, per method, one
// {n, error, lo, hi} for each N: the RMS error over the walks, and the 10% and
// 90% quantiles of |X_N - X(T)|.
export function gbmStrongErrors(walks, T, mu, sigma, counts) {
  const fine = walks[0].length - 1
  const em = [], mil = []
  for (const n of counts) {
    const every = fine / n
    const dt = T / n
    const emErrors = [], milErrors = []
    for (const walk of walks) {
      const exact = gbmValue(walk[fine], T, mu, sigma, 1)
      let x = 1, y = 1
      for (let k = 0; k < n; k++) {
        const dw = walk[(k + 1) * every] - walk[k * every]
        x += mu * x * dt + sigma * x * dw
        y += mu * y * dt + sigma * y * dw + 0.5 * sigma * sigma * y * (dw * dw - dt)
      }
      emErrors.push(Math.abs(x - exact))
      milErrors.push(Math.abs(y - exact))
    }
    em.push(errorSummary(n, emErrors))
    mil.push(errorSummary(n, milErrors))
  }
  return {em, milstein: mil}
}

// Euler-Maruyama on geometric Brownian motion multiplies X by the independent
// factors 1 + mu dt + sigma dW, so its moments are products. E[X_N] with
// X_0 = 1 and N steps on [0, T]: (1 + mu dt)^N.
export function emMean(mu, T, n) {
  return (1 + mu * T / n) ** n
}

// E[X_N^2] for Euler-Maruyama: ((1 + mu dt)^2 + sigma^2 dt)^N.
export function emSecondMoment(mu, sigma, T, n) {
  const dt = T / n
  return ((1 + mu * dt) ** 2 + sigma * sigma * dt) ** n
}

// The exact RMS strong error of Euler-Maruyama at time T,
// sqrt(E[(X_N - X(T))^2]) = sqrt(A^N - 2 B^N + C^N), with per-step factors
// A = E[F^2], B = E[F G], C = E[G^2] for the Euler-Maruyama factor
// F = 1 + mu dt + sigma dW and the exact factor
// G = exp((mu - sigma^2 / 2) dt + sigma dW).
export function emStrongRms(mu, sigma, T, n) {
  const dt = T / n
  const s2 = sigma * sigma
  const A = (1 + mu * dt) ** 2 + s2 * dt
  const B = Math.exp(mu * dt) * (1 + (mu + s2) * dt)
  const C = Math.exp((2 * mu + s2) * dt)
  return Math.sqrt(Math.max(0, A ** n - 2 * B ** n + C ** n))
}

// The same for the Milstein method, whose factor is
// F = 1 + mu dt + sigma dW + (sigma^2 / 2)(dW^2 - dt).
export function milsteinStrongRms(mu, sigma, T, n) {
  const dt = T / n
  const s2 = sigma * sigma
  const A = (1 + mu * dt) ** 2 + s2 * dt + 0.5 * s2 * s2 * dt * dt
  const B = Math.exp(mu * dt) * (1 + (mu + s2) * dt + 0.5 * s2 * s2 * dt * dt)
  const C = Math.exp((2 * mu + s2) * dt)
  return Math.sqrt(Math.max(0, A ** n - 2 * B ** n + C ** n))
}

// The weak error of Euler-Maruyama for the mean, |E[X_N] - E[X(T)]|, at each
// N in counts, as {n, error}.
export function emWeakErrors(mu, T, counts) {
  const points = []
  for (const n of counts) points.push({n, error: Math.abs(emMean(mu, T, n) - Math.exp(mu * T))})
  return points
}

// The closed-form strong errors of a stepper ("em" or "milstein") at each N.
export function strongRmsPoints(method, mu, sigma, T, counts) {
  const points = []
  for (const n of counts) {
    let error = emStrongRms(mu, sigma, T, n)
    if (method === "milstein") error = milsteinStrongRms(mu, sigma, T, n)
    points.push({n, error})
  }
  return points
}

// Estimating E[X(T)] by the average of M Euler-Maruyama paths of N steps, at a
// fixed budget of M N = `budget` normal draws: for each N in counts, the
// bias |E[X_N] - E[X(T)]|, the standard deviation sqrt(Var(X_N) / M) of the
// average, and the RMS error sqrt(bias^2 + sd^2). M = budget / N need not be
// an integer here.
export function budgetCurve(mu, sigma, T, budget, counts) {
  const points = []
  for (const n of counts) {
    const m = budget / n
    const mean = emMean(mu, T, n)
    const bias = Math.abs(mean - Math.exp(mu * T))
    const sd = Math.sqrt((emSecondMoment(mu, sigma, T, n) - mean * mean) / m)
    points.push({n, m, bias, sd, rmse: Math.sqrt(bias * bias + sd * sd)})
  }
  return points
}

// The least-squares line through (log10 n, log10 error) over n >= from,
// skipping errors at rounding level: error ≈ 10^intercept * n^(-order). null
// with fewer than two points. Uses VM.numerical.linearRegression.
export function convergenceFit(points, from = 16) {
  const logPoints = []
  for (const p of points) {
    if (p.n >= from && p.error > 1e-14) logPoints.push({x: Math.log10(p.n), y: Math.log10(p.error)})
  }
  const fit = globalThis.VM.numerical.linearRegression(logPoints)
  if (!fit) return null
  return {order: -fit.slope, intercept: fit.intercept}
}

// `count` values of W(T), each sqrt(T) times a standard normal: all a formula
// in W(T) alone needs.
export function brownianEndpoints(gaussian, T, count) {
  const ends = []
  for (let m = 0; m < count; m++) ends.push(Math.sqrt(T) * gaussian())
  return ends
}

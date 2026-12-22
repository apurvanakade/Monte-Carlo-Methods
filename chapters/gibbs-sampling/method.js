/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind the Gibbs sampling chapter: the Gibbs sampler for the
// joint exponential density on a box, for a finite table, for the bivariate
// normal (the chain itself comes from the library,
// VM.mcmc.gibbsBivariateNormal) and for the uniform distribution on two
// overlapping squares, with the exact quantities the page compares them to
// and the error studies behind its figures. Imported by the page's OJS cells
// and by method.test.js. Pure functions of numbers and a random source `rng`
// (a function returning uniforms on [0, 1), e.g. from
// VM.sampling.seededRandom); no DOM, no OJS. The library is read only as
// globalThis.VM.

// ---------------------------------------------------------------------------
// The joint exponential density c exp(-lambda x y) on [0, D1] x [0, D2]
// ---------------------------------------------------------------------------

// The density without its normalizing constant; zero outside the box.
export function jointExponentialDensity(x, y, lambda, D1, D2) {
  if (x < 0 || x > D1 || y < 0 || y > D2) return 0
  return Math.exp(-lambda * x * y)
}

// (1 - e^{-t}) / t, continued by its limit 1 at t = 0.
function oneMinusExpOver(t) {
  if (Math.abs(t) < 1e-8) return 1 - t / 2
  return -Math.expm1(-t) / t
}

// The exact normalizing constant and means of the joint exponential density.
// Integrating y out leaves the marginal
//   f_X(x) = c (1 - e^{-lambda D2 x}) / (lambda x),
// so 1 / c = (1 / lambda) Ein(lambda D1 D2), where
// Ein(z) = int_0^z (1 - e^{-t}) / t dt has a smooth integrand, done here by
// Simpson's rule, and
//   E[X] = (c / lambda) (D1 - (1 - e^{-lambda D1 D2}) / (lambda D2)).
// E[Y] is the same with D1 and D2 exchanged.
export function jointExponentialExact(lambda, D1, D2) {
  const z = lambda * D1 * D2
  const panels = 4000
  const h = z / panels
  let sum = oneMinusExpOver(0) + oneMinusExpOver(z)
  for (let i = 1; i < panels; i++) {
    let weight = 2
    if (i % 2 === 1) weight = 4
    sum += weight * oneMinusExpOver(i * h)
  }
  const ein = sum * h / 3
  const c = lambda / ein
  const tail = -Math.expm1(-z)
  return {
    c,
    meanX: (c / lambda) * (D1 - tail / (lambda * D2)),
    meanY: (c / lambda) * (D2 - tail / (lambda * D1))
  }
}

// One draw from Exp(rate) truncated to [0, D], by the inverse transform
// X = -log(1 - U (1 - e^{-rate D})) / rate. At rate 0 it is uniform.
export function truncatedExponential(rate, D, u) {
  if (rate === 0) return D * u
  return -Math.log(1 - u * (1 - Math.exp(-rate * D))) / rate
}

// A function of (x, y) on the grid [xLo, xHi] x [yLo, yHi] with `count`
// points per side, as the {x, y, z} Plotly's heatmap and contour traces take.
export function densityGrid(density, xLo, xHi, yLo, yHi, count) {
  const xs = [], ys = [], z = []
  for (let i = 0; i < count; i++) {
    xs.push(xLo + (xHi - xLo) * i / (count - 1))
    ys.push(yLo + (yHi - yLo) * i / (count - 1))
  }
  for (const y of ys) {
    const row = []
    for (const x of xs) row.push(density(x, y))
    z.push(row)
  }
  return {x: xs, y: ys, z}
}

// Gibbs sampler for the joint exponential from (x0, y0): n sweeps of
// X_i ~ Exp(lambda Y_{i-1}) on [0, D1], then Y_i ~ Exp(lambda X_i) on [0, D2].
// Returns the chain including the start, so x and y have length n + 1.
export function gibbsJointExponential(rng, n, lambda, D1, D2, x0, y0) {
  const x = [x0], y = [y0]
  for (let i = 0; i < n; i++) {
    const nextX = truncatedExponential(lambda * y[i], D1, rng())
    x.push(nextX)
    y.push(truncatedExponential(lambda * nextX, D2, rng()))
  }
  return {x, y}
}

// ---------------------------------------------------------------------------
// What the apps read off a chain {x, y} (index 0 is the start)
// ---------------------------------------------------------------------------

// The samples after sweeps 1..n of a chain (the start is not a sample), with
// their means and sample correlation (NaN if a coordinate is constant).
export function chainSummary(chain, n) {
  const xs = chain.x.slice(1, n + 1)
  const ys = chain.y.slice(1, n + 1)
  let mx = 0, my = 0
  for (let i = 0; i < n; i++) {
    mx += xs[i]
    my += ys[i]
  }
  mx /= n
  my /= n
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my)
    sxx += (xs[i] - mx) * (xs[i] - mx)
    syy += (ys[i] - my) * (ys[i] - my)
  }
  let corr = NaN
  if (sxx > 0 && syy > 0) corr = sxy / Math.sqrt(sxx * syy)
  return {n, xs, ys, mx, my, corr}
}

// The path of sweeps 1..n through a chain: the start, then for each sweep
// the corner (new X, old Y) between its two moves and the state after it.
export function staircasePath(chain, n) {
  const x = [chain.x[0]], y = [chain.y[0]]
  for (let t = 1; t <= n; t++) {
    x.push(chain.x[t], chain.x[t])
    y.push(chain.y[t - 1], chain.y[t])
  }
  return {x, y}
}

// ---------------------------------------------------------------------------
// The Gibbs sampler for a finite table
// ---------------------------------------------------------------------------

// The Gibbs sampler for a joint probability table p[x][y]. The states (x, y)
// are numbered x * columns + y. Returns the stationary vector pi and three
// transition matrices, each with entry [from][to]:
//   updateX  resample X from p(. | y), keeping y;
//   updateY  resample Y from p(. | x), keeping x;
//   sweep    updateX followed by updateY, the product updateX updateY.
export function tableGibbs(p) {
  const rows = p.length, columns = p[0].length
  const size = rows * columns
  const rowSum = [], columnSum = []
  for (let x = 0; x < rows; x++) {
    let total = 0
    for (let y = 0; y < columns; y++) total += p[x][y]
    rowSum.push(total)
  }
  for (let y = 0; y < columns; y++) {
    let total = 0
    for (let x = 0; x < rows; x++) total += p[x][y]
    columnSum.push(total)
  }
  const zeros = () => {
    const matrix = []
    for (let i = 0; i < size; i++) matrix.push(new Array(size).fill(0))
    return matrix
  }
  const pi = [], updateX = zeros(), updateY = zeros(), sweep = zeros()
  for (let x = 0; x < rows; x++) {
    for (let y = 0; y < columns; y++) {
      const from = x * columns + y
      pi.push(p[x][y])
      for (let x2 = 0; x2 < rows; x2++) updateX[from][x2 * columns + y] = p[x2][y] / columnSum[y]
      for (let y2 = 0; y2 < columns; y2++) updateY[from][x * columns + y2] = p[x][y2] / rowSum[x]
    }
  }
  for (let i = 0; i < size; i++) {
    for (let j = 0; j < size; j++) {
      for (let k = 0; k < size; k++) sweep[i][j] += updateX[i][k] * updateY[k][j]
    }
  }
  return {pi, updateX, updateY, sweep}
}

// ---------------------------------------------------------------------------
// The bivariate normal with correlation rho
// ---------------------------------------------------------------------------

// Contours of the standard bivariate normal at Mahalanobis radius 1, 2, 3: the
// image of a circle of that radius under the Cholesky factor of
// [[1, rho], [rho, 1]]. Each contour is closed and followed by a null gap.
export function normalContours(rho) {
  const x = [], y = []
  const s = Math.sqrt(1 - rho * rho)
  for (const r of [1, 2, 3]) {
    for (let k = 0; k <= 160; k++) {
      const a = 2 * Math.PI * k / 160
      x.push(r * Math.cos(a))
      y.push(r * (rho * Math.cos(a) + s * Math.sin(a)))
    }
    x.push(null)
    y.push(null)
  }
  return {x, y}
}

// The autocorrelation of each coordinate of the bivariate normal Gibbs chain
// at lags 0..maxLag. The X coordinates alone satisfy
// X_{t+1} = rho^2 X_t + sqrt(1 - rho^4) W_t, so the lag-k value is rho^(2k).
export function gibbsAcfTheory(rho, maxLag) {
  const out = []
  for (let k = 0; k <= maxLag; k++) out.push(Math.pow(rho * rho, k))
  return out
}

// The exact variance of the average of n consecutive values of a stationary
// sequence with variance 1 and lag-k autocorrelation r^k:
//   (1/n) (1 + r) / (1 - r)  -  2 r (1 - r^n) / (n^2 (1 - r)^2).
// The first term, tau / n with tau = (1 + r) / (1 - r), is its large-n form.
export function stationaryMeanVariance(r, n) {
  return (1 + r) / (1 - r) / n - 2 * r * (1 - Math.pow(r, n)) / (n * n * (1 - r) * (1 - r))
}

// Log-spaced sample sizes from 10 to max, perDecade of them per factor of ten,
// rounded to integers and with max itself last.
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

// Two estimators of E[X] = 0 from the bivariate normal Gibbs chain, over
// `runs` chains drawn one after another from rng, at each n in counts:
//   plain        the average of X_1, ..., X_n;
//   conditional  the average of the conditional means E[X_t | Y_{t-1}] =
//                rho Y_{t-1}, t = 1, ..., n.
// Each chain starts from a draw of the target itself, (X_0, Y_0) with
// Y_0 ~ N(0, 1), so the chain is stationary and the variance of `plain` is
// stationaryMeanVariance(rho^2, n) exactly. Each sweep draws X then Y, as
// VM.mcmc.gibbsBivariateNormal does. Returns the RMS error and the 10% and
// 90% quantiles of |estimate| (lo, hi) for each estimator.
export function gibbsNormalMeanErrors(rng, rho, counts, runs) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const sd = Math.sqrt(1 - rho * rho)
  const plain = [], conditional = []
  for (let k = 0; k < counts.length; k++) {
    plain.push([])
    conditional.push([])
  }
  const last = counts[counts.length - 1]
  for (let run = 0; run < runs; run++) {
    let y = gaussian()
    let sumX = 0, sumConditional = 0
    let next = 0
    for (let t = 1; t <= last; t++) {
      sumConditional += rho * y
      const x = rho * y + sd * gaussian()
      y = rho * x + sd * gaussian()
      sumX += x
      if (t === counts[next]) {
        plain[next].push(Math.abs(sumX / t))
        conditional[next].push(Math.abs(sumConditional / t))
        next++
      }
    }
  }
  return {plain: errorSummary(counts, plain), conditional: errorSummary(counts, conditional)}
}

// The least-squares line through the points (log10 n, log10 error) with
// n >= 100: its order (minus the slope) and intercept, or null with fewer
// than two usable points.
export function convergenceFit(points) {
  const logPoints = []
  for (const p of points) {
    if (p.n >= 100 && p.error > 1e-14) logPoints.push({x: Math.log10(p.n), y: Math.log10(p.error)})
  }
  const fit = globalThis.VM.numerical.linearRegression(logPoints)
  if (!fit) return null
  return {order: -fit.slope, intercept: fit.intercept}
}

// ---------------------------------------------------------------------------
// The uniform distribution on two overlapping squares
// ---------------------------------------------------------------------------

// The target is uniform on the union of [0, 1]^2 and [1 - delta, 2 - delta]^2,
// two unit squares that share the small square [1 - delta, 1]^2. Given the
// other coordinate v, a coordinate is uniform on [0, 1] when v < 1 - delta,
// on [1 - delta, 2 - delta] when v > 1, and on [0, 2 - delta] in between.
function twoSquaresDraw(v, delta, u) {
  let lo = 0, hi = 1
  if (v > 1) lo = 1 - delta
  if (v >= 1 - delta) hi = 2 - delta
  return lo + (hi - lo) * u
}

// Which square a coordinate value v lies in: -1 below the overlap
// (v < 1 - delta, the lower square only), +1 above it (v > 1, the upper
// square only), 0 in the overlap's strip.
export function twoSquaresSide(v, delta) {
  if (v > 1) return 1
  if (v < 1 - delta) return -1
  return 0
}

// Gibbs sampler for the two squares from (x0, y0): n sweeps of X given Y,
// then Y given X, one uniform each. Returns the chain including the start.
export function gibbsTwoSquares(rng, n, delta, x0, y0) {
  const x = [x0], y = [y0]
  for (let i = 0; i < n; i++) {
    const nextX = twoSquaresDraw(y[i], delta, rng())
    x.push(nextX)
    y.push(twoSquaresDraw(nextX, delta, rng()))
  }
  return {x, y}
}

// What the two-squares figure reads off sweeps 1..n of a chain: the mean of
// X, the side of each Y (twoSquaresSide), and how many times the chain
// crossed from one square's own part to the other's (a change of sign of
// the side, skipping the zeros in between).
export function twoSquaresSummary(chain, n, delta) {
  let sumX = 0
  const sides = []
  let crossings = 0
  let lastSide = twoSquaresSide(chain.y[0], delta)
  for (let t = 1; t <= n; t++) {
    sumX += chain.x[t]
    const side = twoSquaresSide(chain.y[t], delta)
    sides.push(side)
    if (side !== 0) {
      if (lastSide !== 0 && side !== lastSide) crossings++
      lastSide = side
    }
  }
  return {meanX: sumX / n, sides, crossings}
}

// The side of the coordinate being drawn depends on the other coordinate
// only through its side, so the sides (of Y_0, X_1, Y_1, X_2, ...) form a
// three-state Markov chain on (-1, 0, +1) with this transition matrix, one
// step per coordinate update.
export function twoSquaresSideMatrix(delta) {
  const a = (1 - delta) / (2 - delta)
  const b = delta / (2 - delta)
  return [
    [1 - delta, delta, 0],
    [a, b, a],
    [0, delta, 1 - delta]
  ]
}

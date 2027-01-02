/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/langevin-algorithm/index.qmd: paths of the
// Langevin equation dX = -(1/2) U'(X) dt + dW, its Euler-Maruyama
// discretization run as a Markov chain (the unadjusted Langevin algorithm),
// the Metropolis-adjusted Langevin algorithm (MALA) in one, two and d
// dimensions, and the tuning and dimension studies drawn in the page's
// figures. Imported by the page's OJS cells and by method.test.js.
// Functions of numbers and a random source `rng` (a function returning
// uniforms on [0, 1), e.g. from VM.sampling.seededRandom); the library is
// read as globalThis.VM; no DOM, no OJS.

// ---------------------------------------------------------------------------
// One-dimensional targets p(x) = exp(-U(x)) / C
// ---------------------------------------------------------------------------

// The integral of exp(-x^4 / 4) over the line is 2^(-1/2) Gamma(1/4), and
// the variance of that density is 2 Gamma(3/4) / Gamma(1/4).
const GAMMA_QUARTER = 3.625609908221908
const GAMMA_THREE_QUARTERS = 1.225416702465178

// The two targets of the page's one-dimensional figures, by key. Each: a
// label, the potential U, its derivative, the normalized density
// p = exp(-U) / C, and the variance of p.
export function lineTargets() {
  const quarticConstant = GAMMA_QUARTER / Math.SQRT2
  return new Map([
    ["normal", {
      label: "Normal, U = x²/2",
      potential: x => 0.5 * x * x,
      gradient: x => x,
      density: x => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI),
      variance: 1
    }],
    ["quartic", {
      label: "Light tails, U = x⁴/4",
      potential: x => 0.25 * x * x * x * x,
      gradient: x => x * x * x,
      density: x => Math.exp(-0.25 * x * x * x * x) / quarticConstant,
      variance: 2 * GAMMA_THREE_QUARTERS / GAMMA_QUARTER
    }]
  ])
}

// ---------------------------------------------------------------------------
// The Langevin equation
// ---------------------------------------------------------------------------

// `count` Euler-Maruyama paths of dX = -(1/2) U'(X) dt + dW on [0, T] from
// x0, with `steps` steps each; `gradient` is U'. Returns the times, the
// first `shown` paths in full, and for each step index in `marks` the values
// of all `count` paths at that step. Paths are drawn one after the other,
// one normal per step.
export function langevinPaths(gaussian, gradient, x0, T, steps, count, shown, marks) {
  const dt = T / steps
  const root = Math.sqrt(dt)
  const times = []
  for (let n = 0; n <= steps; n++) times.push(n * dt)
  const paths = []
  const snapshots = []
  for (let k = 0; k < marks.length; k++) snapshots.push([])
  for (let m = 0; m < count; m++) {
    let x = x0
    let path = null
    if (m < shown) path = [x]
    let next = 0
    for (let n = 1; n <= steps; n++) {
      x = x - 0.5 * gradient(x) * dt + root * gaussian()
      if (path !== null) path.push(x)
      while (next < marks.length && marks[next] === n) {
        snapshots[next].push(x)
        next++
      }
    }
    if (path !== null) paths.push(path)
  }
  return {times, paths, snapshots}
}

// The mean and the (population) variance of a list of numbers.
export function meanVariance(values) {
  let sum = 0
  for (const v of values) sum += v
  const mean = sum / values.length
  let sumSq = 0
  for (const v of values) sumSq += (v - mean) * (v - mean)
  return {mean, variance: sumSq / values.length}
}

// ---------------------------------------------------------------------------
// The unadjusted Langevin algorithm
// ---------------------------------------------------------------------------

// A chain is stopped once it is this far from the origin: it has left for
// good, and a few steps later its values would overflow.
export const ESCAPE_RADIUS = 1e6

// Up to n states of the unadjusted Langevin chain
//   x' = x - (h/2) U'(x) + sqrt(h) Z
// from x0, one normal per step. The chain stops early if |x| passes
// ESCAPE_RADIUS; `escapedAt` is the index of the first such state, or null.
export function unadjustedChain(target, h, n, x0, rng) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const root = Math.sqrt(h)
  const samples = [x0]
  let x = x0
  let escapedAt = null
  for (let t = 1; t < n; t++) {
    x = x - 0.5 * h * target.gradient(x) + root * gaussian()
    samples.push(x)
    if (Math.abs(x) > ESCAPE_RADIUS) {
      escapedAt = t
      break
    }
  }
  return {samples, escapedAt}
}

// The first min(n, chain length) states of an unadjusted chain with their
// mean, (population) variance and largest absolute value.
export function unadjustedView(chain, n) {
  const m = Math.min(n, chain.samples.length)
  const samples = chain.samples.slice(0, m)
  const stats = meanVariance(samples)
  let largest = 0
  for (const x of samples) largest = Math.max(largest, Math.abs(x))
  let escapedAt = null
  if (chain.escapedAt !== null && chain.escapedAt < m) escapedAt = chain.escapedAt
  return {n: m, samples, mean: stats.mean, variance: stats.variance, largest, escapedAt}
}

// The stationary variance of the unadjusted chain for the standard normal
// target, x' = (1 - h/2) x + sqrt(h) Z: the fixed point of
// v = (1 - h/2)^2 v + h, which is 1 / (1 - h/4) for 0 < h < 4.
export function unadjustedVariance(h) {
  return 1 / (1 - h / 4)
}

// For each step size in `steps`, `runs` unadjusted chains of n states on the
// standard normal target, each started from a draw of the chain's own
// stationary law N(0, 1 / (1 - h/4)), and the error of the average of x^2 as
// an estimate of E[X^2] = 1: its bias (exact), and its root mean squared
// error over the runs. One generator runs through the step sizes in order.
export function unadjustedErrors(rng, steps, n, runs) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const rows = []
  for (const h of steps) {
    const a = 1 - h / 2
    const root = Math.sqrt(h)
    const sd = Math.sqrt(unadjustedVariance(h))
    let sumSq = 0
    for (let r = 0; r < runs; r++) {
      let x = sd * gaussian()
      let total = 0
      for (let t = 0; t < n; t++) {
        total += x * x
        x = a * x + root * gaussian()
      }
      const error = total / n - 1
      sumSq += error * error
    }
    rows.push({h, bias: unadjustedVariance(h) - 1, rmse: Math.sqrt(sumSq / runs)})
  }
  return rows
}

// The same three errors from formulas, at `count` + 1 step sizes spaced
// evenly on a log scale from lo to hi: the bias v - 1 with v = 1/(1 - h/4),
// the standard deviation of the average of n squares, and the root mean
// squared error. The squares of the chain have variance 2 v^2 and
// autocorrelations rho^(2k) with rho = 1 - h/2, so for large n the average
// has variance 2 v^2 (1 + rho^2) / ((1 - rho^2) n).
export function unadjustedErrorCurve(n, lo, hi, count) {
  const rows = []
  for (let i = 0; i <= count; i++) {
    const h = lo * (hi / lo) ** (i / count)
    const v = unadjustedVariance(h)
    const rho2 = (1 - h / 2) * (1 - h / 2)
    const bias = v - 1
    const sd = Math.sqrt(2 * v * v * (1 + rho2) / ((1 - rho2) * n))
    rows.push({h, bias, sd, rmse: Math.sqrt(bias * bias + sd * sd)})
  }
  return rows
}

// ---------------------------------------------------------------------------
// The Metropolis-adjusted Langevin algorithm on the line
// ---------------------------------------------------------------------------

// The logarithm of the Metropolis-Hastings ratio
//   p(y) q(x | y) / (p(x) q(y | x))
// for the Langevin proposal q(. | x) = N(x - (h/2) U'(x), h).
export function lineLogRatio(target, h, x, y) {
  const forward = y - x + 0.5 * h * target.gradient(x)
  const backward = x - y + 0.5 * h * target.gradient(y)
  return target.potential(x) - target.potential(y) + (forward * forward - backward * backward) / (2 * h)
}

// n states of the Metropolis-adjusted Langevin chain on the line from x0.
// With `hastings` false the proposal is accepted with probability
// min(1, p(y)/p(x)), leaving the Hastings ratio out. Each step draws one
// normal for the proposal, then one uniform for the accept test. Returns the
// samples, the proposals (null at index 0), the accept flags and the
// acceptance rate.
export function lineChain(target, h, n, x0, rng, hastings = true) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const root = Math.sqrt(h)
  const samples = [x0], proposals = [null], accepted = [true]
  let x = x0
  let acceptedCount = 0
  for (let t = 1; t < n; t++) {
    const y = x - 0.5 * h * target.gradient(x) + root * gaussian()
    let logRatio = target.potential(x) - target.potential(y)
    if (hastings) logRatio = lineLogRatio(target, h, x, y)
    const accept = Math.log(rng()) < logRatio
    if (accept) {
      x = y
      acceptedCount++
    }
    samples.push(x)
    proposals.push(y)
    accepted.push(accept)
  }
  return {samples, proposals, accepted, acceptance: acceptedCount / (n - 1)}
}

// The stationary acceptance rate of MALA for the standard normal target on
// the line: the Metropolis-Hastings ratio is exp(-(h/8)(y^2 - x^2)), the
// rate is twice the probability that it exceeds 1, and that probability is
// an arcsine of the correlation of X - Y and X + Y.
export function normalAcceptance(h) {
  return (2 / Math.PI) * Math.atan(8 / (h * Math.sqrt(h)))
}

// The probability that a proposal from the point x is accepted, by the
// trapezoid rule over the normal Z that drives the proposal, on [-9, 9].
// `kind` is "langevin" (y = x - (h/2) U'(x) + sqrt(h) Z with the Hastings
// ratio) or "walk" (y = x + sqrt(h) Z). Returns the probability and its
// base-10 logarithm; the logarithm is computed from the largest term of the
// sum, so it stays finite when the probability itself underflows to 0.
export function acceptanceFrom(target, h, x, kind) {
  const cells = 3600
  const root = Math.sqrt(h)
  const dz = 18 / cells
  const exponents = []
  let largest = -Infinity
  for (let i = 0; i <= cells; i++) {
    const z = -9 + i * dz
    let logRatio
    if (kind === "langevin") {
      const y = x - 0.5 * h * target.gradient(x) + root * z
      logRatio = lineLogRatio(target, h, x, y)
    } else {
      logRatio = target.potential(x) - target.potential(x + root * z)
    }
    const exponent = -0.5 * z * z + Math.min(0, logRatio)
    exponents.push(exponent)
    largest = Math.max(largest, exponent)
  }
  let total = 0
  for (let i = 0; i <= cells; i++) {
    let weight = 1
    if (i === 0 || i === cells) weight = 0.5
    total += weight * Math.exp(exponents[i] - largest)
  }
  const log = largest + Math.log(total * dz / Math.sqrt(2 * Math.PI))
  return {probability: Math.exp(log), log10: log / Math.LN10}
}

// acceptanceFrom at `count` + 1 evenly spaced points of [lo, hi], for both
// kinds of proposal.
export function acceptanceCurve(target, h, lo, hi, count) {
  const rows = []
  for (let i = 0; i <= count; i++) {
    const x = lo + (hi - lo) * i / count
    rows.push({x, langevin: acceptanceFrom(target, h, x, "langevin").probability,
      walk: acceptanceFrom(target, h, x, "walk").probability})
  }
  return rows
}

// ---------------------------------------------------------------------------
// Two chains in the plane
// ---------------------------------------------------------------------------

// The points where the level set U = level of a planar target meets the rays
// from the origin of the coordinates (u, v), found by bisection along each
// ray; `toPoint` maps (u, v) to the plane. Every level set used on the page
// is star-shaped about the origin in its (u, v) coordinates.
function levelCurve(potential, toPoint, level) {
  const xs = [], ys = []
  for (let k = 0; k <= 180; k++) {
    const angle = 2 * Math.PI * k / 180
    const c = Math.cos(angle), s = Math.sin(angle)
    let lo = 0, hi = 50
    for (let i = 0; i < 50; i++) {
      const mid = 0.5 * (lo + hi)
      const p = toPoint(mid * c, mid * s)
      if (potential(p[0], p[1]) < level) lo = mid
      else hi = mid
    }
    const p = toPoint(lo * c, lo * s)
    xs.push(p[0])
    ys.push(p[1])
  }
  return {xs, ys}
}

// The level sets U = 1/2, 2 and 4.5 (for a standard normal: the circles of
// radius 1, 2 and 3) as one null-separated polyline.
function contours(potential, toPoint) {
  const xs = [], ys = []
  for (const level of [0.5, 2, 4.5]) {
    const curve = levelCurve(potential, toPoint, level)
    xs.push(...curve.xs, null)
    ys.push(...curve.ys, null)
  }
  return {xs, ys}
}

// The three planar targets of the page's app, p = exp(-U) / C, by key. Each:
// a label, the potential U(x, y) (up to a constant), its gradient, a starting point out
// in the tail, fixed axis ranges, the contours of U, and the variance of the
// x coordinate under p (its mean is 0).
//
// "standard": two independent standard normals.
// "correlated": a normal with unit variances and correlation 0.9.
// "banana": x ~ N(0, 4) and, given x, y ~ N(-(x^2 - 4)/4, 1).
// The starting points are at the lower right or the right, clear of the
// legend that floats over the chart's top-left corner.
export function planeTargets() {
  const rho = 0.9
  const normal = (x, y) => (x * x - 2 * rho * x * y + y * y) / (2 * (1 - rho * rho))
  const banana = (x, y) => {
    const r = y + 0.25 * (x * x - 4)
    return x * x / 8 + 0.5 * r * r
  }
  const round = (x, y) => 0.5 * (x * x + y * y)
  return new Map([
    ["standard", {
      label: "Standard normal",
      potential: round,
      gradient: (x, y) => [x, y],
      start: [2.5, -2.5],
      xRange: [-4, 4],
      yRange: [-4, 4],
      contour: contours(round, (u, v) => [u, v]),
      varianceX: 1
    }],
    ["correlated", {
      label: "Correlated normal",
      potential: normal,
      gradient: (x, y) => [(x - rho * y) / (1 - rho * rho), (y - rho * x) / (1 - rho * rho)],
      start: [2.5, -2.5],
      xRange: [-4, 4],
      yRange: [-4, 4],
      contour: contours(normal, (u, v) => [u, v]),
      varianceX: 1
    }],
    ["banana", {
      label: "Banana",
      potential: banana,
      gradient: (x, y) => {
        const r = y + 0.25 * (x * x - 4)
        return [x / 4 + 0.5 * x * r, r]
      },
      start: [4, 2.5],
      xRange: [-7, 7],
      yRange: [-10, 4],
      // In the coordinates (u, v) = (x / 2, y + (x^2 - 4)/4) the potential is
      // (u^2 + v^2) / 2.
      contour: contours(banana, (u, v) => [2 * u, v - u * u + 1]),
      varianceX: 4
    }]
  ])
}

// n states of a Metropolis-Hastings chain in the plane from the target's
// starting point. With `drift` true the proposal is the Langevin one,
//   y = x - (h/2) grad U(x) + sqrt(h) Z,
// accepted with the Hastings ratio (MALA); with `drift` false it is the
// random walk y = x + sqrt(h) Z. Each step draws two normals, then one
// uniform for the accept test, so the two kinds of chain use the same random
// numbers. centers[t] is the mean of the proposal made at step t (null at
// t = 0), and `next` the mean of the proposal the last state would make.
export function planeChain(target, h, n, drift, rng) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const root = Math.sqrt(h)
  const center = p => {
    if (!drift) return [p[0], p[1]]
    const g = target.gradient(p[0], p[1])
    return [p[0] - 0.5 * h * g[0], p[1] - 0.5 * h * g[1]]
  }
  const samples = [[target.start[0], target.start[1]]], proposals = [null], centers = [null], accepted = [true]
  let x = samples[0]
  let fromX = center(x)
  let acceptedCount = 0
  for (let t = 1; t < n; t++) {
    const y = [fromX[0] + root * gaussian(), fromX[1] + root * gaussian()]
    const fromY = center(y)
    // log of p(y) q(x | y) / (p(x) q(y | x)); the q's cancel for the walk.
    let logRatio = target.potential(x[0], x[1]) - target.potential(y[0], y[1])
    if (drift) {
      const forward = (y[0] - fromX[0]) ** 2 + (y[1] - fromX[1]) ** 2
      const backward = (x[0] - fromY[0]) ** 2 + (x[1] - fromY[1]) ** 2
      logRatio += (forward - backward) / (2 * h)
    }
    const accept = Math.log(rng()) < logRatio
    proposals.push(y)
    centers.push(fromX)
    accepted.push(accept)
    if (accept) {
      x = y
      fromX = fromY
      acceptedCount++
    }
    samples.push(x)
  }
  return {samples, proposals, centers, accepted, acceptedCount, next: fromX}
}

// The first n states of a planar chain as coordinate arrays, with the number
// of accepted proposals among steps 1..n-1, the mean and the (population)
// variance of x, and the rejected proposals among those steps.
export function planeView(chain, n) {
  const xs = [], ys = [], rejectedX = [], rejectedY = []
  let acceptedSteps = 0
  for (let t = 0; t < n; t++) {
    xs.push(chain.samples[t][0])
    ys.push(chain.samples[t][1])
    if (t > 0) {
      if (chain.accepted[t]) {
        acceptedSteps++
      } else {
        rejectedX.push(chain.proposals[t][0])
        rejectedY.push(chain.proposals[t][1])
      }
    }
  }
  const stats = meanVariance(xs)
  return {n, xs, ys, acceptedSteps, meanX: stats.mean, varianceX: stats.variance, rejectedX, rejectedY}
}

// ---------------------------------------------------------------------------
// The normal target in d dimensions: tuning and scaling
// ---------------------------------------------------------------------------

// n states of a Metropolis-Hastings chain for the N(0, I_d) target, started
// from a draw of the target (so the chain is stationary from the first
// state). `kind` is "langevin" (the proposal y = (1 - h/2) x + sqrt(h) Z,
// with the Hastings ratio) or "walk" (y = x + sqrt(h) Z). Returns the first
// coordinate of every state, the acceptance rate, and the mean squared jump
// of a coordinate per step, averaged over the d coordinates (a rejected
// step jumps 0). The jump is averaged before the accept test is drawn: each
// step adds its acceptance probability min(1, r) times |y - x|^2, which has
// the same mean as the jump actually made and less noise. Each step draws d
// normals, then one uniform.
//
// For the Langevin proposal the Metropolis-Hastings ratio of this target is
// exp(-(h/8)(|y|^2 - |x|^2)); for the walk it is exp(-(|y|^2 - |x|^2)/2).
export function normalChain(kind, d, n, h, rng) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const root = Math.sqrt(h)
  let shrink = 1, power = 0.5
  if (kind === "langevin") {
    shrink = 1 - h / 2
    power = h / 8
  }
  const x = [], y = new Array(d).fill(0)
  let normX = 0
  for (let k = 0; k < d; k++) {
    x.push(gaussian())
    normX += x[k] * x[k]
  }
  const xs = [x[0]]
  let accepted = 0
  let jump2 = 0
  for (let t = 1; t < n; t++) {
    let normY = 0, dist2 = 0
    for (let k = 0; k < d; k++) {
      y[k] = shrink * x[k] + root * gaussian()
      normY += y[k] * y[k]
      dist2 += (y[k] - x[k]) * (y[k] - x[k])
    }
    const logRatio = -power * (normY - normX)
    jump2 += Math.exp(Math.min(0, logRatio)) * dist2
    if (Math.log(rng()) < logRatio) {
      for (let k = 0; k < d; k++) x[k] = y[k]
      normX = normY
      accepted++
    }
    xs.push(x[0])
  }
  return {xs, acceptance: accepted / (n - 1), jump: jump2 / (d * (n - 1))}
}

// The acceptance rate of MALA for the N(0, I_d) target with step
// h = l^2 d^(-1/3), in the limit of large d: 2 Phi(-l^3 / 8).
export function limitAcceptance(l) {
  return 2 * globalThis.VM.distributions.normalCdf(-l * l * l / 8)
}

// The scaled step sizes l the tuning figure sweeps; MALA's step is
// h = l^2 d^(-1/3).
export const tuningScales = [0.5, 0.8, 1.1, 1.3, 1.5, 1.65, 1.8, 2, 2.2, 2.5, 2.9, 3.4]

// For each scaled step l in `scales`: a MALA chain of n states on N(0, I_d)
// with h = l^2 d^(-1/3), its acceptance rate, and d^(1/3) times its mean
// squared jump per coordinate (the factor keeps the curves of different
// dimensions on one scale). One generator runs through the scales in order.
export function tuningCurve(rng, d, scales, n) {
  const rows = []
  for (const l of scales) {
    const h = l * l / Math.cbrt(d)
    const chain = normalChain("langevin", d, n, h, rng)
    rows.push({l, h, acceptance: chain.acceptance, jump: Math.cbrt(d) * chain.jump})
  }
  return rows
}

// The row of a tuning curve with the largest mean squared jump.
export function bestTuning(rows) {
  let best = rows[0]
  for (const row of rows) {
    if (row.jump > best.jump) best = row
  }
  return best
}

// The large-d limit of the tuning curve, as points (acceptance, d^(1/3)
// times mean squared jump) = (2 Phi(-l^3/8), l^2 * 2 Phi(-l^3/8)) for l
// from lo to hi.
export function limitCurve(lo, hi, count) {
  const rows = []
  for (let i = 0; i <= count; i++) {
    const l = lo + (hi - lo) * i / count
    const acceptance = limitAcceptance(l)
    rows.push({l, acceptance, jump: l * l * acceptance})
  }
  return rows
}

// The scaled steps at which the two limiting speeds are largest: the walk's
// l^2 * 2 Phi(-l/2) at l = 2.38 (step sigma = l / sqrt(d)), and MALA's
// l^2 * 2 Phi(-l^3/8) at l = 1.65 (step h = l^2 d^(-1/3)).
export const WALK_SCALE = 2.38
export const LANGEVIN_SCALE = 1.65

// For each dimension in `dims`: a random walk and a MALA chain on N(0, I_d),
// each at its best scaled step, run for about `budget` normal draws (at
// least `minStates` states), with its acceptance rate and mean squared jump per
// coordinate. One generator runs through the dimensions in order, the walk
// before MALA.
export function dimensionStudy(rng, dims, budget, minStates = 2000) {
  const rows = []
  for (const d of dims) {
    const n = Math.max(minStates, Math.round(budget / d))
    const sigma = WALK_SCALE / Math.sqrt(d)
    const walk = normalChain("walk", d, n, sigma * sigma, rng)
    const h = LANGEVIN_SCALE * LANGEVIN_SCALE / Math.cbrt(d)
    const langevin = normalChain("langevin", d, n, h, rng)
    rows.push({d, walkJump: walk.jump, walkAcceptance: walk.acceptance,
      langevinJump: langevin.jump, langevinAcceptance: langevin.acceptance})
  }
  return rows
}

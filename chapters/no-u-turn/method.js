/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/no-u-turn/index.qmd: leapfrog trajectories and
// the U-turn test, the naive sampler that stops at the first U-turn (which
// is wrong), the fixed-window sampler, the No-U-Turn Sampler itself, fixed-L
// Hamiltonian Monte Carlo to compare it with, step-size adaptation by dual
// averaging, and the studies drawn in the page's figures.
//
// The No-U-Turn Sampler here is the multinomial variant: the trajectory is
// built by the doubling procedure of Hoffman & Gelman (2014), and the next
// state is chosen with the weights exp(-H) (Betancourt 2017), instead of
// uniformly from the states under a slice variable as in the original paper.
// The choice is made while the tree is built: by an exact draw inside each
// new half, and by default by a Metropolis step between the trajectory so far
// and the new half, which favors the new half. With options.select = "exact"
// that step too is an exact draw, so the next state is a draw from the whole
// trajectory with probabilities proportional to exp(-H).
//
// Imported by the page's OJS cells and by method.test.js. Functions of
// numbers and a random source `rng` (a function returning uniforms on
// [0, 1), e.g. from VM.sampling.seededRandom); the library is read as
// globalThis.VM; no DOM, no OJS.

// ---------------------------------------------------------------------------
// Targets: p(x) proportional to exp(-U(x)) on R^d
// ---------------------------------------------------------------------------

// Each target has its dimension d, the potential U, its gradient (a new
// array), and the exact mean and variance of every coordinate, which the
// tests and the page's readouts compare the samples with.

// Independent normals with standard deviations sds: U = sum x_i^2 / (2 s_i^2).
export function normalTarget(sds) {
  const d = sds.length
  const variance = []
  for (let i = 0; i < d; i++) variance.push(sds[i] * sds[i])
  return {
    d,
    potential: x => {
      let u = 0
      for (let i = 0; i < d; i++) u += x[i] * x[i] / (2 * variance[i])
      return u
    },
    gradient: x => {
      const g = new Array(d)
      for (let i = 0; i < d; i++) g[i] = x[i] / variance[i]
      return g
    },
    mean: new Array(d).fill(0),
    variance
  }
}

// The bivariate normal with unit variances and correlation rho:
// U = (x^2 - 2 rho x y + y^2) / (2 (1 - rho^2)).
export function correlatedTarget(rho) {
  const c = 1 / (1 - rho * rho)
  return {
    d: 2,
    potential: x => c * (x[0] * x[0] - 2 * rho * x[0] * x[1] + x[1] * x[1]) / 2,
    gradient: x => [c * (x[0] - rho * x[1]), c * (x[1] - rho * x[0])],
    mean: [0, 0],
    variance: [1, 1]
  }
}

// A curved ("banana") density: X ~ N(0, a^2) and, given X = x,
// Y ~ N(b (x^2 - a^2), 1). So U = x^2 / (2 a^2) + (y - b (x^2 - a^2))^2 / 2,
// E[Y] = 0 and Var(Y) = 1 + b^2 Var(X^2) = 1 + 2 b^2 a^4.
export function bananaTarget(a, b) {
  return {
    d: 2,
    potential: x => {
      const r = x[1] - b * (x[0] * x[0] - a * a)
      return x[0] * x[0] / (2 * a * a) + r * r / 2
    },
    gradient: x => {
      const r = x[1] - b * (x[0] * x[0] - a * a)
      return [x[0] / (a * a) - 2 * b * x[0] * r, r]
    },
    mean: [0, 0],
    variance: [a * a, 1 + 2 * b * b * a * a * a * a]
  }
}

// ---------------------------------------------------------------------------
// Leapfrog and the U-turn test
// ---------------------------------------------------------------------------

function kinetic(v) {
  let k = 0
  for (let i = 0; i < v.length; i++) k += v[i] * v[i]
  return k / 2
}

// A state of the trajectory: position x, momentum v, the gradient g of U at
// x (kept so that a leapfrog step costs one gradient), the energy
// H = U(x) + |v|^2 / 2, and its index k along the trajectory (0 at the start,
// negative backward in time).
export function makeState(target, x, v, k = 0) {
  return {x, v, g: target.gradient(x), H: target.potential(x) + kinetic(v), k}
}

// One leapfrog step of size eps from a state; a negative eps steps backward
// in time. Half a step in v, a full step in x, half a step in v.
export function leapfrog(target, state, eps) {
  const d = state.x.length
  const x = new Array(d), v = new Array(d)
  for (let i = 0; i < d; i++) {
    v[i] = state.v[i] - (eps / 2) * state.g[i]
    x[i] = state.x[i] + eps * v[i]
  }
  const g = target.gradient(x)
  for (let i = 0; i < d; i++) v[i] -= (eps / 2) * g[i]
  let k = state.k + 1
  if (eps < 0) k = state.k - 1
  return {x, v, g, H: target.potential(x) + kinetic(v), k}
}

// The two dot products (x+ - x-) . v- and (x+ - x-) . v+ for a stretch of
// trajectory from the state `minus` (earliest in time) to the state `plus`
// (latest). Half the rate of change of |x+ - x-|^2 when the stretch is
// extended backward and forward.
export function turnProducts(minus, plus) {
  let back = 0, forward = 0
  for (let i = 0; i < minus.x.length; i++) {
    const dx = plus.x[i] - minus.x[i]
    back += dx * minus.v[i]
    forward += dx * plus.v[i]
  }
  return {back, forward}
}

// The U-turn test: true when extending the stretch at either end would bring
// its two ends closer together.
export function isUTurn(minus, plus) {
  const p = turnProducts(minus, plus)
  return p.back < 0 || p.forward < 0
}

// The leapfrog trajectory from (x, v): `steps` states after the start, each
// with its squared distance from the start and the product (x_k - x_0) . v_k.
export function trajectory(target, x, v, eps, steps) {
  let state = makeState(target, x, v)
  const start = state
  const rows = [{k: 0, x: state.x, dist2: 0, product: 0, H: state.H}]
  for (let k = 1; k <= steps; k++) {
    state = leapfrog(target, state, eps)
    let dist2 = 0
    for (let i = 0; i < x.length; i++) dist2 += (state.x[i] - x[i]) * (state.x[i] - x[i])
    rows.push({k, x: state.x, dist2, product: turnProducts(start, state).forward, H: state.H})
  }
  return rows
}

function drawMomentum(d, gaussian) {
  const v = new Array(d)
  for (let i = 0; i < d; i++) v[i] = gaussian()
  return v
}

// ---------------------------------------------------------------------------
// The naive sampler: run forward until the U-turn, and take the last point
// ---------------------------------------------------------------------------

// One transition of the naive sampler from x: draw a momentum, take leapfrog
// steps while the distance from the start keeps growing, and move to the
// last state before it shrinks. Not a valid sampler: the page's figure shows
// what it does to the target. Returns the new point and the steps taken.
export function naiveTransition(target, x, eps, gaussian, maxSteps = 100000) {
  const start = makeState(target, x, drawMomentum(x.length, gaussian))
  let state = start
  let steps = 0
  while (steps < maxSteps) {
    const next = leapfrog(target, state, eps)
    steps++
    if (turnProducts(start, next).forward < 0) break
    state = next
  }
  return {x: state.x, steps}
}

// ---------------------------------------------------------------------------
// The window sampler: a trajectory of fixed length around the start
// ---------------------------------------------------------------------------

// One transition from x: draw a momentum and a number K uniform on
// {0, ..., L}, take K leapfrog steps backward in time and L - K forward, and
// choose one of the L + 1 states with probability proportional to exp(-H).
export function windowTransition(target, x, eps, L, gaussian, rng) {
  const start = makeState(target, x, drawMomentum(x.length, gaussian))
  const back = Math.floor(rng() * (L + 1))
  const states = [start]
  let state = start
  for (let k = 0; k < back; k++) {
    state = leapfrog(target, state, -eps)
    states.push(state)
  }
  state = start
  for (let k = 0; k < L - back; k++) {
    state = leapfrog(target, state, eps)
    states.push(state)
  }
  // Weights relative to the start, so that they neither overflow nor all
  // underflow; a state that ran off to infinity gets weight 0.
  const weights = []
  let total = 0
  for (const s of states) {
    let w = Math.exp(start.H - s.H)
    if (!Number.isFinite(w)) w = 0
    weights.push(w)
    total += w
  }
  let u = rng() * total
  let chosen = states[0]
  for (let i = 0; i < states.length; i++) {
    chosen = states[i]
    u -= weights[i]
    if (u < 0) break
  }
  return {x: chosen.x, k: chosen.k}
}

// ---------------------------------------------------------------------------
// The No-U-Turn Sampler
// ---------------------------------------------------------------------------

// log(e^a + e^b) without overflow.
function logAddExp(a, b) {
  const m = Math.max(a, b)
  if (m === -Infinity) return -Infinity
  return m + Math.log(Math.exp(a - m) + Math.exp(b - m))
}

// Builds 2^depth new states from the state `edge`, forward in time (dir = 1)
// or backward (dir = -1), as a balanced binary tree: two trees of half the
// size, the second grown from the outer end of the first. Returns the tree's
// two ends in time order (`minus`, `plus`), the log of its total weight
// (weights are exp(H0 - H)), one of its states drawn with probability
// proportional to the weights (`draw`), and `ok`: false when the tree, or a
// tree inside it, makes a U-turn or holds a state with a non-finite energy.
// A tree that is not ok is abandoned at once, since none of it will be used.
function buildTree(ctx, edge, dir, depth) {
  if (depth === 0) {
    const s = leapfrog(ctx.target, edge, dir * ctx.eps)
    ctx.gradients++
    const finite = Number.isFinite(s.H)
    let logWeight = -Infinity
    if (finite) logWeight = ctx.H0 - s.H
    // The acceptance statistic that the step-size adaptation averages: the
    // Metropolis probability of moving from the start to this state.
    ctx.alphaCount++
    if (finite) ctx.alphaSum += Math.min(1, Math.exp(ctx.H0 - s.H))
    if (ctx.leaves) ctx.leaves.push({k: s.k, x: s.x, v: s.v, H: s.H, stage: ctx.stage})
    return {minus: s, plus: s, logWeight, draw: s, ok: finite}
  }
  const first = buildTree(ctx, edge, dir, depth - 1)
  if (!first.ok) return first
  let outer = first.minus
  if (dir > 0) outer = first.plus
  const second = buildTree(ctx, outer, dir, depth - 1)
  if (!second.ok) return second
  let minus = second.minus, plus = first.plus
  if (dir > 0) {
    minus = first.minus
    plus = second.plus
  }
  const logWeight = logAddExp(first.logWeight, second.logWeight)
  let draw = first.draw
  if (Math.log(ctx.rng()) < second.logWeight - logWeight) draw = second.draw
  return {minus, plus, logWeight, draw, ok: !isUTurn(minus, plus)}
}

// One transition of the No-U-Turn Sampler from the position x with step
// size eps. Draw a momentum; then double the trajectory, forward or backward
// in time by a fair coin, until it makes a U-turn (stop = "uturn"), or the
// new half fails inside and is thrown away (stop = "inside"), or it has
// doubled maxDepth times (stop = "depth"). The next position is chosen among
// the states kept, with weights exp(-H): inside each new half by an exact
// draw proportional to the weights, and between the trajectory so far and a
// new half by a Metropolis step that moves into the new half with
// probability min(1, its weight / the old weight) (options.select =
// "biased", the default, as in Hoffman & Gelman's Algorithm 3 and in Stan),
// or with probability its weight / the total weight (options.select =
// "exact", which makes the choice an exact draw from the whole trajectory).
//
// Returns the new position x; depth, the number of doublings kept (the
// trajectory kept has 2^depth states); gradients, the leapfrog steps taken,
// including those thrown away; alpha, the average over the last doubling's
// states of min(1, exp(H0 - H)); stop; and the index k of the chosen state.
// With options.record the result also holds `leaves`, every state built
// ({k, x, v, H, stage}, stage 0 for the start and j for the j-th doubling),
// `stages`, one entry per doubling ({dir, kept, minus, plus}), and the
// momentum drawn. options.momentum and options.directions (an array of 1 and
// -1, one per doubling) replace the random momentum and coin flips; the
// tests use them to rebuild a trajectory from each of its states.
export function nutsTransition(target, x, eps, gaussian, rng, options = {}) {
  const maxDepth = options.maxDepth ?? 10
  const exact = options.select === "exact"
  let momentum = options.momentum
  if (!momentum) momentum = drawMomentum(x.length, gaussian)
  const start = makeState(target, x, momentum)
  const ctx = {target, eps, rng, H0: start.H, gradients: 0, alphaSum: 0, alphaCount: 0, leaves: null, stage: 0}
  if (options.record) ctx.leaves = [{k: 0, x: start.x, v: start.v, H: start.H, stage: 0}]
  const stages = []

  let minus = start, plus = start
  let logWeight = 0
  let draw = start
  let depth = 0
  let stop = "depth"
  while (depth < maxDepth) {
    let dir = 1
    if (options.directions) dir = options.directions[depth]
    else if (rng() < 0.5) dir = -1
    let edge = minus
    if (dir > 0) edge = plus
    ctx.stage = depth + 1
    ctx.alphaSum = 0
    ctx.alphaCount = 0
    const tree = buildTree(ctx, edge, dir, depth)
    if (!tree.ok) {
      stop = "inside"
      stages.push({dir, kept: false, minus: minus.k, plus: plus.k})
      break
    }
    // Move the draw into the new half: with probability
    // min(1, new weight / old weight), a Metropolis step between the two
    // halves that favors the new one, or with probability
    // new weight / total weight, an exact draw from the whole trajectory.
    let threshold = tree.logWeight - logWeight
    if (exact) threshold = tree.logWeight - logAddExp(logWeight, tree.logWeight)
    if (Math.log(rng()) < threshold) draw = tree.draw
    logWeight = logAddExp(logWeight, tree.logWeight)
    if (dir > 0) plus = tree.plus
    else minus = tree.minus
    depth++
    stages.push({dir, kept: true, minus: minus.k, plus: plus.k})
    if (isUTurn(minus, plus)) {
      stop = "uturn"
      break
    }
  }
  let alpha = 1
  if (ctx.alphaCount > 0) alpha = ctx.alphaSum / ctx.alphaCount
  const result = {x: draw.x, k: draw.k, depth, gradients: ctx.gradients, alpha, stop}
  if (options.record) {
    result.leaves = ctx.leaves
    result.stages = stages
    result.momentum = start.v
  }
  return result
}

// n transitions of the No-U-Turn Sampler from x0. samples[t] is the position
// after transition t + 1 (the start is not a sample); depths[t] and
// gradients[t] are that transition's tree depth and leapfrog steps.
export function nutsChain(target, x0, eps, n, rng, options = {}) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const samples = [], depths = [], gradients = []
  let x = x0
  let totalGradients = 0, alphaSum = 0
  for (let t = 0; t < n; t++) {
    const step = nutsTransition(target, x, eps, gaussian, rng, options)
    x = step.x
    samples.push(x)
    depths.push(step.depth)
    gradients.push(step.gradients)
    totalGradients += step.gradients
    alphaSum += step.alpha
  }
  return {samples, depths, gradients, totalGradients, meanAlpha: alphaSum / n}
}

// ---------------------------------------------------------------------------
// Hamiltonian Monte Carlo with a fixed number of leapfrog steps
// ---------------------------------------------------------------------------

// n transitions from x0: draw a momentum, take L leapfrog steps of size eps,
// and accept the end point with probability min(1, exp(H0 - H)).
export function hmcChain(target, x0, eps, L, n, rng) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const samples = []
  let x = x0
  let accepted = 0
  for (let t = 0; t < n; t++) {
    const start = makeState(target, x, drawMomentum(x.length, gaussian))
    let state = start
    for (let k = 0; k < L; k++) state = leapfrog(target, state, eps)
    if (rng() < Math.exp(start.H - state.H)) {
      x = state.x
      accepted++
    }
    samples.push(x)
  }
  return {samples, acceptance: accepted / n, totalGradients: n * L}
}

// ---------------------------------------------------------------------------
// Summaries of a chain
// ---------------------------------------------------------------------------

// Coordinate i of every sample.
export function coordinate(samples, i) {
  const values = new Array(samples.length)
  for (let t = 0; t < samples.length; t++) values[t] = samples[t][i]
  return values
}

// The mean and variance of coordinate i of the samples.
export function moments(samples, i) {
  let sum = 0, sumSq = 0
  for (const s of samples) {
    sum += s[i]
    sumSq += s[i] * s[i]
  }
  const mean = sum / samples.length
  return {mean, variance: sumSq / samples.length - mean * mean}
}

// The effective sample size of coordinate i, and of its square: the smaller
// of the two. A chain that flips x to -x at every step has a perfect
// estimate of the mean and a useless one of the variance, and the square
// catches that.
export function essBoth(samples, i) {
  const values = coordinate(samples, i)
  const squares = new Array(values.length)
  for (let t = 0; t < values.length; t++) squares[t] = values[t] * values[t]
  const ess = globalThis.VM.mcmc.effectiveSampleSize(values)
  const essSq = globalThis.VM.mcmc.effectiveSampleSize(squares)
  return {ess, essSq, min: Math.min(ess, essSq)}
}

// counts[j] = the number of transitions whose tree had depth j.
export function depthCounts(depths, maxDepth) {
  const counts = new Array(maxDepth + 1).fill(0)
  for (const j of depths) counts[j]++
  return counts
}

// ---------------------------------------------------------------------------
// Studies drawn in the page's figures
// ---------------------------------------------------------------------------

// The naive sampler against the No-U-Turn Sampler on the standard normal in
// d dimensions: `chains` chains of each, started from draws of the target,
// and the average of x_1^2 over the chains after each transition. The target
// value is 1 at every step.
export function secondMomentStudy(rng, d, eps, steps, chains) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const sds = new Array(d).fill(1)
  const target = normalTarget(sds)
  const naive = new Array(steps + 1).fill(0)
  const nuts = new Array(steps + 1).fill(0)
  for (let c = 0; c < chains; c++) {
    const x0 = drawMomentum(d, gaussian)
    let a = x0, b = x0
    naive[0] += a[0] * a[0]
    nuts[0] += b[0] * b[0]
    for (let t = 1; t <= steps; t++) {
      a = naiveTransition(target, a, eps, gaussian).x
      b = nutsTransition(target, b, eps, gaussian, rng).x
      naive[t] += a[0] * a[0]
      nuts[t] += b[0] * b[0]
    }
  }
  const rows = []
  for (let t = 0; t <= steps; t++) rows.push({t, naive: naive[t] / chains, nuts: nuts[t] / chains})
  return rows
}

// Effective samples per gradient of fixed-L Hamiltonian Monte Carlo, for
// each L in `lengths`, and of the No-U-Turn Sampler, on one target with the
// same step size and n transitions each. The effective sample size is the
// smaller of those of coordinate i and of its square.
export function efficiencyStudy(rng, target, i, eps, lengths, n) {
  const x0 = new Array(target.d).fill(0)
  const hmc = []
  for (const L of lengths) {
    const chain = hmcChain(target, x0, eps, L, n, rng)
    const ess = essBoth(chain.samples, i)
    hmc.push({L, ess: ess.min, acceptance: chain.acceptance, perGradient: ess.min / chain.totalGradients})
  }
  const chain = nutsChain(target, x0, eps, n, rng)
  const ess = essBoth(chain.samples, i)
  let best = hmc[0]
  for (const row of hmc) {
    if (row.perGradient > best.perGradient) best = row
  }
  return {
    hmc,
    best,
    nuts: {
      ess: ess.min,
      essX: ess.ess,
      essSq: ess.essSq,
      meanGradients: chain.totalGradients / n,
      perGradient: ess.min / chain.totalGradients,
      depths: depthCounts(chain.depths, 10)
    }
  }
}

// ---------------------------------------------------------------------------
// Choosing the step size
// ---------------------------------------------------------------------------

// A first guess at the step size (Hoffman & Gelman 2014, Algorithm 4): from
// eps = 1, double or halve eps until the Metropolis probability of a single
// leapfrog step crosses 1/2.
export function initialStepSize(target, x, gaussian) {
  const start = makeState(target, x, drawMomentum(x.length, gaussian))
  let eps = 1
  const logRatio = e => {
    const s = leapfrog(target, start, e)
    if (!Number.isFinite(s.H)) return -Infinity
    return start.H - s.H
  }
  let direction = -1
  if (logRatio(eps) > Math.log(0.5)) direction = 1
  for (let i = 0; i < 100; i++) {
    const above = logRatio(eps) > Math.log(0.5)
    if ((direction === 1) !== above) break
    eps *= 2 ** direction
  }
  return eps
}

// Dual averaging (Nesterov 2009, as used by Hoffman & Gelman 2014). State of
// the recursion that moves log eps so that the average of the acceptance
// statistics alpha_1, alpha_2, ... approaches delta:
//   hBar_m        = (1 - 1/(m + t0)) hBar_{m-1} + (delta - alpha_m) / (m + t0)
//   log eps_m     = mu - (sqrt(m) / gamma) hBar_m
//   log epsBar_m  = m^(-kappa) log eps_m + (1 - m^(-kappa)) log epsBar_{m-1}
// with mu = log(10 eps_0). eps_m is the step size to use next; epsBar_m is
// the averaged step size to keep when the adaptation ends.
export function dualAveraging(eps0, delta, options = {}) {
  const gamma = options.gamma ?? 0.05
  const t0 = options.t0 ?? 10
  const kappa = options.kappa ?? 0.75
  const mu = Math.log(10 * eps0)
  let m = 0, hBar = 0, logEpsBar = 0
  return {
    update(alpha) {
      m++
      hBar = (1 - 1 / (m + t0)) * hBar + (delta - alpha) / (m + t0)
      const logEps = mu - (Math.sqrt(m) / gamma) * hBar
      const weight = m ** -kappa
      logEpsBar = weight * logEps + (1 - weight) * logEpsBar
      return {eps: Math.exp(logEps), epsBar: Math.exp(logEpsBar), hBar}
    }
  }
}

// `warmup` transitions of the No-U-Turn Sampler from x0 whose step size is
// adapted by dual averaging toward the acceptance statistic delta, starting
// from the step size eps0. Returns, for each transition, the step size it
// used, its acceptance statistic and the averaged step size after it; the
// final averaged step size; and the last position.
export function adaptStepSize(target, x0, eps0, delta, warmup, rng, options = {}) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const averaging = dualAveraging(eps0, delta, options)
  const rows = []
  let x = x0
  let eps = eps0
  let epsBar = eps0
  for (let m = 1; m <= warmup; m++) {
    const step = nutsTransition(target, x, eps, gaussian, rng, options)
    x = step.x
    const next = averaging.update(step.alpha)
    rows.push({m, eps, alpha: step.alpha, epsBar: next.epsBar, depth: step.depth})
    eps = next.eps
    epsBar = next.epsBar
  }
  return {rows, eps: epsBar, x}
}

// ---------------------------------------------------------------------------
// Drawing helpers (plain data, no DOM)
// ---------------------------------------------------------------------------

// sqrt(2 U) on an n by n grid over the given ranges, for a contour plot of a
// planar target whose potential has minimum 0: for a normal target the
// contour at height c is the ellipse c standard deviations from the center.
export function potentialGrid(target, xRange, yRange, n) {
  const x = [], y = [], z = []
  for (let i = 0; i < n; i++) {
    x.push(xRange[0] + (xRange[1] - xRange[0]) * i / (n - 1))
    y.push(yRange[0] + (yRange[1] - yRange[0]) * i / (n - 1))
  }
  for (let j = 0; j < n; j++) {
    const row = []
    for (let i = 0; i < n; i++) row.push(Math.sqrt(2 * target.potential([x[i], y[j]])))
    z.push(row)
  }
  return {x, y, z}
}

// What one recorded transition looks like once its first `shown` doublings
// have been made: every state built so far in time order (`path`), split into
// those of earlier doublings (`older`), those of the newest one (`newest`),
// and those of a last doubling that was thrown away (`discarded`). Each is a
// pair of coordinate arrays {xs, ys}. `states` counts the states in `path`,
// the discarded ones included.
export function transitionView(step, shown) {
  const byTime = [...step.leaves].sort((a, b) => a.k - b.k)
  const path = {xs: [], ys: []}, older = {xs: [], ys: []}, newest = {xs: [], ys: []}, discarded = {xs: [], ys: []}
  let maxEnergyError = 0
  for (const leaf of byTime) {
    if (leaf.stage > shown) continue
    const error = Math.abs(leaf.H - step.leaves[0].H)
    if (Number.isFinite(error)) maxEnergyError = Math.max(maxEnergyError, error)
    let group = older
    if (leaf.stage > step.depth) group = discarded
    else if (leaf.stage === shown && shown > 0) group = newest
    group.xs.push(leaf.x[0])
    group.ys.push(leaf.x[1])
    path.xs.push(leaf.x[0])
    path.ys.push(leaf.x[1])
  }
  return {path, older, newest, discarded, states: path.xs.length, maxEnergyError}
}

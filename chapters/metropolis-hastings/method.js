/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/metropolis-hastings/index.qmd: the random walk
// that stays inside a region (uniform target), random-walk Metropolis for
// normal targets, a multiplicative walk with and without the Hastings
// correction, and the efficiency studies drawn in the page's figures.
// Imported by the page's OJS cells and by method.test.js. Functions of
// numbers and a random source `rng` (a function returning uniforms on
// [0, 1), e.g. from VM.sampling.seededRandom); the library is read as
// globalThis.VM; no DOM, no OJS.

// ---------------------------------------------------------------------------
// A random walk that stays inside a region
// ---------------------------------------------------------------------------

function circleOutline(cx, cy, r) {
  const xs = [], ys = []
  for (let k = 0; k <= 120; k++) {
    xs.push(cx + r * Math.cos(2 * Math.PI * k / 120))
    ys.push(cy + r * Math.sin(2 * Math.PI * k / 120))
  }
  return {xs, ys}
}

// The two regions the random walk samples uniformly from. Each: membership
// test, outline (null-separated polyline), a starting point inside it, fixed
// axis ranges, the fraction of its bounding box it fills (the acceptance
// rate of rejection sampling from that box), and the uniform distribution's
// mean -- the value the chain's averages converge to.
export function makeRegions() {
  const left = circleOutline(-1, 0, 1)
  const right = circleOutline(1, 0, 1)
  return new Map([
    ["L-shape", {
      inside: (x, y) => (x >= 0 && x <= 1 && y >= 0 && y <= 0.1) || (x >= 0 && x <= 0.1 && y >= 0 && y <= 1),
      outlineX: [0, 1, 1, 0.1, 0.1, 0, 0],
      outlineY: [0, 0, 0.1, 0.1, 1, 1, 0],
      start: [0.05, 0.05],
      // Extra room on the left: the legend floats over the chart's top-left
      // corner, which is where the L's vertical arm would otherwise be.
      xRange: [-0.6, 1.1],
      yRange: [-0.1, 1.1],
      // Area 0.19 = 0.1 + 0.1 - 0.01, in the unit square.
      boxFraction: 0.19,
      // The two arms' means weighted by area.
      mean: [(0.1 * 0.5 + 0.09 * 0.05) / 0.19, (0.1 * 0.5 + 0.09 * 0.05) / 0.19]
    }],
    ["Two discs", {
      inside: (x, y) => (x + 1) * (x + 1) + y * y <= 1 || (x - 1) * (x - 1) + y * y <= 1,
      outlineX: [...left.xs, null, ...right.xs],
      outlineY: [...left.ys, null, ...right.ys],
      start: [-1, 0],
      xRange: [-2.2, 2.2],
      yRange: [-1.3, 1.3],
      // Two unit discs in the box [-2, 2] x [-1, 1].
      boxFraction: 2 * Math.PI / 8,
      mean: [0, 0]
    }]
  ])
}

// n states of the random walk whose target is uniform on `region` (log
// density 0 inside, -Infinity outside): a proposal outside the region is
// rejected and the walk stays where it is. `proposal` is "gaussian" or
// "uniform"; `sigma` is the step scale.
export function regionWalk(region, n, sigma, proposal, rng) {
  return globalThis.VM.mcmc.randomWalkMetropolis({
    logDensity: p => (region.inside(p[0], p[1]) ? 0 : -Infinity),
    start: region.start,
    n,
    scale: sigma,
    proposal,
    rng
  })
}

// The first n states of a planar chain as coordinate arrays, with the number
// of accepted proposals among steps 1..n-1 and the averages of x and y.
export function regionView(chain, n) {
  const xs = [], ys = []
  let acceptedSteps = 0
  let sumX = 0, sumY = 0
  for (let t = 0; t < n; t++) {
    xs.push(chain.samples[t][0])
    ys.push(chain.samples[t][1])
    sumX += chain.samples[t][0]
    sumY += chain.samples[t][1]
    if (t > 0 && chain.accepted[t]) acceptedSteps++
  }
  return {n, xs, ys, acceptedSteps, meanX: sumX / n, meanY: sumY / n}
}

// The rejected proposals among steps 1..n-1 of a planar chain.
export function rejectedPoints(chain, n) {
  const xs = [], ys = []
  for (let t = 1; t < n; t++) {
    if (!chain.accepted[t]) {
      xs.push(chain.proposals[t][0])
      ys.push(chain.proposals[t][1])
    }
  }
  return {xs, ys}
}

// ---------------------------------------------------------------------------
// The unit ball in d dimensions: rejection sampling against the walk
// ---------------------------------------------------------------------------

// log Gamma(d/2 + 1) for a positive integer d, by the recursion
// Gamma(z + 1) = z Gamma(z): the product of d/2, d/2 - 1, ... down to 1
// (even d) or down to 1/2 and then Gamma(1/2) = sqrt(pi) (odd d).
function logGammaHalf(d) {
  let total = 0
  for (let z = d / 2; z > 0.25; z -= 1) total += Math.log(z)
  if (d % 2 === 1) total += 0.5 * Math.log(Math.PI)
  return total
}

// The fraction V_d / 2^d of the cube [-1, 1]^d that the unit ball fills,
// with V_d = pi^(d/2) / Gamma(d/2 + 1): the acceptance rate of rejection
// sampling from the cube.
export function ballFraction(d) {
  return Math.exp((d / 2) * Math.log(Math.PI) - logGammaHalf(d) - d * Math.log(2))
}

// n states of the walk that stays inside the unit ball of R^d, started at the
// center, with steps N(0, sigma^2 I). Returns the first coordinate of every
// state and the fraction of the n - 1 proposals that were accepted. Each
// step draws d normals; there is no accept test to draw for, since a
// proposal is accepted exactly when it lands in the ball.
export function ballWalk(d, n, sigma, rng) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const x = new Array(d).fill(0)
  const y = new Array(d).fill(0)
  const xs = [0]
  let accepted = 0
  for (let t = 1; t < n; t++) {
    let norm2 = 0
    for (let k = 0; k < d; k++) {
      y[k] = x[k] + sigma * gaussian()
      norm2 += y[k] * y[k]
    }
    if (norm2 <= 1) {
      for (let k = 0; k < d; k++) x[k] = y[k]
      accepted++
    }
    xs.push(x[0])
  }
  return {xs, acceptance: accepted / (n - 1)}
}

// The step size the page's ball walk uses in dimension d. In high dimensions
// a uniform point of the ball sits within about 1/d of the surface, so a
// step has to shrink like 1/d to keep landing inside.
export function ballStep(d) {
  return 2 / d
}

// For each dimension in `dims`: the fraction of the cube the ball fills
// (independent samples per proposal for rejection sampling), and for a walk
// of n states with step ballStep(d) its acceptance rate and its effective
// sample size per proposal, measured on the first coordinate. One generator
// runs through all the dimensions in order.
export function ballEfficiency(rng, dims, n) {
  const rows = []
  for (const d of dims) {
    const walk = ballWalk(d, n, ballStep(d), rng)
    const ess = globalThis.VM.mcmc.effectiveSampleSize(walk.xs)
    rows.push({d, fraction: ballFraction(d), acceptance: walk.acceptance, efficiency: ess / n})
  }
  return rows
}

// The power of d that the walk's efficiency follows: the slope of the
// least-squares line through the points (log d, log efficiency).
export function dimensionOrder(rows) {
  let sx = 0, sy = 0, sxx = 0, sxy = 0
  for (const row of rows) {
    const x = Math.log(row.d)
    const y = Math.log(row.efficiency)
    sx += x
    sy += y
    sxx += x * x
    sxy += x * y
  }
  const k = rows.length
  return (k * sxy - sx * sy) / (k * sxx - sx * sx)
}

// ---------------------------------------------------------------------------
// Metropolis for a normal target
// ---------------------------------------------------------------------------

// n states of Metropolis for the standard normal target p(x) ~ exp(-x^2/2)
// from x0 = 0 with the symmetric proposal N(x, sigma^2). States are plain
// numbers; proposals[t] is a one-element array (null at t = 0).
export function normalWalk(n, sigma, rng) {
  const run = globalThis.VM.mcmc.randomWalkMetropolis({
    logDensity: p => -0.5 * p[0] * p[0],
    start: [0],
    n,
    scale: sigma,
    proposal: "gaussian",
    rng
  })
  const samples = []
  for (const s of run.samples) samples.push(s[0])
  return {samples, proposals: run.proposals, accepted: run.accepted}
}

// The first min(n, chain length) states of a one-dimensional chain with
// their accepted-step count, sample mean and (population) standard deviation.
export function normalView(chain, n) {
  const m = Math.min(n, chain.samples.length)
  const samples = chain.samples.slice(0, m)
  let acceptedSteps = 0
  let sum = 0
  for (let t = 0; t < m; t++) {
    if (t > 0 && chain.accepted[t]) acceptedSteps++
    sum += samples[t]
  }
  const mean = sum / m
  let sumSq = 0
  for (const x of samples) sumSq += (x - mean) * (x - mean)
  return {n: m, samples, acceptedSteps, mean, sd: Math.sqrt(sumSq / m)}
}

// The rejected proposals among steps 1..n-1 of a one-dimensional chain, as
// (step, proposed value) pairs.
export function rejectedSteps(chain, n) {
  const steps = [], values = []
  for (let t = 1; t < n; t++) {
    if (!chain.accepted[t]) {
      steps.push(t)
      values.push(chain.proposals[t][0])
    }
  }
  return {steps, values}
}

// The stationary acceptance rate of Metropolis for the N(0, 1) target with
// the proposal N(x, sigma^2): twice the probability that a proposal goes
// uphill, which is (2/pi) arctan(2/sigma).
export function normalAcceptance(sigma) {
  return (2 / Math.PI) * Math.atan(2 / sigma)
}

// The same rate for the N(0, I_d) target with the proposal N(x, (l^2/d) I),
// in the limit of large d: 2 Phi(-l/2).
export function limitAcceptance(l) {
  return 2 * globalThis.VM.distributions.normalCdf(-l / 2)
}

// n states of Metropolis for the N(0, I_d) target, started from a draw of
// the target itself (so the chain is stationary from the first state), with
// the proposal N(x, sigma^2 I). Returns the first coordinate of every state,
// the acceptance rate, and the mean squared jump of the first coordinate
// per step (a rejected step jumps 0). Each step draws d normals, then one
// uniform for the accept test.
export function normalTargetWalk(d, n, sigma, rng) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const x = [], y = new Array(d).fill(0)
  let logP = 0
  for (let k = 0; k < d; k++) {
    x.push(gaussian())
    logP -= 0.5 * x[k] * x[k]
  }
  const xs = [x[0]]
  let accepted = 0
  let jump2 = 0
  for (let t = 1; t < n; t++) {
    let logQ = 0
    for (let k = 0; k < d; k++) {
      y[k] = x[k] + sigma * gaussian()
      logQ -= 0.5 * y[k] * y[k]
    }
    if (Math.log(rng()) < logQ - logP) {
      jump2 += (y[0] - x[0]) * (y[0] - x[0])
      for (let k = 0; k < d; k++) x[k] = y[k]
      logP = logQ
      accepted++
    }
    xs.push(x[0])
  }
  return {xs, acceptance: accepted / (n - 1), jump: jump2 / (n - 1)}
}

// The scaled step sizes l the tuning figure sweeps, from tiny to huge on a
// log scale; the walk's step is sigma = l / sqrt(d).
export const tuningScales = [0.2, 0.4, 0.7, 1, 1.4, 1.9, 2.4, 3, 3.8, 5, 7, 10]

// For each scaled step l in `scales`: a walk of n states on the N(0, I_d)
// target with sigma = l / sqrt(d), its acceptance rate, and d times the
// mean squared jump of its first coordinate (the factor d keeps the curves
// of different dimensions on one scale). One generator runs through the
// scales in order.
export function tuningCurve(rng, d, scales, n) {
  const rows = []
  for (const l of scales) {
    const sigma = l / Math.sqrt(d)
    const walk = normalTargetWalk(d, n, sigma, rng)
    rows.push({l, sigma, acceptance: walk.acceptance, jump: d * walk.jump})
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

// The large-d limit of the tuning curve, as points (acceptance, d times mean
// squared jump) = (2 Phi(-l/2), l^2 * 2 Phi(-l/2)) for l from lo to hi.
export function limitCurve(lo, hi, count) {
  const rows = []
  for (let i = 0; i <= count; i++) {
    const l = lo + (hi - lo) * i / count
    const acceptance = limitAcceptance(l)
    rows.push({l, acceptance, jump: l * l * acceptance})
  }
  return rows
}

// ---------------------------------------------------------------------------
// A target known up to a constant
// ---------------------------------------------------------------------------

// n states of random-walk Metropolis for the density proportional to
// exp(-lambda x y) on the box [0, d1] x [0, d2] (the joint exponential of
// the Gibbs chapter), from the box's center, with steps N(0, sigma^2 I).
// Returns the chain's x and y coordinates and its acceptance rate.
export function exponentialBoxWalk(n, sigma, lambda, d1, d2, rng) {
  const run = globalThis.VM.mcmc.randomWalkMetropolis({
    logDensity: p => {
      if (p[0] < 0 || p[0] > d1 || p[1] < 0 || p[1] > d2) return -Infinity
      return -lambda * p[0] * p[1]
    },
    start: [d1 / 2, d2 / 2],
    n,
    scale: sigma,
    proposal: "gaussian",
    rng
  })
  const xs = [], ys = []
  for (const s of run.samples) {
    xs.push(s[0])
    ys.push(s[1])
  }
  return {xs, ys, acceptance: run.acceptedCount / (n - 1)}
}

// E[X] under that density, by the midpoint rule on the marginal of X, which
// is proportional to (1 - exp(-lambda x d2)) / (lambda x).
export function exponentialBoxMean(lambda, d1, d2) {
  const cells = 200000
  const h = d1 / cells
  let top = 0, bottom = 0
  for (let i = 0; i < cells; i++) {
    const x = (i + 0.5) * h
    const weight = (1 - Math.exp(-lambda * x * d2)) / (lambda * x)
    top += x * weight
    bottom += weight
  }
  return top / bottom
}

// ---------------------------------------------------------------------------
// A finite state space
// ---------------------------------------------------------------------------

// The transition matrix of the Metropolis-Hastings chain on the states
// 0..k-1 with target weights p (any positive multiples of the probabilities)
// and proposal matrix Q (Q[x][y] the probability of proposing y from x):
// P[x][y] = Q[x][y] min(1, p[y] Q[y][x] / (p[x] Q[x][y])) off the diagonal,
// and the diagonal takes what is left of each row.
export function metropolisMatrix(p, Q) {
  const k = p.length
  const P = []
  for (let x = 0; x < k; x++) {
    const row = new Array(k).fill(0)
    let off = 0
    for (let y = 0; y < k; y++) {
      if (y !== x && Q[x][y] > 0) {
        row[y] = Q[x][y] * Math.min(1, (p[y] * Q[y][x]) / (p[x] * Q[x][y]))
        off += row[y]
      }
    }
    row[x] = 1 - off
    P.push(row)
  }
  return P
}

// What the chain's output becomes when the repeated states are deleted: the
// long-run fraction of the *moves* that land on each state, which is
// proportional to p[x] (1 - P[x][x]).
export function withoutRepeats(p, P) {
  const weights = []
  let total = 0
  for (let x = 0; x < p.length; x++) {
    weights.push(p[x] * (1 - P[x][x]))
    total += weights[x]
  }
  const out = []
  for (const w of weights) out.push(w / total)
  return out
}

// ---------------------------------------------------------------------------
// An asymmetric proposal
// ---------------------------------------------------------------------------

// n states of a multiplicative random walk on (0, infinity) for the target
// density x e^{-x} (a Gamma(2, 1), mean 2), from x0 = 1: propose
// y = x exp(sigma Z) with Z standard normal. The proposal density is
// q(y | x) = phi(log(y / x) / sigma) / (sigma y), so q(x | y) / q(y | x) =
// y / x. With `corrected` the acceptance ratio is the Metropolis-Hastings
// one, p(y) y / (p(x) x); without, it is the bare p(y) / p(x), which
// samples the density proportional to p(x) / x = e^{-x} instead. Each step
// draws one normal, then one uniform.
export function multiplicativeWalk(n, sigma, corrected, rng) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  let x = 1
  const samples = [x]
  let accepted = 0
  let sum = x
  for (let t = 1; t < n; t++) {
    const y = x * Math.exp(sigma * gaussian())
    let logRatio = Math.log(y) - y - (Math.log(x) - x)
    if (corrected) logRatio += Math.log(y) - Math.log(x)
    if (Math.log(rng()) < logRatio) {
      x = y
      accepted++
    }
    samples.push(x)
    sum += x
  }
  return {samples, acceptance: accepted / (n - 1), mean: sum / n}
}

/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/hamiltonian-monte-carlo/index.qmd: Euler's
// method and the leapfrog integrator for Hamiltonian dynamics, Hamiltonian
// Monte Carlo for a correlated normal target in the plane and for the
// standard normal in d dimensions, and the studies drawn in the page's
// figures. Imported by the page's OJS cells and by method.test.js. Functions
// of numbers and a random source `rng` (a function returning uniforms on
// [0, 1), e.g. from VM.sampling.seededRandom); the library is read as
// globalThis.VM; no DOM, no OJS.

// ---------------------------------------------------------------------------
// Integrators in one dimension: H(x, v) = U(x) + v^2 / 2
// ---------------------------------------------------------------------------

// Two potentials for the integrator figures, each with its derivative:
// the harmonic oscillator (a standard normal target) and a stiffer well.
export const potentials = {
  harmonic: {U: x => 0.5 * x * x, dU: x => x},
  quartic: {U: x => 0.5 * x * x + 0.25 * x * x * x * x, dU: x => x + x * x * x}
}

// `steps` steps of Euler's method for dx/dt = v, dv/dt = -U'(x) with step
// eps, from (x0, v0): both updates use the old values. Returns the
// steps + 1 points visited and their energies H = U(x) + v^2/2.
export function eulerPath(potential, x0, v0, eps, steps) {
  let x = x0, v = v0
  const xs = [x], vs = [v], energies = [potential.U(x) + 0.5 * v * v]
  for (let n = 0; n < steps; n++) {
    const xNew = x + eps * v
    v = v - eps * potential.dU(x)
    x = xNew
    xs.push(x)
    vs.push(v)
    energies.push(potential.U(x) + 0.5 * v * v)
  }
  return {xs, vs, energies}
}

// `steps` leapfrog steps with step eps from (x0, v0): half a step of v, a
// full step of x, half a step of v. Returns the steps + 1 points visited
// and their energies.
export function leapfrogPath(potential, x0, v0, eps, steps) {
  let x = x0, v = v0
  const xs = [x], vs = [v], energies = [potential.U(x) + 0.5 * v * v]
  for (let n = 0; n < steps; n++) {
    v -= 0.5 * eps * potential.dU(x)
    x += eps * v
    v -= 0.5 * eps * potential.dU(x)
    xs.push(x)
    vs.push(v)
    energies.push(potential.U(x) + 0.5 * v * v)
  }
  return {xs, vs, energies}
}

// One leapfrog step for U = x^2/2 as the matrix that takes (x, v) to the
// next point: [[1 - eps^2/2, eps], [-eps (1 - eps^2/4), 1 - eps^2/2]].
export function oscillatorMatrix(eps) {
  const a = 1 - 0.5 * eps * eps
  return [[a, eps], [-eps * (1 - 0.25 * eps * eps), a]]
}

// The quantity a leapfrog step for U = x^2/2 conserves exactly:
// ((1 - eps^2/4) x^2 + v^2) / 2.
export function modifiedEnergy(x, v, eps) {
  return 0.5 * ((1 - 0.25 * eps * eps) * x * x + v * v)
}

// The angle by which one leapfrog step for U = x^2/2 turns the point
// (sqrt(1 - eps^2/4) x, v): cos(angle) = 1 - eps^2/2, for eps < 2.
export function leapfrogAngle(eps) {
  return Math.acos(1 - 0.5 * eps * eps)
}

// For each N in `counts`: both integrators run to time T in N steps from
// (x0, v0), and the largest energy error |H_n - H_0| along the way.
// Returns {euler, leapfrog}, each a list of {n, error}.
export function energyErrors(potential, x0, v0, T, counts) {
  const worst = energies => {
    let error = 0
    for (const h of energies) error = Math.max(error, Math.abs(h - energies[0]))
    return error
  }
  const euler = [], leapfrog = []
  for (const n of counts) {
    euler.push({n, error: worst(eulerPath(potential, x0, v0, T / n, n).energies)})
    leapfrog.push({n, error: worst(leapfrogPath(potential, x0, v0, T / n, n).energies)})
  }
  return {euler, leapfrog}
}

// n states of a sampler for the standard normal on the line, from x0 = 0,
// that follows the recipe of Hamiltonian Monte Carlo with either integrator:
// draw v from N(0, 1), take L steps of size eps with `integrate` (eulerPath
// or leapfrogPath), and accept the end point with probability
// min(1, exp(H_start - H_end)). Only the leapfrog version samples N(0, 1).
// Each iteration draws one normal, then one uniform. Returns the samples,
// the acceptance rate and the sample variance about 0.
export function integratorChain(integrate, n, eps, L, rng) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  let x = 0
  const samples = [x]
  let accepted = 0, sumSquares = 0
  for (let t = 1; t < n; t++) {
    const path = integrate(potentials.harmonic, x, gaussian(), eps, L)
    if (Math.log(rng()) < path.energies[0] - path.energies[L]) {
      x = path.xs[L]
      accepted++
    }
    samples.push(x)
    sumSquares += x * x
  }
  return {samples, acceptance: accepted / (n - 1), variance: sumSquares / n}
}

// ---------------------------------------------------------------------------
// The target of the app: a standard bivariate normal with correlation rho
// ---------------------------------------------------------------------------

// The potential U(x, y) = (x^2 - 2 rho x y + y^2) / (2 (1 - rho^2)) and its
// gradient, written into `out`. Along the diagonals the target has the
// standard deviations sqrt(1 + rho) (long) and sqrt(1 - rho) (short).
export function correlatedNormal(rho) {
  const c = 1 / (1 - rho * rho)
  return {
    rho,
    U: p => 0.5 * c * (p[0] * p[0] - 2 * rho * p[0] * p[1] + p[1] * p[1]),
    grad: (p, out) => {
      out[0] = c * (p[0] - rho * p[1])
      out[1] = c * (p[1] - rho * p[0])
    },
    sdLong: Math.sqrt(1 + rho),
    sdShort: Math.sqrt(1 - rho)
  }
}

// The contours of that target at Mahalanobis radius 1, 2 and 3, as one
// null-separated polyline.
export function normalContours(rho) {
  const x = [], y = []
  const a = Math.sqrt(1 + rho), b = Math.sqrt(1 - rho)
  for (let r = 1; r <= 3; r++) {
    for (let k = 0; k <= 120; k++) {
      const angle = 2 * Math.PI * k / 120
      const s = r * a * Math.cos(angle), f = r * b * Math.sin(angle)
      x.push((s + f) / Math.SQRT2)
      y.push((s - f) / Math.SQRT2)
    }
    x.push(null)
    y.push(null)
  }
  return {x, y}
}

// ---------------------------------------------------------------------------
// Leapfrog and Hamiltonian Monte Carlo in d dimensions
// ---------------------------------------------------------------------------

// The L + 1 positions of L leapfrog steps with step eps from position x and
// momentum v (neither is changed). `target.grad(p, out)` writes the gradient
// of U at p into out. Returns {points, momentum}: the positions, and the
// momentum at the last one.
export function leapfrogTrajectory(target, x, v, eps, L) {
  const d = x.length
  const q = x.slice(), p = v.slice(), g = new Array(d).fill(0)
  const points = [q.slice()]
  target.grad(q, g)
  for (let step = 0; step < L; step++) {
    for (let k = 0; k < d; k++) p[k] -= 0.5 * eps * g[k]
    for (let k = 0; k < d; k++) q[k] += eps * p[k]
    target.grad(q, g)
    for (let k = 0; k < d; k++) p[k] -= 0.5 * eps * g[k]
    points.push(q.slice())
  }
  return {points, momentum: p}
}

// n states of Hamiltonian Monte Carlo from `start` (index 0), with leapfrog
// step eps. Each iteration draws a fresh momentum of d standard normals,
// takes L leapfrog steps, and accepts the end point with probability
// min(1, exp(H_start - H_end)), where H = U + |v|^2/2. With `jitter`, each
// iteration first draws its own number of steps, uniform on 1, ..., 2L - 1
// (mean L). The order of the draws in an iteration is: the number of steps
// (with jitter only), the d normals, one uniform for the accept test; so
// two runs with the same seed and different eps or L share their momenta.
//
// Returns {samples, momenta, proposals, accepted, steps, acceptedCount,
// gradients}: arrays of length n indexed by iteration (at index 0 the
// momentum and proposal are null and accepted is true); steps[t] is the
// number of leapfrog steps of iteration t; gradients is their total.
export function hmcChain({target, start, n, eps, L, rng, jitter = false}) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const d = start.length
  let x = start.slice()
  let potential = target.U(x)
  const samples = [x], momenta = [null], proposals = [null], accepted = [true], steps = [0]
  let acceptedCount = 0, gradients = 0
  for (let t = 1; t < n; t++) {
    let count = L
    if (jitter) count = 1 + Math.floor(rng() * (2 * L - 1))
    const v = []
    let kinetic = 0
    for (let k = 0; k < d; k++) {
      v.push(gaussian())
      kinetic += 0.5 * v[k] * v[k]
    }
    const path = leapfrogTrajectory(target, x, v, eps, count)
    const y = path.points[count]
    const potentialNew = target.U(y)
    let kineticNew = 0
    for (let k = 0; k < d; k++) kineticNew += 0.5 * path.momentum[k] * path.momentum[k]
    const accept = Math.log(rng()) < potential + kinetic - potentialNew - kineticNew
    if (accept) {
      x = y
      potential = potentialNew
      acceptedCount++
    }
    samples.push(x)
    momenta.push(v)
    proposals.push(y)
    accepted.push(accept)
    steps.push(count)
    gradients += count
  }
  return {samples, momenta, proposals, accepted, steps, acceptedCount, gradients}
}

// The first n states of a planar chain as coordinate arrays, with the number
// of accepted proposals and of leapfrog steps among iterations 1..n-1.
export function chainView(chain, n) {
  const m = Math.min(n, chain.samples.length)
  const xs = [], ys = [], squares = []
  let acceptedSteps = 0, gradients = 0
  for (let t = 0; t < m; t++) {
    xs.push(chain.samples[t][0])
    ys.push(chain.samples[t][1])
    squares.push(chain.samples[t][0] * chain.samples[t][0])
    if (t > 0) {
      gradients += chain.steps[t]
      if (chain.accepted[t]) acceptedSteps++
    }
  }
  return {n: m, xs, ys, squares, acceptedSteps, gradients}
}

// The rejected proposals among iterations 1..n-1 of a planar chain.
export function rejectedProposals(chain, n) {
  const xs = [], ys = []
  for (let t = 1; t < n; t++) {
    if (!chain.accepted[t]) {
      xs.push(chain.proposals[t][0])
      ys.push(chain.proposals[t][1])
    }
  }
  return {xs, ys}
}

// The sample correlation of a series with itself one step later.
export function lagOne(values) {
  const n = values.length
  let mean = 0
  for (const v of values) mean += v
  mean /= n
  let top = 0, bottom = 0
  for (let t = 0; t < n; t++) {
    bottom += (values[t] - mean) * (values[t] - mean)
    if (t + 1 < n) top += (values[t] - mean) * (values[t + 1] - mean)
  }
  return top / bottom
}

// ---------------------------------------------------------------------------
// How long should a trajectory be?
// ---------------------------------------------------------------------------

// Hamiltonian Monte Carlo for the standard normal on the line, started from
// a draw of it: for each L in `lengths`, a chain of n states with step eps,
// and the lag-one correlations of x and of x^2 along it. One generator runs
// through the lengths in order.
export function lengthCorrelations(rng, eps, lengths, n) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const target = {U: p => 0.5 * p[0] * p[0], grad: (p, out) => { out[0] = p[0] }}
  const rows = []
  for (const L of lengths) {
    const chain = hmcChain({target, start: [gaussian()], n, eps, L, rng})
    const xs = [], squares = []
    for (const s of chain.samples) {
      xs.push(s[0])
      squares.push(s[0] * s[0])
    }
    rows.push({L, time: eps * L, x: lagOne(xs), square: lagOne(squares), acceptance: chain.acceptedCount / (n - 1)})
  }
  return rows
}

// The distance from the starting point after each of `steps` leapfrog steps
// of size eps, for `count` trajectories from `start` with fresh momenta.
// Returns rows {run, step, distance}.
export function distanceFromStart(rng, target, start, eps, steps, count) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const rows = []
  for (let run = 0; run < count; run++) {
    const v = []
    for (let k = 0; k < start.length; k++) v.push(gaussian())
    const points = leapfrogTrajectory(target, start, v, eps, steps).points
    for (let step = 0; step <= steps; step++) {
      let sum = 0
      for (let k = 0; k < start.length; k++) sum += (points[step][k] - start[k]) * (points[step][k] - start[k])
      rows.push({run, step, distance: Math.sqrt(sum)})
    }
  }
  return rows
}

// For each L in `lengths`: a chain of n states on the correlated normal
// `target` with step eps, and the effective sample sizes of the squared
// coordinates along its long and short diagonals, (x + y)^2 and (x - y)^2,
// per leapfrog step. With `jitter` the number of steps of each iteration is
// uniform on 1, ..., 2L - 1. One generator runs through the lengths in
// order. Returns rows {L, acceptance, long, short, worst}.
export function lengthEfficiency(rng, target, eps, lengths, n, jitter) {
  const ess = globalThis.VM.mcmc.effectiveSampleSize
  const rows = []
  for (const L of lengths) {
    const chain = hmcChain({target, start: [0, 0], n, eps, L, rng, jitter})
    const long = [], short = []
    for (const s of chain.samples) {
      long.push((s[0] + s[1]) * (s[0] + s[1]))
      short.push((s[0] - s[1]) * (s[0] - s[1]))
    }
    const essLong = ess(long) / chain.gradients
    const essShort = ess(short) / chain.gradients
    rows.push({L, acceptance: chain.acceptedCount / (n - 1), long: essLong, short: essShort, worst: Math.min(essLong, essShort)})
  }
  return rows
}

// ---------------------------------------------------------------------------
// The standard normal in d dimensions
// ---------------------------------------------------------------------------

// n states of Hamiltonian Monte Carlo for the N(0, I_d) target, started from
// a draw of the target, with L leapfrog steps of size eps. Returns the
// acceptance rate, the mean squared jump of a coordinate per iteration
// (averaged over the d coordinates; a rejected iteration jumps 0), and the
// mean and variance of the energy error H_end - H_start. Each iteration
// draws d normals, then one uniform.
export function normalHmc(d, n, eps, L, rng) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const x = [], q = new Array(d).fill(0), p = new Array(d).fill(0)
  for (let k = 0; k < d; k++) x.push(gaussian())
  let accepted = 0, jump2 = 0, sumError = 0, sumError2 = 0
  for (let t = 1; t < n; t++) {
    let before = 0
    for (let k = 0; k < d; k++) {
      q[k] = x[k]
      p[k] = gaussian()
      before += 0.5 * (q[k] * q[k] + p[k] * p[k])
    }
    // The gradient of U = |x|^2 / 2 is x itself.
    for (let step = 0; step < L; step++) {
      for (let k = 0; k < d; k++) {
        p[k] -= 0.5 * eps * q[k]
        q[k] += eps * p[k]
        p[k] -= 0.5 * eps * q[k]
      }
    }
    let after = 0
    for (let k = 0; k < d; k++) after += 0.5 * (q[k] * q[k] + p[k] * p[k])
    const error = after - before
    sumError += error
    sumError2 += error * error
    if (Math.log(rng()) < -error) {
      for (let k = 0; k < d; k++) {
        jump2 += (q[k] - x[k]) * (q[k] - x[k])
        x[k] = q[k]
      }
      accepted++
    }
  }
  const steps = n - 1
  const meanError = sumError / steps
  return {acceptance: accepted / steps, jump: jump2 / (steps * d), meanError, varError: sumError2 / steps - meanError * meanError}
}

// The same for random-walk Metropolis with the proposal N(x, sigma^2 I).
export function normalWalk(d, n, sigma, rng) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const x = [], y = new Array(d).fill(0)
  let logP = 0
  for (let k = 0; k < d; k++) {
    x.push(gaussian())
    logP -= 0.5 * x[k] * x[k]
  }
  let accepted = 0, jump2 = 0
  for (let t = 1; t < n; t++) {
    let logQ = 0
    for (let k = 0; k < d; k++) {
      y[k] = x[k] + sigma * gaussian()
      logQ -= 0.5 * y[k] * y[k]
    }
    if (Math.log(rng()) < logQ - logP) {
      for (let k = 0; k < d; k++) {
        jump2 += (y[k] - x[k]) * (y[k] - x[k])
        x[k] = y[k]
      }
      logP = logQ
      accepted++
    }
  }
  return {acceptance: accepted / (n - 1), jump: jump2 / ((n - 1) * d)}
}

// The mean of the energy error of L leapfrog steps of size eps for one
// coordinate of the standard normal target, started from a draw of
// N(0, 1) x N(0, 1): eps^4 sin^2(L theta) / (32 (1 - eps^2/4)), with theta
// the leapfrog angle.
export function meanEnergyError(eps, L) {
  const s = Math.sin(L * leapfrogAngle(eps))
  return eps ** 4 * s * s / (32 * (1 - 0.25 * eps * eps))
}

// The large-d acceptance rate when the energy error is normal with mean mu
// and variance 2 mu: 2 Phi(-sqrt(mu / 2)).
export function normalAcceptance(mu) {
  return 2 * globalThis.VM.distributions.normalCdf(-Math.sqrt(mu / 2))
}

// The tuning figure: for each L in `lengths`, a chain of n states on
// N(0, I_d) with trajectory time T, so eps = T / L. Returns rows with the
// scaled step l = eps d^(1/4), the acceptance rate, and d^(1/4) times the
// mean squared jump of a coordinate per leapfrog step. One generator runs
// through the lengths in order.
export function tuningCurve(rng, d, T, lengths, n) {
  const rows = []
  const scale = d ** 0.25
  for (const L of lengths) {
    const eps = T / L
    const run = normalHmc(d, n, eps, L, rng)
    rows.push({L, eps, l: eps * scale, acceptance: run.acceptance, jump: scale * run.jump / L})
  }
  return rows
}

// The numbers of leapfrog steps the tuning figure uses in dimension d: those
// for which the scaled step T d^(1/4) / L lies between lo and hi.
export function tuningLengths(d, T, lo, hi) {
  const scale = d ** 0.25
  const lengths = []
  for (let L = Math.max(1, Math.ceil(T * scale / hi)); T * scale / L >= lo; L++) lengths.push(L)
  return lengths
}

// The large-d limit of the tuning curve for trajectory time T: the points
// (2 Phi(-l^2 |sin T| / 8), l * 2 Phi(-l^2 |sin T| / 8) * 2 (1 - cos T) / T)
// for l from lo to hi.
export function limitCurve(T, lo, hi, count) {
  const rows = []
  for (let i = 0; i <= count; i++) {
    const l = lo + (hi - lo) * i / count
    const acceptance = 2 * globalThis.VM.distributions.normalCdf(-l * l * Math.abs(Math.sin(T)) / 8)
    rows.push({l, acceptance, jump: l * acceptance * 2 * (1 - Math.cos(T)) / T})
  }
  return rows
}

// The row of a tuning curve with the largest jump.
export function bestTuning(rows) {
  let best = rows[0]
  for (const row of rows) {
    if (row.jump > best.jump) best = row
  }
  return best
}

// The step sizes the scaling figure gives each method in dimension d: the
// random walk's 2.38 / sqrt(d), one leapfrog step of size 1.65 d^(-1/6)
// (the Langevin algorithm), and leapfrog steps of size 1.9 d^(-1/4), as
// many as bring the trajectory's time closest to pi/2.
export function scalingSteps(d) {
  const eps = 1.9 * d ** -0.25
  return {sigma: 2.38 / Math.sqrt(d), langevin: 1.65 * d ** (-1 / 6), eps, L: Math.max(1, Math.round((Math.PI / 2) / eps))}
}

// The scaling figure: for each dimension in `dims`, the mean squared jump of
// a coordinate per evaluation of the target (of its density for the random
// walk, of its gradient for the other two), with the step sizes of
// scalingSteps. A chain has about `work` / d states (at least 400), so
// every dimension costs about the same. Rows are {n: d, error: jump per
// evaluation, acceptance}, the shape VM.plotting.convergencePlot reads. One
// generator runs through the dimensions in order, method by method.
export function scalingStudy(rng, dims, work) {
  const walk = [], langevin = [], hmc = []
  for (const d of dims) {
    const n = Math.max(400, Math.round(work / d))
    const steps = scalingSteps(d)
    const a = normalWalk(d, n, steps.sigma, rng)
    const b = normalHmc(d, n, steps.langevin, 1, rng)
    const c = normalHmc(d, n, steps.eps, steps.L, rng)
    walk.push({n: d, error: a.jump, acceptance: a.acceptance})
    langevin.push({n: d, error: b.jump, acceptance: b.acceptance})
    hmc.push({n: d, error: c.jump / steps.L, acceptance: c.acceptance})
  }
  return {walk, langevin, hmc}
}

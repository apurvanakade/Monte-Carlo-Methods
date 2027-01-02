/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/rejection-sampling/index.qmd: rejection from a
// box, rejection of a standard normal from a Laplace envelope, the tail of a
// normal, product targets in d dimensions, and adaptive rejection sampling.
// Imported by the page's OJS cells and by method.test.js. Functions of numbers
// and a random source `rng` (a function returning uniforms on [0, 1), e.g.
// from VM.sampling.seededRandom); the library is read as globalThis.VM; no
// DOM, no OJS.

// ---------------------------------------------------------------------------
// Rejection from a box
// ---------------------------------------------------------------------------

// The targets of the box app: a density f on [a, b] with 0 <= f <= max there,
// and its mean and variance. Keys are the app's URL values.
export const targets = {
  triangle: {
    label: "Triangle on [0, 1]",
    f: x => {
      if (x < 0 || x > 1) return 0
      if (x < 0.5) return 4 * x
      return 4 * (1 - x)
    },
    a: 0, b: 1, max: 2, mean: 0.5, variance: 1 / 24
  },
  semicircle: {
    label: "Semicircle on [−1, 1]",
    f: x => {
      if (x < -1 || x > 1) return 0
      return 2 / Math.PI * Math.sqrt(1 - x * x)
    },
    a: -1, b: 1, max: 2 / Math.PI, mean: 0, variance: 1 / 4
  },
  beta24: {
    label: "20x(1 − x)³ on [0, 1]",
    f: x => {
      if (x < 0 || x > 1) return 0
      return 20 * x * (1 - x) ** 3
    },
    a: 0, b: 1, max: 135 / 64, mean: 1 / 3, variance: 2 / 63
  },
  valley: {
    label: "3(2x − 1)² on [0, 1]",
    f: x => {
      if (x < 0 || x > 1) return 0
      return 3 * (2 * x - 1) ** 2
    },
    a: 0, b: 1, max: 3, mean: 0.5, variance: 3 / 20
  }
}

// n uniform proposals (x, y) in the box [a, b] x [0, c]; proposal i is
// accepted when it lies under the graph, ys[i] <= f(xs[i]). count[i], sumX[i]
// and sumX2[i] are the number of accepted points among the first i proposals,
// and the sums of their x and x^2. Each y is c times its uniform draw, so
// with equal seeds a taller box stretches the same points upward. A box
// shorter than the density (c < max f) is allowed: the page shows what the
// method returns then.
export function boxProposals(rng, target, c, n) {
  const xs = [], ys = [], accepted = [], count = [0], sumX = [0], sumX2 = [0]
  for (let i = 0; i < n; i++) {
    const x = target.a + (target.b - target.a) * rng()
    const y = c * rng()
    const keep = y <= target.f(x)
    xs.push(x)
    ys.push(y)
    accepted.push(keep)
    if (keep) {
      count.push(count[i] + 1)
      sumX.push(sumX[i] + x)
      sumX2.push(sumX2[i] + x * x)
    } else {
      count.push(count[i])
      sumX.push(sumX[i])
      sumX2.push(sumX2[i])
    }
  }
  return {xs, ys, accepted, count, sumX, sumX2}
}

// The readouts of a run: how many of n proposals were accepted, the
// acceptance rate, and the mean and variance of the accepted x (null with
// too few of them).
export function acceptedStats(count, sumX, sumX2, n) {
  let mean = null, variance = null
  if (count > 0) mean = sumX / count
  if (count > 1) variance = (sumX2 - count * mean * mean) / (count - 1)
  return {accepted: count, rate: count / n, mean, variance}
}

// The accepted x of the first n proposals, in order.
export function acceptedValues(sample, n) {
  const kept = []
  for (let i = 0; i < n; i++) {
    if (sample.accepted[i]) kept.push(sample.xs[i])
  }
  return kept
}

// How many proposals each accepted sample took: trials[k] counts the
// proposals after the (k-1)-th acceptance up to and including the k-th.
export function trialCounts(accepted) {
  const trials = []
  let run = 0
  for (const keep of accepted) {
    run++
    if (keep) {
      trials.push(run)
      run = 0
    }
  }
  return trials
}

// ---------------------------------------------------------------------------
// A standard normal from a Laplace envelope
// ---------------------------------------------------------------------------

// The target: the standard normal density.
export function normalDensity(x) {
  return Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI)
}

// The proposal: the Laplace (double exponential) density with the given rate.
export function laplaceDensity(x, rate) {
  return rate / 2 * Math.exp(-rate * Math.abs(x))
}

// The smallest M with M * laplaceDensity(x, rate) >= normalDensity(x) for all
// x: the maximum of the ratio of the densities, attained at |x| = rate.
export function laplaceConstant(rate) {
  return Math.sqrt(2 / Math.PI) * Math.exp(rate * rate / 2) / rate
}

// n proposals for rejection of the standard normal from M times a Laplace
// density: x from the Laplace distribution, then y uniform on
// [0, M * laplaceDensity(x)]; accepted when y <= normalDensity(x). The
// prefix sums are as in boxProposals. Each proposal uses three uniforms in a
// fixed order (size, sign, height), so with equal seeds a new rate rescales
// the same points.
export function laplaceProposals(rng, rate, n, M = laplaceConstant(rate)) {
  const xs = [], ys = [], accepted = [], count = [0], sumX = [0], sumX2 = [0]
  for (let i = 0; i < n; i++) {
    let x = -Math.log(1 - rng()) / rate
    if (rng() < 0.5) x = -x
    const y = rng() * M * laplaceDensity(x, rate)
    const keep = y <= normalDensity(x)
    xs.push(x)
    ys.push(y)
    accepted.push(keep)
    if (keep) {
      count.push(count[i] + 1)
      sumX.push(sumX[i] + x)
      sumX2.push(sumX2[i] + x * x)
    } else {
      count.push(count[i])
      sumX.push(sumX[i])
      sumX2.push(sumX2[i])
    }
  }
  return {M, xs, ys, accepted, count, sumX, sumX2}
}

// The recipe the chapter opens with: n standard normals from exponentials.
// Draw exponentials E1 and E2; when E2 >= (E1 - 1)^2 / 2 return E1 with a
// random sign, otherwise try again. Returns the samples and the number of
// attempts.
export function normalFromExponentials(rng, n) {
  const samples = []
  let attempts = 0
  while (samples.length < n) {
    attempts++
    const e1 = -Math.log(1 - rng())
    const e2 = -Math.log(1 - rng())
    if (e2 >= (e1 - 1) * (e1 - 1) / 2) {
      if (rng() < 0.5) samples.push(-e1)
      else samples.push(e1)
    }
  }
  return {samples, attempts}
}

// n samples of a standard normal conditioned on X > a (a > 0), by rejection
// from the exponential with rate a shifted to start at a: propose
// x = a + E / a and accept with probability exp(-(x - a)^2 / 2). Returns the
// samples and the number of attempts.
export function normalTail(rng, a, n) {
  const samples = []
  let attempts = 0
  while (samples.length < n) {
    attempts++
    const x = a - Math.log(1 - rng()) / a
    if (rng() <= Math.exp(-(x - a) * (x - a) / 2)) samples.push(x)
  }
  return {samples, attempts}
}

// ---------------------------------------------------------------------------
// Many dimensions
// ---------------------------------------------------------------------------

// The fraction of n proposals accepted when the target is the standard normal
// in d dimensions and the proposal has d independent Laplace(1) coordinates,
// with the smallest constant M = laplaceConstant(1)^d. A proposal x is
// accepted with probability prod_k exp(-(|x_k| - 1)^2 / 2), tested in logs.
export function laplaceProductRate(rng, d, n) {
  let count = 0
  for (let i = 0; i < n; i++) {
    let exponent = 0
    for (let k = 0; k < d; k++) {
      const size = -Math.log(1 - rng())
      exponent += (size - 1) * (size - 1) / 2
    }
    if (-Math.log(1 - rng()) >= exponent) count++
  }
  return count / n
}

// The same for the proposal N(0, sigma^2 I) with sigma >= 1, whose smallest
// constant is M = sigma^d: x is accepted with probability
// exp(-|x|^2 (1 - 1 / sigma^2) / 2).
export function normalProductRate(rng, d, n, sigma) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  let count = 0
  for (let i = 0; i < n; i++) {
    let squares = 0
    for (let k = 0; k < d; k++) {
      const x = sigma * gaussian()
      squares += x * x
    }
    if (-Math.log(1 - rng()) >= squares * (1 - 1 / (sigma * sigma)) / 2) count++
  }
  return count / n
}

// Acceptance rates against the dimension, for the figure: for each d in
// `dims`, {d, rate, exact} with `rate` the fraction of n proposals accepted
// and `exact` = 1 / M^d the acceptance probability. `kind` is "laplace" or
// "normal" (which uses `sigma`).
export function dimensionStudy(rng, dims, n, kind, sigma = 1) {
  const out = []
  for (const d of dims) {
    if (kind === "laplace") {
      out.push({d, rate: laplaceProductRate(rng, d, n), exact: laplaceConstant(1) ** -d})
    } else {
      out.push({d, rate: normalProductRate(rng, d, n, sigma), exact: sigma ** -d})
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Adaptive rejection sampling
// ---------------------------------------------------------------------------

// The envelope of a log-concave density from its tangent lines. `logf` is
// the log of the (possibly unnormalized) density and `dlogf` its derivative;
// `points` are where the tangents touch, with a positive slope at the
// smallest and a negative slope at the largest. The tangents to a concave
// function lie above it, so exp(the lowest tangent) lies above the density.
// Returns {lines, pieces, area}: lines[j] = {x, slope, intercept}, the
// tangent at the j-th point from the left; pieces[j] = {lo, hi, slope,
// intercept, mass}, the interval on which tangent j is the lowest and the
// area under exp(tangent j) there; area is the total.
export function tangentEnvelope(points, logf, dlogf) {
  const sorted = [...points].sort((p, q) => p - q)
  const lines = []
  for (const x of sorted) {
    const slope = dlogf(x)
    lines.push({x, slope, intercept: logf(x) - slope * x})
  }
  // Consecutive tangents cross between their points of tangency.
  const cuts = [-Infinity]
  for (let j = 0; j + 1 < lines.length; j++) {
    cuts.push((lines[j + 1].intercept - lines[j].intercept) / (lines[j].slope - lines[j + 1].slope))
  }
  cuts.push(Infinity)
  const pieces = []
  let area = 0
  for (let j = 0; j < lines.length; j++) {
    const {slope, intercept} = lines[j]
    const lo = cuts[j], hi = cuts[j + 1]
    let mass
    if (slope === 0) {
      mass = Math.exp(intercept) * (hi - lo)
    } else {
      // exp(slope * (an infinite end)) is 0 there: the slope has the sign
      // that makes the piece integrable.
      let top = 0, bottom = 0
      if (Number.isFinite(hi)) top = Math.exp(intercept + slope * hi)
      if (Number.isFinite(lo)) bottom = Math.exp(intercept + slope * lo)
      mass = (top - bottom) / slope
    }
    pieces.push({lo, hi, slope, intercept, mass})
    area += mass
  }
  return {lines, pieces, area}
}

// The log of the envelope at x: the lowest tangent line there.
export function envelopeLog(envelope, x) {
  let lowest = Infinity
  for (const line of envelope.lines) {
    lowest = Math.min(lowest, line.intercept + line.slope * x)
  }
  return lowest
}

// One draw from the density proportional to the envelope: choose a piece with
// probability proportional to its mass, then invert the CDF of an exponential
// on that piece. Two uniforms.
export function sampleEnvelope(rng, envelope) {
  let u = rng() * envelope.area
  let piece = envelope.pieces[envelope.pieces.length - 1]
  for (const candidate of envelope.pieces) {
    if (u < candidate.mass) {
      piece = candidate
      break
    }
    u -= candidate.mass
  }
  const v = rng()
  if (piece.slope === 0) return piece.lo + v * (piece.hi - piece.lo)
  let top = 0, bottom = 0
  if (Number.isFinite(piece.hi)) top = Math.exp(piece.slope * piece.hi)
  if (Number.isFinite(piece.lo)) bottom = Math.exp(piece.slope * piece.lo)
  return Math.log(bottom + v * (top - bottom)) / piece.slope
}

// Adaptive rejection sampling (Gilks and Wild, 1992), tangent version: n
// samples from the density proportional to exp(logf). Each proposal is drawn
// from the tangent envelope and accepted with probability density / envelope;
// a rejected proposal becomes a new point of tangency, so the envelope
// tightens exactly where it was loose. Returns the samples, the rejected
// points in order, and rejectedAt[k], the number of samples already accepted
// when the k-th rejection happened.
export function adaptiveRejection(rng, logf, dlogf, start, n) {
  const points = [...start]
  let envelope = tangentEnvelope(points, logf, dlogf)
  const samples = [], rejected = [], rejectedAt = []
  while (samples.length < n) {
    const x = sampleEnvelope(rng, envelope)
    if (Math.log(1 - rng()) <= logf(x) - envelopeLog(envelope, x)) {
      samples.push(x)
    } else {
      rejected.push(x)
      rejectedAt.push(samples.length)
      points.push(x)
      envelope = tangentEnvelope(points, logf, dlogf)
    }
  }
  return {samples, rejected, rejectedAt}
}

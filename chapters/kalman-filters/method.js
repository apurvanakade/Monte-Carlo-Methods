/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/kalman-filters/index.qmd: the scalar Kalman
// filter for the random-walk model with its steady state, filters with a
// fixed gain, the matrix Kalman filter for a position-velocity model, the
// diagnostics of a filter run with the wrong model, a nonlinear update
// computed on a grid, and the ensemble Kalman filter. Imported by the page's
// OJS cells and by method.test.js. Pure functions of numbers and a random
// source `rng` (a function returning uniforms on [0, 1), e.g. from
// VM.sampling.seededRandom); the library is read as globalThis.VM; no DOM,
// no OJS.

// ------------------------------------------------------ the random-walk model

// T standard normals for the steps and T for the observation errors, so that
// one draw gives the same path under every noise level.
export function standardNoise(rng, T) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const steps = [], errors = []
  for (let t = 0; t < T; t++) {
    steps.push(gaussian())
    errors.push(gaussian())
  }
  return {steps, errors}
}

// T steps and T observation errors with mean 0 and variance 1 that are not
// normal: each is +1 or -1 with probability 1/2.
export function coinNoise(rng, T) {
  const coinFlip = random => {
    if (random() < 0.5) return -1
    return 1
  }
  const steps = [], errors = []
  for (let t = 0; t < T; t++) {
    steps.push(coinFlip(rng))
    errors.push(coinFlip(rng))
  }
  return {steps, errors}
}

// The random-walk model X_t = X_{t-1} + V_t, Y_t = X_t + W_t with X_0 = 0,
// Var(V_t) = q and Var(W_t) = r, built from unit-variance noise: the path
// xs[0..T] and the readings ys[0..T-1] (ys[t - 1] is y_t).
export function walkData(noise, q, r) {
  const xs = [0], ys = []
  for (let t = 0; t < noise.steps.length; t++) {
    const x = xs[t] + Math.sqrt(q) * noise.steps[t]
    xs.push(x)
    ys.push(x + Math.sqrt(r) * noise.errors[t])
  }
  return {xs, ys}
}

// ------------------------------------------------- two estimators to beat

// The average of the last k readings at each time t (of all t readings while
// t < k): out[t - 1] estimates X_t.
export function windowMeans(ys, k) {
  const out = []
  let sum = 0
  for (let t = 0; t < ys.length; t++) {
    sum += ys[t]
    if (t >= k) sum -= ys[t - k]
    out.push(sum / Math.min(k, t + 1))
  }
  return out
}

// The mean squared error of the average of the last k readings as an
// estimate of X_t in the random-walk model (t >= k). The reading from j
// steps ago is X_t minus j steps plus its own error, so the average is off
// by sum_{j=1}^{k-1} (k - j)/k steps and by the average of k sensor errors:
//   q (k - 1)(2k - 1) / (6k) + r / k.
export function windowVariance(k, q, r) {
  return q * (k - 1) * (2 * k - 1) / (6 * k) + r / k
}

// ------------------------------------------------- the scalar Kalman filter

// The Kalman filter for the random-walk model with step variance q and
// sensor variance r, started from X_0 ~ N(m0, P0) (by default X_0 = 0,
// known). For each t = 1, ..., T:
//   predicted[t-1]    P_t^- = P_{t-1} + q, the variance before the reading;
//   innovations[t-1]  y_t - m_{t-1}, the reading minus its prediction;
//   innovationVariances[t-1]  S_t = P_t^- + r, the variance the filter
//                     gives to the innovation;
//   gains[t-1]        K_t = P_t^- / S_t;
//   means[t-1], variances[t-1]  the mean m_t and variance P_t of X_t given
//                     y_{1:t}.
export function kalmanFilter(ys, q, r, options = {}) {
  let m = options.m0 ?? 0
  let P = options.P0 ?? 0
  const means = [], variances = [], predicted = [], gains = [], innovations = [], innovationVariances = []
  for (const y of ys) {
    const Pminus = P + q
    const S = Pminus + r
    const K = Pminus / S
    const innovation = y - m
    m += K * innovation
    P = (1 - K) * Pminus
    predicted.push(Pminus)
    innovations.push(innovation)
    innovationVariances.push(S)
    gains.push(K)
    means.push(m)
    variances.push(P)
  }
  return {means, variances, predicted, gains, innovations, innovationVariances}
}

// The variance the filter settles to: the positive root of
// P^2 + q P - q r = 0, the fixed point of P -> (P + q) r / (P + q + r).
export function steadyVariance(q, r) {
  return (-q + Math.sqrt(q * q + 4 * q * r)) / 2
}

// The gain the filter settles to, K = P^- / (P^- + r) with P^- = P + q at
// the steady variance P. It solves K^2 / (1 - K) = q / r.
export function steadyGain(q, r) {
  const Pminus = steadyVariance(q, r) + q
  return Pminus / (Pminus + r)
}

// The variances P_1, ..., P_T of the filter started from variance P0.
export function varianceSequence(P0, q, r, T) {
  const out = []
  let P = P0
  for (let t = 0; t < T; t++) {
    P = (P + q) * r / (P + q + r)
    out.push(P)
  }
  return out
}

// ------------------------------------------------------------ a fixed gain

// The filter m_t = m_{t-1} + K (y_t - m_{t-1}) with the same gain K at every
// step, started from m_0 = m0. Returns m_1, ..., m_T.
export function fixedGainFilter(ys, K, m0 = 0) {
  const means = []
  let m = m0
  for (const y of ys) {
    m += K * (y - m)
    means.push(m)
  }
  return means
}

// The mean squared error that the fixed-gain filter settles to in the
// random-walk model, for 0 < K < 2. The error e_t = X_t - m_t obeys
// e_t = (1 - K)(e_{t-1} + V_t) - K W_t, so its variance M solves
// M = (1 - K)^2 (M + q) + K^2 r:
//   M(K) = ((1 - K)^2 q + K^2 r) / (K (2 - K)).
// Only the variances of V_t and W_t enter, not their distributions.
export function fixedGainError(K, q, r) {
  return ((1 - K) * (1 - K) * q + K * K * r) / (K * (2 - K))
}

// The mean squared error of the fixed-gain filter in a long simulation, for
// each gain in `gains`: one path of T steps of the random-walk model (from
// `noise`, unit-variance steps and errors of any distribution), with the
// first `skip` steps left out of the average.
export function fixedGainStudy(noise, gains, q, r, skip = 100) {
  const data = walkData(noise, q, r)
  const T = data.ys.length
  const out = []
  for (const K of gains) {
    const means = fixedGainFilter(data.ys, K)
    let sum = 0
    for (let t = skip; t < T; t++) sum += (data.xs[t + 1] - means[t]) * (data.xs[t + 1] - means[t])
    out.push({K, mse: sum / (T - skip)})
  }
  return out
}

// ------------------------------------------------------------ diagnostics

// The root-mean-square distance, over the time steps, between two series.
export function rmsDistance(a, b) {
  let sum = 0
  for (let t = 0; t < a.length; t++) sum += (a[t] - b[t]) * (a[t] - b[t])
  return Math.sqrt(sum / a.length)
}

// How many of the true values lie within 1.96 standard deviations of the
// filter's mean.
export function coverage(means, variances, truth) {
  let inside = 0
  for (let t = 0; t < means.length; t++) {
    if (Math.abs(truth[t] - means[t]) <= 1.96 * Math.sqrt(variances[t])) inside++
  }
  return inside
}

// The innovations of a filter divided by the standard deviations it gives
// them. For the right model these are independent standard normals.
export function normalizedInnovations(innovations, innovationVariances) {
  const out = []
  for (let t = 0; t < innovations.length; t++) out.push(innovations[t] / Math.sqrt(innovationVariances[t]))
  return out
}

// Two summaries of a series z that should be white noise with variance 1:
// the mean of z_t^2, and the correlation of z_t with z_{t-1} taken about
// zero, sum z_t z_{t-1} / sum z_t^2.
export function whitenessStats(z) {
  let squares = 0, products = 0
  for (let t = 0; t < z.length; t++) {
    squares += z[t] * z[t]
    if (t > 0) products += z[t] * z[t - 1]
  }
  return {meanSquare: squares / z.length, lagOne: products / squares}
}

// What a filter that assumes step variance qAssumed does in the random-walk
// model whose steps really have variance q, once it has settled: its gain,
// the variance it reports, the mean squared error it really has
// (fixedGainError at its gain), the innovation variance it reports and the
// real one.
export function mismatchSteady(q, r, qAssumed) {
  const gain = steadyGain(qAssumed, r)
  const reported = steadyVariance(qAssumed, r)
  const actual = fixedGainError(gain, q, r)
  return {gain, reported, actual, reportedInnovation: reported + qAssumed + r, actualInnovation: actual + q + r}
}

// ------------------------------------------------------ small matrix algebra

// Matrices are arrays of rows; vectors are plain arrays.

export function matMul(A, B) {
  const out = []
  for (let i = 0; i < A.length; i++) {
    const row = []
    for (let j = 0; j < B[0].length; j++) {
      let sum = 0
      for (let k = 0; k < B.length; k++) sum += A[i][k] * B[k][j]
      row.push(sum)
    }
    out.push(row)
  }
  return out
}

export function matVec(A, v) {
  const out = []
  for (let i = 0; i < A.length; i++) {
    let sum = 0
    for (let k = 0; k < v.length; k++) sum += A[i][k] * v[k]
    out.push(sum)
  }
  return out
}

export function transpose(A) {
  const out = []
  for (let j = 0; j < A[0].length; j++) {
    const row = []
    for (let i = 0; i < A.length; i++) row.push(A[i][j])
    out.push(row)
  }
  return out
}

export function matAdd(A, B, sign = 1) {
  const out = []
  for (let i = 0; i < A.length; i++) {
    const row = []
    for (let j = 0; j < A[0].length; j++) row.push(A[i][j] + sign * B[i][j])
    out.push(row)
  }
  return out
}

// The inverse of a small square matrix, by Gauss-Jordan elimination with
// partial pivoting.
export function matInverse(A) {
  const n = A.length
  const M = []
  for (let i = 0; i < n; i++) {
    const row = A[i].slice()
    for (let j = 0; j < n; j++) {
      if (i === j) row.push(1)
      else row.push(0)
    }
    M.push(row)
  }
  for (let col = 0; col < n; col++) {
    let pivot = col
    for (let i = col + 1; i < n; i++) {
      if (Math.abs(M[i][col]) > Math.abs(M[pivot][col])) pivot = i
    }
    const swap = M[col]
    M[col] = M[pivot]
    M[pivot] = swap
    const scale = M[col][col]
    for (let j = 0; j < 2 * n; j++) M[col][j] /= scale
    for (let i = 0; i < n; i++) {
      if (i === col) continue
      const factor = M[i][col]
      for (let j = 0; j < 2 * n; j++) M[i][j] -= factor * M[col][j]
    }
  }
  const out = []
  for (let i = 0; i < n; i++) out.push(M[i].slice(n))
  return out
}

// ------------------------------------------------- the matrix Kalman filter

// The Kalman filter for x_t = A x_{t-1} + N(0, Q), y_t = H x_t + N(0, R),
// started from x_0 ~ N(m0, P0). `ys` is an array of observation vectors.
// For each t: the predicted mean and covariance (predictedMeans,
// predictedCovariances), the innovation y_t - H m_t^- and its covariance S_t,
// the gain K_t, and the mean m_t and covariance P_t given y_{1:t}.
export function matrixKalmanFilter(ys, model) {
  const {A, H, Q, R} = model
  const At = transpose(A), Ht = transpose(H)
  const identity = []
  for (let i = 0; i < A.length; i++) {
    const row = new Array(A.length).fill(0)
    row[i] = 1
    identity.push(row)
  }
  let m = model.m0.slice()
  let P = model.P0
  const means = [], covariances = [], predictedMeans = [], predictedCovariances = []
  const innovations = [], innovationCovariances = [], gains = []
  for (const y of ys) {
    // Predict.
    const mMinus = matVec(A, m)
    const PMinus = matAdd(matMul(matMul(A, P), At), Q)
    // Update.
    const predictedReading = matVec(H, mMinus)
    const innovation = []
    for (let i = 0; i < y.length; i++) innovation.push(y[i] - predictedReading[i])
    const S = matAdd(matMul(matMul(H, PMinus), Ht), R)
    const K = matMul(matMul(PMinus, Ht), matInverse(S))
    const correction = matVec(K, innovation)
    m = []
    for (let i = 0; i < mMinus.length; i++) m.push(mMinus[i] + correction[i])
    P = matMul(matAdd(identity, matMul(K, H), -1), PMinus)
    predictedMeans.push(mMinus)
    predictedCovariances.push(PMinus)
    innovations.push(innovation)
    innovationCovariances.push(S)
    gains.push(K)
    means.push(m)
    covariances.push(P)
  }
  return {means, covariances, predictedMeans, predictedCovariances, innovations, innovationCovariances, gains}
}

// The position-velocity model of the chapter, with one time unit per step:
// the state is (position, velocity),
//   position_t = position_{t-1} + velocity_{t-1},
//   velocity_t = velocity_{t-1} + V_t,   V_t ~ N(0, q),
// and only the position is measured, Y_t = position_t + W_t, W_t ~ N(0, r).
// It starts at position 0 with a velocity drawn from N(0, v0).
export function trackingModel(q, r, v0 = 0.25) {
  return {
    A: [[1, 1], [0, 1]],
    H: [[1, 0]],
    Q: [[0, 0], [0, q]],
    R: [[r]],
    m0: [0, 0],
    P0: [[0, 0], [0, v0]]
  }
}

// T + 1 standard normals for the velocity (the first one for the starting
// velocity) and T for the sensor errors.
export function trackingNoise(rng, T) {
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const start = gaussian()
  const kicks = [], errors = []
  for (let t = 0; t < T; t++) {
    kicks.push(gaussian())
    errors.push(gaussian())
  }
  return {start, kicks, errors}
}

// One path of trackingModel from trackingNoise's normals: positions[0..T],
// velocities[0..T], and the readings ys[0..T-1] (ys[t - 1] is y_t).
export function trackingData(noise, q, r, v0 = 0.25) {
  const positions = [0], velocities = [Math.sqrt(v0) * noise.start], ys = []
  for (let t = 0; t < noise.kicks.length; t++) {
    positions.push(positions[t] + velocities[t])
    velocities.push(velocities[t] + Math.sqrt(q) * noise.kicks[t])
    ys.push(positions[t + 1] + Math.sqrt(r) * noise.errors[t])
  }
  return {positions, velocities, ys}
}

// The matrix filter on a trackingData path, unpacked for drawing: at each t
// the mean and variance of the position and of the velocity given y_{1:t}.
export function trackingFilter(ys, q, r, v0 = 0.25) {
  const observations = []
  for (const y of ys) observations.push([y])
  const run = matrixKalmanFilter(observations, trackingModel(q, r, v0))
  const position = [], velocity = [], positionVariance = [], velocityVariance = []
  for (let t = 0; t < ys.length; t++) {
    position.push(run.means[t][0])
    velocity.push(run.means[t][1])
    positionVariance.push(run.covariances[t][0][0])
    velocityVariance.push(run.covariances[t][1][1])
  }
  return {position, velocity, positionVariance, velocityVariance}
}

// The covariance the tracking filter settles to, found by running the
// covariance recursion (which does not use the readings) for `steps` steps.
export function trackingSteady(q, r, steps = 2000) {
  const observations = new Array(steps).fill([0])
  const run = matrixKalmanFilter(observations, trackingModel(q, r))
  return {covariance: run.covariances[steps - 1], gain: [run.gains[steps - 1][0][0], run.gains[steps - 1][1][0]]}
}

// ------------------------------------------------------- a nonlinear sensor

// The sensor of the nonlinear example: it reads x^2 / 20.
export function squareSensor(x) {
  return x * x / 20
}

// The density of X given one reading y of squareSensor(X) + N(0, r), for the
// prior X ~ N(m, P), on `count` evenly spaced points of [lo, hi] (midpoint
// rule). Returns the points, the prior and posterior densities there, and
// the posterior's mean and variance.
export function squarePosterior(m, P, y, r, lo, hi, count = 400) {
  const h = (hi - lo) / count
  const xs = [], prior = [], posterior = []
  let total = 0
  for (let i = 0; i < count; i++) {
    const x = lo + (i + 0.5) * h
    const p = Math.exp(-(x - m) * (x - m) / (2 * P)) / Math.sqrt(2 * Math.PI * P)
    const residual = y - squareSensor(x)
    const w = p * Math.exp(-residual * residual / (2 * r))
    xs.push(x)
    prior.push(p)
    posterior.push(w)
    total += w * h
  }
  let mean = 0
  for (let i = 0; i < count; i++) {
    posterior[i] /= total
    mean += xs[i] * posterior[i] * h
  }
  let variance = 0
  for (let i = 0; i < count; i++) variance += (xs[i] - mean) * (xs[i] - mean) * posterior[i] * h
  return {xs, prior, posterior, mean, variance}
}

// One update of the extended Kalman filter for the square sensor: the sensor
// is replaced by its tangent line at the predicted mean m, whose slope is
// m / 10, and the scalar Kalman update is applied to that linear sensor.
export function extendedUpdate(m, P, y, r) {
  const slope = m / 10
  const S = slope * slope * P + r
  const K = P * slope / S
  return {slope, gain: K, mean: m + K * (y - squareSensor(m)), variance: (1 - K * slope) * P}
}

// ------------------------------------------------ the ensemble Kalman filter

// The ensemble Kalman filter for the random-walk model, with n members all
// started at X_0 = 0. At each step every member takes its own random step;
// the gain K = P / (P + r) uses the sample variance P of the members (with
// divisor n - 1); and each member x moves to x + K (y + w - x), where w is
// its own N(0, r) draw when `perturb` is true (the default) and 0 otherwise.
// Returns per step: the members' mean and sample variance after the update,
// and the gain.
export function ensembleKalmanFilter(rng, ys, q, r, options) {
  const n = options.n
  const perturb = options.perturb ?? true
  const gaussian = globalThis.VM.sampling.gaussianRandom(rng)
  const sdStep = Math.sqrt(q), sdSensor = Math.sqrt(r)
  const xs = new Float64Array(n)
  const means = [], variances = [], gains = []
  for (const y of ys) {
    let mean = 0
    for (let i = 0; i < n; i++) {
      xs[i] += sdStep * gaussian()
      mean += xs[i] / n
    }
    let P = 0
    for (let i = 0; i < n; i++) P += (xs[i] - mean) * (xs[i] - mean) / (n - 1)
    const K = P / (P + r)
    let newMean = 0
    for (let i = 0; i < n; i++) {
      let target = y
      if (perturb) target += sdSensor * gaussian()
      xs[i] += K * (target - xs[i])
      newMean += xs[i] / n
    }
    let newP = 0
    for (let i = 0; i < n; i++) newP += (xs[i] - newMean) * (xs[i] - newMean) / (n - 1)
    means.push(newMean)
    variances.push(newP)
    gains.push(K)
  }
  return {means, variances, gains}
}

// The variance of a very large ensemble that is updated without perturbing
// the readings: P -> (1 - K)^2 (P + q) with K = (P + q) / (P + q + r),
// started from P0 = 0. Returns P_1, ..., P_T.
export function unperturbedSpread(q, r, T) {
  const out = []
  let P = 0
  for (let t = 0; t < T; t++) {
    const Pminus = P + q
    const K = Pminus / (Pminus + r)
    P = (1 - K) * (1 - K) * Pminus
    out.push(P)
  }
  return out
}

// ----------------------------------------------------------------- studies

// Sample sizes from 10 to max, about perDecade per decade, rounded to
// integers.
export function checkpoints(max, perDecade = 4) {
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

// The ensemble filter's error against a reference (the Kalman filter's
// means) at each n in counts: over `runs` independent ensembles on the same
// readings, the RMS of rmsDistance(ensemble means, reference), and its 10%
// and 90% quantiles (lo, hi).
export function ensembleErrors(rng, ys, q, r, reference, counts, runs, options = {}) {
  const points = []
  for (const n of counts) {
    const errors = []
    let sumSquares = 0
    for (let run = 0; run < runs; run++) {
      const e = rmsDistance(ensembleKalmanFilter(rng, ys, q, r, {...options, n}).means, reference)
      errors.push(e)
      sumSquares += e * e
    }
    errors.sort((a, b) => a - b)
    points.push({n, error: Math.sqrt(sumSquares / runs), lo: quantile(errors, 0.1), hi: quantile(errors, 0.9)})
  }
  return points
}

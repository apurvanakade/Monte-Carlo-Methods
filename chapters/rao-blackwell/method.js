/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The simulation of the Rao-Blackwell appendix, as plain functions of numbers
// and a seeded rng: two unbiased estimators of the endpoint of a uniform
// distribution.

// Sample sizes from 10 to max, about perDecade per decade, rounded to
// integers.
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

// The two estimates of theta from n numbers uniform on [0, theta], given
// their sum and their maximum: twice the average, and its Rao-Blackwellization
// E[2 average | maximum] = (n + 1)/n maximum.
export function endpointEstimates(n, sum, max) {
  return {doubledMean: 2 * sum / n, scaledMax: (n + 1) / n * max}
}

function quantile(sorted, q) {
  const pos = (sorted.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
}

// The RMS (error) and the 10% and 90% quantiles (lo, hi) of each list in
// errors, where errors[k] holds the absolute errors at n = counts[k].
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

// The errors of the two estimates of theta = 1 at each n in counts
// (increasing), over `runs` independent runs that add numbers one at a time:
// {doubledMean, scaledMax}, each a list of {n, error, lo, hi}.
export function endpointErrors(rng, counts, runs) {
  const meanErrors = [], maxErrors = []
  for (let k = 0; k < counts.length; k++) {
    meanErrors.push([])
    maxErrors.push([])
  }
  for (let run = 0; run < runs; run++) {
    let sum = 0, max = 0, n = 0
    for (let k = 0; k < counts.length; k++) {
      while (n < counts[k]) {
        const x = rng()
        sum += x
        if (x > max) max = x
        n++
      }
      const estimates = endpointEstimates(n, sum, max)
      meanErrors[k].push(Math.abs(estimates.doubledMean - 1))
      maxErrors[k].push(Math.abs(estimates.scaledMax - 1))
    }
  }
  return {doubledMean: errorSummary(counts, meanErrors), scaledMax: errorSummary(counts, maxErrors)}
}

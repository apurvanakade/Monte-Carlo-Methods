/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the rejection samplers against the chapter's formulas, with fixed
// seeds and the installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import { targets, boxProposals, acceptedStats, acceptedValues, trialCounts, normalDensity, laplaceDensity, laplaceConstant,
  laplaceProposals, normalFromExponentials, normalTail, laplaceProductRate, normalProductRate, dimensionStudy,
  tangentEnvelope, envelopeLog, sampleEnvelope, adaptiveRejection } from './method.js'

const VM = loadVM()

// The midpoint rule with m cells, for checking integrals.
function midpoint(f, a, b, m) {
  let sum = 0
  for (let i = 0; i < m; i++) sum += f(a + (b - a) * (i + 0.5) / m)
  return sum * (b - a) / m
}

// Whether a binomial proportion `rate` over n trials is within 4 standard
// errors of its probability p.
function nearProportion(rate, p, n) {
  return Math.abs(rate - p) < 4 * Math.sqrt(p * (1 - p) / n)
}

test('targets: each is a density with the stated maximum, mean and variance', () => {
  for (const key of Object.keys(targets)) {
    const g = targets[key]
    // The midpoint rule is accurate to O(h^2) for the polynomials and
    // O(h^(3/2)) at the semicircle's square-root ends: under 1e-5 at 20,000 cells.
    const moment = k => midpoint(x => x ** k * g.f(x), g.a, g.b, 20000)
    assert.ok(Math.abs(moment(0) - 1) < 1e-5, `${key} integrates to 1`)
    assert.ok(Math.abs(moment(1) - g.mean) < 1e-5, `${key} mean`)
    assert.ok(Math.abs(moment(2) - g.mean ** 2 - g.variance) < 1e-5, `${key} variance`)
    let max = 0
    for (let i = 0; i <= 6400; i++) max = Math.max(max, g.f(g.a + (g.b - g.a) * i / 6400))
    assert.ok(Math.abs(max - g.max) < 1e-9, `${key} maximum`)
    assert.equal(g.f(g.a - 0.1), 0)
    assert.equal(g.f(g.b + 0.1), 0)
  }
})

test('boxProposals: points fill the box, prefix sums match, and a taller box stretches the same points', () => {
  const g = targets.beta24
  const n = 2000
  const s = boxProposals(VM.sampling.seededRandom(3), g, g.max, n)
  let count = 0, sumX = 0, sumX2 = 0
  for (let i = 0; i < n; i++) {
    assert.ok(s.xs[i] >= g.a && s.xs[i] < g.b && s.ys[i] >= 0 && s.ys[i] < g.max)
    assert.equal(s.accepted[i], s.ys[i] <= g.f(s.xs[i]))
    if (s.accepted[i]) {
      count++
      sumX += s.xs[i]
      sumX2 += s.xs[i] ** 2
    }
  }
  assert.equal(s.count[n], count)
  assert.ok(Math.abs(s.sumX[n] - sumX) < 1e-9 && Math.abs(s.sumX2[n] - sumX2) < 1e-9)
  assert.equal(acceptedValues(s, n).length, count)
  assert.deepEqual(boxProposals(VM.sampling.seededRandom(3), g, g.max, n), s)
  // The same seed with a box twice as tall: each x is unchanged and each y
  // doubles, so no new point can fall under the graph.
  const tall = boxProposals(VM.sampling.seededRandom(3), g, 2 * g.max, n)
  for (let i = 0; i < n; i++) {
    assert.equal(tall.xs[i], s.xs[i])
    assert.equal(tall.ys[i], 2 * s.ys[i])
  }
  assert.ok(tall.count[n] <= s.count[n])
})

test('boxProposals: the acceptance rate is 1 / (box area) and the accepted x follow the target', () => {
  const n = 20000
  for (const key of Object.keys(targets)) {
    const g = targets[key]
    const s = boxProposals(VM.sampling.seededRandom(7), g, g.max, n)
    const stats = acceptedStats(s.count[n], s.sumX[n], s.sumX2[n], n)
    // P(accept) = (area under the density) / (area of the box) = 1 / (max (b - a)).
    assert.ok(nearProportion(stats.rate, 1 / (g.max * (g.b - g.a)), n), `${key} rate ${stats.rate}`)
    // The mean of K accepted points is within 4 standard errors of the
    // target's mean, and their variance within 10% of the target's.
    assert.ok(Math.abs(stats.mean - g.mean) < 4 * Math.sqrt(g.variance / stats.accepted), `${key} mean ${stats.mean}`)
    assert.ok(Math.abs(stats.variance / g.variance - 1) < 0.1, `${key} variance ${stats.variance}`)
  }
  // A probability of the target, not only its moments: under the triangle
  // density P(X < 1/4) is the integral of 4x over [0, 1/4], which is 1/8.
  const s = boxProposals(VM.sampling.seededRandom(7), targets.triangle, 2, n)
  const kept = acceptedValues(s, n)
  let below = 0
  for (const x of kept) {
    if (x < 0.25) below++
  }
  assert.ok(nearProportion(below / kept.length, 1 / 8, kept.length))
})

test('boxProposals: a box shorter than the density samples the clipped density, and accepts less than 1 / (box area)', () => {
  // Triangle with c = 1: the region under min(f, 1) has area 3/4, so 3/4 of
  // the proposals are accepted (the formula 1 / (c (b - a)) would say all of
  // them), and the accepted x have density min(f, 1) / (3/4), which puts
  // (1/2) / (3/4) = 2/3 of them on the flat top [1/4, 3/4]; the triangle
  // itself puts 3/4 there.
  const n = 20000
  const s = boxProposals(VM.sampling.seededRandom(9), targets.triangle, 1, n)
  assert.ok(nearProportion(s.count[n] / n, 3 / 4, n))
  const kept = acceptedValues(s, n)
  let middle = 0
  for (const x of kept) {
    if (x >= 0.25 && x < 0.75) middle++
  }
  assert.ok(nearProportion(middle / kept.length, 2 / 3, kept.length))
  assert.ok(!nearProportion(middle / kept.length, 3 / 4, kept.length))
})

test('trialCounts: geometric with mean 1 / q and variance (1 - q) / q^2, and uncorrelated with the accepted x', () => {
  assert.deepEqual(trialCounts([false, true, true, false, false, true, false]), [2, 1, 3])
  // Beta(2, 4) target: q = 64/135. The trials per sample are i.i.d. geometric.
  const g = targets.beta24
  const n = 60000
  const s = boxProposals(VM.sampling.seededRandom(11), g, g.max, n)
  const trials = trialCounts(s.accepted)
  const kept = acceptedValues(s, n)
  assert.equal(trials.length, kept.length)
  const q = 64 / 135
  const t = VM.distributions.sampleStats(trials)
  assert.ok(Math.abs(t.mean - 1 / q) < 4 * Math.sqrt((1 - q) / (q * q) / t.n), `mean ${t.mean}`)
  assert.ok(Math.abs(t.variance / ((1 - q) / (q * q)) - 1) < 0.05, `variance ${t.variance}`)
  // The number of trials is independent of the accepted value, so their
  // sample correlation is within 4 / sqrt(K) of zero.
  const x = VM.distributions.sampleStats(kept)
  let cov = 0
  for (let k = 0; k < kept.length; k++) cov += (trials[k] - t.mean) * (kept[k] - x.mean)
  const correlation = cov / (kept.length - 1) / (t.sd * x.sd)
  assert.ok(Math.abs(correlation) < 4 / Math.sqrt(kept.length), `correlation ${correlation}`)
})

test('laplaceConstant: M(rate) Laplace touches the normal at |x| = rate and lies above it elsewhere; rate 1 is best', () => {
  // The closed forms the chapter quotes.
  assert.ok(Math.abs(laplaceConstant(1) - Math.sqrt(2 * Math.E / Math.PI)) < 1e-12)
  assert.ok(Math.abs(1 / laplaceConstant(1) - 0.7602) < 5e-5)
  assert.ok(Math.abs(laplaceConstant(0.5) - 1.8082) < 5e-5)
  assert.ok(Math.abs(laplaceConstant(2) - 2.9478) < 5e-5)
  for (const rate of [0.5, 1, 1.7, 2]) {
    const M = laplaceConstant(rate)
    assert.ok(Math.abs(M * laplaceDensity(rate, rate) - normalDensity(rate)) < 1e-12)
    for (let i = -800; i <= 800; i++) {
      const x = i / 100
      assert.ok(M * laplaceDensity(x, rate) >= normalDensity(x) - 1e-15, `rate ${rate}, x ${x}`)
    }
    assert.ok(M >= laplaceConstant(1))
  }
  // Both are densities.
  assert.ok(Math.abs(midpoint(normalDensity, -10, 10, 20000) - 1) < 1e-9)
  assert.ok(Math.abs(midpoint(x => laplaceDensity(x, 2), 0, 20, 20000) - 0.5) < 1e-6)
})

test('laplaceProposals: acceptance rate 1 / M, accepted x standard normal, and equal seeds rescale the same points', () => {
  const n = 20000
  for (const rate of [0.5, 1, 2]) {
    const s = laplaceProposals(VM.sampling.seededRandom(13), rate, n)
    const stats = acceptedStats(s.count[n], s.sumX[n], s.sumX2[n], n)
    assert.ok(nearProportion(stats.rate, 1 / laplaceConstant(rate), n), `rate ${rate}: ${stats.rate}`)
    // Mean 0 and variance 1; the sample variance of K normals has standard
    // error sqrt(2 / K).
    assert.ok(Math.abs(stats.mean) < 4 / Math.sqrt(stats.accepted))
    assert.ok(Math.abs(stats.variance - 1) < 4 * Math.sqrt(2 / stats.accepted), `rate ${rate}: variance ${stats.variance}`)
    for (let i = 0; i < n; i++) assert.ok(s.ys[i] <= s.M * laplaceDensity(s.xs[i], rate))
    // P(|X| < 1) = 0.6827 for a standard normal.
    let inside = 0
    const kept = acceptedValues(s, n)
    for (const x of kept) {
      if (Math.abs(x) < 1) inside++
    }
    assert.ok(nearProportion(inside / kept.length, 0.6827, kept.length))
  }
  const one = laplaceProposals(VM.sampling.seededRandom(13), 1, 200)
  const two = laplaceProposals(VM.sampling.seededRandom(13), 2, 200)
  for (let i = 0; i < 200; i++) assert.ok(Math.abs(one.xs[i] - 2 * two.xs[i]) < 1e-12)
})

test('normalFromExponentials: standard normal samples at sqrt(2e / pi) attempts each', () => {
  const n = 50000
  const r = normalFromExponentials(VM.sampling.seededRandom(17), n)
  const s = VM.distributions.sampleStats(r.samples)
  assert.equal(s.n, n)
  assert.ok(Math.abs(s.mean) < 4 / Math.sqrt(n))
  assert.ok(Math.abs(s.variance - 1) < 4 * Math.sqrt(2 / n))
  // Each attempt succeeds with probability q = sqrt(pi / (2e)) = 0.7602.
  assert.ok(nearProportion(n / r.attempts, Math.sqrt(Math.PI / (2 * Math.E)), r.attempts))
  // The fourth moment of a standard normal is 3 (standard error sqrt(96 / n)).
  let fourth = 0
  for (const x of r.samples) fourth += x ** 4
  assert.ok(Math.abs(fourth / n - 3) < 4 * Math.sqrt(96 / n))
})

test('normalTail: samples exceed a, have the conditional mean, and are accepted at the predicted rate', () => {
  const a = 4, n = 50000
  const r = normalTail(VM.sampling.seededRandom(19), a, n)
  for (const x of r.samples) assert.ok(x > a)
  // P(accept) = a exp(a^2 / 2) sqrt(2 pi) P(X > a), which is 0.9466 at a = 4.
  const tail = 1 - VM.distributions.normalCdf(a)
  const q = a * Math.exp(a * a / 2) * Math.sqrt(2 * Math.PI) * tail
  assert.ok(Math.abs(q - 0.9466) < 5e-5)
  assert.ok(nearProportion(n / r.attempts, q, r.attempts))
  // E[X | X > a] = phi(a) / P(X > a); the conditional sd is below 1 / a.
  const mean = VM.distributions.sampleStats(r.samples).mean
  assert.ok(Math.abs(mean - normalDensity(a) / tail) < 4 / (a * Math.sqrt(n)), `mean ${mean}`)
})

test('product targets: the acceptance rate is 1 / M^d', () => {
  const n = 40000
  for (const d of [1, 3, 6]) {
    assert.ok(nearProportion(laplaceProductRate(VM.sampling.seededRandom(23), d, n), laplaceConstant(1) ** -d, n), `laplace d = ${d}`)
    assert.ok(nearProportion(normalProductRate(VM.sampling.seededRandom(29), d, n, 1.5), 1.5 ** -d, n), `normal d = ${d}`)
  }
  // sigma = 1 proposes from the target itself: everything is accepted.
  assert.equal(normalProductRate(VM.sampling.seededRandom(1), 5, 1000, 1), 1)
  const study = dimensionStudy(VM.sampling.seededRandom(31), [1, 2, 4], n, "normal", 1.1)
  assert.deepEqual(study.map(p => p.d), [1, 2, 4])
  for (const p of study) {
    assert.ok(Math.abs(p.exact - 1.1 ** -p.d) < 1e-12)
    assert.ok(nearProportion(p.rate, p.exact, n))
  }
  assert.ok(Math.abs(dimensionStudy(VM.sampling.seededRandom(31), [2], 100, "laplace")[0].exact - Math.PI / (2 * Math.E)) < 1e-12)
})

const logNormal = x => -x * x / 2
const dlogNormal = x => -x

test('tangentEnvelope: tangents at ±1 give the Laplace envelope, and the envelope lies above the density', () => {
  // The tangents to -x^2/2 at ±1 are 1/2 - |x|, so the envelope is
  // exp(1/2 - |x|), of area 2 sqrt(e): sqrt(2 pi) times M(1) Laplace(1).
  const two = tangentEnvelope([1, -1], logNormal, dlogNormal)
  assert.ok(Math.abs(two.area - 2 * Math.sqrt(Math.E)) < 1e-12)
  assert.equal(two.pieces.length, 2)
  assert.ok(Math.abs(two.pieces[0].hi) < 1e-12)
  for (let i = -60; i <= 60; i++) {
    const x = i / 10
    assert.ok(Math.abs(envelopeLog(two, x) - (0.5 - Math.abs(x))) < 1e-12)
    assert.ok(Math.abs(Math.exp(envelopeLog(two, x)) - Math.sqrt(2 * Math.PI) * laplaceConstant(1) * laplaceDensity(x, 1)) < 1e-12)
  }
  // More tangents: still above the density, pieces tile the line, the masses
  // match a numerical integral, and the area only shrinks.
  const five = tangentEnvelope([-1, 1, 0.3, -2.2, 1.9], logNormal, dlogNormal)
  assert.ok(five.area < two.area && five.area > Math.sqrt(2 * Math.PI))
  assert.equal(five.pieces[0].lo, -Infinity)
  assert.equal(five.pieces[4].hi, Infinity)
  for (let j = 0; j + 1 < 5; j++) assert.equal(five.pieces[j].hi, five.pieces[j + 1].lo)
  for (let i = -800; i <= 800; i++) assert.ok(envelopeLog(five, i / 100) >= logNormal(i / 100) - 1e-12)
  assert.ok(Math.abs(midpoint(x => Math.exp(envelopeLog(five, x)), -40, 40, 400000) - five.area) < 1e-6)
})

test('sampleEnvelope: draws follow the envelope density', () => {
  const envelope = tangentEnvelope([-1, 1, 0.3, -2.2, 1.9], logNormal, dlogNormal)
  const rng = VM.sampling.seededRandom(37)
  const n = 40000
  // The fraction of draws in each piece is the piece's share of the area,
  // and so is the fraction below 0.5 (a point inside a piece).
  const counts = [0, 0, 0, 0, 0]
  let below = 0
  for (let i = 0; i < n; i++) {
    const x = sampleEnvelope(rng, envelope)
    for (let j = 0; j < 5; j++) {
      if (x >= envelope.pieces[j].lo && x < envelope.pieces[j].hi) counts[j]++
    }
    if (x < 0.5) below++
  }
  for (let j = 0; j < 5; j++) assert.ok(nearProportion(counts[j] / n, envelope.pieces[j].mass / envelope.area, n), `piece ${j}`)
  const share = midpoint(x => Math.exp(envelopeLog(envelope, x)), -40, 0.5, 400000) / envelope.area
  assert.ok(nearProportion(below / n, share, n))
})

test('adaptiveRejection: standard normal samples, with few rejections', () => {
  const n = 20000
  const r = adaptiveRejection(VM.sampling.seededRandom(41), logNormal, dlogNormal, [-1, 1], n)
  assert.equal(r.samples.length, n)
  assert.equal(r.rejected.length, r.rejectedAt.length)
  const s = VM.distributions.sampleStats(r.samples)
  assert.ok(Math.abs(s.mean) < 4 / Math.sqrt(n))
  assert.ok(Math.abs(s.variance - 1) < 4 * Math.sqrt(2 / n), `variance ${s.variance}`)
  let inside = 0
  for (const x of r.samples) {
    if (Math.abs(x) < 1) inside++
  }
  assert.ok(nearProportion(inside / n, 0.6827, n))
  // The fixed Laplace envelope rejects a fraction 1 - 0.7602 of its
  // proposals, about 0.3155 n per n samples; the adaptive one must do far
  // better, and each rejection it does make tightens the envelope.
  assert.ok(r.rejected.length < 0.01 * n, `${r.rejected.length} rejections`)
  const points = [-1, 1]
  let area = tangentEnvelope(points, logNormal, dlogNormal).area
  for (const x of r.rejected) {
    points.push(x)
    const next = tangentEnvelope(points, logNormal, dlogNormal).area
    assert.ok(next < area)
    area = next
  }
  // The numbers the page quotes for its seed.
  const page = adaptiveRejection(VM.sampling.seededRandom(3), logNormal, dlogNormal, [-1, 1], 1000)
  assert.equal(page.rejected.length, 16)
})

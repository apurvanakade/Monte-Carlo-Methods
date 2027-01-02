/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Checks the No-U-Turn Sampler and the page's studies against theory, with
// fixed seeds and the installed mathviz generator.

import test from 'node:test'
import assert from 'node:assert/strict'
import { loadVM } from '../../scripts/load-vm.mjs'
import {
  normalTarget, correlatedTarget, bananaTarget,
  makeState, leapfrog, turnProducts, isUTurn, trajectory,
  naiveTransition, windowTransition, nutsTransition, nutsChain, hmcChain,
  coordinate, moments, essBoth, depthCounts,
  secondMomentStudy, efficiencyStudy,
  initialStepSize, dualAveraging, adaptStepSize
} from './method.js'

const VM = loadVM()
const seeded = seed => VM.sampling.seededRandom(seed)

function close(a, b, tol, message) {
  assert.ok(Math.abs(a - b) < tol, `${message ?? ''} ${a} vs ${b} (tol ${tol})`)
}

// The standard error of the average of a chain's values: sd / sqrt(ESS).
function chainSe(values) {
  let sum = 0, sumSq = 0
  for (const v of values) {
    sum += v
    sumSq += v * v
  }
  const mean = sum / values.length
  const sd = Math.sqrt(sumSq / values.length - mean * mean)
  return sd / Math.sqrt(VM.mcmc.effectiveSampleSize(values, 5000))
}

// The mean and the second moment of coordinate i of a chain are within 4.5
// standard errors of the target's exact mean and variance (all the targets
// here have mean 0, so the second moment is the variance).
function checkMoments(samples, target, i, label) {
  const xs = coordinate(samples, i)
  const squares = xs.map(x => x * x)
  const m = moments(samples, i)
  close(m.mean, target.mean[i], 4.5 * chainSe(xs), `${label}: mean of coordinate ${i}`)
  const second = squares.reduce((a, b) => a + b, 0) / squares.length
  close(second, target.variance[i], 4.5 * chainSe(squares), `${label}: variance of coordinate ${i}`)
}

test('targets: the gradient is the derivative of the potential', () => {
  const targets = [normalTarget([1, 3]), correlatedTarget(0.9), bananaTarget(1, 0.5)]
  const x = [0.7, -1.3]
  for (const target of targets) {
    const g = target.gradient(x)
    for (let i = 0; i < 2; i++) {
      const up = [...x], down = [...x]
      up[i] += 1e-5
      down[i] -= 1e-5
      // Central difference: error O(1e-10).
      close(g[i], (target.potential(up) - target.potential(down)) / 2e-5, 1e-6)
    }
  }
})

test('banana target: the stated variances are those of direct samples', () => {
  // X ~ N(0, a^2), Y | X ~ N(b (X^2 - a^2), 1) can be sampled directly.
  const a = 1, b = 0.5
  const target = bananaTarget(a, b)
  const gaussian = VM.sampling.gaussianRandom(seeded(4))
  const n = 200000
  let sy = 0, syy = 0
  for (let i = 0; i < n; i++) {
    const x = a * gaussian()
    const y = b * (x * x - a * a) + gaussian()
    sy += y
    syy += y * y
  }
  assert.equal(target.variance[1], 1.5)
  // Var(Y^2) is of order 10, so the standard error of the mean of Y^2 is
  // about sqrt(10 / n) = 0.007.
  close(sy / n, 0, 0.02)
  close(syy / n, 1.5, 0.04)
})

test('leapfrog: a step backward undoes a step forward, and the energy error is O(eps^2)', () => {
  const target = bananaTarget(1, 0.5)
  const start = makeState(target, [0.5, -0.2], [0.8, 1.1])
  const there = leapfrog(target, start, 0.1)
  const back = leapfrog(target, there, -0.1)
  assert.equal(there.k, 1)
  assert.equal(back.k, 0)
  for (let i = 0; i < 2; i++) {
    close(back.x[i], start.x[i], 1e-12)
    close(back.v[i], start.v[i], 1e-12)
  }
  // Over a fixed time 1, halving eps divides the energy error by about 4.
  const errorAt = eps => {
    let state = start
    for (let k = 0; k < Math.round(1 / eps); k++) state = leapfrog(target, state, eps)
    return Math.abs(state.H - start.H)
  }
  const ratio = errorAt(0.05) / errorAt(0.025)
  assert.ok(ratio > 3.5 && ratio < 4.5, `ratio ${ratio}`)
})

test('leapfrog on the standard normal follows x0 cos t + v0 sin t', () => {
  const target = normalTarget([1])
  const rows = trajectory(target, [1], [1], 0.001, 2000)
  // Global error O(eps^2) = 1e-6.
  close(rows[1000].x[0], Math.cos(1) + Math.sin(1), 1e-5)
  close(rows[2000].x[0], Math.cos(2) + Math.sin(2), 1e-5)
})

test('the U-turn product is half the derivative of the squared distance from the start', () => {
  const target = correlatedTarget(0.9)
  const eps = 1e-3
  const rows = trajectory(target, [1, -0.5], [0.3, 1.2], eps, 3000)
  for (const k of [500, 1500, 2500]) {
    const derivative = (rows[k + 1].dist2 - rows[k - 1].dist2) / (2 * eps)
    close(2 * rows[k].product, derivative, 1e-3)
  }
})

test('U-turn on the standard normal in one dimension: at the turning point', () => {
  // From x0 = 1, v0 = 1 the exact path is sqrt(2) cos(t - pi/4): the distance
  // from the start grows until t = pi/4, where x = sqrt(2) and v = 0.
  const target = normalTarget([1])
  const eps = 0.001
  const rows = trajectory(target, [1], [1], eps, 2000)
  let first = 0
  for (let k = 1; k < rows.length; k++) {
    if (rows[k].product < 0) {
      first = k
      break
    }
  }
  close(first * eps, Math.PI / 4, 0.003)
  close(rows[first].x[0], Math.SQRT2, 1e-4)
  // isUTurn is symmetric in the two ends of the stretch.
  const start = makeState(target, [1], [1])
  let state = start
  for (let k = 0; k < 900; k++) state = leapfrog(target, state, eps)
  assert.equal(isUTurn(start, state), true)
  const p = turnProducts(start, state)
  assert.ok(p.back > 0 && p.forward < 0)
})

test('the naive sampler does not keep the standard normal: its second moment grows by 1 a step', () => {
  // Exact dynamics in one dimension stop at the turning point, where
  // x^2 = x0^2 + v0^2, so E[x_n^2] = 1 + n. Leapfrog with eps = 0.1 stops up
  // to one step early, a little below that.
  const rows = secondMomentStudy(seeded(11), 1, 0.1, 20, 2000)
  close(rows[0].naive, 1, 0.15)
  assert.ok(rows[10].naive > 9 && rows[10].naive < 12.5, `after 10: ${rows[10].naive}`)
  assert.ok(rows[20].naive > 18 && rows[20].naive < 23.5, `after 20: ${rows[20].naive}`)
  // The No-U-Turn Sampler keeps it at 1: the average of 2000 values of x^2,
  // each with variance 2, has standard error sqrt(2 / 2000) = 0.032.
  for (const t of [5, 10, 20]) close(rows[t].nuts, 1, 0.14)
})

test('window sampler: the stationary moments of the banana target', () => {
  const target = bananaTarget(1, 0.5)
  const rng = seeded(5)
  const gaussian = VM.sampling.gaussianRandom(rng)
  let x = [0, 0]
  const samples = []
  for (let t = 0; t < 40000; t++) {
    const step = windowTransition(target, x, 0.3, 12, gaussian, rng)
    assert.ok(step.k >= -12 && step.k <= 12)
    x = step.x
    samples.push(x)
  }
  checkMoments(samples, target, 0, 'window')
  checkMoments(samples, target, 1, 'window')
})

test('a transition builds 2^depth states around the start, one doubling at a time', () => {
  const target = correlatedTarget(0.9)
  const rng = seeded(8)
  const gaussian = VM.sampling.gaussianRandom(rng)
  let x = [0.3, -0.4]
  const stops = new Set()
  for (let t = 0; t < 300; t++) {
    const step = nutsTransition(target, x, 0.15, gaussian, rng, {record: true})
    stops.add(step.stop)
    // One leapfrog step per state built after the start.
    assert.equal(step.gradients, step.leaves.length - 1)
    const kept = step.stages.filter(s => s.kept)
    assert.equal(kept.length, step.depth)
    // Doubling j adds 2^(j - 1) states, all on one side of what was there.
    let lo = 0, hi = 0
    for (let j = 1; j <= kept.length; j++) {
      const ks = step.leaves.filter(leaf => leaf.stage === j).map(leaf => leaf.k)
      assert.equal(ks.length, 2 ** (j - 1))
      if (kept[j - 1].dir > 0) {
        assert.equal(Math.min(...ks), hi + 1)
        hi = Math.max(...ks)
      } else {
        assert.equal(Math.max(...ks), lo - 1)
        lo = Math.min(...ks)
      }
      assert.equal(hi - lo + 1, 2 ** j)
      assert.deepEqual([kept[j - 1].minus, kept[j - 1].plus], [lo, hi])
    }
    // The chosen state is one of the states kept.
    assert.ok(step.k >= lo && step.k <= hi)
    const chosen = step.leaves.find(leaf => leaf.k === step.k && leaf.stage <= step.depth)
    assert.deepEqual(chosen.x, step.x)
    // A doubling that was thrown away is the last one, and it stopped early.
    if (step.stop === 'inside') {
      const last = step.leaves.filter(leaf => leaf.stage === step.depth + 1)
      assert.ok(last.length >= 1 && last.length <= 2 ** step.depth)
    }
    // A trajectory that stopped by its own U-turn makes one, and no
    // trajectory kept earlier did.
    const byK = new Map()
    for (const leaf of step.leaves) {
      if (leaf.stage <= step.depth) byK.set(leaf.k, leaf)
    }
    if (step.stop === 'uturn') assert.equal(isUTurn(byK.get(lo), byK.get(hi)), true)
    if (step.stop === 'inside') assert.equal(isUTurn(byK.get(lo), byK.get(hi)), false)
    x = step.x
  }
  assert.ok(stops.has('uturn') && stops.has('inside'))
})

test('every state of a trajectory rebuilds the same trajectory, with the coin flips that spell its position in binary', () => {
  // The property the sampler's validity rests on. Take the states kept by a
  // transition, in time order, at positions 0, ..., 2^depth - 1. Start again
  // from the state at position q with its own momentum. Doubling j goes
  // backward exactly when bit j - 1 of q is 1; with those flips, and then
  // the flip that ended the original transition, the transition must keep
  // the same states and stop for the same reason.
  for (const [target, eps, seed] of [[correlatedTarget(0.9), 0.15, 9], [bananaTarget(1, 0.5), 0.25, 10], [normalTarget([1, 3]), 0.3, 12]]) {
    const rng = seeded(seed)
    const gaussian = VM.sampling.gaussianRandom(rng)
    let x = [0.2, 0.1]
    let checked = 0
    for (let t = 0; t < 40; t++) {
      const step = nutsTransition(target, x, eps, gaussian, rng, {record: true})
      x = step.x
      if (step.depth === 0) continue
      const kept = step.leaves.filter(leaf => leaf.stage <= step.depth).sort((a, b) => a.k - b.k)
      assert.equal(kept.length, 2 ** step.depth)
      for (let q = 0; q < kept.length; q++) {
        const directions = []
        for (let j = 0; j < step.depth; j++) {
          if ((q >> j) & 1) directions.push(-1)
          else directions.push(1)
        }
        // The doubling that was tried last and thrown away, if any.
        if (step.stop === 'inside') directions.push(step.stages[step.depth].dir)
        const again = nutsTransition(target, kept[q].x, eps, gaussian, rng,
          {record: true, momentum: kept[q].v, directions, maxDepth: directions.length})
        assert.equal(again.depth, step.depth, `depth from position ${q}`)
        if (step.stop !== 'depth') assert.equal(again.stop, step.stop, `stop from position ${q}`)
        const keptAgain = again.leaves.filter(leaf => leaf.stage <= again.depth).sort((a, b) => a.k - b.k)
        assert.equal(keptAgain[0].k + q, 0)
        for (let i = 0; i < kept.length; i++) {
          for (let c = 0; c < 2; c++) {
            // Leapfrog is reversible up to rounding.
            close(keptAgain[i].x[c], kept[i].x[c], 1e-8)
            close(keptAgain[i].v[c], kept[i].v[c], 1e-8)
          }
        }
        checked++
      }
    }
    assert.ok(checked > 100)
  }
})

test('the exact choice draws a state with probability proportional to exp(-H)', () => {
  // One fixed trajectory (momentum and coin flips given), with a large step
  // so that the weights differ; the choice is repeated 40,000 times.
  const target = correlatedTarget(0.9)
  const rng = seeded(14)
  const gaussian = VM.sampling.gaussianRandom(rng)
  const options = {record: true, momentum: [0.9, -0.6], directions: [1, -1, 1, -1, 1, 1, 1, 1, 1, 1], select: 'exact'}
  const first = nutsTransition(target, [0.4, 0.8], 0.5, gaussian, rng, options)
  assert.ok(first.depth >= 2)
  const kept = first.leaves.filter(leaf => leaf.stage <= first.depth)
  let total = 0
  for (const leaf of kept) total += Math.exp(-leaf.H)
  const counts = new Map()
  const n = 40000
  for (let i = 0; i < n; i++) {
    const step = nutsTransition(target, [0.4, 0.8], 0.5, gaussian, rng, options)
    counts.set(step.k, (counts.get(step.k) ?? 0) + 1)
  }
  let spread = 0
  for (const leaf of kept) {
    const p = Math.exp(-leaf.H) / total
    spread = Math.max(spread, p)
    // A binomial frequency: within 4.5 standard errors.
    close((counts.get(leaf.k) ?? 0) / n, p, 4.5 * Math.sqrt(p * (1 - p) / n) + 1e-9, `state ${leaf.k}`)
  }
  // The weights are not all equal, so this is not a test of a uniform draw.
  assert.ok(spread > 1.2 / kept.length)
})

test('No-U-Turn Sampler: stationary moments on normal targets of several dimensions and scales', () => {
  const cases = [
    // One dimension, a small step and a large one: at eps = 1.5 the energy
    // errors are large and the weights exp(-H) do real work.
    {target: normalTarget([1]), eps: 0.3, n: 30000, seed: 1, check: [0]},
    {target: normalTarget([1]), eps: 1.5, n: 30000, seed: 2, check: [0]},
    {target: normalTarget([0.1]), eps: 0.05, n: 20000, seed: 3, check: [0]},
    {target: normalTarget([1, 8]), eps: 0.25, n: 20000, seed: 4, check: [0, 1]},
    {target: normalTarget([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), eps: 0.5, n: 20000, seed: 5, check: [0, 4, 9]},
    {target: normalTarget(new Array(20).fill(1)), eps: 0.8, n: 20000, seed: 6, check: [0, 19]},
    {target: correlatedTarget(0.9), eps: 0.2, n: 20000, seed: 7, check: [0, 1]}
  ]
  for (const c of cases) {
    for (const select of ['biased', 'exact']) {
      const chain = nutsChain(c.target, new Array(c.target.d).fill(0), c.eps, c.n, seeded(c.seed), {select})
      for (const i of c.check) checkMoments(chain.samples, c.target, i, `d = ${c.target.d}, eps = ${c.eps}, ${select}`)
    }
  }
})

test('No-U-Turn Sampler: the correlation of a correlated normal', () => {
  const chain = nutsChain(correlatedTarget(0.9), [0, 0], 0.2, 30000, seeded(15))
  const products = chain.samples.map(s => s[0] * s[1])
  const mean = products.reduce((a, b) => a + b, 0) / products.length
  close(mean, 0.9, 4.5 * chainSe(products))
})

test('No-U-Turn Sampler: a target that is not normal, and agreement with fixed-L HMC', () => {
  const target = bananaTarget(1, 0.5)
  for (const select of ['biased', 'exact']) {
    const chain = nutsChain(target, [0, 0], 0.25, 60000, seeded(16), {select})
    checkMoments(chain.samples, target, 0, `banana, ${select}`)
    checkMoments(chain.samples, target, 1, `banana, ${select}`)
  }
  // The two samplers agree on an expectation with no symmetry to help:
  // E[X^2 Y] = b E[X^4 - a^2 X^2] = 2 b a^4 = 1.
  const nuts = nutsChain(target, [0, 0], 0.25, 60000, seeded(17))
  const hmc = hmcChain(target, [0, 0], 0.25, 8, 60000, seeded(18))
  assert.ok(hmc.acceptance > 0.9)
  const f = s => s[0] * s[0] * s[1]
  const a = nuts.samples.map(f), b = hmc.samples.map(f)
  const meanA = a.reduce((p, q) => p + q, 0) / a.length
  const meanB = b.reduce((p, q) => p + q, 0) / b.length
  close(meanA, 1, 4.5 * chainSe(a), 'nuts E[X^2 Y]')
  close(meanB, 1, 4.5 * chainSe(b), 'hmc E[X^2 Y]')
  close(meanA, meanB, 4.5 * Math.sqrt(chainSe(a) ** 2 + chainSe(b) ** 2), 'nuts vs hmc')
})

test('fixed-L HMC: stationary moments, and the return to the start after a full period', () => {
  const target = normalTarget([1, 3])
  const chain = hmcChain(target, [0, 0], 0.3, 7, 30000, seeded(19))
  checkMoments(chain.samples, target, 0, 'hmc')
  checkMoments(chain.samples, target, 1, 'hmc')
  assert.equal(chain.totalGradients, 7 * 30000)
  // On N(0, 1), L eps = 2 pi brings every trajectory back to its start (up to
  // the O(eps^2) phase error of leapfrog), so the chain hardly moves.
  const stuck = hmcChain(normalTarget([1]), [1], 2 * Math.PI / 100, 100, 200, seeded(20))
  for (const s of stuck.samples) close(s[0], 1, 0.05)
})

test('the tree depth is capped, and a diverging trajectory leaves the chain where it is', () => {
  const target = normalTarget([1])
  const rng = seeded(21)
  const gaussian = VM.sampling.gaussianRandom(rng)
  // eps = 0.001 needs thousands of steps to turn; three doublings are allowed.
  const capped = nutsTransition(target, [1], 0.001, gaussian, rng, {maxDepth: 3, record: true})
  assert.equal(capped.stop, 'depth')
  assert.equal(capped.depth, 3)
  assert.equal(capped.gradients, 7)
  // U = x^4 / 4 with eps = 1000: the first step overflows to a non-finite
  // energy, the new state is thrown away and the chain stays put.
  const quartic = {d: 1, potential: x => x[0] ** 4 / 4, gradient: x => [x[0] ** 3], mean: [0], variance: [0]}
  let x = [1e60]
  const step = nutsTransition(quartic, x, 1000, gaussian, rng)
  assert.equal(step.stop, 'inside')
  assert.equal(step.depth, 0)
  assert.deepEqual(step.x, x)
  assert.equal(step.alpha, 0)
})

test('tree depth follows the scale of the target', () => {
  // For N(0, s^2 I) the U-turn comes after a time of about pi s, so a target
  // 8 times as wide needs 8 times the steps: 3 more doublings.
  const narrow = nutsChain(normalTarget(new Array(10).fill(1)), new Array(10).fill(0), 0.25, 2000, seeded(22))
  const wide = nutsChain(normalTarget(new Array(10).fill(8)), new Array(10).fill(0), 0.25, 2000, seeded(23))
  const mean = depths => depths.reduce((a, b) => a + b, 0) / depths.length
  // pi / 0.25 = 12.6 steps: 16 states, depth 4.
  close(mean(narrow.depths), 4, 0.25)
  close(mean(wide.depths) - mean(narrow.depths), 3, 0.25)
  const counts = depthCounts(narrow.depths, 10)
  assert.equal(counts.reduce((a, b) => a + b, 0), 2000)
  assert.ok(counts[4] > 1600)
})

test('efficiency study: the best fixed L is a quarter period, and the tree grows with the scale', () => {
  const lengths = [1, 2, 3, 4, 6, 8, 11, 16, 22, 32, 45, 64, 90, 128]
  // On N(0, 1) the exact flow at t = pi / 2 gives x = v0, independent of the
  // start: with eps = 0.25 that is L = 6.3. At L = 6 the time is 1.5, and
  // the correlation cos(1.5) = 0.07 that is left costs about 15% of the
  // 2000 samples.
  const round = efficiencyStudy(seeded(21), normalTarget([1, 1]), 1, 0.25, lengths, 2000)
  assert.equal(round.best.L, 6)
  assert.ok(round.best.ess > 1500)
  // The slow coordinate has standard deviation 8: its quarter period is
  // 8 pi / 2 = 12.6, about L = 50.
  const long = efficiencyStudy(seeded(21), normalTarget([1, 8]), 1, 0.25, lengths, 2000)
  assert.ok(long.best.L === 45 || long.best.L === 64, `best L ${long.best.L}`)
  assert.ok(long.nuts.meanGradients > 2.5 * round.nuts.meanGradients)
  // L = 6, the best length for the round target, is poor on the long one.
  assert.ok(long.hmc[4].perGradient < 0.2 * long.best.perGradient)
  for (const study of [round, long]) {
    assert.ok(study.nuts.perGradient > 0.1 * study.best.perGradient)
    assert.ok(study.nuts.perGradient < study.best.perGradient)
  }
  const e = essBoth([[1], [-1], [1], [-1], [1], [-1], [1], [-1]], 0)
  // A chain that flips sign: the squares never change, so their effective
  // sample size is undefined (NaN) and no better than the coordinate's.
  assert.equal(e.ess, 8)
  assert.ok(Number.isNaN(e.essSq))
})

test('dual averaging: the average acceptance statistic converges to delta', () => {
  // With t0 = 0, hBar_m is the plain average of delta - alpha_i.
  const plain = dualAveraging(1, 0.8, {t0: 0})
  const alphas = [0.5, 0.9, 1, 0.3, 0.7]
  let last = null, sum = 0
  for (const a of alphas) {
    last = plain.update(a)
    sum += 0.8 - a
  }
  close(last.hBar, sum / alphas.length, 1e-12)
  // A noiseless acceptance curve alpha(eps) = 1 / (1 + eps^2): the recursion
  // must settle where alpha = delta = 0.8, at eps = 0.5.
  const averaging = dualAveraging(4, 0.8)
  let eps = 4, state = null
  for (let m = 0; m < 2000; m++) {
    state = averaging.update(1 / (1 + eps * eps))
    eps = state.eps
  }
  close(state.epsBar, 0.5, 0.01)
  close(state.eps, 0.5, 0.01)
})

test('step-size adaptation on N(0, I_20): the warm-up acceptance is delta, from a good or a bad start', () => {
  const target = normalTarget(new Array(20).fill(1))
  const x0 = new Array(20).fill(0)
  for (const [eps0, seed] of [[0.5, 31], [0.01, 32], [1.9, 33]]) {
    const result = adaptStepSize(target, x0, eps0, 0.8, 500, seeded(seed))
    let sum = 0
    for (const row of result.rows) sum += row.alpha
    // Dual averaging drives the running average of alpha to delta.
    close(sum / 500, 0.8, 0.03, `eps0 = ${eps0}`)
    // The scan of fixed step sizes puts alpha = 0.8 near eps = 0.75.
    assert.ok(result.eps > 0.55 && result.eps < 0.95, `eps0 = ${eps0}: final ${result.eps}`)
    assert.equal(result.rows[0].eps, eps0)
  }
})

test('initial step size: one leapfrog step is accepted about half the time', () => {
  // The search stops at the first eps on the other side of acceptance 1/2,
  // so eps and a neighboring power of two straddle it.
  for (const target of [normalTarget(new Array(20).fill(1)), normalTarget([0.01, 0.01]), bananaTarget(1, 0.5)]) {
    const rng = seeded(41)
    const gaussian = VM.sampling.gaussianRandom(rng)
    const x = new Array(target.d).fill(0.001)
    const eps = initialStepSize(target, x, gaussian)
    // Replay the same momentum.
    const replay = VM.sampling.gaussianRandom(seeded(41))
    const v = []
    for (let i = 0; i < target.d; i++) v.push(replay())
    const start = makeState(target, x, v)
    const ratio = e => {
      const s = leapfrog(target, start, e)
      if (!Number.isFinite(s.H)) return 0
      return Math.exp(start.H - s.H)
    }
    const here = ratio(eps) > 0.5
    assert.ok((ratio(eps / 2) > 0.5) !== here || (ratio(eps * 2) > 0.5) !== here, `eps ${eps}`)
    assert.ok(eps > 0)
  }
})

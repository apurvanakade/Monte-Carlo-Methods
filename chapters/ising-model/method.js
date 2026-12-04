/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// The methods behind chapters/ising-model/index.qmd: the two-dimensional Ising
// model on an L x L torus, summed exactly on small lattices and sampled by
// Gibbs sweeps, Metropolis sweeps and Wolff cluster flips. Imported by the
// page's OJS cells and by method.test.js. Pure functions of numbers and a
// random source `rng` (a function returning uniforms on [0, 1), e.g. from
// VM.sampling.seededRandom); no DOM, no OJS.
//
// A lattice is an Int8Array of n = L * L spins, +1 or -1, row by row: site
// (i, j) is entry i * L + j. The energy is H = -(sum of the products of
// neighbouring spins), the temperature is T and beta = 1 / T (units with
// J = 1 and Boltzmann's constant 1). The sweeps modify the lattice in place.

// The critical temperature of the infinite square lattice, 2 / ln(1 + sqrt 2).
export const isingTc = 2 / Math.log(1 + Math.SQRT2)

// Yang's spontaneous magnetization of the infinite square lattice:
// (1 - sinh(2 / T)^-4)^(1/8) below isingTc, and 0 from there on.
export function isingSpontaneous(T) {
  if (T >= isingTc) return 0
  return Math.pow(1 - Math.pow(Math.sinh(2 / T), -4), 1 / 8)
}

// The four neighbours of every site of the L x L torus: entries 4k, ..., 4k + 3
// are the sites below, above, right and left of site k. Built once per L.
const neighbourTables = new Map()
export function isingNeighbours(L) {
  if (neighbourTables.has(L)) return neighbourTables.get(L)
  const table = new Int32Array(4 * L * L)
  for (let i = 0; i < L; i++) {
    for (let j = 0; j < L; j++) {
      const k = i * L + j
      table[4 * k] = ((i + 1) % L) * L + j
      table[4 * k + 1] = ((i - 1 + L) % L) * L + j
      table[4 * k + 2] = i * L + (j + 1) % L
      table[4 * k + 3] = i * L + (j - 1 + L) % L
    }
  }
  neighbourTables.set(L, table)
  return table
}

// An L x L lattice: every spin up for start "up", or independent fair spins
// for start "random".
export function isingLattice(L, start, rng) {
  const spins = new Int8Array(L * L)
  for (let k = 0; k < spins.length; k++) {
    if (start === "up" || rng() < 0.5) {
      spins[k] = 1
    } else {
      spins[k] = -1
    }
  }
  return spins
}

// The magnetization M: the average of the spins.
export function isingMagnetization(spins) {
  let sum = 0
  for (let k = 0; k < spins.length; k++) sum += spins[k]
  return sum / spins.length
}

// The energy H: minus the sum of spin products over the 2n bonds (each site's
// bond to the site below and to the site on its right).
export function isingEnergy(spins, L) {
  const nbr = isingNeighbours(L)
  let bonds = 0
  for (let k = 0; k < spins.length; k++) bonds += spins[k] * (spins[nbr[4 * k]] + spins[nbr[4 * k + 2]])
  return -bonds
}

// The lattice as an array of L rows, for drawing.
export function isingRows(spins, L) {
  const rows = []
  for (let i = 0; i < L; i++) rows.push(Array.from(spins.subarray(i * L, (i + 1) * L)))
  return rows
}

// One Gibbs sweep: visit every site in order and redraw its spin from its
// conditional distribution given the rest, P(up) = 1 / (1 + exp(-2 beta S)),
// with S the sum of its four neighbours. S is one of -4, -2, 0, 2, 4, so the
// five probabilities are tabulated first.
export function isingGibbsSweep(spins, L, beta, rng) {
  const nbr = isingNeighbours(L)
  const pUp = []
  for (let S = -4; S <= 4; S += 2) pUp.push(1 / (1 + Math.exp(-2 * beta * S)))
  for (let k = 0; k < spins.length; k++) {
    const S = spins[nbr[4 * k]] + spins[nbr[4 * k + 1]] + spins[nbr[4 * k + 2]] + spins[nbr[4 * k + 3]]
    if (rng() < pUp[(S + 4) / 2]) {
      spins[k] = 1
    } else {
      spins[k] = -1
    }
  }
}

// One Metropolis sweep: n times, pick a site uniformly at random and flip it
// with probability min(1, exp(-beta * dH)), where dH = 2 * spin * S is the
// energy the flip costs.
export function isingMetropolisSweep(spins, L, beta, rng) {
  const nbr = isingNeighbours(L)
  const n = spins.length
  const accept4 = Math.exp(-4 * beta)
  const accept8 = Math.exp(-8 * beta)
  for (let step = 0; step < n; step++) {
    const k = Math.floor(rng() * n)
    const dH = 2 * spins[k] * (spins[nbr[4 * k]] + spins[nbr[4 * k + 1]] + spins[nbr[4 * k + 2]] + spins[nbr[4 * k + 3]])
    let flip = true
    if (dH === 4) {
      flip = rng() < accept4
    } else if (dH === 8) {
      flip = rng() < accept8
    }
    if (flip) spins[k] = -spins[k]
  }
}

// The sweep function an update's name stands for.
export function isingSweep(update) {
  if (update === "metropolis") return isingMetropolisSweep
  return isingGibbsSweep
}

// One Wolff step: grow a cluster from a uniformly random seed, adding each
// neighbour that agrees with the seed with probability 1 - exp(-2 beta) per
// bond, and flip it. Returns the cluster's size. A site is flipped the moment
// it joins, which is also what marks it as a member (it no longer agrees with
// the seed's old spin). `mask`, if given, gets a 1 at every cluster site; the
// caller clears it.
export function isingWolffStep(spins, L, beta, rng, mask) {
  const nbr = isingNeighbours(L)
  const pAdd = 1 - Math.exp(-2 * beta)
  const seed = Math.floor(rng() * spins.length)
  const old = spins[seed]
  const stack = [seed]
  spins[seed] = -old
  if (mask) mask[seed] = 1
  let size = 1
  while (stack.length > 0) {
    const k = stack.pop()
    for (let d = 0; d < 4; d++) {
      const neighbour = nbr[4 * k + d]
      if (spins[neighbour] === old && rng() < pAdd) {
        spins[neighbour] = -old
        if (mask) mask[neighbour] = 1
        stack.push(neighbour)
        size++
      }
    }
  }
  return size
}

// --- Exact sums on a small lattice -----------------------------------------

// The number of configurations of the L x L torus at each energy H and spin
// sum (n times the magnetization), by visiting all 2^n configurations in
// Gray-code order: each differs from the one before by one spin flip, so H
// and the sum are updated in constant time. Returns {L, n, levels}, levels a
// list of {energy, sum, count}. For L up to 4 (65,536 configurations) this is
// instant; L = 5 has 2^25 and takes about a second.
export function isingExactLevels(L) {
  const n = L * L
  const nbr = isingNeighbours(L)
  const spins = new Int8Array(n).fill(-1)
  let energy = isingEnergy(spins, L)
  let sum = -n
  const counts = new Map()
  const record = () => {
    const key = (energy + 2 * n) * (2 * n + 1) + (sum + n)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  record()
  const total = 2 ** n
  for (let c = 1; c < total; c++) {
    // The spin that changes at step c of the Gray code: the lowest set bit of c.
    let k = 0
    while (((c >>> k) & 1) === 0) k++
    energy += 2 * spins[k] * (spins[nbr[4 * k]] + spins[nbr[4 * k + 1]] + spins[nbr[4 * k + 2]] + spins[nbr[4 * k + 3]])
    spins[k] = -spins[k]
    sum += 2 * spins[k]
    record()
  }
  const levels = []
  for (const [key, count] of counts) {
    levels.push({energy: Math.floor(key / (2 * n + 1)) - 2 * n, sum: key % (2 * n + 1) - n, count})
  }
  return {L, n, levels}
}

// Exact Boltzmann averages at temperature T from isingExactLevels' counts:
// E|M|, E[M^2], the energy per spin, and the distribution of the
// magnetization as a list of {m, p} in increasing m. T = Infinity gives the
// uniform distribution.
export function isingExactAverages(exact, T) {
  const n = exact.n
  let Z = 0, absM = 0, m2 = 0, energy = 0
  const mass = new Map()
  for (const level of exact.levels) {
    // Weights relative to the ground state, so nothing overflows at low T.
    const w = level.count * Math.exp(-(level.energy + 2 * n) / T)
    const m = level.sum / n
    Z += w
    absM += w * Math.abs(m)
    m2 += w * m * m
    energy += w * level.energy / n
    mass.set(level.sum, (mass.get(level.sum) ?? 0) + w)
  }
  const distribution = []
  for (let sum = -n; sum <= n; sum += 2) distribution.push({m: sum / n, p: (mass.get(sum) ?? 0) / Z})
  return {absM: absM / Z, m2: m2 / Z, energy: energy / Z, distribution}
}

// --- Runs --------------------------------------------------------------------

// A run for the app: `sweeps` sweeps at temperature T from the given start
// ("up" or "random"), with update "gibbs" or "metropolis". lattices[k] is the
// lattice after k sweeps, and magnetizations[k] and energies[k] its
// magnetization and energy per spin. meanM[k] and meanAbsM[k] are the averages
// of M and |M| over sweeps 1, ..., k (null at k = 0, before any sweep).
export function isingRun({L, T, sweeps, start, update, rng}) {
  const sweep = isingSweep(update)
  const spins = isingLattice(L, start, rng)
  const lattices = [spins.slice()]
  const magnetizations = [isingMagnetization(spins)]
  const energies = [isingEnergy(spins, L) / spins.length]
  const meanM = [null], meanAbsM = [null]
  let sum = 0, sumAbs = 0
  for (let k = 1; k <= sweeps; k++) {
    sweep(spins, L, 1 / T, rng)
    const m = isingMagnetization(spins)
    lattices.push(spins.slice())
    magnetizations.push(m)
    energies.push(isingEnergy(spins, L) / spins.length)
    sum += m
    sumAbs += Math.abs(m)
    meanM.push(sum / k)
    meanAbsM.push(sumAbs / k)
  }
  return {L, T, lattices, magnetizations, energies, meanM, meanAbsM}
}

// |M| after each of `sweeps` sweeps at temperature T, starting from all spins
// up and discarding the first `burn` sweeps.
export function isingAbsSeries({L, T, burn, sweeps, update, rng}) {
  const sweep = isingSweep(update)
  const spins = isingLattice(L, "up", rng)
  for (let k = 0; k < burn; k++) sweep(spins, L, 1 / T, rng)
  const series = new Float64Array(sweeps)
  for (let k = 0; k < sweeps; k++) {
    sweep(spins, L, 1 / T, rng)
    series[k] = Math.abs(isingMagnetization(spins))
  }
  return series
}

// A Wolff run from all spins up, discarding the first `burn` steps: |M| after
// each of `steps` cluster flips, and each cluster's size.
export function isingWolffSeries({L, T, burn, steps, rng}) {
  const spins = isingLattice(L, "up", rng)
  for (let k = 0; k < burn; k++) isingWolffStep(spins, L, 1 / T, rng)
  const absM = new Float64Array(steps)
  const sizes = new Float64Array(steps)
  for (let k = 0; k < steps; k++) {
    sizes[k] = isingWolffStep(spins, L, 1 / T, rng)
    absM[k] = Math.abs(isingMagnetization(spins))
  }
  return {absM, sizes}
}

// A Wolff run for the app, from all spins up after `burn` unrecorded steps.
// Step k has lattices[k], the lattice before the flip, its magnetization
// magnetizations[k], clusters[k], a mask with 1 at the sites of the cluster
// grown from it, and sizes[k]; the next lattice is that one with the cluster
// flipped. meanSize[k] and meanM2[k] are the averages of the cluster size
// over n and of M^2 over steps 0, ..., k.
export function isingWolffRun({L, T, burn, steps, rng}) {
  const spins = isingLattice(L, "up", rng)
  for (let k = 0; k < burn; k++) isingWolffStep(spins, L, 1 / T, rng)
  const lattices = [], clusters = [], sizes = [], magnetizations = [], meanSize = [], meanM2 = []
  let sumSize = 0, sumM2 = 0
  for (let k = 0; k < steps; k++) {
    const m = isingMagnetization(spins)
    lattices.push(spins.slice())
    magnetizations.push(m)
    const mask = new Uint8Array(spins.length)
    const size = isingWolffStep(spins, L, 1 / T, rng, mask)
    sizes.push(size)
    clusters.push(mask)
    sumSize += size / spins.length
    sumM2 += m * m
    meanSize.push(sumSize / (k + 1))
    meanM2.push(sumM2 / (k + 1))
  }
  return {L, T, lattices, clusters, sizes, magnetizations, meanSize, meanM2}
}

// --- Averages of correlated samples ------------------------------------------

// The integrated autocorrelation time of a series, 1 + 2 (rho_1 + rho_2 + ...),
// with the sum stopped before the first autocorrelation that is not positive:
// the series is worth length / tau independent samples. Uses
// VM.mcmc.effectiveSampleSize. NaN for a series that never moves.
export function isingTau(series) {
  const maxLag = Math.floor(series.length / 4)
  return series.length / globalThis.VM.mcmc.effectiveSampleSize(series, maxLag)
}

// The average of a correlated series with its standard error
// sd * sqrt(tau / N). A series that never moves gets tau = 1 and se = 0.
export function isingAverage(series) {
  const stats = globalThis.VM.distributions.sampleStats(series)
  let tau = isingTau(series)
  if (!Number.isFinite(tau)) tau = 1
  return {mean: stats.mean, sd: stats.sd, tau, se: stats.sd * Math.sqrt(tau / series.length)}
}

// The estimate of E|M| at each temperature for each lattice size, by Gibbs
// sweeps from all spins up. Returns one {L, points} per size, points a list
// of {T, mean, sd, tau, se}.
export function isingTransitionStudy({sizes, temperatures, burn, sweeps, rng}) {
  const out = []
  for (const L of sizes) {
    const points = []
    for (const T of temperatures) {
      const series = isingAbsSeries({L, T, burn, sweeps, update: "gibbs", rng})
      points.push({T, ...isingAverage(series)})
    }
    out.push({L, points})
  }
  return out
}

// The autocorrelations of |M| along a run of sweeps at each temperature, all
// drawn one after another from rng. Returns one {T, mean, sd, tau, se, rho}
// per temperature, rho[k] the lag-k autocorrelation for k = 0, ..., maxLag.
export function isingAutocorrelationStudy({L, temperatures, burn, sweeps, update, maxLag, rng}) {
  const out = []
  for (const T of temperatures) {
    const series = isingAbsSeries({L, T, burn, sweeps, update, rng})
    out.push({T, ...isingAverage(series), rho: globalThis.VM.mcmc.autocorrelation(series, maxLag)})
  }
  return out
}

// The autocorrelation time of |M| at the critical temperature against the
// lattice size, in sweeps, for a single-spin update ("gibbs" or "metropolis").
// `sweepsFor(L)` is the run length. Returns a list of {n: L, error: tau}, the
// shape convergenceFit-style fits take.
export function isingSlowingStudy({sizes, update, sweepsFor, rng}) {
  const points = []
  for (const L of sizes) {
    const series = isingAbsSeries({L, T: isingTc, burn: Math.floor(sweepsFor(L) / 10), sweeps: sweepsFor(L), update, rng})
    points.push({L, tau: isingTau(series)})
  }
  return points
}

// The same for Wolff steps. A step flips one cluster, so its work is the
// cluster's size: tau is converted from steps to sweeps by the mean cluster
// size over n, so that one unit is n spin flips for both algorithms.
export function isingWolffSlowingStudy({sizes, stepsFor, rng}) {
  const points = []
  for (const L of sizes) {
    const run = isingWolffSeries({L, T: isingTc, burn: Math.floor(stepsFor(L) / 10), steps: stepsFor(L), rng})
    let meanSize = 0
    for (const s of run.sizes) meanSize += s
    meanSize /= run.sizes.length
    const tauSteps = isingTau(run.absM)
    points.push({L, tau: tauSteps * meanSize / (L * L), tauSteps, meanSize})
  }
  return points
}

// The least-squares line through (log10 L, log10 tau): tau ≈ 10^intercept *
// L^exponent. Uses VM.numerical.linearRegression.
export function isingPowerFit(points) {
  const logPoints = []
  for (const p of points) logPoints.push({x: Math.log10(p.L), y: Math.log10(p.tau)})
  const fit = globalThis.VM.numerical.linearRegression(logPoints)
  if (!fit) return null
  return {exponent: fit.slope, intercept: fit.intercept}
}

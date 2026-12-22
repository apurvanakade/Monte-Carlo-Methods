# Ising model rewrite: agent report

Report of the Fable agent that rewrote `chapters/ising-model/` on branch `fable/ising-model` (last chapter commit `b6d2f18`; methods and tests in `ec71b12`). No PR opened.

## Principle and opening

- Opening question: on a 32 × 32 lattice at T = 2, how strongly magnetized is it? The average runs over 2^1024 ≈ 10^308 configurations; about a thousand sweeps give 0.91.
- Governing principle (callout "Only energy differences matter", in the sampling section): a single-spin chain needs only π(σ′)/π(σ) = e^{−ΔH/T}; Z and every bond not touching the spin cancel.
- Thread (callout "Correlated samples count for less"): n samples with correlations t^k are worth n(1−t)/(1+t) independent ones. It appears in space on the 1-D ring, then in time as the autocorrelation time τ.

## Sections

1. The model (energy, Boltzmann distribution, hot and cold limits, magnetization of coin flips)
2. Why not add it all up? (2^n terms; exact 4 × 4 distribution of M with a T slider; E[M] = 0 by symmetry so use E|M|; no sharp transition on a finite lattice)
   - One dimension: the sum can be done (transfer matrix; then the Onsager–Yang theorem, stated and explored)
3. Sampling one spin at a time (Gibbs conditional, Metropolis flip, the two compared; app `ising-app`)
   - Stuck on one side (stripe barrier e^{−4L/T})
4. The phase transition (estimator; E|M| against T for L = 8, 16, 32 with exact L = 4 and Yang's curve; L^{−1/8} at T_c)
5. Correlated samples (τ, effective sample size, autocorrelation figure, critical slowing down τ ∝ L^z)
6. Flipping clusters (Wolff; app `wolff-app`; Gibbs against Wolff τ)
7. Summary, link to Bootstrap, References

19 exercises, 1 theorem, 5 definitions, 2 remarks, 2 apps, 6 figures.

## Tricks found

- Transfer matrix: Z = tr(Aⁿ) = (2cosh β)ⁿ + (2sinh β)ⁿ, and Var(M) ≈ e^{2/T}/n, so no magnet in 1-D.
- E[M] = 0 exactly by spin-flip symmetry, while the chain reports 0.985 with a flat trace: the confident-wrong-answer case.
- Low-T expansion of Yang's formula, m ≈ 1 − 2e^{−8/T}, read as independently flipped spins and checked in the app (0.9993).
- Metropolis flips more readily than Gibbs by a factor 1 + e^{−β|ΔH|}; ordered-scan Metropolis at T = ∞ flips every spin and is periodic.
- Wolff's p = 1 − e^{−2/T} derived as the Metropolis–Hastings acceptance being exactly 1; at T_c it is 2 − √2.
- Mean Wolff cluster size / n = E[M²], linked to "conditioning reduces variance" in estimating-integrals.
- Finite-size scaling at T_c: reaching E|M| < 0.1 needs L ≈ 10^8.
- A comparison that came out the other way: sequential Gibbs has the smaller τ (47 against 70 for random-site Metropolis at L = 16, T_c). It is an exercise part.

## Old claims that were wrong or loose

- "Our goal is the expected magnetization": it is exactly 0. Now an exercise, and the reason for E|M|.
- "For finite cases Monte Carlo is the only way to estimate the critical temperature": a finite lattice has no transition at all. Now an exercise plus the finite-size figure.
- "Conjectured no 2-D transition, proven wrong by Onsager 1944": corrected to Ising 1925, Peierls 1936, Kramers–Wannier 1941, Onsager 1944, Yang 1952.
- Gibbs/Metropolis table ("Gibbs always 100% accepted", "Gibbs needs an exponential, Metropolis doesn't", "Gibbs generally faster near T_c"): dropped, replaced by the exact flip-probability comparison and measured τ.
- Wolff table and prose ("single-spin efficiency poor at low T", memory row, cluster-size bands, fish analogy): dropped, replaced by the derivation, the app and measured τ.
- The single heating run read as "drops suddenly after T = 2": replaced by equilibrium estimates with standard errors.
- Notation cleaned: N was both lattice side and sample count, and the Hamiltonian mixed single and double indices. Now L, n = L², N sweeps.

## TODOs

- The old chapter had no `<!-- TODO -->` comments.

## `references.bib`

- Seven entries appended at the end: `ising1925`, `peierls1936`, `kramers1941`, `onsager1944`, `yang1952`, `wolff1989`, `newman1999`.
- All written from memory, DOIs and ISBN included; none looked up.
- Also from memory: z ≈ 2.17 for single-spin updates, z ≈ 0.25 for Wolff, and the L^{−1/8} scaling, all attributed to Newman & Barkema.

## Checks

- Tests: 12/12 pass with `node --test chapters/ising-model/method.test.js`. The directory form `node --test chapters/ising-model/` fails on this machine's Node 24 with MODULE_NOT_FOUND, before running any test; the file path was used instead.
- Render: `quarto render chapters/ising-model/index.qmd` finishes with no errors, warnings or unresolved crossrefs.
- Browser (headless Chromium, shared Playwright), at 1280 px, 400 px and dark mode:
  - no uncaught errors, no `.observablehq--error` cells, no horizontal overflow; only the two expected giscus 404s;
  - all six stat rows match the numbers computed beforehand (τ = 6.7 / 47.0 / 10.5, Metropolis 69.9, fitted exponent 2.07, τ = 182 at L = 24, Wolff 4.1);
  - every control driven: both T sliders at several values, both selects, both "New run" buttons, both step sliders and their play buttons, the distribution slider at both ends; URL state restores and `?embed=wolff-app` works;
  - screenshots looked at for every app and figure.
- Not run: full `npm test`, full-site render.

## For a human reviewer

- **Model chapter bug at phone width**: in `estimating-pi`, the two-panel Buffon figure (`layout-ncol` + `persistentPlot({aspectRatio})`) collapses to 0 × 0 at 400 px in this worktree's `docs/`. The three-panel figure here did the same, so it is drawn as one Plotly chart with three subplots. The underlying fix belongs in mathviz or the site CSS.
- **Page-load compute** is about 0.7 s of simulation in Node, roughly three to four times the model chapter. The transition study is about 270 ms, the slowing-down studies about 290 ms. Cutting it means fewer sweeps and noisier figures.
- **Wolff τ points are noisy** (1.5 to 4.1 sweeps at 4,000 steps per size), so no exponent was fitted; the text says so and cites z ≈ 0.25. The Gibbs fit of 2.07 comes from small lattices (L ≤ 24), against the cited 2.17.
- **"No configuration with M = 0 has lower energy than the stripe"** is stated without proof in `exr-ising-stuck` (c).
- **Theorem wording**: "E|M| → m(T) as L → ∞" on the torus is attributed to Onsager and Yang; the torus-limit form is the agent's phrasing.
- **Analysis-figure helpers** are a third per-page copy (`isingFigure`, `isingSlowingFigure`), which the guide says should prompt a move into mathviz.
- **Lattice colours**: up spins use `chartColors.fn`, down spins the page background, so "blank" is dark in dark mode; the Wolff cluster is `alt` (red). The prose uses `vm-swatch` words.
- **Sidebar order**: the page before this one is `stochastic-equations`, so the intro links to the Gibbs and Metropolis–Hastings chapters by page rather than saying "the last chapter". The gibbs-sampling chapter's closing "next topic: Ising" note no longer matches the order.
- **Ordering quench claim**: "about a third of runs still have a stripe after 300 sweeps" comes from 37 of 100 seeded runs at T = 1 ending with |M| < 0.9.

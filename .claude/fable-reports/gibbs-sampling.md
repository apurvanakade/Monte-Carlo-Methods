# Gibbs sampling rewrite: agent report

Report of the Fable agent that rewrote `chapters/gibbs-sampling/` on branch `fable/gibbs-sampling` (last chapter commit `5dfb9c6`). No PR opened.

## Principle and opening question

- Opening question: can we sample a dependent pair using only one-dimensional draws? For two standard normals with correlation 0.99, 10,000 Gibbs sweeps are worth about 100 independent samples (τ = 99.5).
- Governing principle (callout "The Gibbs principle", at the definition): keep redrawing one coordinate from its conditional given the others; each redraw leaves the joint distribution unchanged.

## Sections

- One coordinate at a time (`#sec-gibbs-idea`): marginal-then-conditional sampling, the density c·e^(−xy) on [0,4]² whose marginal cannot be inverted, the sampler's definition, app `gexp-app`.
- Why it works (`#sec-gibbs-stationary`): a four-state table by hand, then the one-line invariance argument.
  - Stationary, but not reversible (`#sec-gibbs-reversible`).
  - When it fails (`#sec-gibbs-fails`): two squares touching at a corner, then the convergence theorem under the positivity condition.
- How fast? (`#sec-gibbs-normal`): bivariate normal, app `gibbs-app` (same id and URL parameters as before).
  - Forgetting the start, Dependent samples (trace and autocorrelation figure), Conditioning again (error figure with a ρ slider), A better pair of coordinates, A bottleneck (two overlapping squares, δ slider).
- More than two coordinates (`#sec-gibbs-many`): full conditionals, the normalizing constant cancels, link to the Ising model.
- Summary, link to Metropolis–Hastings (next in the sidebar), References.
- 15 exercises, 1 theorem, 1 definition, 1 remark, 2 callouts.

## Tricks and threads

- The X coordinates alone are an AR(1) sequence, X_{t+1} = ρ²X_t + √(1−ρ⁴)W. This gives exact burn-in (27 sweeps at ρ = 0.9, 276 at 0.99), autocorrelation ρ^(2k) and τ = (1+ρ²)/(1−ρ²).
- Each coordinate update is reversible but the sweep is not (0.1·9/28 against 0.3·1/12 on the table).
- Failure case: on two squares touching at a corner the chain returns mean 0.5 for E[X] = 1, with ESS reading 2,000.
- With overlap δ, the low/middle/high levels form a three-state chain with eigenvalue 1−δ, so 1−δ plays the role of ρ and the stuck chain is the δ → 0 limit.
- Averaging conditional means multiplies the standard error by ρ: large gain at small ρ, almost none where the sampler is slow. This points back to "Conditioning reduces variance" in estimating-integrals.
- Rotating coordinates by 45° gives independent samples in one sweep; a remark links Gibbs on a Gaussian to Gauss–Seidel.
- Thread (callout "The price of dependence"): the N^(−1/2) rate survives and only the constant changes, pointing back to estimating-pi.

## Old claims that were wrong or loose

- "If the chain converges, the samples follow f" and "discard initial samples to ensure convergence": stationarity was presented as if it gave convergence. Now a failure exercise, a stated theorem, and a note that positivity is sufficient but not necessary.
- The old proof went through detailed balance of each half-step and left the impression the sampler is reversible. Replaced by the one-line argument, plus an exercise showing the sweep is not reversible.
- The old page closed with "next topic: the Ising model"; the next sidebar page is Metropolis–Hastings. Fixed; Ising is linked from the last section.
- The old contour figures drew a [0,5]×[0,3] target on [0,3]². The example is now λ = 1 on [0,4]², with exact c ≈ 0.2985 and E[X] ≈ 1.119.
- The old diagnostics used Plotly's own legends in a collapsible callout; now Observable Plot figures with `staticKey`. The 3-D surfaces and static scatter/path figures were dropped in favour of the two apps.

## TODOs

- The chapter had no `<!-- TODO -->` comments. The commented-out alternative proof was not kept; its argument is now the invariance exercise.

## New `references.bib` entries

Appended at the end, all written from memory, not looked up:

- `geman1984`, `gelfand1990`, `casella1992`, `robert2004`, `roberts1997`.

## Checks

- Tests: 11 of 11 pass with `node --test "chapters/gibbs-sampling/*.test.js"`. The literal `node --test chapters/gibbs-sampling/` fails on this machine's Node 24 with MODULE_NOT_FOUND, because Node treats the directory as a file; nothing in the chapter causes it.
- Render: `quarto render chapters/gibbs-sampling/index.qmd` exits 0 with no warnings and no unresolved crossrefs; all 5 references print. No full-site render was run.
- Browser (headless Chromium, 1400 px and 400 px, light and dark): no uncaught errors, no `.observablehq--error` cells, only the two expected giscus 404s.
  - Every readout matched the throwaway script: `gexp-app` means 1.194/1.020 at N = 50 and 1.107/1.130 at N = 5000; `gibbs-app` ESS 79.1 at ρ = 0.9, N = 1000; error figure 3.19 and 0.90 at ρ = 0.9; squares 0.871 / 153 / 237 at δ = 0.1 and 0.494 / 0 / 2,000 at δ = 0.
  - Driven once: both sweep sliders at both ends, ρ at ±0.99 and 0, the error-figure ρ at 0.1/0.5/0.95, δ at 0/0.01/0.5, both "Run a new chain" buttons, every legend item off and on.
  - Not exercised: the slider play buttons, fullscreen, the Share button and `?embed=` mode.

## For a human reviewer

- The theorem's wording ("for almost every starting point in the support of f", cited to Robert and Casella, Chapters 9 and 10) is from memory; check it against the book.
- The analysis-figure helpers (`gibbsFigure`, the log axis, `gibbsPaused`) are a third per-page copy. The guide says a third copy should prompt moving them into mathviz; that was out of scope here.
- "ESS of X" in `gibbs-app` is a noisy estimate (79 against the predicted 105 at the default seed); the exercise asks only whether the prediction is "about right".
- At 400 px the sidebar rail overlaps the y-axis label of the two-squares plane chart; this is site chrome, not the chapter.
- The chapter links to `../inverse-transform/`, `../markov-chains/`, `../ising-model/` and `../metropolis-hastings/` by page only. The only section anchors used are `../estimating-pi/#sec-pi-uncertainty` and `../estimating-integrals/#sec-int-compare`.
- The remark's claim that Gibbs on a Gaussian follows Gauss–Seidel is attributed to Roberts and Sahu (1997) from memory.
- Files changed: `chapters/gibbs-sampling/index.qmd`, `method.js`, `method.test.js`, and `references.bib`.

# Metropolis–Hastings rewrite: agent report

Report of the Fable agent that rewrote `chapters/metropolis-hastings/` on branch `fable/metropolis-hastings` (last chapter commit `2c9bdc2`). No PR opened.

## Principle and opening

- Opening question: a uniform point of the unit ball in 20 dimensions. Rejection from the cube needs about 40 million proposals per point (links `../estimating-integrals/#exr-int-ball`); the random walk needs about 60 steps per effective sample.
- Governing principle (callout in the intro): to sample from p, run a Markov chain whose stationary distribution is p; propose any convenient way, accept with exactly the probability that balances the flow between every pair of states.

## Sections

- Rejection sampling runs out of room (`#sec-mh-rejection`)
- A random walk that stays inside (`#sec-mh-walk`): region app; Is the walk uniform? (`#sec-mh-uniform`); What is a correlated sample worth? (`#sec-mh-ess`), with the ball figure
- The Metropolis algorithm (`#sec-mh-metropolis`): acceptance probability derived from detailed balance; A continuous target (`#sec-mh-normal`), 1-D normal app; Does the chain get there? (`#sec-mh-convergence`)
- Tuning the step (`#sec-mh-tuning`): tuning figure with a dimension slider
- Asymmetric proposals (`#sec-mh-hastings`): Hastings figure; Old friends (`#sec-mh-special`)
- Summary, link to Variance reduction, References
- 20 exercises, 3 definitions, 3 theorems (Peskun; convergence of averages; Roberts–Gelman–Gilks), 1 remark

## Tricks and threads

- Thread, named once in a callout: "A rejected step is still a sample". It recurs in the three-point walk (stay put vs propose again vs delete repeats), the three-state chain (deleting repeats gives (1/4, 3/8, 3/8) instead of (1/6, 1/3, 1/2)), and the tuning section.
- The acceptance probability is solved for, not stated: detailed balance fixes only the ratio a(x,y)/a(y,x); Metropolis is the largest choice, Barker's rule another, Peskun's theorem says why largest.
- Acceptance rate = twice the probability of an uphill proposal, giving (2/π)·arctan(2/σ) for the normal target; checked in the app (0.968 / 0.442 / 0.126).
- Mean squared jump = 2s²(1 − ρ₁), so tune for movement, not acceptance. The 0.234 rule is derived by hand (2Φ(−ℓ/2), maximize ℓ²·2Φ(−ℓ/2)), then stated as a theorem.
- Forgetting the Hastings ratio with a multiplicative walk samples p(x)/x: mean 1 instead of 2, with nothing looking broken.
- Rate vs constant: walk efficiency falls like 1/d, rejection faster than exponentially; they cross between d = 6 and 8.
- Failure case: two touching discs at σ = 0.01 give mean x ≈ −0.93 (true 0) with ~100% acceptance.

## Old claims that were wrong or loose

- L-shape rejection efficiency "0.1 + 0.1 − 0.01 = 0.18": fixed to 0.19.
- "MH is a type of rejection sampling" and "rejection sampling is a special case of MH": replaced by the independence-sampler exercise and an explicit statement that rejection sampling is not an MH chain.
- "More efficient than rejection sampling for non-convex regions": replaced by a quantitative comparison. Rejection wins on the L-shape (about 950 independent samples vs ESS ≈ 34 from 5000 proposals); the walk wins only in high dimension.
- "σ = 1 converges quickly": dropped (2.5% acceptance, ESS 51 of 5000).
- "The proposal is a joint distribution q(x, y)": now a conditional density.
- Detailed balance proved only for symmetric proposals: now derived in general, as exercises.

## TODOs (the commented list at the top of the old page)

- Carried out: random walks and uniform sampling; general algorithm; proof of detailed balance (exercises); acceptance ratio vs convergence (tuning section); non-convex region (L-shape app and exercises); bivariate exponential (programming exercise, E[X] ≈ 1.42, tested).
- Changed: "plot acceptance ratio vs ESS, the u-shaped graph" plots d × mean squared jump against acceptance rate, not ESS. ESS curves were too noisy to locate the peak within a slider's time budget; an exercise ties the jump to ρ₁ and ESS.
- Removed from the old page: the four-panel L-shape figure, the running-mean/ACF diagnostics callouts (left to the Markov chains appendix), the "Uniform square" proposal option, the "Max N" field.
- 1-D app now uses a Gaussian proposal with step σ, so URL parameter `mh_d` became `mh_sigma` and `mh_max` is gone. App ids are unchanged.

## `references.bib`

- Six entries appended at the end, all written from memory, not looked up: `metropolis1953`, `hastings1970`, `peskun1973`, `tierney1994`, `roberts1997`, `robert2004`.
- Least certain: the page range of `tierney1994` (written as 1701–1762).

## Checks

- Tests: 18/18 pass with `node --test "chapters/metropolis-hastings/*.test.js"`. The literal `node --test chapters/metropolis-hastings/` fails on this machine's Node 24 with MODULE_NOT_FOUND, because it treats the directory as a file; that is not a test failure.
- Render: `quarto render chapters/metropolis-hastings/index.qmd` finished with no errors, no crossref warnings, no unresolved refs in the HTML.
- Browser (headless Chromium, shared Playwright): no uncaught errors, no `.observablehq--error` cells; only the two expected giscus 404s. Every stat row matched the precomputed numbers at the defaults and at each value the exercises name.
- Controls driven: region select, σ field (including an invalid value, which gets `vm-invalid`), N sliders at both ends, both "Run a new chain" buttons, 1-D σ at 0.1 / 2.4 / 10, dimension slider at 1 / 5 / 10 / 20.
- Screenshots taken at desktop, dark mode and 400 px (no horizontal overflow); a representative subset was looked at, not every one.
- Not verified: the tuning figure in the browser at dimensions other than 1, 5, 10, 20; fullscreen and embed (`?embed=`) modes; exercise prose proofread only in source, not in the rendered page.

## For a human reviewer

- The statements of the three quoted theorems, especially the convergence theorem's hypothesis (q(y|x) > 0 wherever p(y) > 0), are from memory.
- The callout "Local moves scale with the dimension" is supported here only by the ball and by product targets; it is qualified with "in a well-connected region".
- `mhFigure`, `mhLogAxis` and `mhPaused` are a third per-page copy of the analysis-figure helpers; the guide says that should prompt moving them into mathviz.
- `metropolisMatrix`, `withoutRepeats`, `exponentialBoxWalk` and `exponentialBoxMean` in `method.js` are used only by the tests, to verify exercise answers.
- The ball figure's walk points come from one 20,000-step chain per dimension and are visibly noisy (fitted power of d is −0.95).
- At 400 px the site's sidebar rail slightly overlaps the first control label; that is site chrome, not this page.
- Links to `markov-chains`, `gibbs-sampling`, `rejection-sampling`, `ising-model` and `variance-reduction` are page-level only.
- Files changed: `chapters/metropolis-hastings/{index.qmd,method.js,method.test.js}` and `references.bib`.

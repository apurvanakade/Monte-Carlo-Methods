# Stochastic equations rewrite: agent report

Report of the Fable agent that rewrote `chapters/stochastic-equations/` on branch `fable/stochastic-equations` (last chapter commit `514092d`). No PR opened.

## Governing principle and opening question

- Principle ("The square-root rule", callout in the first section): over a short time Δt, noise moves a path by about √Δt, not Δt.
- Opening question: for dX = μX dt + σX dW with μ = 1, σ = 2, T = 5 the mean of X(5) is e⁵ ≈ 148 times the start, yet 87% of paths end below the start and half end below 1% of it. How can both be true, and how do we compute such numbers without a formula?

## Sections

1. Euler's method with noise (`#sec-sde-noise`): Euler's order 1 for dy/dt = λy, then how large a kick must be to survive Δt → 0.
2. Brownian motion (`#sec-sde-brownian`): definition, exact sampling on a grid, covariance, self-similarity; app `bm-app`.
3. Rough paths (`#sec-sde-rough`): no derivative, sum of squared increments → T, infinite length; slider figure.
4. Stochastic integrals (`#sec-sde-integral`): left and right sums for ∫W dW, Itô integral, definition of an SDE; table.
5. Geometric Brownian motion (`#sec-sde-gbm`, `#sec-sde-typical`): solved in small steps, Itô's formula as a theorem, mean against median; app `gbm-app`.
6. The Euler–Maruyama method (`#sec-sde-em`): definition; app `em-app` with exact and simulated path on the same Brownian path.
7. Strong and weak errors (`#sec-sde-errors`, `-weak-mean`, `-local`, `-milstein`): definitions, one-step analysis, order theorems, Milstein; two error figures.
8. The cost of an expectation (`#sec-sde-cost`): bias² + variance at a fixed budget, cost ε⁻³; slider figure, multilevel Monte Carlo remark.
9. Summary, link to `../ising-model/`, References.

## Tricks and threads

- Thread, named in a callout: (dW)² = dt. It gives the left/right gap in ∫W dW, the Itô correction −σ²/2, the Euler–Maruyama one-step error ½σ²((ΔW)² − Δt), and the Milstein term.
- ∫W dW by telescoping: R − L = Σ(ΔW)² and R + L = W(T)².
- Product structure of Euler–Maruyama on geometric Brownian motion gives closed forms: E[X_N] = (1 + μΔt)^N (Euler's method for the mean) and strong error² = A^N − 2B^N + C^N.
- Random-sign errors of size Δt add to √(TΔt) (strong order ½), and their zero mean keeps weak order 1.
- Failure case: at μ = 1, σ = 2, T = 5, M = 1000 the app's sample mean is 13.05 ± 4.95 against the true 148.4. Explained by exponential tilting, e^{sz}φ(z) = e^{s²/2}φ(z − s).
- Optimal split of a budget between paths and steps: variance = 2 · bias².
- Convexity link back to Buffon's bias in `estimating-pi`.

## Old claims that were wrong or loose, and what was done

- "Milstein is a second order method": wrong. Now strong order 1, weak order 1, stated as a theorem.
- Strong convergence defined as almost-sure convergence "by Markov's inequality": wrong. Now defined as the RMS error, with a Chebyshev exercise for the probability of a large error.
- Weak convergence defined only through E[X]: now through E[g(X)] for test functions g.
- The orders ½ and 1 were never stated: now derived heuristically and stated as a theorem.
- "Nowhere differentiable" listed as a defining property of Brownian motion: now a consequence, shown in an exercise.
- Sample space described as "the set of gas molecules": dropped.
- "In the homework assignment…" callout and the applications callout: dropped; applications are folded into the introduction.

## TODOs

- The old chapter had no `<!-- TODO -->` comments.

## New `references.bib` entries

Appended at the end, all written from memory, not looked up:

- `maruyama1955`, `kloeden1992`, `higham2001`, `oksendal2003`, `giles2008`. The DOIs and page ranges especially should be checked.

## Checks

- Tests: `node --test chapters/stochastic-equations/method.test.js` passes, 18 of 18.
  - The literal `node --test chapters/stochastic-equations/` fails on Node 24 with MODULE_NOT_FOUND; it treats the directory as a module, so the file was run.
  - `npm install` was not run: the worktree has no `node_modules`, but `mathjs` resolves from the base checkout's.
- Render: `quarto render chapters/stochastic-equations/index.qmd` finishes with no errors and no unresolved crossrefs or citations.
- Browser (headless Chromium):
  - No uncaught errors and no `.observablehq--error` cells in light, dark or after driving controls; only the giscus 404s.
  - Every stat row matches the numbers computed beforehand.
  - Screenshots were taken at 1300 px, 400 px and in dark mode; nine of them were looked at, at least one per app or figure.
  - Every slider was driven at both ends, the select at all three options, and all three redraw buttons.
- One unexplained item: one of about seven 400 px loads logged `<rect> attribute width: A negative value is not valid` console errors. Five targeted reruns, including `estimating-integrals`, did not reproduce it. The guess is OJS `width` being 0 for a moment, but that is not diagnosed and no guard was added.
- One of the agent's own check scripts hung and was killed; it was a script problem, not the page.

## For a human reviewer

- Seed choice: the path behind the squared-increments figure and the ∫W dW table uses seed 6. Seed 2 put the last table row 2.65 standard deviations from its limit, which would mislead the "how close are the last rows?" exercise. The tests pin W(1) ≈ −0.242 and the app's 13.05 ± 4.95.
- Theorem conditions for the Euler–Maruyama and Milstein orders are stated loosely ("sufficiently smooth, bounded derivatives") with a pointer to Kloeden–Platen.
- Strong error is defined as RMS, not E|·|; the text notes the difference. This lets the closed form and the figures agree.
- In the error figures the RMS line sits at or above the 80% band, because the path errors are heavy-tailed. This is correct but may look odd.
- At σ ≥ 2 the fit from 1000 paths drops to about 0.37 (heavy tails), so the figure's σ slider stops at 1.5.
- Step sliders are labelled "Steps N = 2ᵏ: k" and hold the exponent, so that grids nest.
- The best N in the budget figure can only be read roughly from a decade-ticked log axis.
- The figure helpers are a third per-page copy (`sdeFigure`, `sdeRateFigure`, log axis, `sdePaused`). The guide says a third copy should prompt moving them into mathviz; that was out of scope here.
- The closing sentence about the Ising chapter and the links to `../variance-reduction/` are page-level only, since those chapters are being rewritten.
- Files changed: `chapters/stochastic-equations/index.qmd`, `method.js`, `method.test.js`, and `references.bib`.

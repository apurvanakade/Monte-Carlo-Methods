# Probability review rewrite: agent report

Report of the Fable agent that rewrote `chapters/probability-review/` on branch `fable/probability-review` (last chapter commit `5e6ae5a`, after `5aa10c8`). No PR opened.

## Principle and opening question

- Opening question: "Roll a fair die 100 times and average: how close to 3.5? A friend reports 3.8 — is the die fair?" Answered in the chapter: SE 0.171, 1.76 SE away, CLT probability ≈ 0.08 (exact 0.084, Chebyshev bound 0.324), i.e. about one time in twelve.
- Governing principle (callout in the intro): "An estimate is a random variable" — its mean says where the method aims, its variance how far it scatters.

## Sections

All old `#sec-` ids kept, including the externally linked `#sec-conditioning` and `#sec-estimation-theory`.

- Random variables `#sec-random-variables` → Independence and sums `#sec-pr-sums` (figure: matches in a shuffled deck, deck-size slider)
- Conditioning `#sec-conditioning` → Total expectation and total variance `#sec-pr-total` (figure: sum and max of two dice against the first die)
- Estimators `#sec-estimation-theory` → The sample mean, Relative error, Estimating the variance (figure: die-average error against σ/√N)
- Limit theorems `#sec-limit-theorems` → app `#clt-app`, Confidence intervals `#sec-pr-ci`, When the interval lies `#sec-pr-coverage`, Heavy tails `#sec-pr-heavy` (figure)
- The delta method `#sec-delta-method` (figure with p slider)
- Dependent samples `#sec-dependent-samples` (figure with ρ slider)
- Summary, link to Markov chains, References
- 24 exercises; old `#def-`/`#thm-` ids kept; added `#def-sample-variance`, `#def-pr-ess`; dropped `#rem-heavy-tails` (now a subsection; nothing linked to it).

## Tricks and threads

- Thread callout: "Means always add; variances add when the covariances vanish" — reused for dependent samples.
- Second thread (remark): add and subtract a mean, cross term vanishes — Var = E[X²] − μ², total variance, MSE = Var + Bias², the N − 1, best predictor.
- Matches in a shuffled deck: mean 1 and variance 1 for every deck size; the covariances supply exactly the 1/n the binomial lacks.
- Random number of dice: Var(T) = 10.21 + 35.73; the naive guess is 4.5 times too small.
- Plug-in estimator p̂(1 − p̂): bias exactly −p(1 − p)/N (second-order Taylor is exact), and removing it gives S² — the N − 1 again.
- Delta method fails at p = 1/2 (g′ = 0): SE drops to ≈ 0.354/N and |Bias|/SE → 1/√2, so the bias is not negligible.
- Heavy tail U^(−2/3): the largest sample alone moves the average by N^(−1/3).
- Three "confident wrong answer" cases: rare event with no hits (interval [0, 0], coverage 63.5%), infinite variance (≈ 80%), correlated chain with the naive interval (≈ 35% at ρ = 0.9).
- Shared noise (equicorrelated samples): Var → ρσ², never zero; also bounds ρ ≥ −1/(N − 1).
- Shrinkage cX̄: unbiased is not minimum-MSE (0.24% gain for the die).

## Old claims that were loose or wrong

- "Squared bias is negligible, the error still falls at N^(−1/2)" for any g(p̂): false where g′(p) = 0 → exercise and figure.
- "About 95% of the intervals contain θ": only for large N and finite variance → section "When the interval lies", coverage readouts in the app.
- "Replacing σ by S_N does not change the limit": true in the limit, not at finite N → the app shows both coverages (die at N = 2: 93% against 61%).
- Infinite variance "converges slower than N^(−1/2)": now quantified (N^(−1/3), fitted 0.33) with a figure.
- Everything else in the old text checked out and was kept as exercises.

## TODOs

- The old chapter had no `<!-- TODO -->` comments.

## `references.bib`

Appended at the end, all three written from memory, not looked up:

- `durrett2019` (Probability: Theory and Examples, 5th ed.; cited with Sections 2.4 and 3.4)
- `feller1971` (vol. 2, 2nd ed.; no locator)
- `casella2002` (Statistical Inference, 2nd ed.; cited with Section 5.5)

## Checks

- Tests: 15 pass, 0 fail. `node --test chapters/probability-review/` fails on Node 24 (it treats the directory as a module, `MODULE_NOT_FOUND`), so `node --test "chapters/probability-review/*.test.js"` was run.
- Render: `quarto render chapters/probability-review/index.qmd` finished with no errors, warnings or unresolved crossrefs.
- Browser (headless Chromium, shared Playwright): no uncaught errors, no `.observablehq--error` cells; the only console errors are the two giscus 404s. Every stat-row readout matched the pre-computed numbers. Screenshots viewed at 1280 px, 400 px (no horizontal overflow) and dark mode; every slider driven at both ends, every distribution option, the redraw button (URL sync works).
- Not done: the legend overlay was not clicked, and it does not appear in the 400 px screenshot of the app (assumed to be mathviz's narrow-width behaviour; not compared with another chapter).
- Not looked at: about half the screenshots (e.g. dark versions of the dice, delta and chain figures) were taken but not individually inspected.

## For a human reviewer

- `prFigure`/`prLogAxis`/`prRateFigure`/`prPaused` are a third per-page copy of the analysis-figure helpers; the guide says a third copy should prompt moving them into mathviz.
- `standardizedHistogram` in `method.js` is its own binning rather than `VM.distributions.histogramBins`: fixed-width bins showed ripples for discrete averages, so its bars hold a whole number of lattice steps. A candidate for mathviz.
- Scope judgement: the chain X_{i+1} = ρX_i + √(1 − ρ²)Z and effective sample size are taught here in one exercise and a figure; `markov-chains/` also covers autocorrelation and the chain CLT, so check for overlap once that chapter is rewritten.
- The "Covered" readouts and "Error ratio" tiles sit next to exercises that ask the reader to predict them; they were treated as checks, as the model chapter's standard-error tile is, but it is a judgement call under "a readout must not print the answer".
- The opening numbers: 0.08 is the CLT value the exercise yields; 0.084 is the exact convolution value stated in the prose.
- Files changed: `chapters/probability-review/index.qmd`, `method.js`, `method.test.js`, and `references.bib`.

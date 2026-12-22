# Variance reduction rewrite: agent report

Report of the Fable agent that rewrote `chapters/variance-reduction/` on branch `fable/variance-reduction` (last chapter commit `9658f6b`). No PR opened.

## Principle and opening

- Governing principle (callout, intro): "Same mean, smaller variance" — replace the averaged random variable by one with the same mean and a smaller variance, built from something known about the problem.
- Opening question: the unit ball in 20 dimensions needed ~4×10⁹ hit-or-miss points for 10% (from `estimating-integrals`); by the end of the chapter ~300 do. This delivers the importance-sampling promise made in `estimating-integrals`.

## Sections

- What a smaller variance buys (`#sec-vr-efficiency`): variance reduction factor, equal-cost comparison, test integral ∫₀¹eˣdx (242,000 evaluations for SE 0.001).
- Antithetic variates (`#sec-vr-antithetic`): app `#anti-app`.
- Control variates (`#sec-vr-control`), with Estimating the coefficient (`#sec-vr-regression`): app `#cv-app`, figure of three estimators at equal cost.
- Common random numbers (`#sec-vr-crn`), with Derivatives (`#sec-vr-derivative`): two-server figure with a μ₂ slider, RMS error against step h.
- Importance sampling (`#sec-vr-importance`): Rare events, Sampling from the wrong distribution (app `#tail-app`), The ball again, When importance sampling fails (slider figure), remark on self-normalized weights.
- Summary, link to `stochastic-equations`, References.
- 22 exercises, 3 apps, 7 figures.

## Tricks and threads

- Thread callout "Correlation is a resource" (Var(A±B)): used for antithetic pairs, control variates and common random numbers.
- Even/odd decomposition about ½: the pair average is exactly the even part, so ρ = (σₑ²−σₒ²)/(σₑ²+σₒ²) — the identity behind the monotone inequality.
- Independent-copy trick for Cov(f(U), f(1−U)) ≤ 0, reused for the queues.
- Control variates are least-squares regression; an estimated β gives bias −Cov(β̂, C̄) of order 1/N (ties to Buffon).
- Mirror against straight line: control leaves σₑ²+r², antithetic 2σₑ²; for eˣ control wins by ~2 (factor 61 against 31).
- Common random numbers: correlation 0.87 buys only 1.9 because the two variances differ; for a finite-difference derivative they restore N^(-1/2) from N^(-1/3).
- Importance sampling: completing the square gives e^{μ²}P(Z>γ+μ); the exponential proposal proves P(Z>γ) ≤ φ(γ)/γ and its relative variance falls as the event gets rarer (29 million → 510 → 1 sample at γ = 4.5).
- Bounded weights bound the relative variance; with Stirling the ball costs ~√(πd) instead of super-exponential.
- Failure case: proposal N(0, s²) for E[X²] has variance 3s⁶/(2s²−1)^{5/2}, infinite for s² ≤ ½; at s = 0.5 only 114 of 200 nominal 95% intervals cover the truth.

## Old claims that were wrong or loose

- "Thinning the samples reduces variance": dropped. It was the old intro's motivation and is not true of the estimator; dependent samples are covered in `probability-review`.
- "Antithetic variates are never worse than standard MC": true only for monotone integrands. Now an exercise: sin(πx) doubles the variance.
- "Control variates exploit positive correlation": only ρ² matters; now an exercise part.
- "Proposal should have heavier tails" (vague) and "poor q increases variance": turned into the infinite-variance section with closed forms.
- "Importance sampling requires knowing the normalizing constant": kept as a remark on self-normalized weights, not developed.
- The old M/M/1 example reported a variance reduction without saying why it was modest; now explained by the unequal variances.

## TODOs

- The old chapter had no `<!-- TODO -->` comments.

## `references.bib`

Appended at the end, both written from memory, not looked up:

- `owen2013`: Owen, *Monte Carlo Theory, Methods and Examples*, with URL.
- `hammersley1956`: Hammersley and Morton, "A new Monte Carlo technique: antithetic variates", Proc. Cambridge Phil. Soc. 52(3), 449–475, with DOI. Volume, pages and DOI should be verified.

## Checks

- Tests: 23 of 23 pass with `node --test chapters/variance-reduction/method.test.js`. The directory form `node --test chapters/variance-reduction/` fails on this machine's Node 24 with MODULE_NOT_FOUND (it treats the directory as a module), so the file path was run.
- Render: `quarto render chapters/variance-reduction/index.qmd` finished with no errors, warnings or unresolved crossrefs.
- Browser (headless Chromium):
  - No uncaught errors and no `.observablehq--error` cells; only the two expected giscus 404s.
  - All six stat rows match the numbers computed beforehand.
  - Every selector option, slider end and draw button was driven once; values matched the prose (e.g. queue ratio 14.11 and 1.15, tail μ = 4.5 gives 507 samples above γ and 7.0% relative SE).
  - Screenshots at 1300 px, 400 px and dark mode were looked at and are fine.
  - One 400 px run logged transient console errors "`<rect>` attribute width: A negative value is not valid" (Observable Plot drawn while the column width was momentarily 0). Three further 400 px runs, including a side-by-side with `estimating-integrals`, did not reproduce it. Believed to be a load-time artifact of the shared `width` pattern under machine load, but that is not proven.

## For a human reviewer

- Page title changed from "Variance Reduction Techniques" to "Variance Reduction"; this changes the sidebar text.
- The old figures (running-average charts, β table, paired-wait plots, three-customer table) are all replaced; `method.js` is rewritten, so old seeds and pictures are not preserved.
- The M/M/1 queue is kept as the common-random-numbers example but described from scratch in one paragraph (Lindley recursion); check that this is within the readers' level.
- The N^(-1/3) rate for the independent finite difference is derived in an exercise but has no figure of its own; the figure shows error against h at N = 1000.
- The chapter is long. The self-normalized estimator is only a remark, and stratified sampling is not covered.
- The analysis-figure helpers (`vrFigure`, log axis, paused slider) are a third per-page copy; the guide says this should prompt moving them into mathviz.
- Cross-page links use stable anchors only into `estimating-pi` and `estimating-integrals`; `rejection-sampling`, `metropolis-hastings` and `stochastic-equations` are linked by page.
- The antithetic app's overlay legend starts over the top-left of the chart, where pair averages can sit; it is draggable.
- Files changed: `chapters/variance-reduction/index.qmd`, `method.js`, `method.test.js`, and `references.bib`.

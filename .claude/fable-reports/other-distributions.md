# Other distributions rewrite: agent report

Report of the Fable agent that rewrote `chapters/other-distributions/` on branch `fable/other-distributions` (last chapter commit `2d00d95`). No PR opened.

## Principle and opening

- Opening question: how to sample the density `360 x²(1−x)⁷` (Beta(3, 8)). Its CDF is a degree-10 polynomial with no inverse formula, yet the third smallest of ten uniforms is an exact sample.
- Governing principle (callout "Simulate the experiment"): if a distribution is the outcome of an experiment built from variables we can already sample, running the experiment samples it; the CDF is never needed.
- Recurring thread (callout "Count the uniforms"): a distribution has many exact samplers, and they differ in cost. It returns in every section.

## Sections

1. The Beta distribution: definition, the coin story, where inverse transform works (Beta(a, 1)) and where it doesn't.
2. Order statistics: largest of n, k-th smallest, app `#order-app`; subsections "Moments without integrals" and "What does it cost?".
3. Ratios of sums: sums of exponentials give Gamma(k), the gamma ratio gives Beta; subsections "Beyond integers" (slider figure) and "When the product vanishes" (figure).
4. Mixtures: density, mean, variance, app `#mixture-app`; subsections "One bump or two?" and "A mixture is not a weighted sum" (figure).
5. Composition: a polynomial density as a mixture of Beta(i, 1) (figure).
6. Summary, link to Rejection sampling, References.

## Tricks given room

- The Beta CDF is a binomial tail, and its derivative telescopes; the density is then read off combinatorially.
- Mean of Beta from the n+1 exchangeable gaps (circle argument), no integral; the median of n uniforms needs 3 times the samples of the mean.
- Gamma ratio by change of variables: independence of ratio and sum, and the Beta normalizing constant falls out with no integration.
- Γ(½) = √π from Z²/2; the arcsine law as cos²(2πU) versus sin²(πU/2) by inversion.
- Failure case: a product of about 745 uniforms underflows, so the two-logarithm formula returns exactly 0 for Beta(300, 800), with sample variance 0. Linked to the zero-hits failure in estimating-integrals.
- Mixture variance as within plus between; an equal mixture of unit normals is bimodal only when d > 2; the weighted sum has the same mean but variance 0.58 against 4.36.
- Remarks: order statistics equal normalized Poisson arrival times; stratifying the label; continuous labels (pointer to Gibbs).

## Old claims that were wrong or loose

- "For non-integer α, β the CDF has no closed form, so use order statistics instead" was backwards: order statistics only reach integer parameters, which is exactly when the CDF is an explicit polynomial. This became the cost exercise, and non-integer parameters are handled by the gamma ratio (half-integers here, the rest deferred to rejection sampling).
- The "partial proof" that stopped before the cancellation is now the telescoping exercise.
- "A simple algorithm" with no cost stated: now counted as a+b−1 uniforms plus a sort.
- "Bimodal if the means are sufficiently different" is now the quantitative d > 2 result, with the unequal-weights counterexample (w = 0.9, d = 3 shows one bump).
- The mixture-versus-linear-combination warning was correct; it is now an exercise and one overlaid figure. The example was changed to equal unit variances (N(∓d/2, 1)) so the variance has the closed form 1 + w(1−w)d²; the old N(2, 0.5²) case survives only as a test.

## TODOs

- The chapter had no `<!-- TODO -->` comments.

## `references.bib`

- One entry appended at the end: `devroye1986` (Devroye, *Non-Uniform Random Variate Generation*, Springer, New York, 1986). Written from memory, including the DOI `10.1007/978-1-4613-8643-8`; please verify the DOI.

## Checks

- Tests: 19 of 19 pass with `node --test "chapters/other-distributions/*.test.js"`. The directory form (`node --test chapters/other-distributions/`) fails on this machine's Node 24 with MODULE_NOT_FOUND, so the glob was used.
- Render: `quarto render chapters/other-distributions/index.qmd` finished with no errors, warnings or unresolved crossrefs.
- Browser (headless Chromium):
  - No uncaught errors and no `.observablehq--error` cells; the only console errors are the two expected 404s.
  - Readouts match the precomputed numbers: order app 0.2712 / 0.0175 at N = 1000 and 0.2737 / 0.0167 at N = 5000; mixture app 690 / −0.783 / 4.372, and −0.802 / 4.338 at N = 5000; ratio figure 0.4968 / 0.1268.
  - Controls driven: every slider at both ends, both "Draw new samples" buttons, and the ratio figure's a and b sliders.
  - Screenshots taken at desktop width, 400 px and dark mode; most were looked at, not all. No horizontal overflow at 400 px.
- Not checked: the legend toggles, fullscreen, the Share/embed view, and opening a shared URL with parameters (the URL was seen updating, nothing more).

## For the reviewer

- The chapter is much larger than before (128 lines to about 800) and adds Gamma material: sums of exponentials, the gamma ratio, half-integers via squared normals. Check for overlap with the rewritten inverse-transform chapter (exponential, Box–Muller, Poisson process) and rejection-sampling chapter (which uses Beta as a proposal). Those are linked only by page.
- The `rem-od-poisson` remark states the fact that normalized exponential partial sums are distributed as sorted uniforms, without proof or citation.
- The underflow threshold is given as 2⁻¹⁰⁷⁵ ≈ e⁻⁷⁴⁵. The simulated underflow rates track the Gamma-tail prediction to within sampling noise (tested).
- The order app's legend sits top-right and covers part of the chart at the 680 px column width; it is draggable.
- The Plot-figure helpers are copied per page again (`odFigure`, `odHistogramFigure`, `odPaused`). This is the third copy the guide says should prompt a move into mathviz.
- `rem-od-stratified` introduces stratified sampling in one paragraph; variance-reduction does not currently cover it.
- Files changed: `chapters/other-distributions/index.qmd`, `method.js`, `method.test.js`, and `references.bib`.

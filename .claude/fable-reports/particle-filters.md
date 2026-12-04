# Particle filters rewrite: agent report

Report of the Fable agent that rewrote `chapters/particle-filters/` on branch `fable/particle-filters` (last chapter commit `2dcc158`). No PR opened.

## Files changed

- `chapters/particle-filters/index.qmd` (full rewrite)
- `chapters/particle-filters/method.js` (full rewrite)
- `chapters/particle-filters/method.test.js` (full rewrite, 17 tests)
- `references.bib` (11 entries appended at the end)

## Principle and opening question

- **Opening question:** a sensor reads a wandering object's position once a second with an error of about 1 m; after fifty readings, how well do we know where it is now? Answer: 0.79 m = √(1/φ), the golden ratio.
- **Governing principle** (callout in Resampling, where the method first appears): carry a weighted sample forward one observation at a time: move, reweight, resample, so heavy particles multiply and light ones die out.

## Sections

1. Filtering: state-space model, a two-state weather filter by hand, the predict/update recursion.
2. The Kalman filter: precisions add, Fibonacci gains, golden-ratio variance, the filter forgets; then what breaks it (nonlinear sensor, grids in 6 dimensions).
3. Importance sampling over paths: weights are likelihoods, the effective sample size, one observation's cost ρ, weights that multiply.
4. Resampling: multinomial and systematic, with a small app (`#resample-app`) and a remark on the family tree.
5. The bootstrap filter: main app (`#pf-app`) against the Kalman filter, a convergence theorem, a rate figure, and a nonlinear model.
6. Where the bootstrap filter struggles: sharp observations and the optimal proposal; many dimensions.
7. Summary, References.

## Tricks and threads

- **Fibonacci and the golden ratio:** with q = r = 1 the Kalman gains are 1/2, 3/5, 8/13, … and converge to 1/φ.
- **Thread, named in a callout: the sum of squared weights.** 1/Σwᵢ² appears as the variance of a weighted average, as N/(1+c²), and as the probability that two resampled particles share a parent.
- **Closed form for one Gaussian reweighting:** ρ = (s²+r)/√(r(2s²+r))·exp(…). It shows a more precise sensor makes the weights worse, and reused with other arguments it compares the bootstrap and optimal proposals.
- **Time is a dimension:** importance sampling over paths costs a factor of about 0.50 per step, so about 10¹⁷ paths for an effective sample size of 100 at t = 50; linked to ρ^d in Estimating integrals.
- **Resampling is conditioning run backwards:** it adds variance to the present estimate (law of total variance), so the filter reports its estimate before resampling. Linked to "Conditioning reduces variance" in Estimating integrals.
- **1/e:** multinomial resampling loses 37% of the particles even with equal weights; systematic resampling loses none. Linked to the bootstrap chapter.
- **Failure case:** a sample's own ESS is optimistic once the weights degenerate (it reads about 10 at t = 10 where the N→∞ limit is about 1). This came out of the simulation and became an exercise part.
- **Nonlinear model:** the filter knows |X| to about 1.2 but X only to about 6.4, because the sign is undetermined and the filter has two peaks.

## Old claims that were wrong or loose

- **"N_eff = 1/(Var(w)+1)"**, derived from a wrong variance formula. Replaced by N_eff = N/(1+c²), derived in an exercise.
- **"Resampling restores N_eff = N."** It resets the weights but leaves duplicates; now the exercises on resampling noise and on who survives.
- **"Scalable: performance degrades gracefully"**, which contradicted the curse-of-dimensionality bullet in the same list. Now the ρ^d exercise.
- **"The optimal proposal is exactly the quantity we are trying to estimate."** It is the one-step conditional p(x_t | x_{t−1}, y_t), unavailable because of its normalizing integral. Fixed.
- **"With the optimal proposal the filter converges to the Kalman filter."** True of any proposal. Dropped; the convergence theorem covers it.
- **"Particle filtering, also known as sequential importance sampling."** SIS is the filter without resampling; it is now its own section, as the method that fails.
- **"500 particles provide good approximation quality."** Replaced by measured errors against the exact filter.

## Removed from the old chapter

- The 2-D constant-velocity tracking example and its four charts. Replaced by the 1-D random-walk model, where the exact answer exists and every claim can be checked. A reviewer may want the 2-D tracker back as a closing example.
- The applications list and the "when to use" bullet lists.

## TODOs

- The old chapter had no `<!-- TODO -->` comments.

## `references.bib`

- All 11 new entries are **written from memory, not looked up**, including DOIs and page numbers: `kalman1960`, `gordon1993`, `kong1994`, `kitagawa1996`, `liu1998`, `doucet2000`, `crisan2002`, `delmoral2004`, `bengtsson2008`, `doucet2011`, `chopin2020`.

## Checks

- **Tests:** `node --test chapters/particle-filters/method.test.js` passes, 17 of 17. `node --test chapters/particle-filters/` with a directory fails under Node 24 (MODULE_NOT_FOUND), so the file path was used. The full `npm test` was not run.
- **Render:** `quarto render chapters/particle-filters/index.qmd` finished with no errors, warnings or unresolved crossrefs. No full-site render was run.
- **Browser** (headless Chromium):
  - No uncaught errors, no `.observablehq--error` cells, no unresolved refs; only the two expected giscus 404s.
  - All five stat rows match the numbers computed beforehand.
  - Every control driven: both selects through all options, both N sliders and the sensor slider at both ends, both buttons; URL parameters sync.
  - Screenshots at 1300 px, 400 px (no horizontal overflow) and dark mode. Both apps and all five figures were looked at at desktop width; in dark mode only `#pf-app` and the nonlinear figure; at 400 px only the two apps. The remaining dark and 400 px screenshots were taken but not viewed.
- **Not done:** slider play buttons, fullscreen, Share/embed mode.

## For a human reviewer

- **Third copy of the analysis-figure helpers** (`pfFigure`, `pfLogAxis`, `pfPowerOfTen`). The guide says a third chapter should prompt moving them to mathviz.
- **Theorem statement** (`@thm-pf-convergence`) and the sentence on time-uniform bounds are from memory of Crisan–Doucet 2002 and Del Moral 2004; worth checking against the sources.
- **The test model's initial law** X₀ ~ N(0, 10) is the agent's choice. The dynamics and noise variances are the standard ones from Gordon et al. and Kitagawa as remembered.
- **The "bootstrap filter" name** is attributed to its resampling step, with the 37% link to the bootstrap chapter.
- **Cross-chapter links:** page-only links to `../variance-reduction/`, `../bootstrap-method/`, `../probability-review/`, `../markov-chains/`; anchored links only into `estimating-pi` and `estimating-integrals`. The chapter gives a one-sentence reminder of importance sampling and relies on Variance reduction for the rest.
- **Page-load cost:** the rate and proposal figures take about 0.5 s of simulation in Node.
- **Legend overlap:** the nonlinear figure's overlay legend sits over the top-left corner; the y-axis was extended so it clears the data.
- **Exercise (e) of "Watching the filter":** at sensor error 3 the app shows the adaptive rule with a smaller error than resampling every step (0.073 against 0.136, one seed). The prose leaves that question open.
- **Closing line** says this is the last chapter and points to the two appendices, since the next sidebar page is Probability review.

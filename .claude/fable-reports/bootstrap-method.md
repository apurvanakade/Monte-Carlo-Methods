# Bootstrap method rewrite: agent report

Report of the Fable agent that rewrote `chapters/bootstrap-method/` on branch `fable/bootstrap-method` (last chapter commit `84c4ffe`, after `da42000`, method + tests). No PR opened.

## Files changed

- `chapters/bootstrap-method/index.qmd` (full rewrite)
- `chapters/bootstrap-method/method.js`, `method.test.js` (full rewrite)
- `references.bib` (5 entries appended at the end)

## Governing principle and opening question

- Opening: 25 component lifetimes (printed), median 0.55. "How far is this number likely to be from the true median lifetime?" Bootstrap answers about 0.21; the truth is 0.2019.
- Principle (callout, in the section that introduces resampling): a resample is to the sample as the sample is to the population, so replace the unknown F by the empirical distribution and watch the statistic vary over resamples.
- The data are 25 Exp(1) draws (seed 2, rounded to 2 decimals), disclosed in section 1 so every bootstrap answer is checked against an exact truth.

## Sections

1. A standard error without a formula (mean = formula + plug-in; median theorem; exact SE for exponential data)
2. Resampling (empirical distribution, resample app) / The bootstrap standard error (bootstrap app)
3. Two sources of error: the ideal bootstrap of the median / Monte Carlo error / Statistical error
4. Bias
5. Confidence intervals
6. When the bootstrap fails
7. The parametric bootstrap
8. Summary, link to Particle filters, References

16 exercises, 2 theorems, 2 apps (`resample-app`, `boot-app`), 4 figures, 1 table.

## Tricks and threads

- Thread, named in a "Two errors" callout: Monte Carlo error falls like B^-1/2 and is controllable; statistical error is fixed by the n data points ("resamples are not data").
- One delta-method formula, relative SD of a standard deviation ≈ sqrt((κ−1)/(4m)), used twice: m = B gives Monte Carlo error (200 resamples for 5%), m = n gives statistical error (28% for 25 exponential lifetimes).
- Exact bootstrap of the median by counting: P*(M* ≤ x_(k)) = P(Bin(n, k/n) ≥ r+1), so n terms instead of C(2n−1, n) resamples. Used for the ideal SE 0.2146, the table, and the statistical-error figure.
- Memoryless spacings give the exact SE of an exponential median, sqrt(Σ_{13}^{25} 1/i²) = 0.2019.
- (1−1/n)^n → 1/e appears twice: a resample leaves out 36.8% of the data, and it contains the maximum with probability 0.632.
- Bootstrap principle as a proof technique: the plug-in variance's bootstrap bias is exactly −σ̂²/n, and the correction is the first term of the geometric series that gives s².
- Percentile interval for the median is [x_(8), x_(18)] with exact, distribution-free coverage 95.7% (Bin(25, 1/2)).
- Failure case: bootstrap of the maximum has an atom of 0.632 at every n; its 95% percentile interval has coverage 0. Parametric bootstrap from U(0, θ̂) is exact (scale family).
- Found by the simulation, not planned: the median's statistical error falls like n^-0.28 against n^-0.47 for the mean. Stated as the n^-1/4 theorem of Hall and Martin, with an exercise reading it off the figure.

## Old claims that were wrong or loose, and what was done

- Var(x̄* | x) = σ̂²/n "with σ̂² using n−1": wrong, it is the n-denominator variance. Now an exercise (factor sqrt((n−1)/n)).
- Var_boot written as equal to the B-replicate formula: conflated the ideal bootstrap with its Monte Carlo approximation. Now the whole "Two sources of error" section.
- "Matches the classical result, evidence of validity": true only for the mean. Replaced by the median check, the consistency theorem and the failure section.
- Percentile method "requires no assumptions and automatically accounts for skewness": replaced by the exact coverage computation and the maximum's zero coverage.
- "Particle filtering, which we explored in the previous chapter": the sidebar has it after this chapter. Now the closing forward link.
- Parametric exponential example "provides exact inference using χ² properties", and the qualitative advantage/disadvantage lists and table: replaced by exact exercises (SE = x̄/√n; factor √3 when the model is wrong).
- Old readout "bias" was |bootstrap mean − true value| of a tail probability, not a bias: dropped with that figure.

## TODOs

- No `<!-- TODO -->` comments in the old chapter.
- Declined from the old text: bootstrap hypothesis testing (a different topic, no natural tie to the chapter's thread), the P(X > 8) tail-probability figure, and the n-by-n grid of mean histograms.

## New `references.bib` entries

All written from memory, none looked up:

- `efron1979` (with DOI 10.1214/aos/1176344552), `efron1993`, `bickel1981`, `hall1988`, `vandervaart1998`. Volume and page numbers for `bickel1981` and `hall1988` deserve a check.

## Checks

- Tests: `node --test chapters/bootstrap-method/` fails on this machine's Node 24 ("Cannot find module", it treats the directory as a file). `node --test chapters/bootstrap-method/method.test.js` passes 15/15. Tests were not weakened.
- Render: `quarto render chapters/bootstrap-method/index.qmd` finishes with no errors, warnings or unresolved crossrefs.
- Browser (headless Chromium):
  - No uncaught errors, no `.observablehq--error` cells; only the two expected giscus 404s.
  - Stat rows match the throwaway script: resample app 16 distinct / 9 left out; boot app (Median, B = 1000) SE 0.2143, true 0.2019, bias 0.0552, percentile [0.34, 1.12]; fitted orders 0.47 and 0.28.
  - Drove every Statistic option at B = 10, 200, 5000, both buttons, one legend toggle in each app, and `?embed=boot-app`.
  - Screenshots looked at for both apps, the table and figures at desktop width; boot app in dark mode; boot app and the statistical-error figure at 400 px (no horizontal overflow). The remaining dark and 400 px screenshots were taken but not all inspected.

## For a human reviewer

- The bias exercise (e) sends the reader to the app, where the default seed shows −0.0356 against the exact −0.0301 (1.4 Monte Carlo SEs); the exercise asks whether that is within Monte Carlo error.
- The app's "True SE" tile is exact for exponential data and is the answer to the truth exercise (d) in section 1; it sits a section later, and later exercises use it for comparison.
- The boot app shows the bootstrap SE of the plug-in variance at 0.27 against a true 0.55; the text uses this as an example of statistical error.
- The analysis-figure helpers (`bsFigure`, log axis, rate figure) are a third per-page copy after `pi*` and `int*`; the guide says that should prompt moving them into mathviz.
- Title kept as "Bootstrap".
- At 400 px the site's sidebar rail overlaps the first control label in the app panel; this is site chrome, not changed here.
- The consistency theorem is stated in the Φ(t/σ) form and the Hall–Martin rate is cited from memory; both worth a glance.

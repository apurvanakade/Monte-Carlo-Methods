# Inverse transform rewrite: agent report

Report of the Fable agent that rewrote `chapters/inverse-transform/` on branch `fable/inverse-transform` (last chapter commit `fb1f8e9`). No PR opened.

## Principle and opening

- **Opening question:** a bulb's lifetime is exponential with mean 1000 hours and the computer hands you U = 0.9; which lifetime should it become? (2303 hours, the 90th percentile.)
- **Governing principle** (callout, where first used): "A uniform random number is a random percentile. To sample from F, draw U and return the quantile X = F⁻¹(U)."
- **Thread** (callout, named once, pointed back to in later sections): "Translate the event back to U": {X ≤ x} = {U ≤ F(x)}.

## Sections

1. Functions of a uniform (`#sec-it-functions`): the distribution of g(U); −ln U, √U.
2. The inverse transform (`#sec-it-inverse`): quantile function, proof by exercise, F(X) is uniform, app `#it-app`; subsection More distributions (`#sec-it-examples`): Weibull, triangular, Cauchy.
3. Jumps and flat stretches (`#sec-it-general`): generalized inverse, figure, discrete case recovered, geometric.
4. Sampling from a slice (`#sec-it-slice`): conditioning X on an interval by restricting U, figure.
5. The normal distribution (`#sec-it-normal`): Newton's method for Φ⁻¹ (`#sec-it-newton`), Box–Muller (`#sec-it-boxmuller`), figure.
6. Poisson counts from exponential gaps (`#sec-it-poisson`): inversion by search, arrivals theorem by exercise, app `#pois-app`, Knuth's product (`#sec-it-knuth`), underflow figure.
7. Summary, link to Other distributions, References.

20 exercises, 2 definitions, 1 remark, 2 apps, 4 static figures.

## Tricks given room

- −ln U and −ln(1−U) from the same U: both Exp(1), correlation 1 − π²/6 ≈ −0.645 (series derivation, scaffolded); linked forward to Variance reduction.
- √U has the law of max(U₁, U₂); max of n uniforms is U^(1/n).
- The single equivalence F⁻¹(u) ≤ x ⇔ u ≤ F(x) makes the method work for every CDF.
- ⌈exponential⌉ is geometric: a discrete inverse in closed form.
- Slice sampling gives the memoryless property in one line; Z > 4 costs about 31,600 naive draws against one uniform.
- Box–Muller as inversion of the radius CDF in two dimensions (the Jacobian factor r).
- Knuth's product, and its failure: for λ > about 745, e^(−λ) underflows and the sampler returns about 745 whatever λ is, with no warning.
- Largest of N exponentials sits near (ln N)/λ; Cauchy sample mean never settles while the median does.

## Old claims that were wrong or loose

- "Not possible to sample from the normal using inverse transform": wrong. Now a section: Φ⁻¹ is computed numerically (Newton, rational approximations), and the app's Standard normal option samples by inversion.
- Knuth derivation had sign errors and ended with `U₁…Uₙ > e^λ`: corrected to `≥ e^(−λ)`, derived in an exercise.
- "Taking logarithms repeatedly can lead to floating point errors": backwards. The logs are the safe, slower route; the product is what underflows. Now an exercise and a figure.
- Knuth algorithm box used `u ~ F(0,1)` and compared against `e^λ`: replaced.
- "Θ = arctan(Y/X) uniform on [0, 2π]": arctan has the wrong range; now the polar angle.
- Theorem required F continuous and strictly increasing, with the generalized inverse as an aside ("think of inf as min"): it is a min by right-continuity, and the theorem holds for every CDF; now its own section.
- Binomial approximation to Poisson called "fast": it is approximate and costly; reduced to a remark with Le Cam's bound (3200 uniforms per sample for error bound 0.01 at λ = 4, against 5 exact).
- Triangular section stopped at "the derivation involves handling the piecewise nature": carried out as an exercise, and it is an app option.
- Poisson theorem proof by "integration by parts repeatedly": now one integration by parts, as a scaffolded exercise.

## TODOs

- No `<!-- TODO -->` comments were in the old chapter.

## `references.bib`

- Appended five entries, all **from memory, not looked up**: `box1958`, `devroye1986`, `knuth1997`, `lecam1960`, `wichura1988`. The Box–Muller DOI in particular should be checked.

## Checks

- **Tests:** 18 pass, 0 fail, run as `node --test "chapters/inverse-transform/*.test.js"`. The directory form `node --test chapters/inverse-transform/` fails on this machine's Node 24 with `MODULE_NOT_FOUND` (it treats the directory as a file), so the glob was used.
- One test needed a fix after first run: the equivalence test hit a rounding tie at u = 0.44, x = 1.2; those exact ties are now skipped with a comment. Not a method bug.
- **Render:** `quarto render chapters/inverse-transform/index.qmd` finishes with no errors, warnings or unresolved crossrefs.
- **Browser** (headless Chromium):
  - No uncaught errors, no `.observablehq--error` cells; only the two expected giscus 404s.
  - Every `.vm-stat-row` readout matched the throwaway script's numbers: all five distributions at N = 10/20, 1000, 2000 with seed 1, and Poisson at λ = 0.5, 4, 20.
  - Driven once: every distribution option, N slider at both ends, both redraw buttons, λ slider at both ends, every legend toggle in both apps.
  - Screenshots viewed at desktop width, 400 px and dark mode for the apps and figures (not every combination of figure and mode was opened).
- **Not verified:** the full site render and full `npm test` (not run); links to other chapters are by page only, and `../estimating-integrals/#sec-int-hard` was checked to exist.

## For a human reviewer

- **Legend over the CDF in `#it-app`:** the six-row overlay legend sits top-right and covers the flat end of the CDF near u = 1. No top corner is free of data; it is draggable and hides below 600 px, as in the model chapter's apps.
- **Poisson stays in this chapter**, as in the old one. If the rewritten Discrete distributions chapter also covers Poisson by search, `@exr-it-poisson-search` overlaps.
- **Third copy of the figure helper:** `itFigure` (chart plus `staticKey`) is a small per-page helper again; the guide says a third chapter should prompt moving it into mathviz.
- **Newton step counts** in the table (4, 6, 8, 11, 18) are pinned by a test; they depend on mathviz's `normalCdf` and the 10⁻¹² tolerance.
- **`poissonInversion`** has a guard that stops the search when the masses underflow; it is tested only at λ = 4 and not used by the page's cells.
- **Largest-sample exercise:** at N = 1000 with the default seed the app shows 8.83 against the predicted "about 7" (within the spread, and the exercise asks for several redraws).
- The prose links to Random numbers, Discrete distributions, Other distributions, Rejection sampling and Variance reduction by page; wording about what those chapters contain may need a touch once they are rewritten.
- Files changed: `chapters/inverse-transform/index.qmd`, `method.js`, `method.test.js`, and `references.bib`.

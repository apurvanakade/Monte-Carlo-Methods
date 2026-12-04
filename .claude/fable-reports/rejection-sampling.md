# Rejection sampling rewrite: agent report

Report of the Fable agent that rewrote `chapters/rejection-sampling/` on branch `fable/rejection-sampling` (last chapter commit `60f2e2f`). No PR opened.

## Principle and opening

- Governing principle (callout in the first section): to sample from a density p, draw a point uniformly from the region under its graph and keep its x-coordinate.
- Opening question: why does "draw exponentials E1, E2; if E2 ≥ (E1 − 1)²/2 return ±E1, else retry" give a standard normal, and where do its 1.32 attempts come from? Answered in "A normal from exponentials" (M = √(2e/π) ≈ 1.3155).
- Thread (callout "Rejection is conditioning"): uniform points stay uniform when those outside a subregion are discarded; reused in every section.

## Sections

- Points under a graph
- Rejection from a box (app `#box-app`; subsections "A box that is too short", "Where the box fails")
- A better envelope (subsections "Acceptance is not cost", "A normal from exponentials" with app `#lap-app`, "Tails")
- Unknown normalizing constants (subsection "Conditioning by rejection")
- Many dimensions (figure: acceptance rate against d)
- Further reading: adaptive rejection sampling (slider figure)
- Summary, References

## Tricks and threads found

- The first accepted point is independent of the waiting time (geometric trials).
- A too-short box or too-light tails silently samples ∝ min(p, Mg); the only trace is an acceptance rate below 1/M.
- Acceptance is not cost: the Beta(2,2) envelope for the triangle accepts 75% against the box's 50%, yet costs 16/3 uniforms per sample against 4.
- Optimizing the Laplace rate: M*(λ) = √(2/π)·e^{λ²/2}/λ, best at λ = 1; the test in logs is the opening recipe.
- Rejection sampling is hit-or-miss integration that keeps its hits: Ẑ = M·K/N. This gives π̂ = 2e(K/N)², with delta-method SE 3.53/√N and an exact bias.
- Normal tail X > 4: naive conditioning costs about 31,600 normals per sample; a shifted exponential envelope accepts 94.7%.
- The best Laplace envelope is the pair of tangent lines to log p at ±1, which ties the hand calculation to adaptive rejection sampling.
- Product targets: acceptance (M*)^(−d); a normal proposal 10% too wide costs about 14,000 proposals per sample at d = 100.

## Old claims that were wrong or loose

- "50% reduction in the expected number of iterations" for the Beta proposal: it is a third (2 → 4/3), and the Beta sampler is actually more expensive in uniforms. Became the section "Acceptance is not cost".
- "Ratio of two small numbers is numerically unstable, so take logs": the real reason is underflow to 0/0. Restated in a remark.
- Adaptive rejection sampling described as a piecewise-linear majorizer with a quadratic CDF: the envelope is piecewise exponential (tangents to log p), inverted with logarithms. Corrected.
- Curse-of-dimensionality bullets ("volumes grow as r^d"): replaced by the exact (M*)^(−d) exercise and figure.
- "Unlike earlier methods, accept-reject is probabilistic": replaced by the geometric number of trials.

## TODOs

- The old chapter had no `<!-- TODO -->` comments.

## Removed file

- `adaptive.png`, a scan of a figure from Gilks and Wild's paper, is deleted and replaced by an OJS figure of an actual adaptive run. Restore it if you want the original image kept.

## New `references.bib` entries (appended at the end)

- `vonneumann1951`, `devroye1986`, `robert1995`: written from memory, including the DOIs for Devroye and Robert, which should be checked.
- `gilks1992`: taken from the old chapter's image caption (journal, volume, pages, DOI).

## Check results

- Tests: `node --test chapters/rejection-sampling/method.test.js` passes, 13 of 13. The directory form `node --test chapters/rejection-sampling/` fails on this machine's Node 24 with MODULE_NOT_FOUND (it treats the directory as a module), so the file path was run instead. `npm test` for the whole repo was not run.
- Render: `quarto render chapters/rejection-sampling/index.qmd` exits 0 with no warnings, errors or unresolved crossrefs. No full-site render was done.
- Browser (headless Chromium):
  - No uncaught errors and no `.observablehq--error` cells, in light or dark mode.
  - Two console 404s, assumed to be giscus; their URLs were not inspected.
  - Every `.vm-stat-row` matched the pre-computed numbers. For example, triangle at N = 5000: 2,505 accepted at the tight box, rate 0.7534 at half height, 0.1284 at four times; Laplace at λ = 0.5, 1, 2: 0.5620, 0.7618, 0.3386; adaptive figure: 0.7602 at 0 rejections, 0.9872 at 12.
  - Controls driven once each: all four targets, both ends of the box-height slider, N, λ at 0.5/1/2, both "Draw new points" buttons, the adaptive slider.
  - Screenshots at 1280 px, 400 px (no horizontal overflow) and dark mode look right.

## For a human reviewer

- The box-height slider is a multiple of max p, from 0.5 to 4. It deliberately goes below 1 so the reader can produce the short-box failure; the first readout tile shows the actual c.
- The five-item legend overlay covers the top-left of both app charts, including the y tick labels. It is draggable, as in other chapters.
- At λ = 0.5 about 5% of Laplace proposals fall outside the chart's |x| ≤ 6 view; they are counted but not drawn.
- `normalTail` and `normalFromExponentials` in `method.js` are used only by the tests, to back the quoted 0.9466 and 1.3155.
- Cross-chapter links by page only: inverse-transform (Box-Muller, exponential), other-distributions (Beta(2,2) as the median of three uniforms), ising-model, gibbs-sampling, metropolis-hastings. If those rewrites drop that content, the sentences need adjusting.
- The per-page figure helper (`rejFigure`) is another copy of the `piFigure`/`intFigure` pattern; the guide suggests moving it into mathviz.
- Files changed: `chapters/rejection-sampling/index.qmd`, `chapters/rejection-sampling/method.js`, `chapters/rejection-sampling/method.test.js`, `references.bib`.

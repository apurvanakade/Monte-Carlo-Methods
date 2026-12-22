# Discrete distributions rewrite: agent report

Report of the Fable agent that rewrote `chapters/discrete-distributions/` on branch `fable/discrete-distributions` (last chapter commit `042ddab`). No PR opened.

## Files

- `chapters/discrete-distributions/index.qmd` (rewritten), `method.js` and `method.test.js` (new), `references.bib` (4 entries appended).

## Governing principle and opening question

- Principle (callout "Sampling is searching", in the introduction): cut [0, 1] into pieces of lengths pᵢ; a uniform number lands in one piece; the lengths decide the distribution, how we find the piece decides only the cost.
- Opening question: choosing a random word from a 100,000-word vocabulary with Zipf frequencies costs about 50,000 comparisons in alphabetical order, 8,271 in frequency order, 17 by binary search, 1 by the alias method.

## Sections

- Cutting up the unit interval (inversion sampler, app, checking a sampler by its frequencies)
  - The cost of a sample (linear search, best order, the vocabulary numbers)
- Binary search (⌈log₂ n⌉; when linear search wins; entropy remark)
- The alias method (construction by hand, proof it always works, the sampler, app)
  - Comparing the searches (cost figure on Zipf, n = 10 to 10⁵)
- Using the structure of the distribution
  - The binomial distribution (counting successes, search from 0 by the pmf ratio, underflow, search from the mode, cost figure with a p slider)
  - The geometric distribution (closed-form inversion; binomial from geometric gaps)
- Summary, References
- 19 exercises, 2 definitions, 3 callouts, 2 remarks, 2 apps (`inv-app`, `alias-app`), 2 figures.

## Tricks and threads

- Thread, "likely outcomes first": E[C] = Σ i·pᵢ, minimized by decreasing order (adjacent-swap argument); it returns as the binomial search from the mode, which gets the sorted order for free from unimodality.
- Random order costs (n+1)/2 whatever the probabilities; reversing an order gives n+1−E[C].
- Tail-sum formula for pᵢ = 2⁻ⁱ: linear search needs under 2 comparisons for any n, so it beats binary search.
- Alias method: every distribution on n outcomes is a uniform choice of column plus one biased coin; one uniform suffices because the integer and fractional parts of nU are independent.
- Search from the mode costs about 1 + 2σ√(2/π) via E|Z|: 23.6 exact for Binomial(1000, 0.3), against 301 from zero and 1000 uniforms for counting successes.
- Failure case: q^n underflows to 0 (p = 1/2, n ≥ 1075), so the search from 0 returns n every time with no error.
- Geometric: X = ⌈ln(1−U)/ln q⌉, a search solved by algebra.

## Old claims that were wrong or loose

- "Binary search reduces O(n) to O(log n)": true of the worst case only. Now an exercise where linear search wins on average, plus the entropy remark.
- Summing n Bernoullis presented as the "more natural" binomial method: it is the most expensive of the three. Now compared quantitatively in exercises and a figure.
- "Works well when n is not too large; more efficient algorithms exist": replaced by the derived rates (n, np+1, about 1.6√(npq)) and a remark citing BTPE rejection.
- Numbered algorithm lists and callout-note algorithms are gone; the content is in definitions and exercises.

## TODOs

- The old file had no `<!-- TODO -->` comments.

## New `references.bib` entries

All written from memory, not looked up:

- `walker1977`, `devroye1986`, `cover2006`, `kachitvichyanukul1988`.
- Please verify the DOIs, pages and ISBNs, and the chapter pointers used in the text: "Devroye chap. 3" and "Cover and Thomas chap. 5".

## Checks

- Tests: 14/14 pass with `node --test "chapters/discrete-distributions/*.test.js"`. The directory form `node --test chapters/discrete-distributions/` fails on this machine's Node 24 with MODULE_NOT_FOUND (it treats the path as a file), so the glob was used. The full `npm test` was not run.
- Render: `quarto render chapters/discrete-distributions/index.qmd` finishes with no errors, no warnings and no unresolved crossrefs.
- Browser (headless Chromium, shared Playwright):
  - No uncaught errors and no `.observablehq--error` cells; only the two expected giscus 404s.
  - Every `.vm-stat-row` matches the script's numbers (e.g. mean comparisons 2.300 / 1.700 at N = 5000; Zipf readouts 50,736 / 8,164 / 16.75 / 1; fitted orders 1.00 / 0.99 / 0.48).
  - Drove every select option, the N sliders at both ends, both redraw buttons, the legend toggles and the p slider at 0.05 and 0.5.
  - Looked at screenshots at 1280 px and 400 px; dark mode at 1280 px only.
  - A full-page Playwright screenshot logs `<rect> width negative` console errors. The same happens on `estimating-pi` and `estimating-integrals` and not on a normal load, so it was treated as a capture artefact.
- Not checked: embed mode (`?embed=inv-app`), fullscreen, reloading from a shared URL (only confirmed the URL parameters are written), and real browsers other than headless Chromium.

## For a human reviewer

- **Legend room in the apps.** Both apps are two-panel Plotly charts, and the floating legend covered the picture. A 96 px top margin is reserved when the column is at least 600 px wide (`discLegendRoom`). This is a page-level layout choice, not a mathviz feature; in fullscreen on a phone the legend can still overlap.
- **Frequency bars are not in the legend.** They are colored per outcome, and the overlay legend takes one color per row, so only "Uniform numbers" and "Probabilities" (and "Random points", "Height 1") are toggleable.
- **Copied helpers.** `discFigure`, `discLogAxis` and `discPaused` are a third copy of the per-page analysis-figure helpers, which the guide says should prompt moving them into mathviz.
- **The Zipf figure's linear-search costs** are read off the sampled outcome's position (found by binary search) rather than by walking up to n pieces; a test asserts the two counts agree. "Random order" averages 10 shuffles, so its dots sit within a few percent of (n+1)/2.
- **Notation.** n is the number of outcomes in the first three sections and the number of trials in the binomial section; the text says so at the switch.
- **Overlap with `inverse-transform`.** That chapter currently covers the Poisson distribution. Here Poisson appears only as one exercise part (the pmf ratio, λ+1 comparisons), and the geometric closed-form inversion is taught here.
- **Entropy remark.** The bounds H ≤ cost < H+1 for comparison searches are stated with the Cover and Thomas citation, not proved.
- **Narrow width.** At 400 px the site's sidebar rail overlaps the left edge of the control labels in the element screenshots; this looked like site chrome rather than the chapter, and was not investigated.

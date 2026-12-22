# Markov chains appendix rewrite: agent report

Report of the Fable agent that rewrote `chapters/markov-chains/` on branch `fable/markov-chains` (last chapter commit `155249d`, after `e8d565f`). No PR opened.

## Files changed

- `chapters/markov-chains/index.qmd`, `method.js`, `method.test.js` (all rewritten); `references.bib` (appended at end)

## Governing principle and opening question

- Principle (callout "The Markov chain Monte Carlo principle"): run a chain whose stationary distribution is the target, and average along it.
- Opening question: a walk on a 15-cycle run for 5000 steps. How long until it forgets its start, and how many independent samples is the run worth?
- Answers the chapter builds to: 43 steps to forget; the run is worth from 226 samples to more than 450,000, depending on the function averaged.

## Sections

- Intro
- Markov chains `#sec-mc-chains`
- Stationary distributions `#sec-mc-stationary`
- Detailed balance `#sec-mc-reversible` (callout "The eigenvalues decide")
- Convergence `#sec-mc-convergence`
- Mixing time `#sec-mc-mixing` (app `#graph-walk-app`, `fig-mc-spectrum`)
- Averages along a chain `#sec-mc-averages`: variance, eigenfunctions, burn-in `#sec-mc-burn-in`, stuck chains `#sec-mc-stuck` (new app `#cycle-app`, `fig-mc-rate`)
- Continuous state spaces `#sec-mc-kernels` (`fig-mc-ar1`)
- Summary; References
- Other figures: `fig-mc-graph`, `fig-mc-evolution`, `fig-mc-two-state`
- Every old def/thm/eq/app id is kept; old section auto-ids survive as empty spans; each is present once in the HTML

## Thread and tricks

- Thread: "The eigenvalues decide" covers both convergence speed and the variance of averages.
- L1 contraction as an exercise, with a 2-norm counterexample
- Two-state chain in closed form
- Lazy walk mixes faster than the simple walk on the odd cycle (22 vs 43 steps)
- Eigenfunction autocorrelation time τ = (1+λ)/(1−λ), including τ < 1 (better than independent)
- Vertex indicator: τ = (n−2)/3
- Burn-in as bias O(1/n) against standard error
- Thinning costs precision (k = 20 gives ×1.258)
- Stuck barbell chain: Φ = 1/114, t_mix 89
- Kac return times: knight returns in 168
- AR(1) chain, tied to Gibbs with ρ = r²

## Old wrong or loose claims, and what was done

- Π entry typo 4/8: corrected to 3/8
- Wrong |λ| ≤ 1 proof and the false "‖v‖₂ ≥ ‖vP‖₂": replaced by the L1 contraction exercise
- "1/4 can be any constant in (0,1)": now only constants below 1/2
- Cheeger misattributed to the gap–mixing bound: split into a relaxation-time theorem and a Cheeger theorem
- "I−P is the normalized Laplacian": dropped
- CLT under geometric ergodicity with only L²: now requires reversibility or 2+δ moments
- ACF-"stability" burn-in algorithm and the "discard / keep every 40th" conflation: removed, replaced by the bias and thinning exercises
- Loose transient definition: dropped
- "Chapter Under Revision" callout: removed

## TODOs

- The chapter had no `<!-- TODO -->` comments; none carried out, none declined

## Bibliography

- Added `levin2017`, `norris1997`, `roberts2004`, `jones2004`, `geyer1992`
- All five written from memory, not looked up: the entries, and any theorem or section numbers cited from them, need checking

## Checks

- **Tests**: `node --test chapters/markov-chains/method.test.js` passes 19/19
  - The directory form `node --test chapters/markov-chains/` fails on Node 24 for every chapter, `estimating-pi` included; nothing was changed for it
- **Render**: `quarto render chapters/markov-chains/index.qmd` is clean, with no warnings and no unresolved crossrefs
- **Browser (headless)**: no uncaught errors, no `.observablehq--error`, only the 2 expected giscus 404s
  - Readouts match the computed numbers
  - Every select, slider (both ends), toggle, button, legend, URL parameter and `?embed=` view was driven
  - Screenshots viewed at desktop, 400px (no horizontal overflow) and dark mode
- **Console artifact**: "negative rect width" errors appear only when Playwright screenshots an element taller than the viewport; the model chapter does the same, and they vanish with a 1400px-tall viewport
- **Not verified**: 20 "Run again" clicks put 11 inside the naive interval, against about 6.5 expected; a separate 400-seed check gave coverage 0.34, matching the text

## For the reviewer

- The mathematics of the new theorem statements: relaxation-time bounds, Cheeger, CLT conditions, halving
- The five bib entries
- Layout of the two apps in the 680px column: the walk app is stacked, graph over the TV panel
- Analysis-figure helpers (`mcFigure`, log axis) are copied locally again; the guide says a third copy should move to mathviz
- The τ estimator was removed from the cycle app (Geyer pairs went negative for the fast mode); it shows lag-1 autocorrelation, and τ estimation is a remark citing Geyer
- Graphs were renamed to "Cycle (n = 15)" and "Path (n = 21)"; old shared URLs with `walk_graph=Cycle (n = 21)` or `Path (n = 31)` fall back to the default

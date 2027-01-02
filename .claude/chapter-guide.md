# Chapter writing guide

Instructions for writing or redoing a chapter of these notes. Read this whole file before drafting; it is about the *content and pedagogy*. The mechanics (OJS cells, `method.js`, figures, apps) are in `CLAUDE.md`. The last part, [Redoing a chapter](#redoing-a-chapter-the-order-of-work), is the order of work for taking an old-style chapter to the new style.

## The model chapter

- `chapters/estimating-pi/index.qmd` is the reference. Read it in full before starting, and match its tone, structure and density.
- `chapters/estimating-integrals/` is the first chapter rewritten toward it, and the source of the procedure below.
- `chapters/random-numbers/`, `chapters/discrete-distributions/`, `chapters/inverse-transform/`, `chapters/mixtures-poisson/` and `chapters/rao-blackwell/` are also rewritten and reviewed.
- Rewritten and under review, each marked by an "Under construction" callout under its title: `probability-review`, `beta-distribution`, `rejection-sampling`, `variance-reduction`, `importance-sampling`, `bootstrap-method`, `stochastic-equations`, `markov-chains`, `metropolis-hastings`, `gibbs-sampling`, `ising-model`, `particle-filters`. Treat them as new-style; a review changes them in place, and the callout comes off once a page is reviewed.
- Written from scratch by AI and not yet reviewed, each marked by an "Under construction" callout that says so: `langevin-algorithm`, `hamiltonian-monte-carlo`, `no-u-turn`, `kalman-filters`, `stochastic-optimization`, `simulated-annealing`, `cross-entropy`. Don't take them as examples of the style.
- Not rewritten: the short introduction pages (`introduction`, `estimation-overview`, `sampling-overview`) and every page in `drafts/`.

## Readers

- Advanced undergraduates and master's students in applied math.
- Assume probability, statistics and linear algebra: expectation, variance, independence, LLN, CLT, conditional distributions, Taylor expansion, matrices and eigenvalues. Use them freely, without re-teaching; a one-line reminder is fine when a fact is about to be used.
- Don't assume measure theory, functional analysis or stochastic processes beyond a first course.

## Exercises drive the content

- Pose most facts as questions, not statements. The prose sets up the question (model, notation, why we care) and the exercise does the work.
- **No answers by default.** Don't follow an exercise with "You should find …" or a comment on what its answer means.
  - State a result only if later prose, a later exercise or a later section uses it, and then only that result, as a fact that moves on ("So an exponential sample is …"). If it is a real statement that is used again, make it a `::: {#prp-…}` block.
  - An app or figure that shows the number is a reason to leave the answer out.
- **Nothing gives an answer away beforehand**: not the introduction, the exercise's title ("What about the sum?", not "The sum is not sufficient"), a hint, a caption, or a table or paragraph above it.
- One exercise, one purpose, typically in 2 to 4 lettered parts (a, b, c …) that climb from a computation to its interpretation ("How does it change with $N$?", "Where do you use independence?").
  - Split one with five or more parts, or with two ideas, into several, with a sentence or two between them saying why we ask the next question.
  - Leave out tangents: a long computation nothing uses later, a curiosity, a second check of the same thing.
- Ask concrete questions: what to compute, show or compare ("Show that $\sqrt{U_1}$ has the same distribution as $M$. Are they always equal?"). No vague ones ("Which property made this possible?", "What remains true?"), and no hints or parenthetical remarks inside a part.
- Write each part in plain words with every object named. Long set-up goes into the prose before the exercise or into a displayed formula.
- Ask for interpretation and sanity checks, not just computation: signs, limits, rates, "how many more samples does one more digit cost?".
- Tie exercises to the chapter's apps where possible: predict a number by hand, then check it in the app (`@exr-pi-decimal`, `@exr-pi-clt` (c)).
- Use `::: {#exr-…}` blocks with a short `## Title`, and refer to them with `@exr-…`.
- An exercise stands on its own: a reader who works only the exercises should still learn the subject. Every symbol an exercise uses is defined in the exercise itself, unless the paragraph (or definition block) directly above it introduces it, where the reader can glance up. A symbol defined in some earlier paragraph, or above an app or figure, is restated in a lead-in sentence (with a `@def-`/`@exr-` reference where there is one). A lead-in says what each symbol means; it never states a result the reader derived earlier (a standard error, a probability, a rate): re-deriving a forgotten one is a good exercise.

## Proofs, derivations, theorems

- Don't expect complicated proofs from students. Short arguments ("show that …" with a one- or two-line idea) are fine.
- Complicated *derivations* are fair game: long Taylor expansions, moment computations, changes of variables, solving for a rate or a constant, as long as each step is mechanical once set up. Scaffold them with lettered parts.
- A result whose proof is beyond the readers' level is stated as a theorem (`::: {#thm-…}`), with a citation where appropriate, and then used. Don't hand-wave a proof sketch in its place; just state it cleanly, then explore it through exercises and apps.
- Put definitions in `::: {#def-…}` blocks, holding only the definition: other names, examples and comments follow as prose. A method or test that is used later gets its own block. Put the central takeaway of a section in a `callout-important` (e.g. "The $N^{-1/2}$ rate").

## Mathematical tricks

- Mathematical tricks are highly valued teaching material. Look for them and give them room.
- Example: in `chapters/estimating-pi/`, Buffon's estimator divides by a random count, so it is biased. The chapter spends a whole section on this: why $\mathbb{E}[1/\hat p] \ne 1/\mathbb{E}[\hat p]$, a second-order Taylor expansion for the bias, the delta method for the variance, convexity to get the sign of the bias, and MSE = Var + Bias² to show the bias is negligible. That is the kind of depth wanted.
- The first, linear analysis (an unbiased average, its variance) alone does not teach enough. Where a chapter's method has a natural non-linear or subtle twist, follow it.
- Other examples of the kind of thing to look for: the one-loop lattice-point count (`@exr-gauss-count`), Barbier's noodle via linearity of expectation over dependent pieces.
- Don't force it. Some chapters have no trick worth teaching; then don't invent one.

## Structure of a chapter

- Open from the previous chapter: what we can do now, what we still can't, and the question this raises. Then one concrete example with a number in it, set up slowly with its formula displayed. Don't answer the question there, and don't list impressive numbers.
  - Take the example from the chapter's first main topic (the height of a random adult, for a chapter that opens with mixtures). An example that belongs to a later section goes there.
  - Come back to it: an exercise in the section that can settle it returns to the opening example with its numbers (`@exr-mp-heights`).
- State the chapter's governing principle, if it has one, in one sentence in a `callout-important`, where it is first used: the introduction, or the section that introduces the chapter's new method when earlier sections come before it.
- Follow with one short sentence or paragraph on what is to come, not a full preview of the sections: no list, no "First, … Second, …".
- Each section sets up a model, poses exercises, and shows the results in an app or figure.
- The topic a course is most likely to teach from the chapter comes first, and the specialized ones follow. `chapters/mixtures-poisson/` opens with mixtures; Poisson counts come after.
- A section uses nothing from a later one, and leans on an earlier one only where it has to, so that a course can skip sections. Composition, for example, uses the densities $i x^{i-1}$ directly, not as Beta distributions. A principle or callout sits where it is first used.
- The text before an app says what it does, in two or three sentences. It doesn't explain what the app's readouts mean.
- Short asides go in a `.remark` block (`::: {#rem-… .remark}`), kept to a few sentences. A side topic that nothing later builds on is a remark, not a section, or is left out.
- A construction that is easier to see than to read (two regions, a flow between states, a resampling scheme) gets a small static diagram.
- End with `## Summary`: one bullet per main section saying what the reader learned there ("In [Buffon's needle](#sec-buffon) we saw …"), linking back to the section (give it a `{#sec-…}` id) rather than re-explaining it. Not so terse it is a bare list of facts, not so long it re-teaches, and nothing the chapter doesn't show. Then a one-line link to the next chapter.
- Cite with `[@key]`; a page that cites ends with `## References` and `::: {#refs}` `:::`.

## Prose

- Running prose, not bullet or numbered lists; lists only in the Summary. Fold an enumeration into ordinary sentences.
- Write in the author's voice: the inviting voice of a textbook or a math paper, not a manual. Read the model chapter's prose for it.
  - "We" and "let us" throughout; "you" when the reader is asked to do something.
  - Full sentences joined by connectives ("So", "But", "Notice that", "In other words", "Recall that"), not a run of clipped statements or aphorisms ("The rate is free of the dimension. The constant is not.").
  - Questions that move the argument along ("Can we do better?", "So why flip the coin at all?").
  - Say when something is surprising or worth noticing, with an occasional exclamation mark.
  - Explain why a result holds or what it means, not only that it holds, unless an exercise asks for exactly that.
- Plain words: no aphorisms, metaphors or personification ("hands it to us", "in disguise"), no clipped fragments, no stacked colons.
- No filler all the same ("of course", a needless "But" or "still"). Define every symbol where it first appears.
- Go from the concrete example to the general statement, and spell out a step rather than compress it into one clever sentence.
- Claims are exact: no "always", "never" or "cannot" that isn't true; say "on average", "for large $n$" or "nearly" where that is the truth.
- Of several numbers, keep the one that makes the point.
- Display (`$$`) a formula that matters, a sequence, a definition by cases or a long chain of equalities (`aligned`), rather than running it inline.
- Link the theorem, exercise or chapter being used.
- American spelling ("neighbor", "behavior").
- Keep a figure's caption to the bare minimum: name what is plotted, in a few words ("The midpoint rule for $\sin x$ on $[0, \pi]$."). Leave out anything the reader can see in the picture or its key (the number of cells, what a dot marks), and anything the text or an exercise beside it already says or asks.
- Say why a quantity matters before computing it (e.g. "Because the estimator is biased, standard error is no longer a good measure of uncertainty").
- Compare methods quantitatively (rates, constants, sample counts), not qualitatively.

## Redoing a chapter: the order of work

How to take an old-style chapter to the new style, step by step, written from the rewrite of `chapters/estimating-integrals/`. The sections above say what a finished chapter looks like; this is the order of work, and what went wrong the first time.

### 1. Read before planning

- The rest of this guide, then the model chapter `chapters/estimating-pi/index.qmd` in full, with its `method.js`.
- The chapter being rewritten: `index.qmd`, `method.js`, `method.test.js`, and any `<!-- TODO -->` comments in it. A TODO is a request from the author; carry it out or say why not.
- Its neighbors:
  - the last line of the previous chapter, which promises what this one does;
  - the next page in `_quarto.yml`'s sidebar, for the closing link;
  - any later chapter that covers a topic this one touches (e.g. `importance-sampling/` for reweighting samples). Link to it; don't teach it here.
- mathviz's docs for whatever the apps will use (`docs/markup.qmd` for layout, `docs/reference/*.qmd` for `VM.*` calls). Check there before inventing a helper.

### 2. Plan the content

Decide these before writing anything:

- **The governing principle and the opening question** (see [Structure of a chapter](#structure-of-a-chapter)). For integrals the principle is: an integral is a volume times an expectation.
- **What the old chapter claimed.** List its statements and check each one. Old chapters contain claims that are loose or wrong (the old integrals chapter said Monte Carlo's performance "doesn't degrade with dimension"; only the rate doesn't). A wrong claim usually marks the place where the real mathematics is: turn it into a section.
- **The tricks.** Look for the non-linear or subtle twist [Mathematical tricks](#mathematical-tricks) asks for. Places to look:
  - two estimators of the same quantity, compared exactly (hit-or-miss against the sample mean, by conditioning);
  - a statement that is true of the rate and false of the constant;
  - a product or other structure that makes a hard quantity computable in closed form (the variance of a product integrand is $\beta^d - \alpha^{2d}$);
  - an identity behind an inequality (Koksma's inequality is one integration by parts);
  - the failure case, where the method returns a confident wrong answer (zero hits, estimated standard error zero).
- **One thread.** Find an idea that recurs and name it once in a callout ("Conditioning reduces variance"), then point back to it from later sections and from other chapters' examples.
- **The order of the sections.** Start from what the reader already has, and let each section's failure motivate the next:
  - first the deterministic method they know from a numerical analysis course, and the problem that breaks it (for integrals: a grid, and the curse of dimensionality, worked as an exercise on the opening question's numbers);
  - then the direct generalization of the previous chapter's method (hit or miss generalizes the circle estimator), with where it in turn fails;
  - only then the chapter's new method (the sample mean), introduced as the fix.

  Don't open with the new method and add the comparisons afterwards.

  In a chapter that collects several methods, rather than building up to one, the most taught topic comes first (see [Structure of a chapter](#structure-of-a-chapter)).
- **Sections**, each as: model, exercises, app or figure. For each section write down the result later sections need, if any, and where they use it; that is the only answer the prose states.
- **Apps and figures.** An app where the reader does something that produces a number an exercise asks for. A figure for every rate claimed. A figure whose parameter matters (dimension, length) gets a slider.
- **Theorems.** What is beyond the readers is stated with a citation and then explored: list those and their sources.

### 3. Methods and numbers first

Write `method.js` and compute every number the prose will quote **before** writing the prose.

- Put each sampler, estimator, rule and error study in `method.js` as plain functions of numbers and a seeded `rng`.
- Write a throwaway script next to it that imports `../../scripts/load-vm.mjs` and `./method.js` and prints:
  - every closed-form number the prose states or an exercise asks for;
  - every simulated number a figure's readout will show, with the page's seeds;
  - the fitted order of every curve;
  - the time each study takes (a figure that re-simulates on a slider should take well under 200 ms).

  Delete the script when done.
- Use what it shows. If the simulation disagrees with the planned prose, the prose changes. If a comparison comes out the other way from expected, that is usually worth an exercise.
- Then write `method.test.js`: fixed seeds, and for each assertion a comment saying why the number is right (a closed form, a known limit, a brute-force check of a clever algorithm).

### 4. Write the page

In this order: setup cell and helpers, then section by section.

- Exercises carry the derivations; the prose after one states a result only if something later uses it. Every number the prose states comes from step 3.
- An exercise part that sends the reader to an app names the control, the value to set, and what to compare with what. Where that is several settings, link to the app with them in the URL (`[the app](?x=1#x-app)`, no math in the link text, only parameters the app reads).
- A table or readout must not print the answer to the exercise beside it. Give the inputs (the fraction $p_d$), not the result (the sample size).
- End with the Summary bullets, the link to the next page, and `## References` if anything is cited. New `references.bib` entries are written from memory unless looked up: say so when reporting.

Patterns that worked:

- **An app in the section that defines its method**, not one app with a method selector: a selector made the reader set a control ("leave *Method* on …") before the second method existed. A comparison of two estimators (hit or miss against the sample mean) is a figure in the section that makes it.
- **A slider for the method's free parameter** (the box height $c$ of hit or miss) with the same seed across its values, so the same points move and only the parameter's effect changes the readout.
- **A slider-driven figure** keeps fixed axes (set both domains, clip the marks), so only the curves move, and reads its slider through a 300 ms pause.
- **Random against deterministic on one chart** (`VM.plotting.convergencePlot`): a random method is its RMS error with a band over many runs (`kind: "band"`); a deterministic one is unjoined dots with its fitted line (`kind: "scatter"` with a `fit`). The fitted orders (`VM.numerical.orderFromErrorsVsN(points, 0, "error", {from: 100}).order`, called directly or through a one-line wrapper that fixes `from`; no fitting code of the page's own) go in a `statRow` under the chart, and the exercise asks the reader to compare them with the derived rate.
- **A product integrand** makes a grid in $d$ dimensions free to evaluate (the grid sum is a one-dimensional sum to the power $d$), so the curse of dimensionality can be drawn out to $10^6$ points.

### 5. Check

- Reread the page once as a student would. For every result stated after an exercise, name the later passage that uses it; if there is none, delete the result.
- The Summary still matches the chapter: titles, results, the order of the sections, no facts that were cut.
- After moving a section, reread the introduction, the sentences that lead into and out of each section, and every "above", "below" and "as we saw": each still has to be true in the new order.
- `node --test chapters/<slug>/method.test.js` passes.
- Load the page in a headless browser and collect: uncaught errors, `.observablehq--error` cells, the text of every `.vm-stat-row`. Compare the readouts with the numbers from step 3.
- Screenshot each app and figure and look at them, at desktop width and at 400 px.
- Dark mode: emulating `prefers-color-scheme` does not switch the site's theme. Call `window.quartoToggleColorScheme()` in the page, then screenshot.
- Drive the controls once: every selector option, each slider at both ends.
- The two 404s from `giscus.app` on a local preview are expected (no discussion exists for the page yet).

### Things that went wrong the first time

- **Almost every exercise was followed by its answer.** This is the edit the author has made most often; see [Exercises drive the content](#exercises-drive-the-content).
- **The prose read like a manual.** The first draft was terse: short declarative sentences, colons, aphorisms, no "we". The author's pages are inviting, the way a textbook is written. Before writing prose, reread a few paragraphs of the model chapter for the voice, and follow [Prose](#prose). Keep the structure (question, app, exercises, explanation, examples); only the sentences change.
- **Cross-page `@exr-…` references don't resolve** on a website. Link instead: `[the standard-error exercise](../estimating-pi/#exr-pi-variance)`. The render prints "Unable to resolve crossref" for each one.
- **`statRow` labels truncate** at about 20 characters, and a fifth tile wraps to its own row. Keep labels short, put the definition in `title`, and keep to four tiles.
- **A safety cap in a study function** (stop the grid at 400 cells per axis) silently cut a curve short in another dimension. Check each slider value's figure, not only the default.
- **A discrete estimator's lower quantile can be zero**, which a log axis can't show: `VM.plotting.convergencePlot` holds a band at the axis floor; a hand-built log chart has to clamp it.
- **The convergence plot, and the analysis figures' wrapper and log axis, are mathviz's**: `VM.plotting.convergencePlot(Plot, {series, references, x, y, title, width})`, `VM.ui.staticFigure(chart, {key, title})` and `VM.plotting.logAxis(lo, hi, {label, every, pad})`. A page defines none of them, and styles them only to change the key's alignment (`.vm-static-figure .vm-static-key { justify-content: center; }`, as `gibbs-sampling` does), in its `<style>` block. A page's own figure builders for any other kind of chart (`piRunsFigure`, `discCostFigure`, ...: a study's data turned into a chart) stay in the page, since each draws a different study.

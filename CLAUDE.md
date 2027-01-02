# CLAUDE.md

Monte Carlo Methods Lecture Notes: a Quarto **website** (`project.type: website`; one flat page per chapter, no book numbering) at <https://montecarlomethods.com>.

- Chapters are prose plus Observable JS (OJS) cells: every figure, and in a few chapters an interactive app, is drawn in the reader's browser. Nothing executes at render time.
- Everything the pages call (`window.VM`, including `VM.mcmc.*`), the `ojs-*`/`vm-*` design-system CSS, the Quarto theme and the site chrome come from the **mathviz** library, which this repo consumes from [apurvanakade/mathviz](https://github.com/apurvanakade/mathviz) (see "mathviz").
- **Writing, rewriting or redesigning a chapter's content:** read [`.claude/chapter-guide.md`](.claude/chapter-guide.md) first. It sets the readers, the exercise-driven style and the model chapter, and gives the order of work for redoing an old-style chapter. This file covers the mechanics.

## Commands

| Command | Does |
|---|---|
| `npm test` (= `node --test`) | Runs every page's `method.test.js` (Conventions) and `scripts/analytics.test.js`. Needs `npm install` once (mathjs) and Quarto on PATH: its `pretest` runs `scripts/update-mathviz.sh`, since the tests load the installed bundle. |
| `make build` (= `quarto render`) | Renders the whole site into `docs/`, for local checking. |
| `make preview` (= `quarto preview`) | Live-reload preview, for iterating on one chapter. |
| `make update-mathviz` | Forces a check for a newer mathviz release. |
| `make release` | Fast-forwards `main` to `origin/develop` and pushes it, which publishes the site. |

Node is needed only for `npm test`; Quarto alone renders the site.

## Branches

`develop` is where work lands; `main` is the last published state. A push to `main` publishes the site (next section); `make release` makes that push, and only as a fast-forward.

## Source vs. generated output

Not tracked (`.gitignore`), never committed:

- `docs/`: local build output.
- `_extensions/apurvanakade/mathviz/`: the installed mathviz release. **Never edit it**: the next update overwrites it. A bug in it is fixed in mathviz ("Contributing to mathviz").

CI (both workflows render through the `.github/actions/render` composite: pinned Quarto, then `quarto render`):

- `publish.yml`, on a push to `main`: renders, then force-pushes `docs/` to the orphan `gh-pages` branch, which Pages serves directly (Pages source: branch `gh-pages`, `/`).
  - It writes the `CNAME` file (`cname: montecarlomethods.com`) each time: the orphan push would otherwise drop it and, with it, the custom domain.
  - Don't add a workflow triggered by the `gh-pages` push: a push made with `GITHUB_TOKEN` never triggers another workflow.
- `pr-check.yml`, on every PR into `develop`: renders (which installs Quarto and mathviz), then `npm test`, and attaches the site as a downloadable `site` artifact.
- When bumping Quarto locally, bump the `version:` pin in the composite too.

The domain is written in four places that change together: `cname:` in `publish.yml`, both `site-url:`s in `_quarto.yml` (`website:` and `mathviz.share:`), and `robots.txt` (its header comment and `Sitemap:` line).

Apps are OJS cells in their chapters; no D3 or precomputed-JSON apps.

## Layout

```
_quarto.yml      site config: the hand-written sidebar, filters [mathviz], mathviz: options, theme, grid, css
_chrome/         this site's own chrome:
                 exercises.css + exercises.html  textbook-style #exr- blocks and their "Next exercise" buttons
                 callouts.css                    callouts as an accent left rule; exercises as a light bordered box;
                                                 both spaced by mathviz's $vm-block-gap
                 title-block.css                 space under the title block
                 analytics.html + consent.html   see Analytics and consent
_extensions/     apurvanakade/mathviz (installed, untracked)
index.qmd        preface
privacy.qmd      the privacy page (footer link; not in the sidebar)
chapters/<slug>/ one folder per published page (chapters and appendices): index.qmd (+ method.js, method.test.js,
                 its static images); served at <site>/chapters/<slug>/
drafts/<slug>/   draft: true pages, same shape; publishing one = git mv drafts/<slug> chapters/<slug>, drop draft: true, uncomment its sidebar line
scripts/         update-mathviz.sh (the pre-render hook), load-vm.mjs (loads mathviz for the tests), analytics.test.js
references.bib   the bibliography
robots.txt       copied to the site root (`project.resources`): search engines allowed; AI crawlers, AI search indexes
                 and AI assistants' on-request fetchers (ChatGPT-User, Claude-User, ...) disallowed
```

## mathviz

### How the site gets it

- **Install**: `scripts/update-mathviz.sh` pulls the **latest tagged mathviz release** into `_extensions/apurvanakade/mathviz/` (`quarto add` / `quarto update extension`). So a new release reaches this site on the next render with no change here.
  - It runs before every render (`pre-render` in `_quarto.yml`) and before `npm test` (`pretest` in `package.json`).
  - A full render always checks; `quarto preview` checks at most once an hour (stamp in `.quarto/mathviz-updated`).
  - Offline, it keeps the installed copy and the build continues. A fresh clone has none, so its first render or `npm test` needs the network.
- **Filter**: `filters: [mathviz]` puts math.js, Plotly, `mathviz.min.js` and `mathviz.min.css` into `<head>`.
- **Options**: the `mathviz:` block turns on `referrer`, `sidebar-rail`, `sidebar-search` (a title filter atop the sidebar), self-hosted `fonts`, `quiet-toc`, `link-preview` and `share` (a Share button on every `.vm-app`, which also enables `?embed=` mode).
- **Link previews** (`link-preview`): hovering a link in a page's text to another chapter shows a card with that chapter's title and opening text, read from the page itself on first hover, above its cover: the chapter's `og:image`, which `open-graph` takes from the page's `image:` or, with none set (no chapter sets one), from an image Quarto picks in the page. A chapter with no image gets a card of text. A link to a section (`../<slug>/#sec-id`) shows that section. Navigation links get none; class `vm-no-preview` on a link leaves it out.
- **Theme**: `format.html.theme.{light,dark}` name mathviz's generated SCSS; the site has no overrides. If it ever needs one, it goes in a site SCSS file listed *after* each, setting only `$vm-*` tokens under `/*-- scss:defaults --*/`.
- **Table of contents**: in the right margin of every page, drawn by `quiet-toc` (mathviz v1.16.0+): no heading or rule, small soft text, the current section in the accent colour, faded until hovered or focused, at the middle of the window's height.
  - It lists top-level sections, and a section's subsections only while the reader is in it (`toc: true`, `toc-depth: 3`).
  - The introduction pages (the preface, `introduction`, `estimation-overview`, `sampling-overview`) set `toc: false` in their front matter.
  - The text column stays where a page without a list has it, centred, wherever the window has room for the list to its right (from about 1260px).
- **The sidebar is a drawer** (`sidebar-rail`, mathviz v1.4.0+): off-canvas at every width, behind a slim rail with a hamburger (opens it; Escape, click-outside or the hamburger again close it) and a pin (keeps it open).
  - `pin-key: mcm-sidebar-pinned` is the localStorage key the pin is kept under. Keep it unchanged, or readers lose their pins.
  - `default: closed` starts it closed at every width until the reader pins it, since the right margin holds the table of contents.
  - It assumes `sidebar.style: floating`.
- **Body column**: 680px wide above 992px, from `format.html.grid: body-width: 680px` (the Quarto default is 800px); the rail centres the column on that width. It is the prose measure too (40rem at the theme's 17px root, about 70 characters), so prose, apps and figures share one width; there is no separate prose cap.
- **Comments**: `comments: giscus` puts a thread under every page: a GitHub Discussion in this repo's "General" category, keyed by the page's path (the giscus GitHub app is installed on the repo). A page opts out with `comments: false` in its front matter.

### Contributing to mathviz

mathviz is authored in its own repo, the hub every site consumes. A change to it is an ordinary pull request there, carrying its reference docs and a CHANGELOG line (see that repo's CLAUDE.md and CONTRIBUTING.md).

Where code goes:

- **Used by exactly one app, or only this site needs it** → the chapter's OJS cells or its `method.js`, until a second site wants it; then it moves to mathviz.
- **Any mathviz site could use it, or it's a bug fix to mathviz** → a pull request to mathviz.
- **Site chrome** → `_chrome/`. There is no local overlay.

To try a local mathviz build, install it over the release with `quarto add <path-to-mathviz> --no-prompt`; `make update-mathviz` puts the release back.

## Analytics and consent

Usage analytics only (Google Analytics 4): no ads signals, no remarketing, no Google Signals. Same design as VisualMathLab's; keep the two in step.

- `_chrome/analytics.html` is the minimal GA4 snippet (~3kB, vendored from [dariusz.wieckiewicz.org](https://dariusz.wieckiewicz.org/en/minimal-google-analytics-4-snippet/)) instead of gtag.js. Its header lists the `LOCAL:` patches:
  - this site's measurement ID;
  - no reporting from localhost;
  - Do Not Track / Global Privacy Control honoured even after consent;
  - the query string (an app's state) dropped from the reported address and from the referrer;
  - `searchKeys` emptied.
- `_chrome/consent.html` is the banner and the gate. **Quarto's built-in `cookie-consent:` is deliberately not used**: its baked-in copy claims targeted ads and personalized content, which is false.
- **The gate**: the snippet ships as `<script type="text/plain" data-consent="analytics">`, which no browser executes; consent.html re-creates it as a real script once the visitor allows analytics. Withdrawing reloads the page and deletes the snippet's keys (`cid_v4`, `_ga_*`).
- Both are `include-after-body`, **analytics.html first**: consent.html looks for the script it emits.
- The choice is kept in localStorage (`mcm-analytics-consent`), so **the site sets no cookies**.
- In mathviz embed mode (`html.vm-embed`) the banner never shows and analytics never runs.
- `privacy.qmd` states all of this, every third-party host a page loads from and every localStorage entry. A change to what a page loads or stores updates it.
- The footer links the privacy page and "Analytics preferences" (`#analytics-preferences`, which reopens the banner).
- `scripts/analytics.test.js` pins the patches, the include order and the privacy page's claims, and runs the snippet against a stubbed DOM.

## Writing an app

Apps live in the chapter that explains them: `chapters/estimating-pi/index.qmd` is the simplest reference. `estimating-integrals/`, `random-numbers/` and `metropolis-hastings/` are good further references. Every page already has `VM`, math.js, Plotly and the mathviz stylesheet, so no script tags. Start from an existing app or mathviz's [starter pages](https://github.com/apurvanakade/mathviz/tree/main/starter) and [docs](https://apurvanakade.github.io/mathviz/).

- **Wrapper**: the app's controls, readouts and main chart go in `<div class="vm-app" id="<name>-app">`. That block is what `chapters/<slug>/?embed=<name>-app` shows alone, and what Share offers as an `<iframe>`.
- **Names**: OJS cell names and URL parameters are page-wide and several apps can share a chapter, so prefix every one with the app's name (`pi`, `buffon`, ...). A page-wide name defined twice is an OJS error.
- **Theme**: one `vmTheme = Generators.observe(notify => VM.plotting.onThemeChange(notify))` / `chartColors = VM.plotting.colors(vmTheme)` pair per page. Every trace color comes from `chartColors.*` (`fn`, `warn`, `ink`, ...), never a literal, so charts re-theme on the dark-mode toggle.
- **Charts**: `xPlot = VM.plotting.persistentPlot()` in its own cell, then `xPlot(data, layout)` in the cell that builds traces. This reuses the div (`Plotly.react`), so zoom and pan survive slider moves. Chart shape and 3-D: see Figures.
- **Legends** go through `VM.ui.legendOverlay`, **readouts** through `VM.ui.statRow`.
- **Readouts go below their chart**, never above it: the `statRow` cell sits inside the chart's `.ojs-chart-block`, after the chart cell (and its `.ojs-chart-controls`), so mathviz draws it under the chart and keeps it visible in fullscreen. A figure with no chart block puts the readout cell right after the chart cell.
- **Layout** uses mathviz's classes: `ojs-panel`, `ojs-row`/`ojs-grid`, `ojs-chart-block`, `ojs-chart-controls`. Size inputs with `el.classList.add("ojs-fill" | "ojs-auto")`, not inline styles.
- **Shareable state**: read defaults with `VM.ui.urlParam("<prefix>_x", default)` and write back with `VM.ui.syncUrlParams({...})`.
- **Randomness is seeded** (`VM.sampling.seededRandom(seed)`), with a "draw again" button bumping the seed, so a shared URL reproduces the same picture.
- **Cells**: keep each app's logic in small named OJS cells (simulate → derive → plot → readouts), not one large cell. The method itself goes in `method.js` (Conventions).

## Figures

A chapter's non-interactive figures are OJS too, drawn from the same seeded simulation on every load (no `vm-app`, no controls).

- **Setup**: one setup cell per chapter (`//| output: false`) with the `VM`/`vmTheme`/`chartColors` trio, unless the page's app already defines them. Prefix every other cell name with a short chapter tag (`vr`, `ising`, `pf`, ...), as for apps.
- **Simulate, then draw**: simulate in an `output: false` cell with `VM.sampling.seededRandom(<fixed seed>)`; draw in its own cell through a plot made once in a setup cell:
  - `VM.plotting.persistentPlot({height: "<px>"})`: `height` replaces the 72vh main-chart height; the box keeps its full width.
  - `{aspectRatio: <width / height>}` instead, for a chart with equal-scale axes (`scaleanchor`) over fixed ranges: the shape of its data, so its box is neither taller nor wider than the plot it holds.
  - `VM.plotting.persistentPlot3d` for a 3-D chart (`surface`, `scatter3d`, ...): a drag rotates the scene (turntable), and it gets the 3-D modebar and themed scene axes. Don't hand-color scene axes.
- **Colors** from `chartColors.*`, fills through `VM.plotting.alpha`.
- **Legend**: a chart whose traces need one is drawn through `VM.plotting.plotWithLegend(plot, traces, layout)`: mathviz's overlay legend, never Plotly's; hiding a trace keeps the axes and grid fixed. A chart without one sets `showlegend: false`.
- **Analysis figures** (convergence and error plots: static, nothing to zoom or hide) are Observable Plot charts. `chapters/estimating-pi/` is the reference.
  - **A convergence plot** (error against n or against work on log axes, with fitted lines or reference slopes) is `VM.plotting.convergencePlot(Plot, {series, references, x, y, title, width, ...})`, never hand-built from Plot marks. It returns the finished `staticFigure`, key included.
    - A series is `{label, color, kind, points}`, with `points` `[{n, error, lo, hi}]` (`xKey`/`yKey` name other fields) and `kind` `"band"` (a random method: RMS error over the middle 80% of runs), `"scatter"` (a deterministic method: unjoined dots, with its `fit`), `"curve"` (an exact computation) or `"dashed"` (a formula).
    - `references` are slopes to compare with, `{label, order, at}`; `x` and `y` are `{domain, label}` plus `logAxis` options. Pass the cell's `width`.
    - A fitted order is `VM.numerical.orderFromErrorsVsN(points, 0, "error", {from: 100})`: its `.fit` is a scatter series' `fit`, its `.order` the number for a `statRow`. A page has no fitting code of its own; a one-line wrapper that fixes `from` (`intOrderFit` in `estimating-integrals`) is fine.
  - Any other analysis figure is `Plot.plot(VM.plotting.plotOptions({...}))`:
    - Wrap one in `VM.ui.staticFigure(chart, {key, title})`: the title above (never Plot's own `title`, an `<h2>`), the key below, the figure centered. An array of charts goes side by side.
    - The key (`key`, or `VM.ui.staticKey` on its own) has swatches drawn like their marks (dashed, banded, dotted); never `Plot.legend`, whose plain squares lose that.
    - A log axis is `VM.plotting.logAxis(lo, hi, {label, ...})`: ticks at the powers of ten only, labelled like 10⁻³.
  - A `statRow` under one goes inside an `ojs-chart-block ojs-svg-block` div with the chart.
- **Numbers and panels**: printed numbers become `VM.ui.statRow` readouts or `VM.ui.renderTable` tables. Side-by-side panels are separate charts in a `::: {layout-ncol=2}` div. A figure with a cross-reference label is a `::: {#fig-...}` div with the caption as its last paragraph.
- **Diagrams** (a flowchart, not a plot of data) may be a ```` ```{mermaid} ```` fence (`chapters/introduction/` has one). Mermaid draws it in the reader's browser too, and it re-themes through the theme's `--mermaid-*` variables, which the light and dark Bootstrap CSS both define; don't hand-color it.

## Conventions

- **A new page** is a folder `chapters/<slug>/index.qmd`, or `drafts/<slug>/` while `draft: true`.
  - The slug is two lowercase hyphenated words taken from the title, no abbreviations (`metropolis-hastings`, `ising-model`, `estimating-pi`), or the title itself when it is one word (`introduction`). A method known by a three-word name keeps it (`hamiltonian-monte-carlo`).
  - Add it to `website.sidebar` in `_quarto.yml` by hand. A `draft: true` page goes there as a comment, at its intended place: Quarto drops a listed draft from the sidebar but keeps the empty heading of a section that holds only drafts.
  - A static image sits in the folder of the page that shows it (`![](lava-lamps.jpg)`); there is no shared `images/`.
  - There are no old-URL redirects.
- **Section links**: sections are unnumbered (`number-sections: false`), so link to one by its title, `[Title](#sec-id)` within a page or `[text](../<slug>/#sec-id)` across pages, never `@sec-`. Exercises, definitions and figures keep their numbers and `@exr-`/`@def-`/`@fig-` refs.
- **Visual Math Lab links** point at the app's full page (`https://www.visualmathlab.com/apps/<app>/index.html?<params>`), never `?embed=1`: the full page shows the app's convergence plots, which the embed view hides. Open it in a new tab (`{target="_blank"}`).
- **Citations** use `references.bib` (`[@key]`). There is no global References page: a page that cites ends with `## References` and `::: {#refs}` `:::`.
- **Plain loops**: in OJS cells, prefer explicit `for`/`while` loops and `if`/`else` over `.map()/.filter()/.reduce()` chains and nested ternaries; the readers are used to other languages' plain loops and conditionals. Callbacks an API requires (Plotly, `addEventListener`) are fine.
- **Methods are separated from pages and tested** (the VisualMathLab pattern, its `apps/newton-method/`). Every chapter with OJS logic follows this; `chapters/estimating-pi/` is the reference.
  - `method.js`, beside the page's `index.qmd`, holds the chapter's Monte Carlo method (the sampler, estimator or simulation) as plain functions of numbers and a seeded `rng` that return plain data. It reads the library only as `globalThis.VM` and touches no DOM, OJS, Plotly or `chartColors`.
  - The `.qmd` imports it in a setup cell (`import {piEstimate} from "./method.js"`; Quarto copies the file next to the page). Cells keep only parameters, inputs, trace building and readouts.
  - `method.test.js` runs it under `node --test` against the installed mathviz (it imports `../../scripts/load-vm.mjs`), with fixed seeds and an assertion that says why the number is right: an estimate within ~4 standard errors of the known value, sample moments against theory, an acceptance rate against 1/M, a chain's stationary distribution.
  - When moving code, keep seeds and the order of `rng` calls unchanged, so the page draws the same picture.
- **CSS**: CSS used by one chapter stays in that chapter's `<style>` block (titles, centering), never inline `style.cssText`; design-system CSS belongs in mathviz. Any CSS consumes `--vm-*` tokens so it re-themes with the site.

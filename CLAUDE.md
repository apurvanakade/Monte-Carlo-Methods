# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

**Writing or redoing a chapter:** read [`.claude/chapter-guide.md`](.claude/chapter-guide.md) first, whenever asked to help write, rewrite or redesign a chapter's content. It sets the readers, the exercise-driven style and the model chapter, and gives the order of work for redoing an old-style chapter.

Monte Carlo Methods Lecture Notes is a Quarto **website** (`project.type: website`; one flat page per chapter, no book numbering), rendered by GitHub Actions and published to GitHub Pages from the `gh-pages` branch, at the custom domain <https://montecarlomethods.com>. Chapters are prose plus Observable JS (OJS) cells: every figure, and in a few chapters an interactive app, is drawn in the reader's browser. This repo is JavaScript-first: nothing executes at render time. The apps run entirely client-side on the **mathviz** library — `window.VM`, the `ojs-*`/`vm-*` design-system CSS, the Quarto theme and the site chrome — which this repo **consumes** from [apurvanakade/mathviz](https://github.com/apurvanakade/mathviz). Everything the pages call, including `VM.mcmc.*`, is in mathviz itself; see the mathviz section below for how this site gets it and how to contribute to it.

## Commands

- `npm test` (= `node --test`) — runs every page's `method.test.js` (see Conventions) and `scripts/analytics.test.js` (see Analytics and consent). Needs `npm install` once, and Quarto on PATH: `pretest` runs `scripts/update-mathviz.sh` to install mathviz (network needed on a fresh clone).
- `make build` (= `quarto render`) — render the whole site into `docs/` (untracked; for local checking only).
- `make preview` (= `quarto preview`) — live-reload preview; the right tool for iterating on one chapter.
- `make update-mathviz` — force a check for a newer mathviz release (see below).
- `make release` — fast-forwards `main` to `origin/develop` and pushes it, which publishes the site (see "Branches").

Quarto renders the site; Node (`npm install`, for mathjs) is needed only for `npm test`, which also needs Quarto (its `pretest` installs mathviz).

## Branches

`develop` is where work lands; `main` is the last published state, and a push to `main` publishes the site. `main` only ever fast-forwards to `develop` (`make release`): a squash or merge commit on `main` stops the merge base advancing.

## Source vs. generated output

- `docs/` is local build output and is **not tracked** (`.gitignore`). Never commit it.
- Publishing: a push to `main` runs `.github/workflows/publish.yml`, which renders the site (via the shared `.github/actions/render` composite: pinned Quarto, then `quarto render`) and force-pushes `docs/` to the orphan `gh-pages` branch, which Pages serves directly (Pages source: branch `gh-pages`, `/`). The publish step also writes the `CNAME` file (`cname: montecarlomethods.com`): the orphan push would otherwise drop it and, with it, the custom domain on every release. The domain is written in four places that change together: that `cname:`, both `site-url:`s in `_quarto.yml` (`website:` and `mathviz.share:`), and `robots.txt` (its header comment and `Sitemap:` line). Don't add a workflow triggered by the `gh-pages` push: a push made with `GITHUB_TOKEN` never triggers another workflow. `pr-check.yml` runs the same render on every PR into `develop`, then `npm test`, and attaches the site as a downloadable `site` artifact. When bumping Quarto locally, bump the `version:` pin in the composite too.
- `_extensions/apurvanakade/mathviz/` is the installed upstream release, managed by `scripts/update-mathviz.sh`. It is **not tracked** (`.gitignore`): the hook installs it before every render and `npm test` (`pretest`). **Never edit it** — the next update overwrites it. A bug in it is fixed in mathviz (see "Contributing to mathviz").
- Apps are OJS cells in their chapters; no D3/precomputed-JSON apps.

## Layout

```
_quarto.yml      site config: the hand-written sidebar, filters [mathviz], mathviz: options, theme, grid, css
_chrome/         this site's own chrome: exercises.css + exercises.html (textbook-style #exr- blocks and their "Next exercise" buttons)
                 callouts.css (callouts as an accent left rule; exercises as a light bordered box; both spaced by mathviz's $vm-block-gap), title-block.css (space under the title block)
                 analytics.html + consent.html (Google Analytics behind an opt-in banner; see Analytics and consent)
_extensions/     apurvanakade/mathviz (installed by the hook, untracked, don't edit)
index.qmd        preface
privacy.qmd      the privacy page (footer link; not in the sidebar)
chapters/<slug>/ one folder per published page, chapters/<slug>/index.qmd (+ method.js, method.test.js, its static images):
                 the chapters and appendices, e.g. estimating-pi/, metropolis-hastings/; served at <site>/chapters/<slug>/
drafts/<slug>/   draft: true pages, same shape; publishing one = git mv drafts/<slug> chapters/<slug> + a sidebar line
scripts/         update-mathviz.sh (the pre-render hook), load-vm.mjs (loads mathviz for the tests), analytics.test.js
references.bib   the bibliography; each page prints its own cited entries under a `## References` heading
robots.txt       copied to the site root (`project.resources`): search engines allowed; AI crawlers, AI search indexes
                 and AI assistants' on-request fetchers (ChatGPT-User, Claude-User, ...) disallowed. Keep its Sitemap line
                 in step with `site-url`
```

## mathviz

### How the site gets it

- `_quarto.yml`'s `pre-render: scripts/update-mathviz.sh` runs before every render. It pulls the **latest tagged mathviz release** into `_extensions/apurvanakade/mathviz/` (`quarto add`/`quarto update extension`). A full render always checks; `quarto preview` checks at most once an hour (stamp in `.quarto/mathviz-updated`). Offline, it keeps the installed copy and the build continues (a fresh clone has none, so its first render or `npm test` needs the network). `npm test` runs the same script first (`pretest` in `package.json`), since the tests load the installed bundle. So a new mathviz release reaches this site on the next render with no change here.
- `filters: [mathviz]` — mathviz's filter puts math.js, Plotly, `mathviz.min.js` and `mathviz.min.css` into `<head>`.
- The `mathviz:` block turns on `referrer`, `sidebar-search` (a title filter atop the sidebar), self-hosted `fonts`, `quiet-toc` and `share` (a Share button on every `.vm-app`, which also enables `?embed=` mode). The theme is mathviz's: `format.html.theme.{light,dark}` name its generated SCSS; the site has no overrides of its own. If it ever needs one, it goes in a site SCSS file listed *after* each, setting only `$vm-*` tokens under `/*-- scss:defaults --*/`. Every page has a table of contents in the right margin, drawn by mathviz's `quiet-toc` option (mathviz v1.16.0+; no heading or rule, small soft text, the current section in the accent colour, faded until hovered or focused, at the middle of the window's height). It lists top-level sections, and a section's subsections only while the reader is in it (`toc: true`, `toc-depth: 3` in `_quarto.yml`); the introduction pages (the preface, `introduction`, `estimation-overview`, `sampling-overview`) set `toc: false` in their front matter. The rail keeps the text column where a page without a list has it, centred, wherever the window has room for the list to its right (from about 1260px).
- **The sidebar is a drawer**: mathviz's `sidebar-rail` option (mathviz v1.4.0+). Its `pin-key`, `mcm-sidebar-pinned` in `_quarto.yml`, is the localStorage key the pin is kept under (keep it unchanged, or readers lose their pins). `default: closed` starts it closed at every width until the reader pins it, since the right margin holds the table of contents. The sidebar is off-canvas at every width, behind a slim rail with a hamburger (open; Escape, click-outside or the hamburger again close it) and a pin (keeps it open). The body column is 680px wide above 992px, from `format.html.grid: body-width: 680px` (the rail centres the column on that width; the Quarto default is 800px). It assumes `style: floating`. The column is the prose measure too (680px is 40rem at the theme's 17px root, about 70 characters), so prose, apps and figures share one width; there is no separate prose cap.
- `comments: giscus` puts a comment thread under every page: a GitHub Discussion in this repo's "General" category, keyed by the page's path (the giscus GitHub app is installed on the repo). A page opts out with `comments: false` in its front matter. mathviz's embed mode doesn't hide Quarto's `.giscus` container yet, so an inline `include-in-header` rule in `_quarto.yml` does. That is a deliberate one-line exception to "design-system CSS belongs in mathviz". Delete it once mathviz's `chrome/embed.css` lists `.giscus`.

### Contributing to mathviz

mathviz is authored in [apurvanakade/mathviz](https://github.com/apurvanakade/mathviz) itself: it is the hub every site consumes, and a change to it is an ordinary pull request there, carrying its reference docs and a CHANGELOG line (see that repo's CLAUDE.md and CONTRIBUTING.md).

A utility used by exactly one app stays in that chapter's OJS cells (or its `method.js`). Beyond that:

- **Any mathviz site could use it, or it's a bug fix to mathviz** → a pull request to mathviz. A local mathviz build installed over the release to try a change (`quarto add <path-to-mathviz> --no-prompt`) must be replaced by the release (`make update-mathviz`) before committing.
- **Only this site needs it** → it lives in this site's own code (the chapter's cells or `method.js`) until a second site wants it; then it moves to mathviz as above. Site chrome goes in `_chrome/` (today the exercise and callout styling, the spacing under the title block, and the analytics snippet and consent banner). There is no local overlay.

## Analytics and consent

Usage analytics only (Google Analytics 4): no ads signals, no remarketing, no Google Signals. Same design as VisualMathLab's; keep the two in step.

- `_chrome/analytics.html` is the minimal GA4 snippet (~3kB, vendored from [dariusz.wieckiewicz.org](https://dariusz.wieckiewicz.org/en/minimal-google-analytics-4-snippet/)) instead of gtag.js. Its header lists the `LOCAL:` patches: this site's measurement ID, no reporting from localhost, Do Not Track / Global Privacy Control honoured even after consent, the query string (an app's state) dropped from the reported address and from the referrer, `searchKeys` emptied.
- `_chrome/consent.html` is the banner and the gate. **Quarto's built-in `cookie-consent:` is deliberately not used**: its baked-in copy claims targeted ads and personalized content, which is false.
- **The gate**: the snippet ships as `<script type="text/plain" data-consent="analytics">`, which no browser executes; consent.html re-creates it as a real script once the visitor allows analytics. Withdrawing reloads the page and deletes the snippet's keys (`cid_v4`, `_ga_*`).
- Both are `include-after-body`, **analytics.html first**: consent.html looks for the script it emits.
- The choice is kept in localStorage (`mcm-analytics-consent`), so **the site sets no cookies**. The banner never shows, and analytics never runs, in mathviz embed mode (`html.vm-embed`).
- `privacy.qmd` states all of this, every third-party host a page loads from and every localStorage entry. A change to what a page loads or stores updates it. The footer links it and "Analytics preferences" (`#analytics-preferences`, which reopens the banner).
- `scripts/analytics.test.js` pins the patches, the include order, the privacy page's claims, and runs the snippet against a stubbed DOM.

## Writing an app

Apps live in the chapter that explains them (`chapters/estimating-pi/index.qmd` is the simplest reference; `metropolis-hastings/`, `gibbs-sampling/` and `markov-chains/` are the others). Every page already has `VM`, math.js, Plotly and the mathviz stylesheet — no script tags. Start from an existing app or mathviz's [starter pages](https://github.com/apurvanakade/mathviz/tree/main/starter) and [docs](https://apurvanakade.github.io/mathviz/).

- Wrap the app's controls, readouts and main chart in `<div class="vm-app" id="<name>-app">`. That block is what `chapters/<slug>/?embed=<name>-app` shows alone, and what Share offers as an `<iframe>`.
- Several apps can share a chapter, so **prefix every OJS cell name and URL parameter** with the app's name (`pi`, `buffon`, ...) — both are page-wide.
- Theme: one `vmTheme = Generators.observe(notify => VM.plotting.onThemeChange(notify))` / `chartColors = VM.plotting.colors(vmTheme)` pair per page; every trace color comes from `chartColors.*` (`fn`, `warn`, `ink`, ...), never a literal, so charts re-theme on dark-mode toggle.
- Charts: `xPlot = VM.plotting.persistentPlot()` in its own cell, then `xPlot(data, layout)` in the cell that builds traces (an equal-scale `scaleanchor` chart over fixed ranges passes `{aspectRatio: <width / height>}`, see Figures) — this reuses the div (`Plotly.react`) so zoom/pan survive slider moves. Legends go through `VM.ui.legendOverlay`, readouts through `VM.ui.statRow`.
- Readouts go **below** their chart, never above it: the `VM.ui.statRow` cell sits inside the chart's `.ojs-chart-block`, after the chart cell (and its `.ojs-chart-controls`), so mathviz draws it under the chart and keeps it visible in fullscreen. A figure with no chart block puts the readout cell right after the chart cell.
- Layout uses mathviz's classes: `ojs-panel`, `ojs-row`/`ojs-grid`, `ojs-chart-block`, `ojs-chart-controls`; size inputs with `el.classList.add("ojs-fill" | "ojs-auto")` rather than inline styles.
- Shareable state: read defaults with `VM.ui.urlParam("<prefix>_x", default)` and write back with `VM.ui.syncUrlParams({...})`.
- Randomness is seeded (`VM.sampling.seededRandom(seed)`), with a "draw again" button bumping the seed, so a shared URL reproduces the same picture.

## Figures

A chapter's non-interactive figures are OJS too, drawn from the same seeded
simulation on every load (no `vm-app`, no controls). The one exception is a
diagram:

- A diagram (a flowchart, not a plot of data) may be a ```` ```{mermaid} ```` fence (`chapters/introduction/` has one). Mermaid draws it in the reader's browser too, and it re-themes through the theme's `--mermaid-*` variables, which the light and dark Bootstrap CSS both define; don't hand-color it.

- One setup cell per chapter (`//| output: false`) with the `VM`/`vmTheme`/`chartColors` trio, unless the page's app already defines them — a page-wide name defined twice is an OJS error. Prefix every other cell name with a short chapter tag (`vr`, `ising`, `pf`, ...), as for apps.
- Simulate in an `output: false` cell with `VM.sampling.seededRandom(<fixed seed>)`, then draw in its own cell through a `VM.plotting.persistentPlot({height: "<px>"})` made once in a setup cell (`height` replaces the 72vh main-chart height; the box keeps its full width). A chart with equal-scale axes (`scaleanchor`) over fixed ranges takes `{aspectRatio: <width / height>}` instead, the shape of its data, so its box is neither taller nor wider than the plot it holds. A 3-D chart (`surface`, `scatter3d`, ...) uses `VM.plotting.persistentPlot3d` instead, which makes a drag rotate the scene (turntable) and gives it the 3-D modebar and themed scene axes; don't hand-color scene axes. Colors from `chartColors.*`, fills through `VM.plotting.alpha`. A chart whose traces need a legend is drawn through `VM.plotting.plotWithLegend(plot, traces, layout)` — mathviz's overlay legend, never Plotly's; hiding a trace keeps the axes and grid fixed. A chart without one sets `showlegend: false`.
- **Analysis figures** (convergence and error plots: static, nothing to zoom or hide) are Observable Plot charts instead, through `Plot.plot(VM.plotting.plotOptions({...}))`, with a `VM.ui.staticKey` key under them (its swatches are drawn like their marks: dashed, banded, dotted), never `Plot.legend`, whose plain squares lose that; colors still come from `chartColors.*`. A `statRow` under one goes inside an `ojs-chart-block ojs-svg-block` div with the chart. A chapter's CSS (titles, centering) goes in its `<style>` block, never inline `style.cssText`. `chapters/estimating-pi/` is the reference.
- Printed numbers become `VM.ui.statRow` readouts or `VM.ui.renderTable` tables. Side-by-side panels are separate charts in a `::: {layout-ncol=2}` div; a figure with a cross-reference label is a `::: {#fig-...}` div with the caption as its last paragraph.

## Conventions

- A new page is a folder `chapters/<slug>/index.qmd` (or `drafts/<slug>/` while `draft: true`), so the URL is `<site>/chapters/<slug>/`. The slug is two lowercase hyphenated words taken from the title, no abbreviations (`metropolis-hastings`, `ising-model`, `estimating-pi`), or the title itself when it is one word (`introduction`). A static image sits in the folder of the page that shows it (`![](lava-lamps.jpg)`); there is no shared `images/`. Add it to `website.sidebar` in `_quarto.yml` by hand; leave `draft: true` pages out. There are no old-URL redirects.
- Sections are unnumbered (`number-sections: false`), so link to one by its title, `[Title](#sec-id)` within a page or `[text](../<slug>/#sec-id)` across pages, never `@sec-`. Exercises, definitions and figures keep their numbers and `@exr-`/`@def-`/`@fig-` refs.
- A link to a Visual Math Lab app points at its full page (`https://www.visualmathlab.com/apps/<app>/index.html?<params>`), never `?embed=1`: the full page shows the app's convergence plots, which the embed view hides. Open it in a new tab (`{target="_blank"}`).
- Citations use `references.bib` (`[@key]`). There is no global References page: a page that cites ends with `## References` and `::: {#refs}` `:::`.
- Prefer explicit `for`/`while` loops and `if`/`else` over `.map()/.filter()/.reduce()` chains and nested ternaries, in OJS cells — the readers are used to other languages' plain loops and conditionals. Callbacks an API requires (Plotly, `addEventListener`) are fine.
- Keep each app's logic in small named OJS cells (simulate → derive → plot → readouts) rather than one large cell.
- **Methods are separated from pages and tested** (the VisualMathLab pattern, its `apps/newton-method/`). A chapter's Monte Carlo method — the sampler, estimator or simulation, as a plain function of numbers and a seeded `rng` that returns plain data — lives in `method.js` beside the page's `index.qmd`, not inline in an OJS cell. The `.qmd` imports it in a setup cell (`import {piEstimate} from "./method.js"`; Quarto copies the file next to the page). The module reads the library only as `globalThis.VM` and touches no DOM, no OJS, no Plotly and no `chartColors`. `method.test.js` runs it under `node --test` against the installed mathviz (it imports `../../scripts/load-vm.mjs`), with fixed seeds and an assertion that says why the number is right (an estimate within ~4 standard errors of the known value, sample moments against theory, an acceptance rate against 1/M, a chain's stationary distribution). Cells keep only parameters, inputs, trace building and readouts. Keep seeds and the order of `rng` calls unchanged when moving code, so the page draws the same picture. `chapters/estimating-pi/` is the reference. Every chapter with OJS logic follows this; a new chapter starts that way. `npm test` (needs `npm install` once) runs all of them, and `pr-check.yml` runs it after the render (which installs Quarto and mathviz).
- CSS used by one chapter stays in that chapter (a `<style>` block); design-system CSS belongs in mathviz. A site theme file, if one is added (see the mathviz section), only sets `$vm-*` tokens. Any CSS consumes `--vm-*` tokens so it re-themes with the site.

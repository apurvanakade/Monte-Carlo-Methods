/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Embed mode: opt-in with `mathviz: {embed: true}` (share turns it on too).
// Another site frames one of a site's apps with
//   <iframe src="https://example.com/apps/newton-method/?embed=1&f=...">
// and gets the app alone -- embed.css hides the navbar, sidebar, title
// block, footer and page navigation on html.vm-embed, plus everything in the
// content column that is not the page's tagged app (the <div class="vm-app">
// each app page wraps its controls and chart in), and every mathviz chrome
// script (sidebar rail, share) skips itself.
// This runs in <head> -- it is a plain, synchronous dependency script -- so
// the class goes on <html> (<body> doesn't exist yet) and the chrome never
// paints at all: no flash of navbar before the CSS applies.
//
// embed=1 shows the page's first .vm-app. A page with several tagged blocks
// gives each an id, and embed=<id> shows that one instead; a block without
// an id is embed=<n>, its 1-based position among the page's .vm-app blocks
// (what the Share dialog uses for one). Either way, once
// the DOM exists the chosen block gets vm-app-active, and embed.css shows
// only that block, what is inside it and its ancestors (Quarto wraps
// everything under a ## heading in a <section>, so a block is not
// necessarily a direct child of the content column). Until then the content
// column is blank -- DOMContentLoaded comes well before OJS draws anything,
// so nothing visible is ever hidden. An id no block on the page carries
// falls back to the first block rather than showing nothing.
//
// history.replaceState is wrapped because apps rewrite the URL with their
// current inputs -- most start from location.search and so would keep embed,
// but a page that builds its query string from scratch would drop it, and
// the next reactive rerender would flash the chrome back in. Same-origin
// URLs only; a page never passes anything else.
//
// The framing page picks the color scheme, since a frame can't see its
// host's light/dark toggle: theme=dark (or light) in the URL sets it for the
// first paint, and a message {mathviz: {theme: "dark"}} posted to the frame
// changes it afterwards. So that a host can send its current scheme to a
// frame that loads late (loading="lazy"), the frame posts
// {mathviz: {embed: "ready"}} to its parent once its DOM exists. Only the
// two scheme names are ever read from a message, so any origin may send one.
// With neither, the app keeps the scheme its own site would show.
//
// The scheme is set in two halves. html.vm-dark, straight away, turns on
// mathviz's dark tokens (one of the selectors in tokens.css and
// chart-theme.js) and embed.css paints the page with them. Then, on a site
// with Quarto's light/dark theme pair, Quarto's own switch is flipped, for
// the Bootstrap half and for a page Quarto itself drew dark that should be
// light. That switch is toggleColorMode, a const in the classic script
// Quarto writes at the top of <body>: it swaps the stylesheets and the body
// class without storing anything, where the public quartoToggleColorScheme
// would save the host's choice as the reader's preference on this site. It
// is called in the first frame after that script has run, so neither scheme
// paints before the other replaces it. Which stylesheet is the
// "alternate" one depends on the order the site lists its themes in, so it
// is read from the alternate sheet's data-mode. A site with one theme has
// neither the function nor the sheet, and gets the tokens alone.
(function () {
  var embed = new URLSearchParams(location.search).get("embed")
  if (embed == null || embed === "") return
  document.documentElement.classList.add("vm-embed")
  document.addEventListener("DOMContentLoaded", function () {
    var block = document.getElementById(embed)
    if (block === null || !block.classList.contains("vm-app")) {
      block = null
      var blocks = document.querySelectorAll(".vm-app")
      if (/^[1-9][0-9]*$/.test(embed)) block = blocks[Number(embed) - 1] || null
      if (block === null) block = blocks[0] || null
    }
    if (block !== null) block.classList.add("vm-app-active")
  })
  var theme = null // what the host asked for
  var shown = null // what Quarto's switch was last set to from here
  var syncQuarto = function () {
    if (theme === null || theme === shown || typeof toggleColorMode !== "function") return
    var alternate = document.querySelector("link#quarto-bootstrap.quarto-color-alternate")
    if (alternate === null) return
    toggleColorMode(alternate.getAttribute("data-mode") === theme)
    shown = theme
    // As Quarto's own toggle does: charts sized to the window re-measure.
    window.dispatchEvent(new Event("resize"))
  }
  var applyTheme = function (next) {
    if (next !== "dark" && next !== "light") return
    theme = next
    document.documentElement.classList.toggle("vm-dark", theme === "dark")
    syncQuarto()
  }
  applyTheme(new URLSearchParams(location.search).get("theme"))
  // Quarto's script is the first thing in <body>, which doesn't exist yet.
  // Looking again before each frame catches it before the first paint;
  // DOMContentLoaded would be far too late, since it waits for every
  // deferred script, Plotly included.
  var settle = function () {
    syncQuarto()
    if (document.readyState === "loading") requestAnimationFrame(settle)
  }
  settle()
  window.addEventListener("message", function (event) {
    var message = event.data && event.data.mathviz
    if (message) applyTheme(message.theme)
  })
  document.addEventListener("DOMContentLoaded", function () {
    syncQuarto()
    if (window.parent !== window) window.parent.postMessage({ mathviz: { embed: "ready" } }, "*")
  })
  var replaceState = history.replaceState.bind(history)
  history.replaceState = function (state, title, url) {
    if (url != null) {
      var next = new URL(String(url), location.href)
      if (next.origin === location.origin && !next.searchParams.has("embed")) {
        next.searchParams.set("embed", embed)
      }
      url = next.pathname + next.search + next.hash
    }
    return replaceState(state, title, url)
  }
})()

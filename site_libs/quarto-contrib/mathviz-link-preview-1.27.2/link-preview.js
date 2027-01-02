/**
 * Copyright (c) 2026 Apurva Nakade. All rights reserved.
 * Released under Apache 2.0 license as described in the file LICENSE.
 * Authors: Apurva Nakade
 */

// Hovering a link to another page of the site shows a card with that
// page's cover image, title and opening text, the way Wikipedia previews
// an article. Opt-in: `mathviz: {link-preview: true}`.
//
// Which links. Links to another page of the same origin (a different site
// can't be read from here), and links to a place on this page (`#section`)
// that is not on screen: a section or an app further up or down. Quarto's
// own cross-references on a page (a figure, a theorem, an exercise) keep
// Quarto's popup. Navigation is left alone (the
// navbar, the sidebar, the table of contents, the footer, breadcrumbs,
// previous/next, category chips, search results, a dialog or banner of
// the site's own), as are a grid listing's cards, which
// already show their page, Quarto's cross-references, footnotes and
// citations, which have popups of their own, and anything inside an
// element with class `vm-no-preview`.
//
// Where the text comes from. The target page itself, fetched on the first
// hover and kept for the visit, so a card never goes stale and a site
// writes nothing extra. The card is the page's og:image (Quarto writes it
// from a page's `image:`), its title, and its first long paragraphs; a
// link to a place in a page (`page.html#section`) shows that section's
// heading and text instead. A page with no such text falls back to its
// own description, and a link with nothing to show gets no card at all:
// the card appears only once its content is ready, never as a "Loading"
// box.
//
// Math in an excerpt is typeset with the engine the site uses (MathJax or
// KaTeX): the one this page has loaded, else the one the target page
// loads, fetched once from the target's own tags. A site's macros defined
// in a page's own script don't travel with it; such math shows as its
// source.
//
// The card is a native [popover], so it is in the top layer: above the
// navbar and any fullscreen chart, and clipped by nothing (see CLAUDE.md,
// "Floating UI"). Only its position is set from script. A browser without
// the Popover API gets no previews.
//
// Nothing is bound on a device that can't hover, and nothing per link:
// two listeners on the document find the link under the pointer, so links
// a page adds later (an OJS cell's output, a filtered listing) work too.
(function attachLinkPreview(globalThis) {
  const document = globalThis.document

  // Long enough that a pointer crossing a paragraph opens nothing; the
  // fetch starts at once, so the card is usually ready when this ends.
  const SHOW_DELAY_MS = 300
  // Time to cross the gap from the link into the card, which stays open
  // while the pointer is on it (to select or read a long excerpt).
  const HIDE_DELAY_MS = 150
  // An excerpt stops at the end of the paragraph that passes this length.
  const EXCERPT_CHARS = 400
  // Shorter paragraphs at the top of a page are captions, bylines and
  // back-links, not its opening. (Not applied inside a linked section,
  // theorem or figure, where a short statement is the content.)
  const MIN_PARAGRAPH_CHARS = 80
  // Card to link, and card to window edge, in px.
  const GAP = 8
  const EDGE = 8

  // Links that are navigation or have a popup of their own, by ancestor.
  // Not "inside <main>": a site's own include after the body (a home
  // page's lists) is content too, and sits outside it.
  const SKIPPED_LINKS = [
    "nav", "header", "footer", "aside", ".sidebar", ".aa-Panel", ".aa-DetachedOverlay", ".quarto-title-breadcrumbs", ".page-navigation", ".pagination",
    ".quarto-categories", ".quarto-category", ".quarto-listing-category", ".listing-categories",
    // A grid listing's card is already its page's image, title and
    // description.
    // The link wraps the card (.quarto-grid-link around .quarto-grid-item),
    // so it is matched itself; the second name is for a link inside one.
    ".quarto-grid-link", ".quarto-grid-item",
    // A site's own banner or dialog (a consent notice) is chrome too.
    "dialog", '[role="dialog"]', '[role="alertdialog"]',
    ".quarto-xref", ".footnote-ref", ".footnote-back", '[role="doc-biblioref"]', ".anchorjs-link",
    "[download]", ".vm-no-preview", ".vm-link-preview"
  ].join(", ")
  // Parts of a target page that are not its prose.
  const SKIPPED_PROSE = [
    "header", "nav", "aside", "figure", ".callout", ".footnotes", ".quarto-appendix", ".quarto-listing",
    ".page-navigation", ".column-margin", ".cell", ".vm-app"
  ].join(", ")
  // Dropped from anything copied into a card.
  const STRIPPED = "script, style, img, svg, iframe, button, .footnote-ref, .anchorjs-link"

  // A page's address without the things that don't change which page it
  // is: the fragment, the query, and a trailing index.html.
  const pageKey = (url) => url.origin + url.pathname.replace(/\/index\.html?$/i, "/")

  // Whether a path names a page, as far as its last segment tells: a
  // folder, a name with no extension (a pretty URL), or .html.
  const isPagePath = (pathname) => {
    const name = pathname.slice(pathname.lastIndexOf("/") + 1)
    return name === "" || !name.includes(".") || /\.html?$/i.test(name)
  }

  // What to preview for a link `href` on the page at `base`: the page to
  // fetch (no fragment), the fragment's id ("" for the page itself), and
  // whether that page is this one. null for a link that gets no preview:
  // malformed, not http(s), another origin, a file, or this same page with
  // no fragment.
  const previewTarget = (href, base) => {
    let url, here
    try {
      url = new URL(href, base)
      here = new URL(base)
    } catch (err) {
      return null
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return null
    if (url.origin !== here.origin) return null
    if (!isPagePath(url.pathname)) return null
    const samePage = pageKey(url) === pageKey(here)
    let fragment = url.hash.slice(1)
    if (samePage && fragment === "") return null
    try {
      fragment = decodeURIComponent(fragment)
    } catch (err) {
      // A malformed escape: the browser matches the raw text, so do the same.
    }
    url.hash = ""
    // This page's query is the reader's input (syncUrlParams rewrites it
    // on every change, and a #section link's href follows it): the HTML is
    // the same under any of them, so one address is fetched, once.
    if (samePage) url.search = ""
    return { page: url.href, fragment, samePage }
  }

  Object.assign(((globalThis.VM ??= {}).chrome ??= {}).linkPreview ??= {}, { pageKey, isPagePath, previewTarget })

  // Everything below needs a document, a pointer that hovers, and the
  // top layer.
  if (!document || !document.addEventListener) return
  // A framed app is not a page to browse from. The filter adds this script
  // after embed.js, so html.vm-embed is already set.
  if (document.documentElement.classList.contains("vm-embed")) return
  if (!globalThis.matchMedia || !globalThis.matchMedia("(hover: hover)").matches) return
  if (!globalThis.HTMLElement || !globalThis.HTMLElement.prototype.showPopover) return

  let card = null
  // The link the card is showing for, or is about to.
  let activeLink = null
  // Bumped on every schedule and cancel, so a fetch that lands late knows
  // it is no longer wanted.
  let generation = 0
  let showTimer = null
  let hideTimer = null
  // Where the pointer was last seen over the active link, in window
  // coordinates; null when the keyboard opened the card.
  let pointer = null

  // page URL -> Promise<Document>; link href -> Promise<card content or null>.
  const pages = new Map()
  const contents = new Map()
  const typeset = new WeakSet()

  const fetchPage = (url) => {
    if (!pages.has(url)) {
      const request = globalThis.fetch(url)
        .then((response) => {
          const type = response.headers.get("content-type") || ""
          if (!response.ok || !type.includes("html")) throw new Error(`${response.status} ${type}`)
          return response.text()
        })
        .then((html) => new globalThis.DOMParser().parseFromString(html, "text/html"))
      // A failed load is forgotten, so the next hover tries again.
      request.catch(() => pages.delete(url))
      pages.set(url, request)
    }
    return pages.get(url)
  }

  // A copy of `node` fit for the card: no images, scripts or footnote
  // marks, no ids (they would repeat ones on this page), and links as
  // plain text, since the card is not a place to navigate from.
  const cleanCopy = (node) => {
    const copy = document.importNode(node, true)
    copy.querySelectorAll(STRIPPED).forEach((el) => el.remove())
    copy.querySelectorAll("a").forEach((a) => a.replaceWith(...a.childNodes))
    copy.removeAttribute("id")
    copy.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"))
    return copy
  }

  // The element a fragment names, widened to its section when it is the
  // section's heading (a page written without Quarto's section divs).
  const fragmentScope = (page, fragment) => {
    const main = page.querySelector("main")
    let scope = fragment ? page.getElementById(fragment) : null
    if (!scope || !main || !main.contains(scope) || scope === main) return null
    if (/^H[1-6]$/.test(scope.tagName) && scope.parentElement.tagName === "SECTION") scope = scope.parentElement
    return scope
  }

  // The opening paragraphs of `scope`, up to EXCERPT_CHARS.
  const paragraphsOf = (scope, minChars) => {
    const paragraphs = []
    let length = 0
    for (const p of scope.querySelectorAll("p")) {
      // Skipped parts count only inside the scope: a link to a callout
      // or a figure shows that callout's or figure's own text.
      const skipped = p.closest(SKIPPED_PROSE)
      if (skipped && skipped !== scope && scope.contains(skipped)) continue
      const text = p.textContent.trim()
      if (text.length < minChars) continue
      paragraphs.push(cleanCopy(p))
      length += text.length
      if (length > EXCERPT_CHARS) break
    }
    return paragraphs
  }

  const metaContent = (page, selector) => {
    const el = page.querySelector(selector)
    const content = el ? el.getAttribute("content") : null
    return content ? content.trim() : ""
  }

  // The card's content for one link, or null when the target has nothing
  // worth a card.
  const buildContent = (page, target) => {
    const main = page.querySelector("main")
    if (!main) return null
    let scope = fragmentScope(page, target.fragment)
    let paragraphs = scope ? paragraphsOf(scope, 1) : []
    // A target with no text of its own (an app, an equation, a table) is
    // shown by the section it sits in: its heading says where the link
    // goes, and the app's own controls are not prose there either.
    while (scope && paragraphs.length === 0) {
      const outer = scope.parentElement ? scope.parentElement.closest("section") : null
      if (!outer || !main.contains(outer)) break
      scope = outer
      paragraphs = paragraphsOf(scope, 1)
    }
    let heading = scope && paragraphs.length > 0 ? scope.querySelector(":scope > :is(h1, h2, h3, h4, h5, h6)") : null
    // A link to a place on this page has only that place to show: the
    // page's own opening and cover say nothing the reader isn't looking at.
    if (target.samePage) {
      if (paragraphs.length === 0) return null
      return contentOf(page, target, heading, paragraphs, "")
    }
    // A fragment that names nothing, or something with no text and no
    // section around it, previews the page.
    if (paragraphs.length === 0) {
      heading = null
      paragraphs = paragraphsOf(main, MIN_PARAGRAPH_CHARS)
    }
    if (paragraphs.length === 0) {
      // A description this page carries too is the site's, written into
      // every page, and says nothing about the target.
      const selector = 'meta[name="description"]'
      const description = metaContent(page, selector)
      if (description && description !== metaContent(document, selector)) {
        const p = document.createElement("p")
        p.textContent = description
        paragraphs = [p]
      }
    }
    const image = metaContent(page, 'meta[property="og:image"]')
    if (paragraphs.length === 0 && !image) return null
    return contentOf(page, target, heading, paragraphs, image)
  }

  // The card's element: the cover (if `image` names one), the title (the
  // heading given, else the page's, else none for a place on this page)
  // and the paragraphs.
  const contentOf = (page, target, heading, paragraphs, image) => {
    const content = document.createElement("div")
    if (image) {
      const img = document.createElement("img")
      img.className = "vm-link-preview-image"
      img.alt = ""
      // An image that fails to load (a cover not published yet, seen from
      // a local preview) leaves a card of text, or no card if the image
      // was all there was to show.
      img.addEventListener("error", () => {
        img.remove()
        if (paragraphs.length > 0) return place()
        const showing = content.parentNode === card
        content.replaceChildren()
        if (showing) hide()
      })
      img.addEventListener("load", () => place())
      img.src = new URL(image, target.page).href
      content.append(img)
    }
    const body = document.createElement("div")
    body.className = "vm-link-preview-body"
    const title = document.createElement("div")
    title.className = "vm-link-preview-title"
    const titleSource = heading || (target.samePage ? null : page.querySelector("main h1.title, main h1"))
    if (titleSource) title.append(...cleanCopy(titleSource).childNodes)
    else if (!target.samePage) title.textContent = page.title
    if (title.textContent.trim()) body.append(title)
    if (paragraphs.length > 0) {
      const text = document.createElement("div")
      text.className = "vm-link-preview-text"
      text.append(...paragraphs)
      body.append(text)
    }
    if (body.hasChildNodes()) content.append(body)
    return content
  }

  const contentFor = (link, target) => {
    const key = target.page + "#" + target.fragment
    if (!contents.has(key)) {
      const built = fetchPage(target.page).then((page) => ({ content: buildContent(page, target), page }))
      built.catch((error) => {
        contents.delete(key)
        globalThis.console.warn("link preview:", link.href, error)
      })
      contents.set(key, built)
    }
    return contents.get(key)
  }

  // Adds a <script> or stylesheet <link> the target page loads, once.
  const loads = new Map()
  const loadTag = (tagName, attribute, url) => {
    if (!loads.has(url)) {
      loads.set(url, new Promise((resolve, reject) => {
        const el = document.createElement(tagName)
        if (tagName === "link") el.rel = "stylesheet"
        el.onload = () => resolve()
        el.onerror = () => {
          el.remove()
          loads.delete(url)
          reject(new Error(`could not load ${url}`))
        }
        el[attribute] = url
        document.head.append(el)
      }))
    }
    return loads.get(url)
  }

  // The site's math engine: this page's if it has one, else the target
  // page's own tags (a page without math loads neither).
  const loadMath = async (page, pageUrl) => {
    if (globalThis.MathJax && globalThis.MathJax.typesetPromise) return
    if (globalThis.katex && globalThis.katex.render) return
    const src = (selector, attribute) => {
      const el = page.querySelector(selector)
      return el ? new URL(el.getAttribute(attribute), pageUrl).href : null
    }
    const mathjax = src('script[src*="mathjax" i]', "src")
    if (mathjax) {
      await loadTag("script", "src", mathjax)
      await globalThis.MathJax.startup.promise
      return
    }
    const katex = src('script[src*="katex" i]', "src")
    if (!katex) throw new Error("the page has math but loads neither MathJax nor KaTeX")
    const sheet = src('link[href*="katex" i]', "href")
    await Promise.all([loadTag("script", "src", katex), sheet ? loadTag("link", "href", sheet) : null])
  }

  // Typesets a card's math once; the same content element is shown again
  // on a later hover. Without an engine the excerpt keeps its TeX source.
  const typesetMath = async (content, page, pageUrl) => {
    if (typeset.has(content)) return
    typeset.add(content)
    const math = Array.from(content.querySelectorAll(".math"))
    if (math.length === 0) return
    try {
      await loadMath(page, pageUrl)
      if (globalThis.MathJax && globalThis.MathJax.typesetPromise) {
        await globalThis.MathJax.typesetPromise([content])
      } else {
        // What Pandoc's own KaTeX snippet does for each span on a page.
        for (const el of math) {
          globalThis.katex.render(el.textContent, el, { displayMode: el.classList.contains("display"), throwOnError: false })
        }
      }
    } catch (error) {
      globalThis.console.warn("link preview: math not typeset:", pageUrl, error)
    }
  }

  const isOpen = () => card !== null && card.matches(":popover-open")

  // Under the line of the link the pointer is on (a link that wraps has
  // one box per line), above it when the card fits there and not below.
  // A short link's card starts at the link's left edge; one wider than the
  // card (a whole listing row) gets it by the pointer.
  function place() {
    if (!isOpen() || !activeLink) return
    const rects = Array.from(activeLink.getClientRects())
    if (rects.length === 0) return hide()
    const under = (rect) => pointer && pointer.x >= rect.left - 2 && pointer.x <= rect.right + 2 && pointer.y >= rect.top - 2 && pointer.y <= rect.bottom + 2
    const rect = rects.find(under) || rects[0]
    const view = document.documentElement
    const width = card.offsetWidth
    const height = card.offsetHeight
    let left = rect.left
    if (pointer && rect.width > width) left = pointer.x - width / 4
    left = Math.max(EDGE, Math.min(left, view.clientWidth - width - EDGE))
    const roomBelow = view.clientHeight - EDGE - (rect.bottom + GAP)
    const roomAbove = rect.top - GAP - EDGE
    const above = height > roomBelow && roomAbove > roomBelow
    const top = above ? Math.max(EDGE, rect.top - GAP - height) : rect.bottom + GAP
    card.style.left = `${Math.round(left)}px`
    card.style.top = `${Math.round(top)}px`
    // The excerpt is cut at a fixed height (the stylesheet); the fade
    // over its last line is for a cut one only.
    const text = card.querySelector(".vm-link-preview-text")
    if (text) text.classList.toggle("vm-link-preview-clipped", text.scrollHeight > text.clientHeight + 1)
  }

  const ensureCard = () => {
    if (card) return card
    card = document.createElement("div")
    card.className = "vm-link-preview"
    card.setAttribute("popover", "manual")
    // The card repeats another page's text: a screen reader's user follows
    // the link to read it.
    card.setAttribute("aria-hidden", "true")
    document.body.append(card)
    // Math typesetting and a late web font change the card's height.
    if (globalThis.ResizeObserver) new globalThis.ResizeObserver(() => place()).observe(card)
    return card
  }

  const show = (link, content, page, pageUrl) => {
    ensureCard()
    if (content.parentNode !== card) card.replaceChildren(content)
    activeLink = link
    if (!isOpen()) card.showPopover()
    place()
    typesetMath(content, page, pageUrl).then(place)
  }

  function hide() {
    generation++
    globalThis.clearTimeout(showTimer)
    globalThis.clearTimeout(hideTimer)
    activeLink = null
    pointer = null
    if (isOpen()) card.hidePopover()
  }

  const scheduleHide = () => {
    globalThis.clearTimeout(hideTimer)
    hideTimer = globalThis.setTimeout(hide, HIDE_DELAY_MS)
  }

  const schedule = (link, target) => {
    const mine = ++generation
    globalThis.clearTimeout(showTimer)
    globalThis.clearTimeout(hideTimer)
    // A card still open is another link's.
    if (isOpen()) card.hidePopover()
    activeLink = link
    const waited = new Promise((resolve) => { showTimer = globalThis.setTimeout(resolve, SHOW_DELAY_MS) })
    Promise.all([contentFor(link, target), waited]).then(([built]) => {
      if (mine !== generation || !link.isConnected) return
      // The page may have scrolled the link out from under the pointer
      // since it was entered; the browser reports that only once the
      // scroll ends.
      if (pointer && !link.matches(":hover")) return hide()
      // A place on this page that is already on screen needs no card.
      if (target.samePage && onScreen(target.fragment)) return hide()
      if (!built.content || !built.content.hasChildNodes()) return hide()
      show(link, built.content, built.page, target.page)
    }, () => {
      if (mine === generation) hide()
    })
  }

  // Whether the element with this id starts inside the window.
  const onScreen = (id) => {
    const el = document.getElementById(id)
    if (!el || el.getClientRects().length === 0) return false
    const top = el.getBoundingClientRect().top
    return top >= 0 && top < document.documentElement.clientHeight
  }

  // The preview target of the link an event is on, or null. Kept per link
  // with the address it was worked out for: a script may point a link
  // somewhere else later.
  const targets = new WeakMap()
  const hrefs = new WeakMap()
  const linkAt = (node) => {
    const link = node && node.closest ? node.closest("a[href]") : null
    // An SVG <a> (Observable Plot's href channel) has an SVGAnimatedString
    // for its href, not a URL.
    if (!link || !(link instanceof globalThis.HTMLAnchorElement)) return null
    if (hrefs.get(link) !== link.href) {
      hrefs.set(link, link.href)
      const eligible = link.closest(SKIPPED_LINKS) === null
        // A link around an image alone (a listing's thumbnail) would
        // show a card of that same image.
        && link.textContent.trim() !== ""
      targets.set(link, eligible ? previewTarget(link.href, globalThis.location.href) : null)
    }
    return targets.get(link) ? link : null
  }

  document.addEventListener("pointerover", (event) => {
    if (event.pointerType === "touch") return
    if (card && card.contains(event.target)) return globalThis.clearTimeout(hideTimer)
    const link = linkAt(event.target)
    if (!link) return
    pointer = { x: event.clientX, y: event.clientY }
    if (link === activeLink) return globalThis.clearTimeout(hideTimer)
    schedule(link, targets.get(link))
  })

  document.addEventListener("pointerout", (event) => {
    if (!activeLink) return
    const from = event.target
    const to = event.relatedTarget
    const inside = (node) => node && node.nodeType && (activeLink.contains(node) || (card !== null && card.contains(node)))
    if (!inside(from) || inside(to)) return
    // Leaving before the card opened drops it; an open one gets the grace
    // period to be reached.
    if (isOpen()) scheduleHide()
    else hide()
  })

  // The line a wrapped link was entered on isn't always the one the
  // pointer rests on when the card opens.
  document.addEventListener("pointermove", (event) => {
    if (activeLink && !isOpen() && activeLink.contains(event.target)) pointer = { x: event.clientX, y: event.clientY }
  }, { passive: true })

  // A link reached with the keyboard gets its card too.
  document.addEventListener("focusin", (event) => {
    const link = linkAt(event.target)
    if (!link || link === activeLink || !link.matches(":focus-visible")) return
    pointer = null
    schedule(link, targets.get(link))
  })
  document.addEventListener("focusout", (event) => {
    if (activeLink && activeLink.contains(event.target)) hide()
  })

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && activeLink) hide()
  })
  // The card is fixed to the window, so a scroll or a resize would leave
  // an open one behind its link. One still to open is placed when it does,
  // so a scroll that is ending as the pointer arrives costs nothing.
  globalThis.addEventListener("scroll", () => { if (isOpen()) hide() }, { capture: true, passive: true })
  globalThis.addEventListener("resize", () => { if (isOpen()) hide() })
  // A link followed and come back to (the page restored from the
  // back-forward cache) must not still show its card.
  globalThis.addEventListener("pagehide", hide)
})(globalThis)

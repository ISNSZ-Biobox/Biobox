<!-- Shared menu fragment, loaded and injected into every page by include.js.
     Named menu.html for easy opening/editing. One known risk with that: some
     dev servers (VS Code Live Server among them) inject a live-reload snippet
     into text/html responses, which has been seen to truncate a bare .html
     fragment mid-file — it previously cut off menu controls at the
     end of this one. If menu controls ever stop rendering again,
     renaming this file (and its one data-include reference on each page) to
     menu.inc serves it byte-for-byte instead, since non-HTML extensions
     aren't rewritten the same way. -->
<style>
  /* ---------- Menu bar ----------
     The logo, search, and single-row navigation share one desktop row.
     Narrow layouts fold the navigation and search into the menu panel. */
  .site-header {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 100;
    width: 100vw;
  }

  body { padding-top: var(--menu-height); }

  .term-search-panel {
    position: absolute;
    top: 100%;
    left: 50%;
    z-index: 1;
    width: 60vw;
    max-height: min(60vh, 420px);
    overflow-y: auto;
    padding: 8px var(--menu-padding);
    color: var(--dropdown-text);
    background: var(--dropdown-bg);
    border-radius: 0 0 16px 16px;
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.24);
    transform: translateX(-50%);
  }

  .term-search-option {
    display: block;
    width: 100%;
    padding: 10px 16px;
    color: inherit;
    font: inherit;
    font-weight: 700;
    text-align: left;
    background: transparent;
    border: 0;
    border-radius: 10px;
    cursor: pointer;
  }
  .term-search-option:hover,
  .term-search-option:focus-visible,
  .term-search-option[aria-selected="true"] {
    background: rgba(255, 255, 255, 0.14);
  }

  .menu-bar {
    width: 100%;
    min-height: var(--menu-height);
    padding: 0 var(--menu-padding);
    display: grid;
    grid-template-columns: var(--menu-logo-width) minmax(0, 1fr);
    column-gap: var(--menu-column-gap);
    align-items: center;
    position: relative;
    background: var(--menu-bg);
    color: var(--menu-text);
    transition: background-color 0.4s ease, color 0.4s ease;
  }
  :root {
    --menu-search-width: clamp(180px, 20vw, 240px);
    --menu-logo-width: 180px;
    --menu-column-gap: clamp(12px, 1.25vw, 24px);
  }

  .logo {
    display: flex;
    align-items: center;
    justify-content: center;
    width: var(--menu-logo-width);
    height: 64px;
    text-decoration: none;
    flex-shrink: 0;
  }
  .logo img {
    display: block;
    width: 100%;
    height: auto;
  }

  /* ---------- Collapsed-menu button ----------
     Only exists in the narrow layout (see the media query at the bottom of
     this block); in the wide layout the nav is always visible, so the button
     is display:none and takes no space. */
  .menu-toggle {
    display: none;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    margin-left: auto;
    padding: 0;
    color: var(--menu-text);
    background: none;
    border: 0;
    border-radius: 10px;
    cursor: pointer;
    /* Buttons and inputs do not inherit the page font by default — without
       this the menu button renders in Arial while everything around it is
       Nunito. */
    font: inherit;
    flex-shrink: 0;
  }
  .menu-toggle svg { width: 24px; height: 24px; }
  .menu-toggle-close { display: none; }
  .menu-toggle[aria-expanded="true"] .menu-toggle-open { display: none; }
  .menu-toggle[aria-expanded="true"] .menu-toggle-close { display: block; }

  .main-nav {
    grid-column: 2;
    width: 100%;
    margin-left: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: nowrap;
    justify-content: flex-end;
    padding-left: calc(var(--menu-search-width) + var(--menu-column-gap));
  }

  .nav-active-indicator {
    position: absolute;
    top: 0;
    left: 0;
    z-index: 2;
    width: 0;
    height: 3px;
    border-radius: 2px;
    background: var(--menu-accent);
    pointer-events: none;
  }
  .main-nav.has-active-indicator .nav-active-indicator {
    transition: width 260ms cubic-bezier(0.2, 0.75, 0.25, 1),
                height 260ms cubic-bezier(0.2, 0.75, 0.25, 1),
                transform 260ms cubic-bezier(0.2, 0.75, 0.25, 1);
  }

  /* min-width:0 + nowrap let a flex item shrink (and, at the wrap point, move
     to the next row) instead of forcing the bar wider than the viewport. */
  .main-nav > a {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    white-space: nowrap;
    padding: 10px 16px;
    font: inherit;
    font-weight: 700;
    color: var(--menu-text);
    text-decoration: none;
    background: none;
    border: 0;
    border-bottom: 3px solid transparent;
    cursor: pointer;
    transition: transform 140ms ease;
    transform-origin: center;
  }

  @media (hover: hover) {
    .main-nav > a:hover { transform: scale(1.04); }
  }
  .main-nav > a:hover { border-bottom-color: var(--menu-accent); }
  .main-nav > a[aria-current="page"] { border-bottom-color: var(--menu-accent); }
  .main-nav.has-active-indicator > a:hover,
  .main-nav.has-active-indicator > a[aria-current="page"] {
    border-bottom-color: transparent;
  }

  .search {
    position: absolute;
    top: 50%;
    left: calc(var(--menu-padding) + var(--menu-logo-width) + var(--menu-column-gap));
    z-index: 1;
    width: var(--menu-search-width);
    align-self: center;
    height: 36px;
    display: flex;
    align-items: center;
    min-width: 0;
    margin: 0;
    border: 1px solid var(--menu-accent);
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.08);
    transform: translateY(-50%);
  }
  .search:focus-within { border-color: var(--menu-accent); }

  .search input {
    width: 100%;
    min-width: 0;
    height: 100%;
    padding: 0 10px;
    font: inherit;
    font-size: 0.9em;
    color: var(--menu-text);
    background: transparent;
    border: 0;
    outline: 0;
  }
  .search input::placeholder { color: rgba(255, 255, 255, 0.7); }
  .search input::placeholder {
    color: var(--menu-text);
    opacity: 0.7;
  }

  /* ---------- Wide layout: shrink before folding ----------
     Tightening stages preserve one navigation row until it folds into the
     compact menu at 1100px. */
  @media (max-width: 1400px) {
    :root { --menu-logo-width: 140px; }
    .logo { height: 52px; }
    .main-nav > a { padding: 10px 12px; }
  }

  @media (max-width: 1180px) {
    .menu-bar { padding: 0 16px; }
    .main-nav > a { padding: 8px 6px; }
    .search { height: 34px; }
  }
  @media (max-width: 1300px) {
    .main-nav > a {
      padding: 8px 6px;
      font-size: clamp(13px, 1.1vw, 15px);
    }
  }
  @media (max-width: 980px) {
    :root { --menu-logo-width: 96px; }
    .menu-bar { padding: 0 8px; }
    .main-nav > a { padding: 8px 4px; }
  }

  .search button {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    padding: 0 8px;
    color: var(--menu-text);
    background: none;
    border: 0;
    cursor: pointer;
    font: inherit;
    flex-shrink: 0;
  }
  .search button svg { width: 15px; height: 15px; }

  .logo:focus-visible,
  .main-nav a:focus-visible,
  .menu-toggle:focus-visible,
  .search button:focus-visible {
    outline: 2px solid var(--dropdown-bg);
    outline-offset: 2px;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }

  @media (prefers-reduced-motion: reduce) {
    .main-nav.has-active-indicator .nav-active-indicator { transition: none; }
  }

  /* ---------- Narrow layout: the nav folds into a dropdown ----------
     The bar keeps its full-bleed width and just shrinks (shorter height,
     smaller logo, tighter padding); links and search move into one panel
     that drops down under the bar. */
  @media (max-width: 1100px) {
    :root {
      --menu-height: 64px;
      --menu-logo-width: 140px;
    }

    .menu-bar {
      display: flex;
      min-height: var(--menu-height);
      padding: 0 var(--menu-padding);
      gap: 8px;
    }

    .logo { height: 48px; }

    .menu-toggle { display: inline-flex; }

    .main-nav {
      position: fixed;
      display: none;
      top: var(--menu-height);
      right: var(--menu-padding);
      left: auto;
      width: min(340px, calc(100vw - 32px));
      height: auto;
      max-height: calc(100vh - var(--menu-height));
      overflow-y: auto;
      margin-left: 0;
      flex-direction: column;
      align-items: stretch;
      gap: 4px;
      padding: 8px var(--menu-padding) var(--menu-padding);
      background: var(--menu-bg);
      border-radius: 0 0 14px 14px;
      color: var(--menu-text);
      box-shadow: 0 14px 28px rgba(0, 0, 0, 0.28);
      padding-left: var(--menu-padding);
    }
    .main-nav.is-open { display: flex; }

    .main-nav > a {
      width: 100%;
      padding: 14px 16px;
      justify-content: center;
      border-bottom: 0;
      border-left: 3px solid transparent;
      border-radius: 8px;
    }
    .main-nav > a:hover,
    .main-nav > a[aria-current="page"] {
      border-left-color: var(--menu-accent);
      background: rgba(255, 255, 255, 0.08);
    }
    .main-nav.has-active-indicator > a:hover,
    .main-nav.has-active-indicator > a[aria-current="page"] {
      border-left-color: transparent;
    }

    .search {
      position: static;
      left: auto;
      top: auto;
      transform: none;
      z-index: auto;
      width: 100%;
      height: 40px;
      margin: 4px 0 0;
    }
    .search input { width: 100%; }

  }

  @media (max-width: 900px) {
    .term-search-panel {
      left: 0;
      width: 100%;
      border-radius: 0 0 14px 14px;
      transform: none;
    }
  }
</style>

<header class="site-header">
  <div class="menu-bar">
    <a class="logo" href="__BASE__Pages/index.html" aria-label="Home">
      <img src="__BASE__assets/logo.png" alt="Biobox" width="880" height="180">
    </a>

    <!-- Collapsed-menu button: only rendered by CSS in the narrow layout -->
    <button class="menu-toggle" type="button"
            aria-expanded="false" aria-controls="main-nav" aria-label="Open menu">
      <svg class="menu-toggle-open" viewBox="0 0 24 24" aria-hidden="true" fill="none"
           stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <path d="M3 6h18M3 12h18M3 18h18"/>
      </svg>
      <svg class="menu-toggle-close" viewBox="0 0 24 24" aria-hidden="true" fill="none"
           stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <path d="M5 5l14 14M19 5L5 19"/>
      </svg>
    </button>

    <nav class="main-nav" id="main-nav" aria-label="Main">
      <a href="__BASE__Pages/All.html">Notes</a>
      <a href="__BASE__Pages/Molecules.html">Molecules</a>
      <a href="__BASE__Pages/Concepts.html">Concepts</a>
      <a href="__BASE__Pages/Vocabulary.html">Vocabulary</a>
      <a href="__BASE__Pages/CaseStudies.html">Case Studies</a>
      <span class="nav-active-indicator" aria-hidden="true"></span>

      <form class="search" role="search" action="#search">
        <label class="visually-hidden" for="site-search">Search terms</label>
        <input id="site-search" type="search" name="q" placeholder="Search" autocomplete="off"
               role="combobox" aria-autocomplete="list" aria-haspopup="listbox"
               aria-expanded="false" aria-controls="term-search-options">
        <span class="visually-hidden" data-search-status aria-live="polite"></span>
        <button type="submit" aria-label="Submit search">
          <svg viewBox="0 0 20 20" aria-hidden="true" fill="none"
               stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <circle cx="8.5" cy="8.5" r="5.5"/>
            <path d="M13 13l4.5 4.5"/>
          </svg>
        </button>
      </form>

    </nav>
  </div>
  <div class="term-search-panel" id="term-search-options" role="listbox"
       aria-label="Search suggestions" hidden></div>
</header>

<!-- The behaviour for the collapsed menu is wired up by include.js, not by an
     inline script here. An inline
     script that arrives inside this injected fragment is dropped whenever
     inline script execution is blocked (page CSP without 'unsafe-inline', a
     script-blocking extension, …) and by dev servers that rewrite text/html
     responses; the markup would still render, but every control in it would
     be dead. -->
<!-- Shared menu fragment, loaded and injected into every page by include.js.
     Named menu.html for easy opening/editing. One known risk with that: some
     dev servers (VS Code Live Server among them) inject a live-reload snippet
     into text/html responses, which has been seen to truncate a bare .html
     fragment mid-file — it previously cut off the theme toggle button at the
     end of this one. If the toggle ever silently stops rendering again,
     renaming this file (and its one data-include reference on each page) to
     menu.inc serves it byte-for-byte instead, since non-HTML extensions
     aren't rewritten the same way. -->
<style>
  /* ---------- Menu bar ----------
     Full-bleed across the viewport, always. min-height rather than a fixed
     height, so the bar grows if a link ever wraps instead of clipping it.
     The nav below wraps rather than overflowing, which is what keeps this
     100vw honest at every width. */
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
    text-align: left;
    background: transparent;
    border: 0;
    border-radius: 10px;
    cursor: pointer;
  }
  :root:not([data-theme="dark"]) .term-search-option:hover,
  :root:not([data-theme="dark"]) .term-search-option:focus-visible,
  :root:not([data-theme="dark"]) .term-search-option[aria-selected="true"] {
    background: rgba(0, 0, 0, 0.08);
  }
  :root[data-theme="dark"] .term-search-option:hover,
  :root[data-theme="dark"] .term-search-option:focus-visible,
  :root[data-theme="dark"] .term-search-option[aria-selected="true"] {
    background: rgba(255, 255, 255, 0.14);
  }

  .menu-bar {
    width: 100%;
    min-height: var(--menu-height);
    padding: 0 var(--menu-padding);
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    align-items: center;
    position: relative;
    background: var(--menu-bg);
    color: var(--menu-text);
    transition: background-color 0.4s ease, color 0.4s ease;
  }
  :root { --menu-search-width: clamp(180px, 20vw, 240px); }

  .logo {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 180px;
    height: 64px;
    border: 2px dashed rgba(255, 255, 255, 0.5);
    color: var(--menu-text);
    text-decoration: none;
    flex-shrink: 0;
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
       this the theme button renders in Arial while everything around it is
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
    min-width: 0;
    margin-left: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    /* Last-resort safety valve: if the bar is ever squeezed tighter than the
       tightening stages above allow, the nav wraps to a second row instead of
       forcing the bar wider than the viewport. */
    flex-wrap: wrap;
    justify-content: center;
    row-gap: 0;
    padding-left: calc(var(--menu-search-width) / 2 + 12px);
  }

  /* min-width:0 + nowrap let a flex item shrink (and, at the wrap point, move
     to the next row) instead of forcing the bar wider than the viewport. */
  .main-nav > a,
  .support-toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    white-space: nowrap;
    padding: 10px 16px;
    font: inherit;
    color: var(--menu-text);
    text-decoration: none;
    background: none;
    border: 0;
    border-bottom: 3px solid transparent;
    cursor: pointer;
  }

  .main-nav > a:hover { border-bottom-color: var(--menu-accent); }
  .main-nav > a[aria-current="page"] { border-bottom-color: var(--menu-accent); }

  .support-toggle svg {
    width: 12px;
    height: 12px;
    flex-shrink: 0;
    transition: transform 0.15s ease;
  }
  .support-toggle[aria-expanded="true"] svg { transform: rotate(180deg); }

  .search {
    position: absolute;
    top: 50%;
    left: 50%;
    z-index: 1;
    width: var(--menu-search-width);
    align-self: center;
    height: 36px;
    display: flex;
    align-items: center;
    min-width: 0;
    margin: 0;
    border: 1px solid rgba(255, 255, 255, 0.5);
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.08);
    transform: translate(-50%, -50%);
  }
  .search:focus-within { border-color: var(--menu-accent); }
  :root[data-theme="dark"] .search { border-color: var(--menu-accent); }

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
  :root[data-theme="dark"] .search input::placeholder {
    color: var(--menu-text);
    opacity: 0.7;
  }

  /* ---------- Wide layout: shrink before folding ----------
     Placed after the base rules above so these actually win (same specificity,
     later in the sheet). Three tightening stages give the links back more of
     the bar as the screen narrows:
       <=1400px  links lose their generous padding, logo shrinks
       <=1180px  link padding tightens further
       <=1100px  nav folds into the compact menu
     Even after all three, .main-nav wraps onto a second row rather than
     forcing the bar wider than the viewport — which is what keeps the
     full-bleed 100vw bar honest at every width. */
  @media (max-width: 1400px) {
    .logo { width: 140px; height: 52px; }
    .main-nav { gap: 2px; }
    .main-nav > a,
    .support-toggle { padding: 10px 12px; }
  }

  @media (max-width: 1180px) {
    .menu-bar { padding: 0 16px; }
    .main-nav { gap: 1px; }
    .main-nav > a,
    .support-toggle { padding: 8px 6px; }
    .search { height: 34px; }
  }
  @media (max-width: 1300px) {
    .main-nav > a,
    .support-toggle {
      padding: 8px 6px;
      font-size: clamp(13px, 1.1vw, 15px);
    }
  }
  @media (max-width: 980px) {
    .logo { width: 96px; }
    .menu-bar { padding: 0 8px; }
    .main-nav { gap: 0; }
    .main-nav > a,
    .support-toggle { padding: 8px 4px; }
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
  .main-nav a:focus-visible,
  .support-toggle:focus-visible,
  .menu-toggle:focus-visible,
  .search button:focus-visible {
    outline: 2px solid var(--dropdown-bg);
    outline-offset: 2px;
  }

  .support {
    position: relative;
    /* The trigger's own height, derived rather than hardcoded: padding on
       both sides plus one line of the trigger's text (1.4 line-height at the
       17px root font size). The tightening stages change the padding, and
       --support-trigger-pad below tracks that, so this stays correct if the
       font or the padding changes. .dropdown uses it to find the bar's
       bottom edge from inside this box. */
    --support-trigger-pad: 10px;
    --support-trigger-h: calc(2 * var(--support-trigger-pad) + 1.4 * 17px);
    display: flex;
    align-items: center;
    margin-left: 0;
  }

  .dropdown {

    position: absolute;
    /* Anchored to the menu bar's bottom edge, not to the trigger's box.
       `top: 100%` used to resolve against .support, which is only as tall as
       the Support button (47px) inside an 80px bar — so the panel opened 17px
       up inside the bar and overlapped it. The offset below moves the panel
       down to the bar's bottom edge and then past it, and is written from the
       same --menu-height the bar and the theme button already use.

       The 100% is the .support box height; the bracketed term spans from the
       trigger's bottom to the bar's bottom, then 4px of gap clears the bar. */
    top: calc(100% + (var(--menu-height) - var(--support-trigger-h)) / 2 + 4px);
    left: 0;
    z-index: 10;
    display: flex;
    flex-direction: column;
    min-width: 160px;
    padding: 8px;
    background: var(--dropdown-bg);
    color: var(--dropdown-text);
    box-shadow: 0 8px 16px rgba(0, 0, 0, 0.2);
  }
  .dropdown[hidden] { display: none; }

  /* The tightening stages above shrink the Support trigger's padding, which
     changes its height. Re-declaring the variable here — after .support and
     .dropdown — is what keeps the dropdown flush with the bar's bottom edge
     at those widths instead of drifting up by (10 - 8) = 2px. */
  @media (max-width: 1180px) {
    .support { --support-trigger-pad: 8px; }
  }

  .dropdown a {
    padding: 10px 12px;
    color: var(--dropdown-text);
    text-decoration: none;
    border-radius: 4px;
  }
  .dropdown a:hover { background: rgba(6, 36, 2, 0.12); }
  .dropdown a:focus-visible {
    outline: 2px solid var(--dropdown-text);
    outline-offset: -2px;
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
    .support-toggle svg { transition: none; }
  }

  /* ---------- Theme toggle ----------
     One button, two layouts. Whichever icons are stacked inside it are
     independently positioned — the one with .is-visible sits at
     translateY(0), the other is parked at translateY(100%) and clipped by
     overflow:hidden, so each click slides one out and the other in.

     Wide layout: position:fixed at the top right of the screen, tucked just
     under the bar, so it stays on screen while the page scrolls, wherever it
     sits in the DOM. It tracks the viewport's right edge with 100% instead
     of 100vw, so a visible scrollbar can never push it partly off screen.
     Narrow layout: the media query below switches it to a normal, full-width
     row at the bottom of the collapsed menu. */
  .theme-toggle {
    position: fixed;
    top: calc(var(--menu-height) + 16px);
    right: max(var(--menu-padding), calc(100% - 100vw + var(--menu-padding)));
    left: auto; /* explicit, so nothing can push this to the left edge */
    z-index: 60;
    width: 48px;
    height: 48px;
    padding: 0;
    margin: 0;
    overflow: hidden;
    border-radius: 14px;
    border: 2px solid var(--term-frame);
    background: var(--menu-bg);
    color: var(--menu-text);
    cursor: pointer;
    /* Buttons do not inherit the page font by default — without this the
       theme button falls back to the UA default (Arial) while every other
       control around it is Nunito. */
    font: inherit;
    transition: background-color 0.4s ease, color 0.4s ease;
  }
  .theme-toggle:hover { border-color: #ffffff; }
  .theme-toggle:focus-visible {
    outline: 2px solid var(--term-frame);
    outline-offset: 2px;
  }

  .theme-toggle-icon {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    transform: translateY(100%);
    transition: transform 0.45s cubic-bezier(0.65, 0, 0.35, 1);
  }
  .theme-toggle-icon.is-visible { transform: translateY(0); }
  .theme-toggle-icon svg { width: 22px; height: 22px; }

  @media (prefers-reduced-motion: reduce) {
    .theme-toggle-icon { transition: none; }
  }

  /* ---------- Narrow layout: the nav folds into a dropdown ----------
     The bar keeps its full-bleed width and just shrinks (shorter height,
     smaller logo, tighter padding), the links, support submenu, search and
     theme toggle move into one panel that drops down under the bar, and the
     theme toggle becomes the last row of that panel (reached by include.js
     toggling .is-open on #main-nav). */
  @media (max-width: 1100px) {
    :root { --menu-height: 64px; }

    .menu-bar {
      display: flex;
      min-height: var(--menu-height);
      padding: 0 var(--menu-padding);
      gap: 8px;
    }

    .logo {
      width: 140px;
      height: 48px;
    }

    .menu-toggle { display: inline-flex; }

    .main-nav {
      position: fixed;
      display: none;
      top: var(--menu-height);
      left: 0;
      /* Anchored to the viewport's right edge with 100% rather than 100vw,
         so a visible scrollbar cannot push the panel off screen. */
      right: auto;
      width: 100%;
      height: auto;
      max-height: calc(100vh - var(--menu-height));
      overflow-y: auto;
      margin-left: 0;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 8px var(--menu-padding) var(--menu-padding);
      background: var(--menu-bg);
      color: var(--menu-text);
      box-shadow: 0 14px 28px rgba(0, 0, 0, 0.28);
      padding-left: var(--menu-padding);
    }
    .main-nav.is-open { display: flex; }

    .main-nav > a,
    .support-toggle {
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

    .support {
      width: 100%;
      flex-direction: column;
      align-items: stretch;
      margin-left: 0;
    }
    .dropdown {
      position: static;
      min-width: 0;
      box-shadow: none;
      border-radius: 8px;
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

    /* Bottom row of the collapsed menu: normal flow, full width.
       position must stay `relative`, not `static`. The icon wrappers inside
       are absolutely positioned, so this button has to keep establishing an
       abs-pos containing block — otherwise they resolve against the nearest
       positioned ancestor, which is the position:fixed .main-nav panel, and
       the icon lands centred in the dropdown instead of inside the button.
       The viewport offsets are reset so relative positioning doesn't move it. */
    .theme-toggle {
      position: relative;
      top: auto;
      right: auto;
      left: auto;
      width: 100%;
      height: 48px;
      margin-top: 12px;
      border-radius: 10px;
    }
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
    <a class="logo" href="__BASE__pages/index.html" aria-label="Home">Logo</a>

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
      <a href="__BASE__pages/All.html">All</a>
      <a href="__BASE__pages/Molecules.html">Molecules</a>
      <a href="__BASE__pages/Concepts.html">Concepts</a>
      <a href="__BASE__pages/CaseStudies.html">Case Studies</a>

      <div class="support">
        <button class="support-toggle" type="button"
                aria-expanded="false" aria-controls="support-menu">
          Support
          <svg viewBox="0 0 12 12" aria-hidden="true" fill="none"
               stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M2 4l4 4 4-4"/>
          </svg>
        </button>

        <div class="dropdown" id="support-menu" hidden>
          <a href="#team">Team</a>
          <a href="__BASE__pages/Resources.html">Resources</a>
          <a href="#help">Help</a>
        </div>
      </div>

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

      <!-- Sits inside the nav so it can be the bottom row of the collapsed
           menu; in the wide layout CSS pins it to the viewport instead. -->
      <button type="button" class="theme-toggle" id="theme-toggle" aria-label="Switch to dark mode" aria-pressed="false">
        <span class="theme-toggle-icon is-visible" data-icon="sun">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="4.5"/>
            <path d="M12 2.5v2.5M12 19v2.5M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M2.5 12h2.5M19 12h2.5M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8"/>
          </svg>
        </span>
        <span class="theme-toggle-icon" data-icon="moon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>
          </svg>
        </span>
      </button>
    </nav>
  </div>
  <div class="term-search-panel" id="term-search-options" role="listbox"
       aria-label="Search term suggestions" hidden></div>
</header>

<!-- The behaviour for the collapsed menu, the Support dropdown and the theme
     toggle is wired up by include.js, not by an inline script here. An inline
     script that arrives inside this injected fragment is dropped whenever
     inline script execution is blocked (page CSP without 'unsafe-inline', a
     script-blocking extension, …) and by dev servers that rewrite text/html
     responses; the markup would still render, but every control in it would
     be dead. -->
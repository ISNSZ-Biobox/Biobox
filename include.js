// ---------- Part 1: runs IMMEDIATELY, before the rest of the page parses ----------
// This script must be loaded with a plain, blocking <script src="include.js">
// in <head> (no defer/async) for this part to work. Setting the theme here,
// before <body> exists, is what avoids a flash of the wrong colors on load.
(function () {
  var saved = null;
  try {
    saved = localStorage.getItem('theme');
  } catch (e) {
    // Storage can be unavailable (private mode, blocked cookies). Fall back
    // to the OS preference instead of letting the whole file stop here.
  }
  var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  var theme = saved || (prefersDark ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme', theme);
})();

// ---------- Part 2: waits for the DOM, since it needs elements that
// haven't been parsed yet when this script first runs in <head> ----------
document.addEventListener('DOMContentLoaded', function () {

  // ---- Fragment loader: fills every [data-include] placeholder ----
  (function () {
    var thisScript = document.querySelector('script[src$="include.js"]');
    var base = thisScript ? thisScript.src.replace(/include\.js(\?.*)?$/, '') : '';

    document.querySelectorAll('[data-include]').forEach(function (placeholder) {
      var file = placeholder.getAttribute('data-include');

      fetch(base + file)
        .then(function (res) {
          if (!res.ok) throw new Error(file + ' not found (' + res.status + ')');
          return res.text();
        })
        .then(function (html) {
          html = html.split('__BASE__').join(base);
          // Inject the fragment, but move the <header> out of the placeholder
          // and make it a direct child of <body>. The placeholder is a plain
          // static block, and position:sticky only sticks within its own
          // containing block — nested inside the placeholder the menu bar
          // would scroll away with the page instead of pinning to the top.
          // Everything else (the <style> block) stays where it is.
          placeholder.innerHTML = html;

          var injectedHeader = placeholder.querySelector(':scope > .site-header');
          if (injectedHeader) {
            placeholder.parentNode.insertBefore(injectedHeader, placeholder.nextSibling);
          }

          // <script> tags inserted via innerHTML never run on their own —
          // re-create each one as a fresh <script> element so it does.
          placeholder.querySelectorAll('script').forEach(function (oldScript) {
            var newScript = document.createElement('script');
            if (oldScript.src) {
              newScript.src = oldScript.src;
            } else {
              newScript.textContent = oldScript.textContent;
            }
            oldScript.replaceWith(newScript);
          });

          // The fragment's markup is in the document now, so wire up the
          // controls that arrived with it.
          //
          // The fragment is menu.inc, not menu.html, on purpose: dev servers
          // that inject a live-reload snippet into text/html responses (VS Code
          // Live Server does) rewrite a bare fragment and truncate it — Live
          // Server cut menu.inc's predecessor off mid-file and dropped the
          // theme button — while a non-HTML extension is served byte-for-byte.
          wireMenu();
        })
        .catch(function (err) {
          console.error('Could not load ' + file + ':', err);
        });
    });
  })();

  // ---- Menu behaviour: collapsed menu, support dropdown, current-page
  //      underline, theme toggle ----
  // This lives here, in a script every page loads directly, rather than in
  // menu.inc. An inline <script> that arrives as part of an injected fragment
  // is dropped outright whenever inline script execution is disabled (a page
  // CSP without 'unsafe-inline', a script-blocking extension, …). The menu
  // still renders in that case, but every control in it would be dead: no
  // dropdown, no underline, and a theme button that paints as a plain green
  // square because neither icon ever gets the .is-visible class.
  //
  // Safe to call more than once — each section bails out once it has wired,
  // and the viewport listener is tracked on window so re-wiring (a fragment
  // reload) can never stack duplicate listeners.
  function wireMenu() {

    // ---- Collapsed menu: the narrow layout's dropdown panel ----
    // The CSS media query in menu.inc is what actually folds the nav into a
    // panel; this only toggles .is-open and keeps the button's state in sync.
    // Closing on a viewport change matters because the panel is
    // position:fixed: a panel left open on a phone would otherwise still sit
    // over the wide layout after an orientation change, with no button on
    // screen left to close it.
    var nav = document.getElementById('main-nav');
    var navToggle = document.querySelector('.menu-toggle');

    function setMenu(open) {
      if (!nav || !navToggle) return;
      nav.classList.toggle('is-open', open);
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    }

    // Matches the fold media query in menu.inc. Written as a variable because
    // the resize listener below needs a concrete width; if the CSS breakpoint
    // ever moves, move this with it.
    var narrowQuery = window.matchMedia('(max-width: 900px)');

    if (nav && navToggle && navToggle.dataset.wired !== 'true') {
      navToggle.dataset.wired = 'true';

      navToggle.addEventListener('click', function () {
        setMenu(!nav.classList.contains('is-open'));
      });

      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && nav.classList.contains('is-open')) {
          setMenu(false);
          navToggle.focus();
        }
      });
    }

    if (nav && navToggle && !window.menuViewportWired) {
      window.menuViewportWired = true;

      var onViewportChange = function () {
        // Leaving the narrow range means the nav is a normal inline bar again.
        if (!narrowQuery.matches) setMenu(false);
      };

      if (narrowQuery.addEventListener) narrowQuery.addEventListener('change', onViewportChange);
      else if (narrowQuery.addListener) narrowQuery.addListener(onViewportChange);
    }

    // ---- Support dropdown ----
    var support = document.querySelector('.support');
    var supportToggle = support ? support.querySelector('.support-toggle') : null;
    var supportPanel = document.getElementById('support-menu');

    if (support && supportToggle && supportPanel && support.dataset.wired !== 'true') {
      support.dataset.wired = 'true';

      var closeTimer;

      // In the folded layout the Support panel is an inline accordion inside
      // the menu panel, so a stray mouseleave (the pointer merely leaving the
      // row) must not close it — only a click, Escape, or a click outside the
      // menu does.
      var hoverable = function () { return !narrowQuery.matches; };

      var openDropdown = function () {
        clearTimeout(closeTimer);
        supportToggle.setAttribute('aria-expanded', 'true');
        supportPanel.hidden = false;
      };

      var closeDropdown = function () {
        clearTimeout(closeTimer);
        supportToggle.setAttribute('aria-expanded', 'false');
        supportPanel.hidden = true;
      };

      var scheduleCloseDropdown = function () {
        if (!hoverable()) return;
        closeTimer = setTimeout(closeDropdown, 150);
      };

      support.addEventListener('mouseenter', function () {
        if (hoverable()) openDropdown();
      });
      support.addEventListener('mouseleave', scheduleCloseDropdown);

      supportToggle.addEventListener('click', function () {
        if (supportPanel.hidden) openDropdown(); else closeDropdown();
      });

      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !supportPanel.hidden) {
          closeDropdown();
          supportToggle.focus();
        }
      });

      document.addEventListener('click', function (e) {
        // "Outside" is the neighbourhood the panel visually belongs to: the
        // whole menu bar when it is folded (the panel lives there), otherwise
        // just the Support block it drops out of.
        if (hoverable()) {
          if (!support.contains(e.target)) closeDropdown();
        } else {
          var header = document.querySelector('.site-header');
          if (!header || !header.contains(e.target)) closeDropdown();
        }
      });

      support.addEventListener('focusout', function (e) {
        if (!support.contains(e.relatedTarget)) closeDropdown();
      });
    }

    // ---- Underline whichever nav link matches the current page ----
    var currentFile = window.location.pathname.split('/').pop() || 'index.html';
    document.querySelectorAll('.main-nav a[href$=".html"]').forEach(function (a) {
      var linkFile = a.getAttribute('href').split('/').pop();
      if (linkFile === currentFile) a.setAttribute('aria-current', 'page');
    });

    // ---- Theme toggle button ----
    var toggleBtn = document.getElementById('theme-toggle');
    if (!toggleBtn || toggleBtn.dataset.wired === 'true') return;

    var sunIcon = toggleBtn.querySelector('[data-icon="sun"]');
    var moonIcon = toggleBtn.querySelector('[data-icon="moon"]');
    if (!sunIcon || !moonIcon) {
      console.error('include.js: #theme-toggle is missing its sun/moon icons');
      return;
    }

    toggleBtn.dataset.wired = 'true';

    function syncIcons(theme) {
      sunIcon.classList.toggle('is-visible', theme === 'light');
      moonIcon.classList.toggle('is-visible', theme === 'dark');
      toggleBtn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
      toggleBtn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    }

    // Match the icon to whatever theme Part 1 already applied on load.
    syncIcons(document.documentElement.getAttribute('data-theme') || 'light');

    toggleBtn.addEventListener('click', function () {
      var current = document.documentElement.getAttribute('data-theme') || 'light';
      var next = current === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try {
        localStorage.setItem('theme', next);
      } catch (e) {
        // Remembering the choice is a nicety — the toggle itself still works.
      }
      syncIcons(next);
    });
  }

  // Covers pages that inline the menu markup instead of loading a fragment.
  wireMenu();

  // ---- Term cards: expand-in-place + page navigation ----
  (function () {
    var backdrop = document.getElementById('backdrop');
    if (!backdrop) return; // this page has no term cards

    var openCard = null;
    var cleanupTimer = null;

    function finalRect() {
      var width = Math.min(480, window.innerWidth - 40);
      var height = Math.min(600, window.innerHeight * 0.9);
      return {
        top: (window.innerHeight - height) / 2,
        left: (window.innerWidth - width) / 2,
        width: width,
        height: height
      };
    }

    function ensureExpandedContent(card) {
      if (card.querySelector('.term-expanded-body')) return;

      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'term-close';
      closeBtn.setAttribute('aria-label', 'Close');
      closeBtn.innerHTML = '&times;';
      closeBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        collapse(card);
      });

      var image = document.createElement('div');
      image.className = 'term-expanded-image';

      var body = document.createElement('div');
      body.className = 'term-expanded-body';
      body.innerHTML = card.dataset.content || '<p>Content goes here.</p>';

      card.appendChild(closeBtn);
      card.appendChild(image);
      card.appendChild(body);
    }

    function expand(card) {
      if (openCard) return;
      clearTimeout(cleanupTimer);

      // ---- Visit tracking (for the sidebar's "Visits" sort) ----
      if (window.TermSidebar) window.TermSidebar.recordVisit(card);

      var cardRect = card.getBoundingClientRect();

      var placeholder = document.createElement('div');
      placeholder.className = 'term-placeholder';
      card.parentNode.insertBefore(placeholder, card);
      card._placeholder = placeholder;

      card.style.top = cardRect.top + 'px';
      card.style.left = cardRect.left + 'px';
      card.style.width = cardRect.width + 'px';
      card.style.height = cardRect.height + 'px';
      document.body.appendChild(card);

      ensureExpandedContent(card);

      card.classList.add('is-expanded');
      backdrop.classList.add('is-open');
      openCard = card;

      requestAnimationFrame(function () {
        var target = finalRect();
        card.style.top = target.top + 'px';
        card.style.left = target.left + 'px';
        card.style.width = target.width + 'px';
        card.style.height = target.height + 'px';
      });
    }

    function collapse(card) {
      if (card !== openCard || !card._placeholder) return;

      var originalRect = card._placeholder.getBoundingClientRect();

      backdrop.classList.remove('is-open');
      card.classList.add('is-closing');

      card.style.top = originalRect.top + 'px';
      card.style.left = originalRect.left + 'px';
      card.style.width = originalRect.width + 'px';
      card.style.height = originalRect.height + 'px';

      clearTimeout(cleanupTimer);
      cleanupTimer = setTimeout(function () {
        card._placeholder.parentNode.insertBefore(card, card._placeholder);
        card._placeholder.remove();
        card._placeholder = null;
        card.classList.remove('is-expanded', 'is-closing');
        card.removeAttribute('style');
        openCard = null;
      }, 1150);
    }

    document.querySelectorAll('.term.box').forEach(function (card) {
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.addEventListener('click', function (e) {
        // A drag that just finished (see the sidebar section below) sets
        // this flag so the click it also generates doesn't pop the card open.
        if (card.dataset.suppressClick === 'true') {
          card.dataset.suppressClick = '';
          return;
        }
        expand(card);
      });
      card.addEventListener('keydown', function (e) {
        if ((e.key === 'Enter' || e.key === ' ') && !card.classList.contains('is-expanded')) {
          e.preventDefault();
          expand(card);
        }
      });
    });

    backdrop.addEventListener('click', function () {
      if (openCard) collapse(openCard);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && openCard) collapse(openCard);
    });

    document.querySelectorAll('.term.page').forEach(function (el) {
      el.setAttribute('role', 'link');
      el.setAttribute('tabindex', '0');

      function go() {
        var href = el.dataset.href;
        if (href) window.location.href = href;
      }

      el.addEventListener('click', go);
      el.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') go();
      });
    });
  })();

  // ---- Sidebar: sort modes, drag reorder, SL/HL/Ex tag toggles ----
  (function () {
    var grid = document.getElementById('term-grid');
    var sidebar = document.querySelector('.sidebar');
    if (!grid || !sidebar) return; // this page has no sidebar

    var STORAGE_ORDER = 'term-custom-order';
    var STORAGE_VISITS = 'term-visits';
    var STORAGE_MODE = 'term-sort-mode';
    var STORAGE_TAGS = 'term-active-tags';

    function readJSON(key, fallback) {
      try {
        var raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) {
        return fallback;
      }
    }
    function writeJSON(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* non-fatal */ }
    }

    var cards = Array.prototype.slice.call(grid.querySelectorAll('.term'));
    var defaultOrder = cards.map(function (c) { return c.dataset.id; });
    var byId = {};
    cards.forEach(function (c) { byId[c.dataset.id] = c; });

    function applyOrder(ids) {
      ids.forEach(function (id) {
        var card = byId[id];
        if (card) grid.appendChild(card);
      });
    }

    // ---- Sort modes ----
    function orderDefault() { return defaultOrder.slice(); }

    function orderByUnit() {
      return defaultOrder.slice().sort(function (a, b) {
        var ua = parseInt(byId[a].dataset.unit, 10) || 0;
        var ub = parseInt(byId[b].dataset.unit, 10) || 0;
        if (ua !== ub) return ua - ub;
        return defaultOrder.indexOf(a) - defaultOrder.indexOf(b); // stable tie-break
      });
    }

    function orderByVisits() {
      var visits = readJSON(STORAGE_VISITS, {});
      return defaultOrder.slice().sort(function (a, b) {
        var va = visits[a] || 0, vb = visits[b] || 0;
        if (va !== vb) return vb - va; // most-visited first
        return defaultOrder.indexOf(a) - defaultOrder.indexOf(b);
      });
    }

    function orderCustom() {
      var saved = readJSON(STORAGE_ORDER, null);
      if (!saved) return orderDefault();
      // Guard against a saved order from a previous, different set of cards.
      var valid = saved.filter(function (id) { return byId[id]; });
      defaultOrder.forEach(function (id) {
        if (valid.indexOf(id) === -1) valid.push(id);
      });
      return valid;
    }

    var currentMode = readJSON(STORAGE_MODE, 'default');

    function applyMode(mode, opts) {
      currentMode = mode;
      writeJSON(STORAGE_MODE, mode);
      if (mode === 'unit') applyOrder(orderByUnit());
      else if (mode === 'visits') applyOrder(orderByVisits());
      else if (mode === 'custom') applyOrder(orderCustom());
      else applyOrder(orderDefault());

      grid.classList.toggle('is-custom-sort', mode === 'custom');
      sortLabel.textContent = modeLabels[mode] || modeLabels.default;
      sortOptions.forEach(function (opt) {
        opt.setAttribute('aria-selected', opt.dataset.mode === mode ? 'true' : 'false');
      });
      if (!(opts && opts.skipClose)) closeSortDropdown();
    }

    // Visits sort re-ranks live as cards are opened, so re-apply it on every
    // visit while it's the active mode.
    window.TermSidebar = {
      recordVisit: function (card) {
        var id = card.dataset.id;
        if (!id) return;
        var visits = readJSON(STORAGE_VISITS, {});
        visits[id] = (visits[id] || 0) + 1;
        writeJSON(STORAGE_VISITS, visits);
        if (currentMode === 'visits') applyOrder(orderByVisits());
      }
    };

    // ---- Sort dropdown ----
    var sortToggle = sidebar.querySelector('.sidebar-sort-toggle');
    var sortLabel = sidebar.querySelector('.sidebar-sort-label');
    var sortPanel = sidebar.querySelector('.sidebar-sort-panel');
    var sortOptions = Array.prototype.slice.call(sidebar.querySelectorAll('.sidebar-sort-option'));
    var modeLabels = { default: 'Default', unit: 'Unit', visits: 'Visits', custom: 'Custom' };

    function openSortDropdown() {
      sortPanel.hidden = false;
      sortToggle.setAttribute('aria-expanded', 'true');
    }
    function closeSortDropdown() {
      sortPanel.hidden = true;
      sortToggle.setAttribute('aria-expanded', 'false');
    }

    if (sortToggle && sortPanel) {
      sortToggle.addEventListener('click', function () {
        if (sortPanel.hidden) openSortDropdown(); else closeSortDropdown();
      });
      document.addEventListener('click', function (e) {
        if (!sidebar.contains(e.target)) closeSortDropdown();
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !sortPanel.hidden) {
          closeSortDropdown();
          sortToggle.focus();
        }
      });
    }

    sortOptions.forEach(function (opt) {
      opt.addEventListener('click', function () { applyMode(opt.dataset.mode); });
    });

    // ---- Drag reorder (Custom mode only) ----
    var DRAG_THRESHOLD = 6;

    cards.forEach(function (card) {
      var startX, startY, dragging = false, pointerId = null;

      card.addEventListener('pointerdown', function (e) {
        if (currentMode !== 'custom' || card.classList.contains('is-expanded')) return;
        startX = e.clientX;
        startY = e.clientY;
        pointerId = e.pointerId;
        dragging = false;

        function onMove(e) {
          if (e.pointerId !== pointerId) return;
          var dx = e.clientX - startX, dy = e.clientY - startY;

          if (!dragging) {
            if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return;
            dragging = true;
            beginDrag(card, e);
          }
          updateDrag(card, e);
        }

        function onUp(e) {
          if (e.pointerId !== pointerId) return;
          document.removeEventListener('pointermove', onMove);
          document.removeEventListener('pointerup', onUp);
          if (dragging) {
            endDrag(card);
            card.dataset.suppressClick = 'true'; // this pointerup also fires a click
          }
        }

        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
      });
    });

    var dragPlaceholder = null;

    function beginDrag(card, e) {
      var rect = card.getBoundingClientRect();
      card._dragOffsetX = e.clientX - rect.left;
      card._dragOffsetY = e.clientY - rect.top;
      card._dragWidth = rect.width;
      card._dragHeight = rect.height;

      dragPlaceholder = document.createElement('div');
      dragPlaceholder.className = 'term-drag-placeholder';
      dragPlaceholder.style.width = rect.width + 'px';
      dragPlaceholder.style.height = rect.height + 'px';
      card.parentNode.insertBefore(dragPlaceholder, card);

      card.classList.add('is-dragging');
      card.style.position = 'fixed';
      card.style.width = rect.width + 'px';
      card.style.height = rect.height + 'px';
      card.style.left = rect.left + 'px';
      card.style.top = rect.top + 'px';
      card.style.zIndex = '300';
      document.body.appendChild(card);
    }

    function updateDrag(card, e) {
      card.style.left = (e.clientX - card._dragOffsetX) + 'px';
      card.style.top = (e.clientY - card._dragOffsetY) + 'px';

      // "Attracted to the nearest card space": find the slot whose card the
      // pointer is currently closest to (by center point), and move the
      // placeholder there. Cards are compared in their CURRENT DOM order,
      // which is what makes the reflow (slot 2 → others shift) fall out
      // naturally — this is just "insert before the nearest one".
      var others = Array.prototype.slice.call(grid.children).filter(function (el) {
        return el !== card && el !== dragPlaceholder;
      });

      var closest = null, closestDist = Infinity;
      others.forEach(function (el) {
        var r = el.getBoundingClientRect();
        var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        var dist = Math.hypot(e.clientX - cx, e.clientY - cy);
        if (dist < closestDist) { closestDist = dist; closest = el; }
      });

      if (closest) {
        var r = closest.getBoundingClientRect();
        var insertAfter = e.clientX > r.left + r.width / 2;
        grid.insertBefore(dragPlaceholder, insertAfter ? closest.nextSibling : closest);
      }
    }

    function endDrag(card) {
      card.classList.remove('is-dragging');
      card.removeAttribute('style');
      grid.insertBefore(card, dragPlaceholder);
      dragPlaceholder.remove();
      dragPlaceholder = null;

      var newOrder = Array.prototype.slice.call(grid.children).map(function (el) { return el.dataset.id; });
      writeJSON(STORAGE_ORDER, newOrder);
    }

    // ---- SL / HL / Ex tag toggles ----
    // Independent toggles — each just adds/removes its own class name on
    // every card. What .sl/.hl/.ex actually look like is yours to define in
    // styles.css; this only manages which cards currently carry the class.
    var activeTags = readJSON(STORAGE_TAGS, []);

    function applyTag(tag, on) {
      cards.forEach(function (card) { card.classList.toggle(tag, on); });
    }
    activeTags.forEach(function (tag) { applyTag(tag, true); });

    sidebar.querySelectorAll('.sidebar-tag-toggle').forEach(function (btn) {
      var tag = btn.dataset.tag;
      btn.setAttribute('aria-pressed', activeTags.indexOf(tag) !== -1 ? 'true' : 'false');

      btn.addEventListener('click', function () {
        var isOn = btn.getAttribute('aria-pressed') === 'true';
        var next = !isOn;
        btn.setAttribute('aria-pressed', next ? 'true' : 'false');
        applyTag(tag, next);

        activeTags = readJSON(STORAGE_TAGS, []);
        if (next && activeTags.indexOf(tag) === -1) activeTags.push(tag);
        if (!next) activeTags = activeTags.filter(function (t) { return t !== tag; });
        writeJSON(STORAGE_TAGS, activeTags);
      });
    });

    // ---- Apply the saved/default sort on load ----
    applyMode(currentMode, { skipClose: true });
  })();

});
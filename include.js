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
      card.addEventListener('click', function () { expand(card); });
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

});

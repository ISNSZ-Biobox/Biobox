// Restore the direction requested by the previous page's navigation before
// the incoming page can paint.
(function initializePageEntryTransition() {
  var direction;
  try {
    direction = window.sessionStorage.getItem('biobox-page-transition');
    window.sessionStorage.removeItem('biobox-page-transition');
  } catch (error) {
    console.error('Could not restore page transition:', error);
    return;
  }

  if ((direction !== 'left' && direction !== 'right')
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  document.documentElement.dataset.pageEnter = direction;
  document.addEventListener('animationend', function clearPageEntry(event) {
    if (event.target.matches('body > main')
        && event.animationName === 'page-enter-from-' + direction) {
      document.documentElement.removeAttribute('data-page-enter');
      document.removeEventListener('animationend', clearPageEntry);
    }
  });
})();

// Wait for the DOM so the page placeholders and controls have been parsed.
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

            if (!document.documentElement.classList.contains('concepts-page')) {
              var menuNav = injectedHeader.querySelector('.main-nav');
              var previousScrollY = window.scrollY;
              var upwardScroll = 0;

              window.addEventListener('scroll', function () {
                var currentScrollY = Math.max(0, window.scrollY);
                var scrollDelta = currentScrollY - previousScrollY;
                previousScrollY = currentScrollY;

                if (currentScrollY <= 8 || (menuNav && menuNav.classList.contains('is-open'))) {
                  injectedHeader.classList.remove('is-hidden');
                  upwardScroll = 0;
                } else if (scrollDelta > 0) {
                  upwardScroll = 0;
                  injectedHeader.classList.add('is-hidden');
                } else if (scrollDelta < 0) {
                  upwardScroll += Math.abs(scrollDelta);
                  if (upwardScroll >= 48) {
                    injectedHeader.classList.remove('is-hidden');
                    upwardScroll = 0;
                  }
                }
              }, { passive: true });

              injectedHeader.addEventListener('focusin', function () {
                injectedHeader.classList.remove('is-hidden');
                upwardScroll = 0;
                previousScrollY = Math.max(0, window.scrollY);
              });
            }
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
          // controls — while a non-HTML extension is served byte-for-byte.
          wireMenu();
        })
        .catch(function (err) {
          console.error('Could not load ' + file + ':', err);
        });
    });
  })();

  // ---- Menu behaviour: collapsed menu, support dropdown, current-page
  //      underline ----
  // This lives here, in a script every page loads directly, rather than in
  // menu.inc. An inline <script> that arrives as part of an injected fragment
  // is dropped outright whenever inline script execution is disabled (a page
  // CSP without 'unsafe-inline', a script-blocking extension, …). The menu
  // still renders in that case, but its controls would be dead: no dropdown,
  // no underline, and no search.
  //
  // Safe to call more than once — each section bails out once it has wired,
  // and the viewport listener is tracked on window so re-wiring (a fragment
  // reload) can never stack duplicate listeners.
  function wireMenu() {

    // ---- Search note cards and concept explanations ----
    document.querySelectorAll('form[role="search"]').forEach(function (searchForm) {
      var searchInput = searchForm.querySelector('input[role="combobox"]');
      var searchOptions = searchInput
        && document.getElementById(searchInput.getAttribute('aria-controls'));
      var searchStatus = searchForm.querySelector('[data-search-status]');

      if (!searchInput || !searchOptions || searchForm.dataset.wired === 'true') return;
      searchForm.dataset.wired = 'true';
      var searchEntries = [];
      var visibleSearchEntries = [];
      var activeSearchOption = -1;
      var thisScript = document.querySelector('script[src$="include.js"]');
      var scriptBase = thisScript
        ? thisScript.src.replace(/include\.js(\?.*)?$/, '')
        : window.location.href;
      var notesPageUrl = new URL('Pages/All.html', scriptBase);
      var conceptsPageUrl = new URL('Pages/Concepts.html', scriptBase);

      function closeSearchOptions() {
        searchOptions.hidden = true;
        searchInput.setAttribute('aria-expanded', 'false');
        searchInput.removeAttribute('aria-activedescendant');
        activeSearchOption = -1;
      }

      function selectSearchEntry(entry) {
        if (!entry) return;
        closeSearchOptions();

        if (entry.kind === 'note') {
          var noteUrl = new URL(notesPageUrl.href);
          noteUrl.searchParams.set('term', entry.id);
          noteUrl.searchParams.set('term-title', entry.title);
          window.location.assign(noteUrl.href);
          return;
        }

        var conceptUrl = new URL(conceptsPageUrl.href);
        conceptUrl.searchParams.set('concept', entry.id);
        window.location.assign(conceptUrl.href);
      }

      function renderSearchOptions(query) {
        var normalizedQuery = query.trim().toLocaleLowerCase();
        visibleSearchEntries = normalizedQuery
          ? searchEntries.filter(function (entry) {
            return entry.title.toLocaleLowerCase().indexOf(normalizedQuery) !== -1;
          })
          : [];
        searchOptions.replaceChildren();
        activeSearchOption = -1;
        searchInput.removeAttribute('aria-activedescendant');

        visibleSearchEntries.forEach(function (entry, index) {
          var option = document.createElement('div');
          option.id = 'term-search-option-' + index;
          option.className = 'term-search-option';
          option.setAttribute('role', 'option');
          option.setAttribute('aria-selected', 'false');
          option.textContent = entry.label + ' - ' + entry.title;
          option.addEventListener('pointerdown', function (e) {
            e.preventDefault();
          });
          option.addEventListener('click', function () {
            selectSearchEntry(entry);
          });
          searchOptions.appendChild(option);
        });

        searchOptions.hidden = visibleSearchEntries.length === 0;
        searchInput.setAttribute('aria-expanded', visibleSearchEntries.length ? 'true' : 'false');
      }

      function setActiveSearchOption(index) {
        var options = searchOptions.querySelectorAll('[role="option"]');
        if (!options.length) return;
        activeSearchOption = (index + options.length) % options.length;
        options.forEach(function (option, optionIndex) {
          var isActive = optionIndex === activeSearchOption;
          option.setAttribute('aria-selected', isActive ? 'true' : 'false');
          if (isActive) {
            searchInput.setAttribute('aria-activedescendant', option.id);
            option.scrollIntoView({ block: 'nearest' });
          }
        });
      }

      Promise.all([notesPageUrl, conceptsPageUrl].map(function (url) {
        return fetch(url.href).then(function (res) {
          if (!res.ok) throw new Error(url.pathname + ' not found (' + res.status + ')');
          return res.text();
        });
      }))
        .then(function (pages) {
          var notePage = new DOMParser().parseFromString(pages[0], 'text/html');
          var conceptsPage = new DOMParser().parseFromString(pages[1], 'text/html');
          var noteEntries = Array.prototype.map.call(notePage.querySelectorAll('.term.box'), function (card) {
            var id = card.getAttribute('data-id');
            var title = (card.getAttribute('data-title') || '').trim();
            if (!title) title = 'Untitled term (' + id + ')';
            return { id: id, title: title, kind: 'note', label: 'Notes' };
          }).filter(function (term) { return term.id; });

          var conceptEntries = Array.prototype.map.call(
            conceptsPage.querySelectorAll('.concept-item'),
            function (item) {
              var header = item.querySelector('.concept-item-header[aria-controls]');
              var id = header && header.getAttribute('aria-controls');
              var titleElement = item.querySelector('.concept-item-title');
              var title = titleElement ? titleElement.textContent.trim() : '';
              if (!id || !title) {
                console.error('Could not index a concept explanation for search.');
                return null;
              }
              return { id: id, title: title, kind: 'concept', label: 'Concept' };
            }
          ).filter(function (entry) { return entry; });

          searchEntries = noteEntries.concat(conceptEntries);
          if (searchStatus) {
            searchStatus.textContent = noteEntries.length + ' note cards and '
              + conceptEntries.length + ' concept explanations available.';
          }
          if (document.activeElement === searchInput) {
            renderSearchOptions(searchInput.value.trim().toLocaleLowerCase());
          }
          searchInput.addEventListener('focus', function () {
            renderSearchOptions(searchInput.value.trim().toLocaleLowerCase());
          });

          searchForm.addEventListener('submit', function (e) {
            e.preventDefault();
            var query = searchInput.value.trim().toLocaleLowerCase();
            var matches = searchEntries.filter(function (item) {
              return item.title.toLocaleLowerCase() === query;
            });

            if (matches.length === 1) {
              selectSearchEntry(matches[0]);
              return;
            }
            if (matches.length > 1) {
              if (searchStatus) searchStatus.textContent = 'Choose a result from the suggestions.';
              return;
            }
            if (!query) {
              if (searchStatus) {
                searchStatus.textContent = 'Enter a term to search.';
              }
              return;
            }
            if (searchStatus) searchStatus.textContent = 'Choose a result from the suggestions.';
          });

          searchInput.addEventListener('input', function () {
            renderSearchOptions(searchInput.value.trim().toLocaleLowerCase());
            if (searchStatus) searchStatus.textContent = '';
          });

          searchInput.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowDown' && !searchOptions.hidden) {
              e.preventDefault();
              setActiveSearchOption(activeSearchOption + 1);
            } else if (e.key === 'ArrowUp' && !searchOptions.hidden) {
              e.preventDefault();
              setActiveSearchOption(activeSearchOption < 0
                ? searchOptions.querySelectorAll('[role="option"]').length - 1
                : activeSearchOption - 1);
            } else if (e.key === 'Escape') {
              closeSearchOptions();
            } else if (e.key === 'Enter' && activeSearchOption >= 0) {
              e.preventDefault();
              selectSearchEntry(visibleSearchEntries[activeSearchOption]);
            }
          });

          searchInput.addEventListener('blur', closeSearchOptions);
        })
        .catch(function (err) {
          console.error('Could not load search entries:', err);
          if (searchStatus) searchStatus.textContent = 'Search is unavailable.';
        });
    });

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
      if (open && activeNavLink) {
        requestAnimationFrame(function () { moveNavIndicator(activeNavLink); });
      }
    }

    // Matches the fold media query in menu.inc. Written as a variable because
    // the resize listener below needs a concrete width; if the CSS breakpoint
    // ever moves, move this with it.
    var narrowQuery = window.matchMedia('(max-width: 1100px)');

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

    var topLevelNavLinks = nav
      ? Array.prototype.slice.call(nav.querySelectorAll(':scope > a[href$=".html"]'))
      : [];
    var activeNavLink = topLevelNavLinks.find(function (link) {
      return link.getAttribute('aria-current') === 'page';
    }) || null;
    var navIndicator = nav && nav.querySelector('.nav-active-indicator');

    function moveNavIndicator(link) {
      if (!nav || !navIndicator || !link) return;
      var isCollapsed = narrowQuery.matches;
      var container = isCollapsed ? nav : nav.parentElement;
      if (!container) return;
      var containerRect = container.getBoundingClientRect();
      var linkRect = link.getBoundingClientRect();
      if (!containerRect.width || !linkRect.width) return;

      var x = linkRect.left - containerRect.left;
      var y = isCollapsed
        ? linkRect.top - containerRect.top
        : linkRect.bottom - containerRect.top - 3;
      navIndicator.style.width = isCollapsed ? '3px' : linkRect.width + 'px';
      navIndicator.style.height = isCollapsed ? linkRect.height + 'px' : '3px';
      navIndicator.style.transform = 'translate3d(' + x + 'px, ' + y + 'px, 0)';
    }

    if (nav && navIndicator && nav.dataset.indicatorWired !== 'true') {
      nav.dataset.indicatorWired = 'true';
      if (activeNavLink) {
        moveNavIndicator(activeNavLink);
        requestAnimationFrame(function () {
          nav.classList.add('has-active-indicator');
        });
      }

      window.addEventListener('resize', function () {
        moveNavIndicator(activeNavLink);
      });
    }

    if (nav && nav.dataset.pageTransitionWired !== 'true') {
      nav.dataset.pageTransitionWired = 'true';
      nav.addEventListener('click', function (event) {
        if (event.defaultPrevented || event.button !== 0
            || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
            || window.matchMedia('(prefers-reduced-motion: reduce)').matches
            || document.documentElement.classList.contains('page-exiting')) return;
        if (!(event.target instanceof Element)) return;

        var link = event.target.closest('a[href$=".html"]');
        if (!link || link.parentElement !== nav || link.hasAttribute('download')
            || (link.target && link.target !== '_self')) return;

        var destination = new URL(link.href, window.location.href);
        if (destination.origin !== window.location.origin
            || (destination.pathname === window.location.pathname
                && destination.search === window.location.search)) return;

        var targetIndex = topLevelNavLinks.indexOf(link);
        var currentIndex = topLevelNavLinks.indexOf(activeNavLink);
        var direction = targetIndex > currentIndex ? 'right' : 'left';
        try {
          window.sessionStorage.setItem('biobox-page-transition', direction);
        } catch (error) {
          console.error('Could not save page transition:', error);
        }

        moveNavIndicator(link);
        document.documentElement.classList.add('page-exiting');
        event.preventDefault();
        window.setTimeout(function () {
          window.location.assign(destination.href);
        }, 260);
      });
    }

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

    function setExpandedRect(card) {
      var target = finalRect();
      card.style.top = target.top + 'px';
      card.style.left = target.left + 'px';
      card.style.width = target.width + 'px';
      card.style.height = target.height + 'px';
    }

    // Cards can show Notes and Case Studies panes, each with its own text and
    // image. A page can opt out of Case Studies for its term grid.
    var PANES = [
      {
        key: 'notes',
        label: 'Notes',
        imageAttr: 'data-image',
        imageContentAttr: 'data-image-content'
      },
      {
        key: 'case',
        label: 'Case Studies',
        imageAttr: 'data-case-image',
        imageContentAttr: 'data-case-image-content'
      }
    ];

    function paneContent(card, pane) {
      var template = card.querySelector('template[data-pane="' + pane.key + '"]');
      if (template) return template.innerHTML;
      if (pane.key === 'notes') return '<p>Content goes here.</p>';
      return '<p>No case study has been added for this term yet.</p>';
    }

    function paneImage(card, pane) {
      return card.getAttribute(pane.imageAttr) || '';
    }

    function paneImageContent(card, pane) {
      return card.getAttribute(pane.imageContentAttr) || '';
    }

    function ensureExpandedContent(card, grid) {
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

      var content = document.createElement('div');
      content.className = 'term-expanded-content';

      var panes = grid && grid.getAttribute('data-case-studies') === 'false'
        ? PANES.filter(function (pane) { return pane.key !== 'case'; })
        : PANES;
      var switchEl = null;
      var options = [];

      if (panes.length > 1) {
        // Keep the pane selector a group of independent pressed-state buttons
        // rather than a tablist, so each remains reachable with Tab.
        switchEl = document.createElement('div');
        switchEl.className = 'term-switch';
        switchEl.setAttribute('role', 'group');
        switchEl.setAttribute('aria-label', 'Notes or Case Studies');

        options = panes.map(function (pane) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'term-switch-option';
          btn.setAttribute('data-pane', pane.key);
          btn.setAttribute('aria-pressed', 'false');
          btn.textContent = pane.label;
          btn.addEventListener('click', function (e) {
            e.stopPropagation();
            selectPane(card, pane.key);
          });
          switchEl.appendChild(btn);
          return btn;
        });
      }

      function selectPane(target, key) {
        if (switchEl) {
          panes.forEach(function (pane, i) {
            var selected = pane.key === key;
            options[i].setAttribute('aria-pressed', selected ? 'true' : 'false');
          });
        }
        var pane = panes.filter(function (p) { return p.key === key; })[0] || panes[0];
        body.innerHTML = paneContent(card, pane);
        var img = paneImage(card, pane);
        var imageContent = paneImageContent(card, pane);
        image.innerHTML = imageContent;
        image.style.backgroundImage = img ? 'url("' + img.replace(/"/g, '\\"') + '")' : '';
        image.classList.toggle('has-image', !!img);
        image.classList.toggle('has-content', !!imageContent);
        // Remember the choice so reopening a card returns to the last side.
        card.setAttribute('data-active-pane', pane.key);
      }

      card._selectPane = selectPane;

      card.appendChild(closeBtn);
      content.appendChild(image);
      if (switchEl) content.appendChild(switchEl);
      content.appendChild(body);
      card.appendChild(content);

      selectPane(card, card.getAttribute('data-active-pane') || 'notes');
    }

    function syncCardTools(card) {
      var sidebar = window.TermSidebar;
      if (sidebar) sidebar.refreshCard(card);
    }

    function removeCardNavigation(card) {
      if (card._navRevealHandler) {
        card.removeEventListener('transitionend', card._navRevealHandler);
        card._navRevealHandler = null;
      }
      if (card._navPrev) card._navPrev.remove();
      if (card._navNext) card._navNext.remove();
      card._navPrev = null;
      card._navNext = null;
    }

    function syncCardNavigation(card) {
      if (!document.body.classList.contains('all-page')) return;
      var reuseNavigation = !!(card._navPrev && card._navNext);
      if (reuseNavigation) {
        positionCardNavigation(card);
        return;
      }
      removeCardNavigation(card);

      if (!reuseNavigation) {
        var prevBtn = document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.className = 'term-gallery-nav term-gallery-nav-prev is-entering';
        prevBtn.disabled = true;
        prevBtn.setAttribute('aria-label', 'Previous term card');
        prevBtn.innerHTML = '&#8593;';

        var nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'term-gallery-nav term-gallery-nav-next is-entering';
        nextBtn.disabled = true;
        nextBtn.setAttribute('aria-label', 'Next term card');
        nextBtn.innerHTML = '&#8595;';

        prevBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          switchCard(openCard, -1);
        });
        nextBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          switchCard(openCard, 1);
        });

        document.body.appendChild(prevBtn);
        document.body.appendChild(nextBtn);
        card._navPrev = prevBtn;
        card._navNext = nextBtn;
      }
      positionCardNavigation(card);

      card._navRevealHandler = function (event) {
        if (event.target !== card || event.propertyName !== 'height') return;
        card.removeEventListener('transitionend', card._navRevealHandler);
        card._navRevealHandler = null;
        [card._navPrev, card._navNext].forEach(function (button) {
          function enableAfterSlide(slideEvent) {
            if (slideEvent.target !== button || slideEvent.propertyName !== 'transform') return;
            button.removeEventListener('transitionend', enableAfterSlide);
            button.disabled = false;
          }
          button.addEventListener('transitionend', enableAfterSlide);
          button.classList.remove('is-entering');
        });
      };
      card.addEventListener('transitionend', card._navRevealHandler);
    }

    function positionCardNavigation(card) {
      if (!card || !card._navPrev || !card._navNext) return;
      var rect = finalRect();
      var gap = 8;
      var buttonsHeight = card._navPrev.offsetHeight + card._navNext.offsetHeight + gap;
      var top = rect.top + (rect.height - buttonsHeight) / 2;
      var right = Math.max(
        8,
        window.innerWidth - rect.left - rect.width - 12 - card._navPrev.offsetWidth
      );
      if (card._navPrev) {
        card._navPrev.style.top = top + 'px';
        card._navPrev.style.right = right + 'px';
        card._navPrev.style.left = 'auto';
      }
      if (card._navNext) {
        card._navNext.style.top = (top + card._navPrev.offsetHeight + gap) + 'px';
        card._navNext.style.right = right + 'px';
        card._navNext.style.left = 'auto';
      }
    }

    function galleryCards() {
      var grid = openCard && openCard._galleryGrid
        ? openCard._galleryGrid
        : document.getElementById('term-grid');
      if (!grid) return [];

      var sequence = [];
      Array.prototype.forEach.call(grid.children, function (child) {
        if (child.classList && child.classList.contains('term-placeholder')) {
          if (openCard) sequence.push(openCard);
        } else if (child.classList && child.classList.contains('term')) {
          sequence.push(child);
        }
      });

      if (openCard && sequence.indexOf(openCard) < 0) sequence.push(openCard);

      return sequence.filter(function (card) {
        var style = window.getComputedStyle(card);
        return style.display !== 'none'
          && !card.classList.contains('is-popped-out')
          && !card.classList.contains('is-unit-hidden');
      });
    }

    function switchCard(card, direction) {
      if (!openCard || openCard !== card || card._switching) return;
      var cards = galleryCards();
      var currentIndex = cards.indexOf(card);
      if (currentIndex < 0 || cards.length < 2) return;

      var nextIndex = (currentIndex + direction + cards.length) % cards.length;
      var nextCard = cards[nextIndex];
      card._switching = true;

      if (card._navPrev) card._navPrev.disabled = true;
      if (card._navNext) card._navNext.disabled = true;

      card.classList.add('is-switching-out');
      card.style.opacity = '0';
      card.style.transform = 'translate3d(0, ' + (direction > 0 ? '115vh' : '-115vh') + ', 0)';

      clearTimeout(cleanupTimer);
      cleanupTimer = setTimeout(function () {
        var navPrev = card._navPrev;
        var navNext = card._navNext;
        var placeholder = card._placeholder;
        if (placeholder && placeholder.parentNode) {
          placeholder.parentNode.insertBefore(card, placeholder);
          placeholder.remove();
        }
        card._placeholder = null;
        card._switching = false;
        card.classList.remove('is-expanded', 'is-closing', 'is-switching-out');
        card.removeAttribute('style');
        card._navPrev = null;
        card._navNext = null;
        openCard = null;
        if (navPrev && navNext) {
          nextCard._navPrev = navPrev;
          nextCard._navNext = navNext;
        }
        expand(nextCard, direction);
      }, 420);
    }

    function expand(card, incomingDirection) {
      if (openCard) return;
      clearTimeout(cleanupTimer);
      var grid = card.closest('.term-grid');

      // ---- Visit tracking (for the sidebar's "Visits" sort) ----
      if (window.TermSidebar) window.TermSidebar.recordVisit(card);

      var cardRect = card.getBoundingClientRect();

      var placeholder = document.createElement('div');
      placeholder.className = 'term-placeholder';
      card.parentNode.insertBefore(placeholder, card);
      card._placeholder = placeholder;
      card._galleryGrid = grid;

      card.style.top = cardRect.top + 'px';
      card.style.left = cardRect.left + 'px';
      card.style.width = cardRect.width + 'px';
      card.style.height = cardRect.height + 'px';
      document.body.appendChild(card);

      ensureExpandedContent(card, grid);
      syncCardTools(card);

      card.classList.add('is-expanded');
      document.documentElement.classList.add('term-open');
      backdrop.classList.add('is-open');
      openCard = card;

      if (incomingDirection) {
        var target = finalRect();
        card.style.top = target.top + 'px';
        card.style.left = target.left + 'px';
        card.style.width = target.width + 'px';
        card.style.height = target.height + 'px';
        var overrun = incomingDirection > 0 ? 18 : -18;
        card.style.setProperty(
          '--term-gallery-enter-offset',
          (incomingDirection > 0 ? -window.innerHeight : window.innerHeight) + 'px'
        );
        card.style.setProperty('--term-gallery-enter-overrun', overrun + 'px');
        card.style.setProperty('--term-gallery-enter-rebound', (overrun > 0 ? -7 : 7) + 'px');
        card._switching = true;
        card.classList.add('is-switching-in');
        card._entryAnimationHandler = function (event) {
          if (event.target !== card || event.animationName !== 'term-gallery-card-enter') return;
          card.removeEventListener('animationend', card._entryAnimationHandler);
          card._entryAnimationHandler = null;
          card.classList.remove('is-switching-in');
          card.style.removeProperty('--term-gallery-enter-offset');
          card.style.removeProperty('--term-gallery-enter-overrun');
          card.style.removeProperty('--term-gallery-enter-rebound');
          card._switching = false;
          if (card._navPrev) card._navPrev.disabled = false;
          if (card._navNext) card._navNext.disabled = false;
        };
        card.addEventListener('animationend', card._entryAnimationHandler);
      }

      requestAnimationFrame(function () {
        setExpandedRect(card);
        syncCardNavigation(card);
      });
    }

    function collapse(card) {
      if (card !== openCard || !card._placeholder) return;

      if (card._entryAnimationHandler) {
        card.removeEventListener('animationend', card._entryAnimationHandler);
        card._entryAnimationHandler = null;
        card.classList.remove('is-switching-in');
        card.style.removeProperty('--term-gallery-enter-offset');
        card.style.removeProperty('--term-gallery-enter-overrun');
        card.style.removeProperty('--term-gallery-enter-rebound');
        card._switching = false;
      }

      var originalRect = card._placeholder.getBoundingClientRect();

      backdrop.classList.remove('is-open');
      removeCardNavigation(card);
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
        document.documentElement.classList.remove('term-open');
        openCard = null;
      }, 1150);
    }

    window.addEventListener('resize', function () {
      if (openCard && !openCard.classList.contains('is-closing')) {
        setExpandedRect(openCard);
        positionCardNavigation(openCard);
      }
    });

    document.querySelectorAll('.term.box').forEach(function (card) {
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      var bookmarkButton = document.createElement('button');
      bookmarkButton.type = 'button';
      bookmarkButton.className = 'term-bookmark-toggle';
      bookmarkButton.setAttribute('aria-pressed', 'false');
      bookmarkButton.setAttribute('aria-label', 'Bookmark ' + (card.dataset.title || 'term'));
      bookmarkButton.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3.5h8a1 1 0 0 1 1 1V18l-5-3-5 3V4.5a1 1 0 0 1 1-1z"/></svg>';
      bookmarkButton.addEventListener('click', function (e) {
        e.stopPropagation();
        if (window.TermSidebar) window.TermSidebar.toggleBookmark(card);
      });
      card.appendChild(bookmarkButton);

      var rankBadge = document.createElement('span');
      rankBadge.className = 'term-rank-badge';
      rankBadge.hidden = true;
      card._rankBadge = rankBadge;
      card._bookmarkButton = bookmarkButton;
      card.appendChild(rankBadge);

      card.addEventListener('click', function (e) {
        // A drag that just finished (see the sidebar section below) sets
        // this flag so the click it also generates doesn't pop the card open.
        if (card.dataset.suppressClick === 'true') {
          card.dataset.suppressClick = '';
          return;
        }
        if (window.TermSidebar && window.TermSidebar.handleCardClick(card)) return;
        expand(card);
      });
      card.addEventListener('keydown', function (e) {
        if (e.target.closest('.term-bookmark-toggle')) return;
        if ((e.key === 'Enter' || e.key === ' ') && !card.classList.contains('is-expanded')) {
          e.preventDefault();
          if (window.TermSidebar && window.TermSidebar.handleCardClick(card)) return;
          expand(card);
        }
      });
    });

    var requestedTermParams = new URLSearchParams(window.location.search);
    var requestedTermId = requestedTermParams.get('term');
    var requestedTermTitle = requestedTermParams.get('term-title');
    if (requestedTermId) {
      var requestedCard = Array.prototype.filter.call(
        document.querySelectorAll('.term.box'),
        function (card) {
          return card.getAttribute('data-id') === requestedTermId
            && (!requestedTermTitle || card.getAttribute('data-title') === requestedTermTitle);
        }
      )[0];
      if (requestedCard) expand(requestedCard);
    }

    backdrop.addEventListener('click', function () {
      if (openCard) collapse(openCard);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && openCard) collapse(openCard);
      if (openCard && (!(e.target instanceof Element) || !e.target.closest('input, textarea, select'))
          && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        switchCard(openCard, e.key === 'ArrowDown' ? 1 : -1);
      }
    });
  })();

  // ---- Sidebar: sort modes, order direction, drag reorder, unit
  //      visibility + drag, SL/HL/Ex switches, slide/pop animation ----
  (function () {
    var grid = document.getElementById('term-grid');
    var sidebar = document.querySelector('.sidebar');
    if (!grid) return;
    if (!sidebar) {
      var bookmarksOnlySwitch = document.querySelector('[data-bookmarked-only]');
      if (!bookmarksOnlySwitch) return;

      var bookmarkStorageKey = 'term-bookmarks';
      var bookmarksOnlyStorageKey = 'term-bookmarks-only';
      var cardsWithoutSidebar = Array.prototype.slice.call(grid.querySelectorAll('.term'));
      function readMoleculeStorage(key, fallback) {
        try {
          var value = localStorage.getItem(key);
          return value ? JSON.parse(value) : fallback;
        } catch (e) {
          return fallback;
        }
      }
      var savedBookmarks = readMoleculeStorage(bookmarkStorageKey, []);
      var moleculeBookmarks = Array.isArray(savedBookmarks) ? savedBookmarks : [];
      var moleculeBookmarksOnly = readMoleculeStorage(bookmarksOnlyStorageKey, false) === true;

      function refreshMoleculeCard(card) {
        var bookmarked = moleculeBookmarks.indexOf(card.dataset.id) !== -1;
        card.classList.toggle('is-bookmarked', bookmarked);
        card.classList.toggle('is-bookmark-hidden', moleculeBookmarksOnly && !bookmarked);
        card._bookmarkButton.setAttribute('aria-pressed', bookmarked ? 'true' : 'false');
        card._bookmarkButton.setAttribute('aria-label', (bookmarked ? 'Remove bookmark from ' : 'Bookmark ') + (card.dataset.title || 'term'));
        card._bookmarkButton.title = bookmarked ? 'Remove bookmark' : 'Add bookmark';
      }

      function applyMoleculeBookmarkFilter() {
        cardsWithoutSidebar.forEach(refreshMoleculeCard);
      }

      window.TermSidebar = {
        toggleBookmark: function (card) {
          var id = card.dataset.id;
          if (moleculeBookmarks.indexOf(id) === -1) moleculeBookmarks.push(id);
          else moleculeBookmarks = moleculeBookmarks.filter(function (savedId) { return savedId !== id; });
          try { localStorage.setItem(bookmarkStorageKey, JSON.stringify(moleculeBookmarks)); } catch (e) { /* non-fatal */ }
          applyMoleculeBookmarkFilter();
        },
        refreshCard: refreshMoleculeCard,
        recordVisit: function () {},
        handleCardClick: function () { return false; }
      };

      bookmarksOnlySwitch.setAttribute('aria-checked', moleculeBookmarksOnly ? 'true' : 'false');
      bookmarksOnlySwitch.setAttribute('aria-label', moleculeBookmarksOnly ? 'Show all cards' : 'Show bookmarked cards only');
      bookmarksOnlySwitch.title = moleculeBookmarksOnly ? 'Show all cards' : 'Show bookmarked cards only';
      bookmarksOnlySwitch.addEventListener('click', function () {
        moleculeBookmarksOnly = bookmarksOnlySwitch.getAttribute('aria-checked') !== 'true';
        bookmarksOnlySwitch.setAttribute('aria-checked', moleculeBookmarksOnly ? 'true' : 'false');
        bookmarksOnlySwitch.setAttribute('aria-label', moleculeBookmarksOnly ? 'Show all cards' : 'Show bookmarked cards only');
        bookmarksOnlySwitch.title = moleculeBookmarksOnly ? 'Show all cards' : 'Show bookmarked cards only';
        try { localStorage.setItem(bookmarksOnlyStorageKey, JSON.stringify(moleculeBookmarksOnly)); } catch (e) { /* non-fatal */ }
        applyMoleculeBookmarkFilter();
      });
      applyMoleculeBookmarkFilter();
      return;
    }

    var filtersToggle = document.querySelector('.filters-toggle');
    var filtersBackdrop = document.querySelector('.filters-backdrop');
    var filtersQuery = window.matchMedia('(max-width: 1400px)');

    function closeFilters(restoreFocus) {
      if (!sidebar.classList.contains('is-open')) return;
      sidebar.classList.remove('is-open');
      document.documentElement.classList.remove('filters-open');
      document.body.classList.remove('filters-open');
      if (filtersBackdrop) filtersBackdrop.hidden = true;
      if (filtersToggle) {
        filtersToggle.setAttribute('aria-expanded', 'false');
        filtersToggle.setAttribute('aria-label', 'Open filters');
      }
      sidebar.removeAttribute('role');
      sidebar.removeAttribute('aria-modal');
      if (restoreFocus && filtersToggle) filtersToggle.focus();
    }

    function openFilters() {
      if (!filtersQuery.matches) return;
      sidebar.classList.add('is-open');
      document.documentElement.classList.add('filters-open');
      document.body.classList.add('filters-open');
      if (filtersBackdrop) filtersBackdrop.hidden = false;
      if (filtersToggle) {
        filtersToggle.setAttribute('aria-expanded', 'true');
        filtersToggle.setAttribute('aria-label', 'Close filters');
      }
      sidebar.setAttribute('role', 'dialog');
      sidebar.setAttribute('aria-modal', 'true');
      var firstControl = sidebar.querySelector('button:not([hidden])');
      if (firstControl) firstControl.focus();
    }

    if (filtersToggle) {
      filtersToggle.addEventListener('click', function () {
        if (sidebar.classList.contains('is-open')) closeFilters(true);
        else openFilters();
      });
    }
    if (filtersBackdrop) {
      filtersBackdrop.addEventListener('click', function () {
        closeFilters(true);
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && sidebar.classList.contains('is-open')) {
        closeFilters(true);
      }
    });
    filtersQuery.addEventListener('change', function (e) {
      if (!e.matches) closeFilters(false);
    });

    var STORAGE_ORDER = 'term-custom-order';
    var STORAGE_VISITS = 'term-visits';
    var STORAGE_VISIT_HISTORY = 'term-visit-history';
    var STORAGE_MODE = 'term-sort-mode';
    var STORAGE_DESCENDING = 'term-sort-descending';
    var STORAGE_TAGS = 'term-active-tags-v2';
    var STORAGE_UNIT_ORDER = 'term-unit-order';
    var STORAGE_UNIT_HIDDEN = 'term-unit-hidden';
    var STORAGE_VISIT_PERIOD = 'term-visit-period';
    var STORAGE_BOOKMARKS = 'term-bookmarks';
    var STORAGE_BOOKMARKS_ONLY = 'term-bookmarks-only';
    var STORAGE_CARD_LABELS = 'term-card-labels';
    var STORAGE_LABEL_ORDER = 'term-label-order';
    var STORAGE_LABEL_HIDDEN = 'term-label-hidden';
    var STORAGE_LABELS_VISIBLE = 'term-labels-visible';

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
    var cardLabels = readJSON(STORAGE_CARD_LABELS, {});
    if (!cardLabels || typeof cardLabels !== 'object' || Array.isArray(cardLabels)) cardLabels = {};
    cards.forEach(function (card) {
      var rank = Number(cardLabels[card.dataset.id]);
      if (!isFinite(rank) || Math.floor(rank) !== rank || rank < 1 || rank > 5) delete cardLabels[card.dataset.id];
      else cardLabels[card.dataset.id] = rank;
    });

    // ====================================================================
    // Animation helpers: FLIP-based slide for reordering, pop for unit
    // show/hide. Both replace what used to be an instant, flashing jump.
    // ====================================================================

    function visibleCards() {
      return Array.prototype.slice.call(grid.children).filter(function (el) {
        return !el.classList.contains('is-unit-hidden');
      });
    }

    // Wrap any DOM mutation that changes layout (reordering, un-hiding) in
    // this, and every card that was already visible before AND after will
    // slide smoothly from its old position to its new one. Cards that are
    // newly shown have no "before" position to slide from, so they're left
    // to the caller's own pop-in animation instead.
    function flipMutate(mutateFn) {
      var before = {};
      visibleCards().forEach(function (el) {
        before[el.dataset.id] = el.getBoundingClientRect();
      });

      mutateFn();

      visibleCards().forEach(function (el) {
        var old = before[el.dataset.id];
        if (!old) return; // newly shown this round — no slide, just its own pop-in
        var neu = el.getBoundingClientRect();
        var dx = old.left - neu.left;
        var dy = old.top - neu.top;
        if (dx === 0 && dy === 0) return;

        el.style.transition = 'none';
        el.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
        el.getBoundingClientRect(); // force that starting position to paint
        requestAnimationFrame(function () {
          el.style.transition = '';
          el.style.transform = '';
        });
      });
    }

    function applyOrder(ids) {
      var expandedCard = cards.filter(function (card) {
        return card.classList.contains('is-expanded');
      })[0];
      var expandedPlaceholder = expandedCard && expandedCard._placeholder;

      flipMutate(function () {
        ids.forEach(function (id) {
          var card = byId[id];
          if (!card) return;
          if (card === expandedCard && expandedPlaceholder && expandedPlaceholder.parentNode === grid) {
            grid.appendChild(expandedPlaceholder);
          } else {
            grid.appendChild(card);
          }
        });
      });
    }

    var POP_MS = 250; // matches .term.is-popped-out's opacity/transform transition

    function setUnitVisible(unit, visible) {
      var affected = cards.filter(function (c) { return c.dataset.unit === String(unit); });

      if (visible) {
        flipMutate(function () {
          affected.forEach(function (c) {
            c.classList.add('is-popped-out'); // starting point for its own pop-in, set before re-entering flow
            c.classList.remove('is-unit-hidden');
          });
        });
        // Let the "is-popped-out" starting state actually paint (it has to
        // be back in flow for flipMutate's rects above to be meaningful)
        // before animating it away.
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            affected.forEach(function (c) { c.classList.remove('is-popped-out'); });
          });
        });
      } else {
        affected.forEach(function (c) { c.classList.add('is-popped-out'); });
        setTimeout(function () {
          flipMutate(function () {
            affected.forEach(function (c) {
              c.classList.add('is-unit-hidden');
              c.classList.remove('is-popped-out');
            });
          });
        }, POP_MS);
      }
    }

    // ====================================================================
    // Reusable switch control (unit visibility + the SL/HL/Ex row)
    // ====================================================================
    function wireSwitch(btn, onChange) {
      btn.addEventListener('click', function () {
        var next = btn.getAttribute('aria-checked') !== 'true';
        btn.setAttribute('aria-checked', next ? 'true' : 'false');
        onChange(next);
      });
    }

    // ====================================================================
    // Sort modes
    // ====================================================================
    function orderDefault() { return defaultOrder.slice(); }

    function readUnitOrder() {
      var saved = readJSON(STORAGE_UNIT_ORDER, null);
      return (saved && saved.length === 6) ? saved : [1, 2, 3, 4, 5, 6];
    }

    function orderByUnit() {
      var unitOrder = readUnitOrder();
      return defaultOrder.slice().sort(function (a, b) {
        var ua = unitOrder.indexOf(parseInt(byId[a].dataset.unit, 10));
        var ub = unitOrder.indexOf(parseInt(byId[b].dataset.unit, 10));
        if (ua !== ub) return ua - ub;
        return defaultOrder.indexOf(a) - defaultOrder.indexOf(b); // stable tie-break
      });
    }

    var visitPeriod = readJSON(STORAGE_VISIT_PERIOD, 'total');
    if (['week', 'month', 'total'].indexOf(visitPeriod) === -1) visitPeriod = 'total';

    function visitCounts() {
      var totals = readJSON(STORAGE_VISITS, {});
      var history = readJSON(STORAGE_VISIT_HISTORY, {});
      if (!totals || typeof totals !== 'object' || Array.isArray(totals)) totals = {};
      if (!history || typeof history !== 'object' || Array.isArray(history)) history = {};
      var now = new Date();
      var periodStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

      if (visitPeriod === 'week') {
        periodStart.setDate(periodStart.getDate() - ((periodStart.getDay() + 6) % 7));
      } else if (visitPeriod === 'month') {
        periodStart.setDate(1);
      }

      var counts = {};
      defaultOrder.forEach(function (id) {
        if (visitPeriod === 'total') {
          counts[id] = Number(totals[id]) || 0;
          return;
        }
        var timestamps = Array.isArray(history[id]) ? history[id] : [];
        counts[id] = timestamps.filter(function (timestamp) {
          return Number(timestamp) >= periodStart.getTime() && Number(timestamp) <= now.getTime();
        }).length;
      });
      return counts;
    }

    function orderByVisits() {
      var visits = visitCounts();
      return defaultOrder.slice().sort(function (a, b) {
        var va = visits[a] || 0, vb = visits[b] || 0;
        if (va !== vb) return vb - va; // most-visited first
        return defaultOrder.indexOf(a) - defaultOrder.indexOf(b);
      });
    }

    function orderCustom() {
      var saved = readJSON(STORAGE_ORDER, null);
      if (!Array.isArray(saved)) return orderDefault();
      var valid = saved.filter(function (id) { return byId[id]; });
      defaultOrder.forEach(function (id) {
        if (valid.indexOf(id) === -1) valid.push(id);
      });
      return valid;
    }

    function readLabelOrder() {
      var saved = readJSON(STORAGE_LABEL_ORDER, null);
      var order = [];
      if (Array.isArray(saved)) {
        saved.forEach(function (label) {
          label = Number(label);
          if ([1, 2, 3, 4, 5].indexOf(label) !== -1 && order.indexOf(label) === -1) order.push(label);
        });
      }
      [1, 2, 3, 4, 5].forEach(function (label) {
        if (order.indexOf(label) === -1) order.push(label);
      });
      return order;
    }

    function orderByLabel() {
      var labelOrder = readLabelOrder();
      var customOrder = orderCustom();
      return customOrder.sort(function (a, b) {
        var rankA = cardLabels[a] ? labelOrder.indexOf(cardLabels[a]) : 5;
        var rankB = cardLabels[b] ? labelOrder.indexOf(cardLabels[b]) : 5;
        return rankA - rankB || customOrder.indexOf(a) - customOrder.indexOf(b);
      });
    }

    var currentMode = readJSON(STORAGE_MODE, 'unit');
    if (['unit', 'visits', 'custom'].indexOf(currentMode) === -1) currentMode = 'unit';
    var descending = readJSON(STORAGE_DESCENDING, false);
    var bookmarks = readJSON(STORAGE_BOOKMARKS, []);
    if (!Array.isArray(bookmarks)) bookmarks = [];
    bookmarks = bookmarks.filter(function (id, index) {
      return !!byId[id] && bookmarks.indexOf(id) === index;
    });
    var bookmarksOnly = readJSON(STORAGE_BOOKMARKS_ONLY, false) === true;
    var labelsVisible = readJSON(STORAGE_LABELS_VISIBLE, false) === true;
    var orderUndoStack = [];
    var orderRedoStack = [];
    var clearedLabelsSnapshot = null;
    var hiddenLabels = readJSON(STORAGE_LABEL_HIDDEN, []);
    if (!Array.isArray(hiddenLabels)) hiddenLabels = [];
    hiddenLabels = hiddenLabels.map(Number).filter(function (label, index, list) {
      return [1, 2, 3, 4, 5].indexOf(label) !== -1 && list.indexOf(label) === index;
    });

    function computeOrder(mode) {
      var ids;
      if (mode === 'unit') ids = orderByUnit();
      else if (mode === 'visits') ids = orderByVisits();
      else if (mode === 'custom') ids = labelsVisible ? orderByLabel() : orderCustom();
      else ids = orderDefault();
      if (descending) ids = ids.slice().reverse();
      return ids;
    }

    var restoreOrderButton = sidebar.querySelector('[data-restore-order]');
    var undoOrderButton = sidebar.querySelector('[data-undo-order]');
    var redoOrderButton = sidebar.querySelector('[data-redo-order]');

    function syncOrderHistoryButtons() {
      undoOrderButton.disabled = orderUndoStack.length === 0;
      redoOrderButton.disabled = orderRedoStack.length === 0;
    }

    function saveCustomOrder(order) {
      var previous = orderCustom();
      if (previous.join('|') === order.join('|')) return;
      orderUndoStack.push(previous);
      if (orderUndoStack.length > 50) orderUndoStack.shift();
      orderRedoStack = [];
      writeJSON(STORAGE_ORDER, order);
      syncOrderHistoryButtons();
      if (currentMode === 'custom') applyOrder(computeOrder('custom'));
    }

    var modeLabels = { unit: 'Unit', visits: 'Visits', custom: 'Custom' };

    function applyBookmarkFilter() {
      cards.forEach(function (card) {
        var bookmarked = bookmarks.indexOf(card.dataset.id) !== -1;
        card.classList.toggle('is-bookmarked', bookmarked);
        var hidden = bookmarksOnly && !bookmarked;
        card.classList.toggle('is-bookmark-hidden', hidden);
        refreshCard(card);
      });
    }

    function applyLabelVisibility() {
      cards.forEach(function (card) {
        var rank = cardLabels[card.dataset.id];
        var hidden = currentMode === 'custom' && rank && hiddenLabels.indexOf(Number(rank)) !== -1;
        card.classList.toggle('is-custom-label-hidden', !!hidden);
        var visible = currentMode === 'custom' && labelsVisible && !!rank;
        card.classList.toggle('is-label-visible', visible);
        card._rankBadge.textContent = rank ? String(rank) : '';
        card._rankBadge.hidden = !visible;
      });
    }

    function refreshCard(card) {
      var bookmarked = bookmarks.indexOf(card.dataset.id) !== -1;
      var title = card.dataset.title || 'term';
      card.classList.toggle('is-bookmarked', bookmarked);
      card._bookmarkButton.setAttribute('aria-pressed', bookmarked ? 'true' : 'false');
      card._bookmarkButton.setAttribute('aria-label', (bookmarked ? 'Remove bookmark from ' : 'Bookmark ') + title);
      card._bookmarkButton.title = bookmarked ? 'Remove bookmark' : 'Add bookmark';

      var rank = cardLabels[card.dataset.id];
      var visible = currentMode === 'custom' && labelsVisible && !!rank;
      card.classList.toggle('is-label-visible', visible);
      card._rankBadge.textContent = rank ? String(rank) : '';
      card._rankBadge.hidden = !visible;
    }

    function applyMode(mode, opts) {
      currentMode = mode;
      writeJSON(STORAGE_MODE, mode);
      if (mode !== 'custom' && selectionMode) setSelectionMode(null);
      applyOrder(computeOrder(mode));

      grid.classList.toggle('is-custom-sort', mode === 'custom');
      sortLabel.textContent = modeLabels[mode] || modeLabels.unit;
      sortOptions.forEach(function (opt) {
        opt.setAttribute('aria-selected', opt.dataset.mode === mode ? 'true' : 'false');
      });
      unitPanel.hidden = mode !== 'unit';
      visitsPanel.hidden = mode !== 'visits';
      labelPanel.hidden = mode !== 'custom';
      showLabelsSwitch.setAttribute('aria-checked', labelsVisible ? 'true' : 'false');
      syncClearLabelsButton();
      applyBookmarkFilter();
      applyLabelVisibility();
      syncPeriodButtons();
      if (!(opts && opts.skipClose)) closeSortDropdown();
    }

    syncOrderHistoryButtons();
    restoreOrderButton.addEventListener('click', function () {
      saveCustomOrder(orderDefault());
    });
    undoOrderButton.addEventListener('click', function () {
      if (!orderUndoStack.length) return;
      orderRedoStack.push(orderCustom());
      writeJSON(STORAGE_ORDER, orderUndoStack.pop());
      syncOrderHistoryButtons();
      if (currentMode === 'custom') applyOrder(computeOrder('custom'));
    });
    redoOrderButton.addEventListener('click', function () {
      if (!orderRedoStack.length) return;
      orderUndoStack.push(orderCustom());
      writeJSON(STORAGE_ORDER, orderRedoStack.pop());
      syncOrderHistoryButtons();
      if (currentMode === 'custom') applyOrder(computeOrder('custom'));
    });

    function syncPeriodButtons() {
      periodOptions.forEach(function (button) {
        button.setAttribute('aria-pressed', button.dataset.period === visitPeriod ? 'true' : 'false');
      });
    }

    // Visits sort re-ranks live as cards are opened, so re-apply it on every
    // visit while it's the active mode.
    window.TermSidebar = {
      toggleBookmark: function (card) {
        var id = card.dataset.id;
        if (bookmarks.indexOf(id) === -1) bookmarks.push(id);
        else bookmarks = bookmarks.filter(function (savedId) { return savedId !== id; });
        writeJSON(STORAGE_BOOKMARKS, bookmarks);
        applyBookmarkFilter();
      },
      refreshCard: refreshCard,
      handleCardClick: function (card) {
        if (!selectionMode) return false;
        var index = selectedCards.indexOf(card);
        if (index === -1) selectedCards.push(card);
        else selectedCards.splice(index, 1);
        updateSelectionUI();
        return true;
      },
      setCardLabels: function (selected, rank) {
        clearedLabelsSnapshot = null;
        selected.forEach(function (card) {
          if (rank === null) delete cardLabels[card.dataset.id];
          else cardLabels[card.dataset.id] = rank;
        });
        syncClearLabelsButton();
        writeJSON(STORAGE_CARD_LABELS, cardLabels);
        applyLabelVisibility();
        if (currentMode === 'custom' && labelsVisible) applyOrder(computeOrder('custom'));
      },
      recordVisit: function (card) {
        var id = card.dataset.id;
        if (!id) return;
        var visits = readJSON(STORAGE_VISITS, {});
        if (!visits || typeof visits !== 'object' || Array.isArray(visits)) visits = {};
        visits[id] = (Number(visits[id]) || 0) + 1;
        writeJSON(STORAGE_VISITS, visits);

        var history = readJSON(STORAGE_VISIT_HISTORY, {});
        if (!history || typeof history !== 'object' || Array.isArray(history)) history = {};
        var cutoff = Date.now() - 40 * 24 * 60 * 60 * 1000;
        history[id] = (Array.isArray(history[id]) ? history[id] : [])
          .filter(function (timestamp) { return Number(timestamp) >= cutoff; });
        history[id].push(Date.now());
        writeJSON(STORAGE_VISIT_HISTORY, history);
        if (currentMode === 'visits') applyOrder(computeOrder('visits'));
      }
    };

    // ---- Sort dropdown ----
    var sortToggle = sidebar.querySelector('.sidebar-sort-toggle');
    var sortLabel = sidebar.querySelector('.sidebar-sort-label');
    var sortPanel = sidebar.querySelector('.sidebar-sort-panel');
    var sortOptions = Array.prototype.slice.call(sidebar.querySelectorAll('.sidebar-sort-option'));
    var unitPanel = document.getElementById('unit-panel');
    var visitsPanel = document.getElementById('visits-panel');
    var periodOptions = Array.prototype.slice.call(sidebar.querySelectorAll('.sidebar-period-option'));
    var labelPanel = document.getElementById('label-panel');
    var showLabelsSwitch = sidebar.querySelector('[data-show-labels]');
    var labelControls = sidebar.querySelector('[data-label-controls]');
    var addLabelsButton = sidebar.querySelector('[data-add-labels]');
    var removeLabelsButton = sidebar.querySelector('[data-remove-labels]');
    var labelOptions = sidebar.querySelector('[data-label-options]');
    var labelSelectionHelp = sidebar.querySelector('[data-label-selection-help]');
    var removeLabelsHelp = sidebar.querySelector('[data-remove-labels-help]');
    var bulkMoveHelp = sidebar.querySelector('[data-bulk-move-help]');
    var clearLabelsButton = sidebar.querySelector('[data-clear-labels]');
    var bulkMoveToggle = sidebar.querySelector('[data-bulk-move]');
    var labelPriority = sidebar.querySelector('[data-label-priority]');
    var orderToggle = sidebar.querySelector('.sidebar-order-toggle');
    var selectionMode = null;
    var selectedCards = [];

    function updateSelectionUI() {
      cards.forEach(function (card) {
        card.classList.toggle('is-bulk-selected', selectedCards.indexOf(card) !== -1);
      });
      labelOptions.querySelectorAll('[data-label-value]').forEach(function (button) {
        button.disabled = selectedCards.length === 0;
      });
    }

    function clearCardSelection() {
      selectedCards = [];
      updateSelectionUI();
    }

    function setSelectionMode(mode) {
      selectionMode = mode;
      labelOptions.hidden = mode !== 'labels';
      addLabelsButton.setAttribute('aria-pressed', mode === 'labels' ? 'true' : 'false');
      removeLabelsButton.setAttribute('aria-pressed', mode === 'remove-labels' ? 'true' : 'false');
      labelSelectionHelp.hidden = mode !== 'labels';
      removeLabelsHelp.hidden = mode !== 'remove-labels';
      bulkMoveHelp.hidden = mode !== 'bulk';
      bulkMoveToggle.setAttribute('aria-pressed', mode === 'bulk' ? 'true' : 'false');
      clearCardSelection();
    }

    function syncClearLabelsButton() {
      var undoing = clearedLabelsSnapshot !== null;
      clearLabelsButton.setAttribute('aria-pressed', undoing ? 'true' : 'false');
      clearLabelsButton.setAttribute('aria-label', undoing ? 'Undo clearing labels' : 'Clear all labels');
      clearLabelsButton.title = undoing ? 'Undo clearing labels' : 'Clear all labels';
      clearLabelsButton.querySelector('span').textContent = undoing ? 'Undo Clear' : 'Clear';
      clearLabelsButton.querySelector('svg').innerHTML = undoing
        ? '<path d="M6 4 2.5 7.5 6 11M3 7.5h6a4 4 0 0 1 4 4"/>'
        : '<path d="M3 4h10M6 4V2.5h4V4m2 0-.6 9H4.6L4 4m2.5 2.5v4m3-4v4"/>';
      clearLabelsButton.disabled = !undoing && Object.keys(cardLabels).length === 0;
    }

    periodOptions.forEach(function (button) {
      button.addEventListener('click', function () {
        visitPeriod = button.dataset.period;
        writeJSON(STORAGE_VISIT_PERIOD, visitPeriod);
        syncPeriodButtons();
        if (currentMode === 'visits') applyOrder(computeOrder('visits'));
      });
    });

    var bookmarksOnlySwitch = sidebar.querySelector('[data-bookmarked-only]');
    if (bookmarksOnlySwitch) {
      bookmarksOnlySwitch.setAttribute('aria-checked', bookmarksOnly ? 'true' : 'false');
      bookmarksOnlySwitch.setAttribute('aria-label', bookmarksOnly ? 'Show all cards' : 'Show bookmarked cards only');
      bookmarksOnlySwitch.title = bookmarksOnly ? 'Show all cards' : 'Show bookmarked cards only';
      bookmarksOnlySwitch.addEventListener('click', function () {
        bookmarksOnly = !bookmarksOnly;
        writeJSON(STORAGE_BOOKMARKS_ONLY, bookmarksOnly);
        applyBookmarkFilter();
        bookmarksOnlySwitch.setAttribute('aria-checked', bookmarksOnly ? 'true' : 'false');
        bookmarksOnlySwitch.setAttribute('aria-label', bookmarksOnly ? 'Show all cards' : 'Show bookmarked cards only');
        bookmarksOnlySwitch.title = bookmarksOnly ? 'Show all cards' : 'Show bookmarked cards only';
      });
    }

    addLabelsButton.addEventListener('click', function () {
      setSelectionMode(selectionMode === 'labels' ? null : 'labels');
    });
    labelOptions.querySelectorAll('[data-label-value]').forEach(function (button) {
      button.addEventListener('click', function () {
        if (!selectedCards.length) return;
        window.TermSidebar.setCardLabels(selectedCards.slice(), Number(button.dataset.labelValue));
        clearCardSelection();
      });
    });
    removeLabelsButton.addEventListener('click', function () {
      if (selectionMode === 'remove-labels' && selectedCards.length) {
        window.TermSidebar.setCardLabels(selectedCards.slice(), null);
        setSelectionMode(null);
        return;
      }
      setSelectionMode(selectionMode === 'remove-labels' ? null : 'remove-labels');
    });
    clearLabelsButton.addEventListener('click', function () {
      if (clearedLabelsSnapshot !== null) {
        cardLabels = clearedLabelsSnapshot;
        clearedLabelsSnapshot = null;
        writeJSON(STORAGE_CARD_LABELS, cardLabels);
        applyLabelVisibility();
        if (currentMode === 'custom' && labelsVisible) applyOrder(computeOrder('custom'));
      } else {
        clearedLabelsSnapshot = Object.assign({}, cardLabels);
        cardLabels = {};
        writeJSON(STORAGE_CARD_LABELS, cardLabels);
        applyLabelVisibility();
        setSelectionMode(null);
        if (currentMode === 'custom' && labelsVisible) applyOrder(computeOrder('custom'));
      }
      syncClearLabelsButton();
    });
    bulkMoveToggle.addEventListener('click', function () {
      if (labelsVisible) return;
      setSelectionMode(selectionMode === 'bulk' ? null : 'bulk');
    });

    showLabelsSwitch.setAttribute('aria-checked', labelsVisible ? 'true' : 'false');
    labelControls.hidden = !labelsVisible;
    labelPriority.hidden = !labelsVisible;
    bulkMoveToggle.hidden = labelsVisible;
    wireSwitch(showLabelsSwitch, function (visible) {
      labelsVisible = visible;
      writeJSON(STORAGE_LABELS_VISIBLE, labelsVisible);
      labelControls.hidden = !visible;
      labelPriority.hidden = !visible;
      bulkMoveToggle.hidden = visible;
      if (selectionMode) setSelectionMode(null);
      applyLabelVisibility();
      if (currentMode === 'custom') applyOrder(computeOrder('custom'));
    });

    function openSortDropdown() {
      sortPanel.hidden = false;
      sortToggle.setAttribute('aria-expanded', 'true');
      positionSortDropdown();
    }
    function closeSortDropdown() {
      sortPanel.hidden = true;
      sortToggle.setAttribute('aria-expanded', 'false');
    }
    function positionSortDropdown() {
      var rect = sortToggle.getBoundingClientRect();
      sortPanel.style.left = rect.left + 'px';
      sortPanel.style.top = (rect.bottom + 6) + 'px';
      sortPanel.style.width = rect.width + 'px';
    }

    if (sortToggle && sortPanel) {
      document.body.appendChild(sortPanel);
      sortToggle.addEventListener('click', function () {
        if (sortPanel.hidden) openSortDropdown(); else closeSortDropdown();
      });
      document.addEventListener('click', function (e) {
        if (!sidebar.contains(e.target) && !sortPanel.contains(e.target)) closeSortDropdown();
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !sortPanel.hidden) {
          closeSortDropdown();
          sortToggle.focus();
        }
      });
      window.addEventListener('resize', function () {
        if (!sortPanel.hidden) positionSortDropdown();
      });
      window.addEventListener('scroll', function () {
        if (!sortPanel.hidden) positionSortDropdown();
      }, true);
    }

    sortOptions.forEach(function (opt) {
      opt.addEventListener('click', function () { applyMode(opt.dataset.mode); });
    });

    // ---- Ascending / descending ----
    if (orderToggle) {
      orderToggle.setAttribute('aria-pressed', descending ? 'true' : 'false');
      orderToggle.setAttribute('aria-label', descending ? 'Sort ascending' : 'Sort descending');
      orderToggle.addEventListener('click', function () {
        descending = !descending;
        writeJSON(STORAGE_DESCENDING, descending);
        orderToggle.setAttribute('aria-pressed', descending ? 'true' : 'false');
        orderToggle.setAttribute('aria-label', descending ? 'Sort ascending' : 'Sort descending');
        applyOrder(computeOrder(currentMode));
      });
    }

    // ====================================================================
    // Drag reorder — term cards (Custom mode only)
    // ====================================================================
    var DRAG_THRESHOLD = 6;

    cards.forEach(function (card) {
      var startX, startY, dragging = false, pointerId = null;

      card.addEventListener('pointerdown', function (e) {
        if (currentMode !== 'custom' || labelsVisible ||
            selectionMode === 'labels' || selectionMode === 'remove-labels' ||
            card.classList.contains('is-expanded') ||
            e.target.closest('.term-bookmark-toggle')) return;
        if (selectionMode === 'bulk') {
          if (selectedCards.indexOf(card) === -1) return;
          startX = e.clientX;
          startY = e.clientY;
          pointerId = e.pointerId;
          dragging = false;

          function onBulkMove(moveEvent) {
            if (moveEvent.pointerId !== pointerId) return;
            var dx = moveEvent.clientX - startX, dy = moveEvent.clientY - startY;
            if (!dragging) {
              if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return;
              dragging = true;
              beginBulkDrag(card, moveEvent);
            }
            updateBulkDrag(moveEvent);
          }

          function onBulkUp(upEvent) {
            if (upEvent.pointerId !== pointerId) return;
            document.removeEventListener('pointermove', onBulkMove);
            document.removeEventListener('pointerup', onBulkUp);
            if (dragging) {
              endBulkDrag(card);
              card.dataset.suppressClick = 'true';
            }
          }

          document.addEventListener('pointermove', onBulkMove);
          document.addEventListener('pointerup', onBulkUp);
          return;
        }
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
    var dragIndicator = null;
    var dragTarget = null;

    function showInsertionIndicator(target) {
      if (!target || !dragIndicator) {
        if (dragIndicator) dragIndicator.hidden = true;
        return;
      }
      var targetRect = target.getBoundingClientRect();
      var gridRect = grid.getBoundingClientRect();
      var halfColumnGap = parseFloat(window.getComputedStyle(grid).columnGap) / 2;
      dragIndicator.hidden = false;
      dragIndicator.style.left = (targetRect.left - gridRect.left - halfColumnGap) + 'px';
      dragIndicator.style.top = (targetRect.top - gridRect.top) + 'px';
      dragIndicator.style.height = targetRect.height + 'px';
    }

    function beginDrag(card, e) {
      var rect = card.getBoundingClientRect();
      card._dragOffsetX = e.clientX - rect.left;
      card._dragOffsetY = e.clientY - rect.top;

      dragPlaceholder = document.createElement('div');
      dragPlaceholder.className = 'term-drag-placeholder';
      dragPlaceholder.style.width = rect.width + 'px';
      dragPlaceholder.style.height = rect.height + 'px';
      dragPlaceholder.style.visibility = 'hidden';
      card.parentNode.insertBefore(dragPlaceholder, card);
      dragIndicator = document.createElement('div');
      dragIndicator.className = 'term-insertion-indicator';
      dragIndicator.hidden = true;
      grid.appendChild(dragIndicator);
      dragTarget = null;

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

      var others = Array.prototype.slice.call(grid.querySelectorAll('.term')).filter(function (el) {
        return el !== card;
      });

      var closest = null, closestDist = Infinity;
      others.forEach(function (el) {
        var r = el.getBoundingClientRect();
        var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        var dist = Math.hypot(e.clientX - cx, e.clientY - cy);
        if (dist < closestDist) { closestDist = dist; closest = el; }
      });

      if (closest) {
        dragTarget = closest;
        showInsertionIndicator(dragTarget);
      } else {
        dragTarget = null;
        showInsertionIndicator(null);
      }
    }

    function endDrag(card) {
      card.classList.remove('is-dragging');
      card.removeAttribute('style');
      grid.insertBefore(card, dragPlaceholder);
      dragPlaceholder.remove();
      dragPlaceholder = null;
      if (dragIndicator) dragIndicator.remove();
      dragIndicator = null;
      var displayedOrder = Array.prototype.slice.call(grid.querySelectorAll('.term'))
        .filter(function (item) { return item !== card; })
        .map(function (item) {
          return item.dataset.id;
        });
      var insertionIndex = displayedOrder.length;
      if (dragTarget) {
        insertionIndex = displayedOrder.indexOf(dragTarget.dataset.id);
        if (insertionIndex < 0) insertionIndex = displayedOrder.length;
      }
      displayedOrder.splice(insertionIndex, 0, card.dataset.id);
      dragTarget = null;
      saveCustomOrder(descending ? displayedOrder.reverse() : displayedOrder);
    }

    var bulkDragPlaceholder = null;
    var bulkDragCards = [];
    var bulkDragTarget = null;

    function beginBulkDrag(card, e) {
      bulkDragCards = Array.prototype.slice.call(grid.querySelectorAll('.term')).filter(function (item) {
        return selectedCards.indexOf(item) !== -1;
      });
      if (bulkDragCards.indexOf(card) === -1) bulkDragCards.push(card);
      bulkDragTarget = null;
      var rect = card.getBoundingClientRect();
      card._dragOffsetX = e.clientX - rect.left;
      card._dragOffsetY = e.clientY - rect.top;
      bulkDragPlaceholder = document.createElement('div');
      bulkDragPlaceholder.className = 'term-drag-placeholder';
      bulkDragPlaceholder.style.width = rect.width + 'px';
      bulkDragPlaceholder.style.height = rect.height + 'px';
      bulkDragPlaceholder.style.visibility = 'hidden';
      grid.insertBefore(bulkDragPlaceholder, card);
      dragIndicator = document.createElement('div');
      dragIndicator.className = 'term-insertion-indicator';
      dragIndicator.hidden = true;
      grid.appendChild(dragIndicator);
      card.classList.add('is-dragging');
      card.style.position = 'fixed';
      card.style.width = rect.width + 'px';
      card.style.height = rect.height + 'px';
      card.style.left = rect.left + 'px';
      card.style.top = rect.top + 'px';
      card.style.zIndex = '300';
      document.body.appendChild(card);
    }

    function updateBulkDrag(e) {
      var card = bulkDragCards.filter(function (item) { return item.classList.contains('is-dragging'); })[0];
      if (!card) return;
      card.style.left = (e.clientX - card._dragOffsetX) + 'px';
      card.style.top = (e.clientY - card._dragOffsetY) + 'px';
      var targets = Array.prototype.slice.call(grid.querySelectorAll('.term')).filter(function (item) {
        return bulkDragCards.indexOf(item) === -1;
      });
      var closest = null, closestDistance = Infinity;
      targets.forEach(function (item) {
        var rect = item.getBoundingClientRect();
        var distance = Math.hypot(e.clientX - (rect.left + rect.width / 2), e.clientY - (rect.top + rect.height / 2));
        if (distance < closestDistance) { closestDistance = distance; closest = item; }
      });
      bulkDragTarget = closest;
      if (!closest) {
        showInsertionIndicator(null);
        return;
      }
      showInsertionIndicator(bulkDragTarget);
    }

    function endBulkDrag(card) {
      card.classList.remove('is-dragging');
      card.removeAttribute('style');
      if (bulkDragPlaceholder) {
        grid.insertBefore(card, bulkDragPlaceholder);
        bulkDragPlaceholder.remove();
      }

      var order = Array.prototype.slice.call(grid.querySelectorAll('.term')).filter(function (item) {
        return bulkDragCards.indexOf(item) === -1;
      }).map(function (item) { return item.dataset.id; });
      var insertionIndex = order.length;
      if (bulkDragTarget) {
        insertionIndex = order.indexOf(bulkDragTarget.dataset.id);
        if (insertionIndex < 0) insertionIndex = order.length;
      }
      var movedIds = bulkDragCards.map(function (item) { return item.dataset.id; });
      order.splice.apply(order, [insertionIndex, 0].concat(movedIds));
      if (dragIndicator) dragIndicator.remove();
      saveCustomOrder(descending ? order.slice().reverse() : order);

      bulkDragPlaceholder = null;
      dragIndicator = null;
      bulkDragCards = [];
      bulkDragTarget = null;
      clearCardSelection();
    }

    // ====================================================================
    // Unit panel: 6 blocks, each with a visibility switch, each draggable
    // to set the unit ordering that "Unit" sort mode uses.
    // ====================================================================
    var unitBlocks = unitPanel ? Array.prototype.slice.call(unitPanel.querySelectorAll('.sidebar-unit-block')) : [];
    var unitById = {};
    unitBlocks.forEach(function (b) { unitById[b.dataset.unit] = b; });

    function applyUnitBlockOrder(order) {
      order.forEach(function (unit) {
        var block = unitById[unit];
        if (block) unitPanel.appendChild(block);
      });
    }
    applyUnitBlockOrder(readUnitOrder());

    // Restore saved hidden units, switches reflect that on load.
    var hiddenUnits = readJSON(STORAGE_UNIT_HIDDEN, [2, 4, 5, 6]);
    if (!Array.isArray(hiddenUnits)) hiddenUnits = [2, 4, 5, 6];
    hiddenUnits.forEach(function (unit) {
      cards.filter(function (c) { return c.dataset.unit === String(unit); })
           .forEach(function (c) { c.classList.add('is-unit-hidden'); });
    });

    unitBlocks.forEach(function (block) {
      var unit = block.dataset.unit;
      var sw = block.querySelector('.sidebar-switch');
      sw.setAttribute('aria-checked', hiddenUnits.indexOf(parseInt(unit, 10)) === -1 ? 'true' : 'false');

      wireSwitch(sw, function (visible) {
        setUnitVisible(unit, visible);

        var unitNum = parseInt(unit, 10);
        if (!visible && hiddenUnits.indexOf(unitNum) === -1) hiddenUnits.push(unitNum);
        if (visible) hiddenUnits = hiddenUnits.filter(function (u) { return u !== unitNum; });
        writeJSON(STORAGE_UNIT_HIDDEN, hiddenUnits);
      });

      // ---- Drag reorder for this block (vertical list — nearest by Y) ----
      var startY, dragging = false, pointerId = null;

      block.addEventListener('pointerdown', function (e) {
        if (e.target === sw || sw.contains(e.target)) return; // the switch has its own click
        startY = e.clientY;
        pointerId = e.pointerId;
        dragging = false;

        function onMove(e) {
          if (e.pointerId !== pointerId) return;
          var dy = e.clientY - startY;
          if (!dragging) {
            if (Math.abs(dy) < DRAG_THRESHOLD) return;
            dragging = true;
            beginUnitDrag(block, e);
          }
          updateUnitDrag(block, e);
        }

        function onUp(e) {
          if (e.pointerId !== pointerId) return;
          document.removeEventListener('pointermove', onMove);
          document.removeEventListener('pointerup', onUp);
          if (dragging) endUnitDrag(block);
        }

        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
      });
    });

    var unitDragPlaceholder = null;

    function beginUnitDrag(block, e) {
      var rect = block.getBoundingClientRect();
      block._dragOffsetY = e.clientY - rect.top;

      unitDragPlaceholder = document.createElement('div');
      unitDragPlaceholder.className = 'sidebar-unit-block';
      unitDragPlaceholder.style.visibility = 'hidden';
      unitDragPlaceholder.style.height = rect.height + 'px';
      block.parentNode.insertBefore(unitDragPlaceholder, block);

      block.classList.add('is-dragging');
      block.style.position = 'fixed';
      block.style.left = rect.left + 'px';
      block.style.top = rect.top + 'px';
      block.style.width = rect.width + 'px';
      document.body.appendChild(block);
    }

    function updateUnitDrag(block, e) {
      block.style.top = (e.clientY - block._dragOffsetY) + 'px';

      var others = unitBlocks.filter(function (b) { return b !== block; });
      var closest = null, closestDist = Infinity;
      others.forEach(function (b) {
        var r = b.getBoundingClientRect();
        var cy = r.top + r.height / 2;
        var dist = Math.abs(e.clientY - cy);
        if (dist < closestDist) { closestDist = dist; closest = b; }
      });

      if (closest) {
        var r = closest.getBoundingClientRect();
        var insertAfter = e.clientY > r.top + r.height / 2;
        unitPanel.insertBefore(unitDragPlaceholder, insertAfter ? closest.nextSibling : closest);
      }
    }

    function endUnitDrag(block) {
      block.classList.remove('is-dragging');
      block.removeAttribute('style');
      unitPanel.insertBefore(block, unitDragPlaceholder);
      unitDragPlaceholder.remove();
      unitDragPlaceholder = null;

      var newUnitOrder = Array.prototype.slice.call(unitPanel.children).map(function (b) {
        return parseInt(b.dataset.unit, 10);
      });
      writeJSON(STORAGE_UNIT_ORDER, newUnitOrder);

      // "If unit 6 is dragged to the top, the unit 6 term cards are also
      // moved to the front" — only matters while Unit is the active sort.
      if (currentMode === 'unit') applyOrder(computeOrder('unit'));
    }

    // Label group order mirrors the unit controls: drag groups to rank them,
    // and use each switch to include or hide that label's cards.
    var labelBlocks = labelPanel ? Array.prototype.slice.call(labelPanel.querySelectorAll('[data-label]')) : [];
    var labelById = {};
    labelBlocks.forEach(function (block) { labelById[block.dataset.label] = block; });

    function applyLabelBlockOrder(order) {
      order.forEach(function (label) {
        var block = labelById[label];
        if (block) labelBlockList.appendChild(block);
      });
    }

    var labelBlockList = labelPanel ? labelPanel.querySelector('.sidebar-label-blocks') : null;
    applyLabelBlockOrder(readLabelOrder());

    labelBlocks.forEach(function (block) {
      var label = parseInt(block.dataset.label, 10);
      var sw = block.querySelector('.sidebar-switch');
      sw.setAttribute('aria-checked', hiddenLabels.indexOf(label) === -1 ? 'true' : 'false');

      wireSwitch(sw, function (visible) {
        hiddenLabels = visible
          ? hiddenLabels.filter(function (hidden) { return Number(hidden) !== label; })
          : hiddenLabels.concat([label]).filter(function (value, index, list) {
            return list.indexOf(value) === index;
          });
        writeJSON(STORAGE_LABEL_HIDDEN, hiddenLabels);
        applyLabelVisibility();
      });

      var startY, dragging = false, pointerId = null;
      block.addEventListener('pointerdown', function (e) {
        if (e.target === sw || sw.contains(e.target)) return;
        startY = e.clientY;
        pointerId = e.pointerId;
        dragging = false;

        function onMove(e) {
          if (e.pointerId !== pointerId) return;
          if (!dragging) {
            if (Math.abs(e.clientY - startY) < DRAG_THRESHOLD) return;
            dragging = true;
            beginLabelDrag(block, e);
          }
          updateLabelDrag(block, e);
        }

        function onUp(e) {
          if (e.pointerId !== pointerId) return;
          document.removeEventListener('pointermove', onMove);
          document.removeEventListener('pointerup', onUp);
          if (dragging) endLabelDrag(block);
        }

        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
      });
    });

    var labelDragPlaceholder = null;

    function beginLabelDrag(block, e) {
      var rect = block.getBoundingClientRect();
      block._dragOffsetY = e.clientY - rect.top;
      labelDragPlaceholder = document.createElement('div');
      labelDragPlaceholder.className = 'sidebar-unit-block';
      labelDragPlaceholder.style.visibility = 'hidden';
      labelDragPlaceholder.style.height = rect.height + 'px';
      labelBlockList.insertBefore(labelDragPlaceholder, block);
      block.classList.add('is-dragging');
      block.style.position = 'fixed';
      block.style.left = rect.left + 'px';
      block.style.top = rect.top + 'px';
      block.style.width = rect.width + 'px';
      document.body.appendChild(block);
    }

    function updateLabelDrag(block, e) {
      block.style.top = (e.clientY - block._dragOffsetY) + 'px';
      var others = labelBlocks.filter(function (other) { return other !== block; });
      var closest = null, closestDist = Infinity;
      others.forEach(function (other) {
        var rect = other.getBoundingClientRect();
        var distance = Math.abs(e.clientY - (rect.top + rect.height / 2));
        if (distance < closestDist) { closestDist = distance; closest = other; }
      });
      if (closest) {
        var rect = closest.getBoundingClientRect();
        var insertAfter = e.clientY > rect.top + rect.height / 2;
        labelBlockList.insertBefore(labelDragPlaceholder, insertAfter ? closest.nextSibling : closest);
      }
    }

    function endLabelDrag(block) {
      block.classList.remove('is-dragging');
      block.removeAttribute('style');
      labelBlockList.insertBefore(block, labelDragPlaceholder);
      labelDragPlaceholder.remove();
      labelDragPlaceholder = null;
      var labelOrder = Array.prototype.slice.call(labelBlockList.children).map(function (item) {
        return parseInt(item.dataset.label, 10);
      });
      saveLabelOrder(labelOrder);
    }

    function saveLabelOrder(order) {
      writeJSON(STORAGE_LABEL_ORDER, order);
      if (currentMode === 'custom' && labelsVisible) applyOrder(computeOrder('custom'));
    }

    labelBlocks.forEach(function (block) {
      block.addEventListener('keydown', function (e) {
        if (e.target !== block || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
        var blocks = Array.prototype.slice.call(labelBlockList.children);
        var index = blocks.indexOf(block);
        var nextIndex = index + (e.key === 'ArrowUp' ? -1 : 1);
        if (nextIndex < 0 || nextIndex >= blocks.length) return;

        e.preventDefault();
        if (nextIndex < index) labelBlockList.insertBefore(block, blocks[nextIndex]);
        else labelBlockList.insertBefore(blocks[nextIndex], block);
        block.focus();
        saveLabelOrder(Array.prototype.slice.call(labelBlockList.children).map(function (item) {
          return parseInt(item.dataset.label, 10);
        }));
      });
    });

    // ====================================================================
    // SL / HL / Ex switches
    // ====================================================================
    var activeTags = readJSON(STORAGE_TAGS, ['sl', 'hl']);
    if (!Array.isArray(activeTags)) activeTags = ['sl', 'hl'];
    activeTags = activeTags.filter(function (tag, index, tags) {
      return ['sl', 'hl', 'ex'].indexOf(tag) !== -1 && tags.indexOf(tag) === index;
    });

    function applyLevelVisibility() {
      cards.forEach(function (card) {
        var isHL = card.classList.contains('hl');
        var hidden = (isHL && activeTags.indexOf('hl') === -1)
          || (!isHL && activeTags.indexOf('sl') === -1);
        card.classList.toggle('is-level-hidden', hidden);
      });
    }
    applyLevelVisibility();

    sidebar.querySelectorAll('.sidebar-bottom .sidebar-switch[data-tag]').forEach(function (sw) {
      var tag = sw.dataset.tag;
      sw.setAttribute('aria-checked', activeTags.indexOf(tag) !== -1 ? 'true' : 'false');

      wireSwitch(sw, function (on) {
        if (on && activeTags.indexOf(tag) === -1) activeTags.push(tag);
        if (!on) activeTags = activeTags.filter(function (t) { return t !== tag; });
        writeJSON(STORAGE_TAGS, activeTags);
        applyLevelVisibility();
      });
    });

    // ---- Apply the saved/default sort on load ----
    applyMode(currentMode, { skipClose: true });
  })();


});
// ---------- Part 1: runs IMMEDIATELY, before the rest of the page parses ----------
// This script must be loaded with a plain, blocking <script src="include.js">
// in <head> (no defer/async) for this part to work. Setting the theme here,
// before <body> exists, is what avoids a flash of the wrong colors on load.
(function () {
  var saved = localStorage.getItem('theme');
  var theme = saved || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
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
          placeholder.innerHTML = html;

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
        })
        .catch(function (err) {
          console.error('Could not load ' + file + ':', err);
        });
    });
  })();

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
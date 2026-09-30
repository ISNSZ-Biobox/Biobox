(function () {
  var placeholder = document.getElementById('menu-placeholder');
  if (!placeholder) return;

  // include.js always sits at the site root, next to menu.html,
  // no matter which page includes it. Figure out that root folder from
  // this script's own URL, so every link works whether the site is running
  // on localhost (Live Server) or published on GitHub Pages under a
  // sub-path like /Biobox/.
  var thisScript = document.currentScript;
  var base = thisScript.src.replace(/include\.js(\?.*)?$/, '');

  fetch(base + 'menu.html')
    .then(function (res) {
      if (!res.ok) throw new Error('menu.html not found (' + res.status + ')');
      return res.text();
    })
    .then(function (html) {
      // Fill in every __BASE__ placeholder with the real root path.
      html = html.split('__BASE__').join(base);
      placeholder.innerHTML = html;

      // <script> tags inserted via innerHTML never run on their own —
      // this is a deliberate browser security behavior. So find every
      // <script> that just got inserted and re-create it as a fresh
      // <script> element, which DOES execute.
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
      console.error('Could not load the menu:', err);
    });
})();
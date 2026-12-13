document.addEventListener('DOMContentLoaded', function () {
  var filters = Array.prototype.slice.call(
    document.querySelectorAll('[data-molecule-filter]')
  );
  var cards = Array.prototype.slice.call(
    document.querySelectorAll('#term-grid .term[data-molecule-type]')
  );
  var activeTypes = new Set(filters.map(function (filter) {
    return filter.dataset.moleculeFilter;
  }));

  function applyFilters() {
    cards.forEach(function (card) {
      card.hidden = !activeTypes.has(card.dataset.moleculeType);
    });
  }

  filters.forEach(function (filter) {
    filter.addEventListener('click', function () {
      var type = filter.dataset.moleculeFilter;
      var enabled = filter.getAttribute('aria-checked') !== 'true';
      filter.setAttribute('aria-checked', enabled ? 'true' : 'false');
      if (enabled) activeTypes.add(type);
      else activeTypes.delete(type);
      applyFilters();
    });
  });
  applyFilters();

  var sidebar = document.querySelector('.molecules-sidebar');
  var toggle = document.querySelector('.filters-toggle');
  var backdrop = document.querySelector('.filters-backdrop');
  if (!sidebar || !toggle || !backdrop) return;

  var responsiveFilters = window.matchMedia('(max-width: 1400px)');

  function closeFilters(restoreFocus) {
    if (!sidebar.classList.contains('is-open')) return;
    sidebar.classList.remove('is-open');
    document.documentElement.classList.remove('filters-open');
    document.body.classList.remove('filters-open');
    backdrop.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Open filters');
    sidebar.removeAttribute('role');
    sidebar.removeAttribute('aria-modal');
    if (restoreFocus) toggle.focus();
  }

  function openFilters() {
    if (!responsiveFilters.matches) return;
    sidebar.classList.add('is-open');
    document.documentElement.classList.add('filters-open');
    document.body.classList.add('filters-open');
    backdrop.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    toggle.setAttribute('aria-label', 'Close filters');
    sidebar.setAttribute('role', 'dialog');
    sidebar.setAttribute('aria-modal', 'true');
    var firstControl = sidebar.querySelector('button:not([hidden])');
    if (firstControl) firstControl.focus();
  }

  toggle.addEventListener('click', function () {
    if (sidebar.classList.contains('is-open')) closeFilters(true);
    else openFilters();
  });
  backdrop.addEventListener('click', function () {
    closeFilters(true);
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && sidebar.classList.contains('is-open')) {
      closeFilters(true);
    }
  });
  responsiveFilters.addEventListener('change', function (event) {
    if (!event.matches) closeFilters(false);
  });
});

document.addEventListener('DOMContentLoaded', function () {
  var searchInput = document.getElementById('vocabulary-search');
  var unitTabs = Array.prototype.slice.call(
    document.querySelectorAll('[data-unit-filter]')
  );
  var columns = Array.prototype.slice.call(
    document.querySelectorAll('.vocabulary-column')
  );
  var entries = Array.prototype.slice.call(
    document.querySelectorAll('.vocabulary-entry[data-unit]')
  );
  var resultStatus = document.getElementById('vocabulary-status');
  var emptyMessage = document.getElementById('vocabulary-empty');
  var speechStatus = document.getElementById('speech-status');
  var selectedUnit = 'all';
  var currentUtterance = null;
  var activeButton = null;

  function applyFilters() {
    var query = searchInput.value.trim().toLocaleLowerCase();
    var matchingEntries = entries.filter(function (entry) {
      var term = entry.querySelector('.vocabulary-term').textContent;
      var definition = entry.querySelector('.vocabulary-definition').textContent;
      var matchesUnit = selectedUnit === 'all' || entry.dataset.unit === selectedUnit;
      var matchesQuery = (term + ' ' + definition).toLocaleLowerCase().includes(query);
      return matchesUnit && matchesQuery;
    });
    var firstColumnCount = Math.ceil(matchingEntries.length / 2);

    entries.forEach(function (entry) {
      entry.hidden = true;
    });

    matchingEntries.forEach(function (entry, index) {
      var column = index < firstColumnCount ? columns[0] : columns[1];
      column.appendChild(entry);
      entry.hidden = false;
    });

    emptyMessage.hidden = matchingEntries.length > 0;
    resultStatus.textContent = matchingEntries.length === 1
      ? 'Showing 1 entry'
      : 'Showing ' + matchingEntries.length + ' entries';
  }

  function clearActiveButton(button) {
    if (!button) return;
    button.setAttribute('aria-pressed', 'false');
    button.querySelector('.listen-label').textContent = 'Listen';
  }

  function stopCurrentSpeech() {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    clearActiveButton(activeButton);
    activeButton = null;
    currentUtterance = null;
  }

  function finishSpeech(utterance) {
    if (currentUtterance !== utterance) return;
    clearActiveButton(activeButton);
    activeButton = null;
    currentUtterance = null;
  }

  searchInput.addEventListener('input', applyFilters);

  unitTabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      selectedUnit = tab.dataset.unitFilter;
      unitTabs.forEach(function (unitTab) {
        unitTab.setAttribute(
          'aria-pressed',
          unitTab === tab ? 'true' : 'false'
        );
      });
      applyFilters();
    });
  });

  document.querySelectorAll('.listen-button').forEach(function (button) {
    button.addEventListener('click', function () {
      if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
        speechStatus.textContent = 'Text-to-speech is not supported in this browser.';
        return;
      }

      stopCurrentSpeech();
      var term = button.closest('.vocabulary-entry')
        .querySelector('.vocabulary-term').textContent.trim();
      var utterance = new SpeechSynthesisUtterance(term);
      utterance.lang = document.documentElement.lang || 'en-US';
      currentUtterance = utterance;
      activeButton = button;
      button.setAttribute('aria-pressed', 'true');
      button.querySelector('.listen-label').textContent = 'Playing...';
      speechStatus.textContent = 'Reading ' + term;

      utterance.onend = function () {
        finishSpeech(utterance);
        speechStatus.textContent = 'Finished reading ' + term;
      };
      utterance.onerror = function (event) {
        if (currentUtterance !== utterance) return;
        finishSpeech(utterance);
        speechStatus.textContent = 'Unable to read ' + term + ': ' + event.error;
      };

      window.speechSynthesis.speak(utterance);
    });
  });

  applyFilters();
});

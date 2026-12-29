document.addEventListener('DOMContentLoaded', function () {
  var unitOneTerms = [
    ['Biodiversity', 'n.', 'The variety of life in all its forms, including genetic, species, and ecosystem diversity.'],
    ['Genetic Biodiversity', 'n.', 'The variation in genes within a population or species.'],
    ['Species Biodiversity', 'n.', 'The variety and number of species found within an ecosystem.'],
    ['Ecosystem Biodiversity', 'n.', 'The variety of habitats and ecological communities within a geographical area.'],
    ['Biotic factors', 'n.', 'The living components of an ecosystem, including organisms and dead organic matter.'],
    ['Abiotic factors', 'n.', 'The non-living components of an environment, such as temperature, water, sunlight, and soil.'],
    ['Latitudinal diversity gradient', 'n.', 'The pattern in which biodiversity is generally highest near the equator and decreases toward the poles.'],
    ['Biodiversity hotspots', 'n.', 'Regions with exceptionally high species richness and endemism that face significant threats.'],
    ['Endemism', 'n.', 'The condition of a species naturally occurring in one geographical area and nowhere else.'],
    ['Extinction', 'n.', 'The complete disappearance of a species from Earth.'],
    ['Extirpation', 'n.', 'The disappearance of a species from a particular region while it survives elsewhere.'],
    ['Background extinction rate', 'n.', 'The natural rate at which species become extinct over long periods.'],
    ['Mass extinction events', 'n.', 'Short geological periods in which a very large proportion of Earth’s species disappear.'],
    ['IPBES', 'n.', 'The Intergovernmental Science-Policy Platform on Biodiversity and Ecosystem Services, which assesses global biodiversity and ecosystem services.'],
    ['Citizen science', 'n.', 'Scientific work in which members of the public collect or contribute observations and data.'],
    ['Biodiversity crisis', 'n.', 'The rapid, human-driven loss of species and ecosystems worldwide.'],
    ['Anthropogenic', 'adj.', 'Caused by or originating from human activity.'],
    ['Habitat destruction', 'n.', 'The process by which a habitat becomes unable to support the species that live there.'],
    ['Invasive species', 'n.', 'Organisms introduced outside their natural range that harm native species or ecosystems.'],
    ['Pollution', 'n.', 'The introduction of harmful substances or effects into the environment.'],
    ['Climate change', 'n.', 'Long-term change in temperature, precipitation, and other climatic conditions.'],
    ['Overexploitation', 'n.', 'Using organisms or natural resources faster than populations or resources can recover.'],
    ['Conservation', 'n.', 'The practice of protecting biodiversity, endangered species, and ecosystems.'],
    ['In situ Conservation', 'n.', 'Conservation of organisms in their natural habitats.'],
    ['Ex situ Conservation', 'n.', 'Conservation of organisms outside their natural habitats, such as in zoos or seed banks.'],
    ['EDGE of extinction', 'n.', 'An approach that prioritizes conservation of Evolutionarily Distinct and Globally Endangered species.'],
    ['Ecosystem stability', 'n.', 'The ability of an ecosystem to maintain its structure and function over time.'],
    ['Disturbances', 'n.', 'Events that disrupt ecosystem structure or function, such as fires, floods, storms, or disease.'],
    ['Resistance', 'n.', 'The ability of an ecosystem to remain unchanged during a disturbance.'],
    ['Resilience', 'n.', 'The ability of an ecosystem to recover after a disturbance.'],
    ['Tipping point', 'n.', 'A critical threshold beyond which an ecosystem shifts rapidly and often irreversibly into a different state.'],
    ['Mesocosms', 'n.', 'Controlled experimental systems that model some features of natural ecosystems.'],
    ['Closed systems', 'n.', 'Systems that exchange energy but not matter with their surroundings.'],
    ['Open systems', 'n.', 'Systems that exchange both matter and energy with their surroundings.'],
    ['Keystone species', 'n.', 'A species that has a disproportionately large effect on ecosystem structure and stability.'],
    ['Niche', 'n.', 'The role, habitat, resource use, and interactions of a species within an ecosystem.'],
    ['Sustainability', 'n.', 'Meeting present needs while preserving resources and ecosystems for future generations.'],
    ['Economic Sustainability', 'n.', 'Using resources efficiently while keeping conservation and resource-management practices financially practical.'],
    ['Social Sustainability', 'n.', 'Maintaining fairness, human well-being, and quality of life while meeting community needs.'],
    ['Environmental Sustainability', 'n.', 'Protecting biodiversity and ecosystem functions while managing natural resources responsibly.'],
    ['Sustainable yield', 'n.', 'The highest rate at which a renewable resource can be harvested without reducing its long-term availability.'],
    ['Eutrophication', 'n.', 'The accumulation of excess nutrients in water, often causing algal blooms and oxygen depletion.'],
    ['Oligotrophic', 'adj.', 'Describes a nutrient-poor body of water with low productivity and typically high dissolved oxygen.'],
    ['Eutrophic', 'adj.', 'Describes a nutrient-rich body of water that supports high biological productivity.'],
    ['Biological oxygen demand', 'n.', 'The amount of dissolved oxygen required by organisms and decomposers in an ecosystem.'],
    ['Dissolved oxygen', 'n.', 'The concentration of oxygen gas available in water for aquatic organisms.'],
    ['Biomagnification', 'n.', 'The increase in pollutant concentration at progressively higher trophic levels.'],
    ['Bioaccumulation', 'n.', 'The gradual buildup of a persistent substance within an organism over time.'],
    ['Microplastics', 'n.', 'Plastic particles smaller than five millimetres that persist and spread through ecosystems.'],
    ['Rewilding', 'n.', 'A conservation approach that restores natural ecosystems and ecological processes, often by reintroducing species.'],
    ['Ecological succession', 'n.', 'The gradual change in species composition and community structure over time.'],
    ['Pioneer species', 'n.', 'The first organisms to colonise a barren or disturbed area.'],
    ['Seral stages', 'n.', 'The successive communities that develop during ecological succession.'],
    ['Climax community', 'n.', 'A relatively stable, mature community that develops under prevailing environmental conditions.'],
    ['Primary succession', 'n.', 'Succession that begins on bare surfaces without soil or an established community.'],
    ['Secondary succession', 'n.', 'Succession that occurs after a disturbance when soil and some organisms remain.'],
    ['Cyclical succession', 'n.', 'Succession involving repeated changes among different community states over time.'],
    ['Arrested succession', 'n.', 'A halt in succession that prevents an ecosystem from progressing to later seral stages.']
  ];

  var generalTerms = [
    ['Positive feedback', 'n.', 'A process in which a change causes further change in the same direction, amplifying the original effect.', ['1', '2', '3']],
    ['Negative feedback', 'n.', 'A process in which a change triggers responses that oppose the original change and help restore balance.', ['1', '2', '3']]
  ];

  function createEntry(item, units, isGeneral) {
    var article = document.createElement('article');
    article.className = 'vocabulary-entry';
    article.setAttribute('role', 'listitem');
    article.dataset.unit = units[0];
    article.dataset.units = units.join(' ');
    article.dataset.general = isGeneral ? 'true' : 'false';
    article.innerHTML =
      '<div class="vocabulary-entry-heading">' +
        '<div class="vocabulary-term-line">' +
          '<h2 class="vocabulary-term"></h2>' +
          '<span class="part-of-speech"></span>' +
        '</div>' +
        '<button class="listen-button" type="button" aria-pressed="false">' +
          '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M3 8v4h3l4 3V5L6 8H3z"/>' +
            '<path d="M13 7a4 4 0 0 1 0 6M15 4.5a7.5 7.5 0 0 1 0 11"/>' +
          '</svg>' +
          '<span class="listen-label">Listen</span>' +
        '</button>' +
      '</div>' +
      '<p class="vocabulary-definition"></p>';
    article.querySelector('.vocabulary-term').textContent = item[0];
    article.querySelector('.part-of-speech').textContent = item[1];
    article.querySelector('.vocabulary-definition').textContent = item[2];
    article.querySelector('.listen-button').setAttribute('aria-label', 'Listen to ' + item[0]);
    return article;
  }

  var firstColumn = document.querySelector('.vocabulary-column');
  unitOneTerms.forEach(function (item) {
    firstColumn.appendChild(createEntry(item, ['1'], false));
  });
  generalTerms.forEach(function (item) {
    firstColumn.appendChild(createEntry(item, item[3], true));
  });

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
  var currentAudio = null;
  var activeButton = null;
  var voiceSelect = document.getElementById('vocabulary-voice');

  function applyFilters() {
    var query = searchInput.value.trim().toLocaleLowerCase();
    var matchingEntries = entries.filter(function (entry) {
      var term = entry.querySelector('.vocabulary-term').textContent;
      var definition = entry.querySelector('.vocabulary-definition').textContent;
      var matchesUnit = selectedUnit === 'all'
        || (selectedUnit === 'general'
          ? entry.dataset.general === 'true'
          : (' ' + entry.dataset.units + ' ').includes(' ' + selectedUnit + ' '));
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
    if (currentAudio) {
      currentAudio.pause();
      currentAudio = null;
    }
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

  var AUDIO_DIRECTORY = '../assets/audio/en-US/';

  function audioFileNameFor(term) {
    return term.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') + '.mp3';
  }

  function speakWithBrowserVoice(button, term) {
    if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
      speechStatus.textContent = 'Text-to-speech is not supported in this browser.';
      return;
    }

    var utterance = new SpeechSynthesisUtterance(term);
      var voices = window.speechSynthesis.getVoices();
      var selectedLanguage = voiceSelect ? voiceSelect.value : 'en-US';
      var selectedVoice = voices.find(function (voice) {
        return voice.lang.toLowerCase() === selectedLanguage.toLowerCase();
      });
      if (!selectedVoice) {
        selectedVoice = voices.find(function (voice) {
          return voice.lang.toLowerCase().startsWith(selectedLanguage.toLowerCase().slice(0, 3));
        });
      }
      if (selectedVoice) {
        utterance.voice = selectedVoice;
        utterance.lang = selectedVoice.lang;
      } else {
        utterance.lang = selectedLanguage;
      }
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
  }

  function fallbackToBrowserVoice(button, term) {
    clearActiveButton(button);
    activeButton = null;
    currentAudio = null;
    speakWithBrowserVoice(button, term);
  }

  document.querySelectorAll('.listen-button').forEach(function (button) {
    button.addEventListener('click', function () {
      var term = button.closest('.vocabulary-entry')
        .querySelector('.vocabulary-term').textContent.trim();

      stopCurrentSpeech();
      var selectedLanguage = voiceSelect ? voiceSelect.value : 'en-US';
      if (selectedLanguage.toLowerCase().slice(0, 5) !== 'en-us') {
        speakWithBrowserVoice(button, term);
        return;
      }

      currentAudio = new Audio(AUDIO_DIRECTORY + audioFileNameFor(term));
      var audio = currentAudio;
      activeButton = button;
      button.setAttribute('aria-pressed', 'true');
      button.querySelector('.listen-label').textContent = 'Playing...';
      speechStatus.textContent = 'Reading ' + term;

      audio.addEventListener('ended', function () {
        if (currentAudio !== audio) return;
        currentAudio = null;
        clearActiveButton(button);
        activeButton = null;
        speechStatus.textContent = 'Finished reading ' + term;
      });
      audio.addEventListener('error', function () {
        if (currentAudio !== audio) return;
        fallbackToBrowserVoice(button, term);
      });
      audio.play().catch(function () {
        if (currentAudio !== audio) return;
        fallbackToBrowserVoice(button, term);
      });
    });
  });

  applyFilters();
});

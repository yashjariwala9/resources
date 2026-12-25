/* Lightweight Anthropic-inspired runtime for general-knowledge-library (simple resources, zero DOM recreation) */
(function () {
  'use strict';

  var data = window.GKL_DATA || { categories: [], resources: [] };
  var CATEGORIES = data.categories || [];
  var RESOURCES = data.resources || [];

  function formatOf(item) {
    var scope = (item.scope || '').toLowerCase();
    var url = (item.url || '').toLowerCase();
    if (scope.indexOf('pdf') !== -1 || url.indexOf('mega.nz') !== -1) return 'pdf';
    if (
      scope.indexOf('lecture') !== -1 ||
      scope.indexOf('episode') !== -1 ||
      scope.indexOf('video') !== -1 ||
      scope.indexOf('audio') !== -1 ||
      scope.indexOf('interview') !== -1 ||
      url.indexOf('youtube.com') !== -1
    ) {
      return 'video';
    }
    if (scope.indexOf('essay') !== -1 || item.category === 'essays') return 'essay';
    return 'archive';
  }

  // Theme toggle (Anthropic warm Ivory #faf9f5 / Slate Ink #141413)
  var themeButtons = document.querySelectorAll('[data-theme-toggle]');
  var themeMeta = document.querySelector('meta[name="theme-color"]');

  themeButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      var next = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      document.documentElement.style.colorScheme = next;
      try { localStorage.setItem('lg-theme', next); } catch (e) {}
      if (themeMeta) themeMeta.setAttribute('content', next === 'dark' ? '#141413' : '#faf9f5');
    });
  });

  // Back-to-top button with state guard
  var backToTop = document.getElementById('back-to-top');
  if (backToTop) {
    var backVisible = false;
    var scrollTick = false;
    window.addEventListener('scroll', function () {
      if (scrollTick) return;
      scrollTick = true;
      requestAnimationFrame(function () {
        scrollTick = false;
        var shouldShow = window.scrollY > 300;
        if (shouldShow !== backVisible) {
          backVisible = shouldShow;
          backToTop.classList.toggle('visible', shouldShow);
        }
      });
    }, { passive: true });
  }

  var tocList = document.getElementById('toc-list');
  var mobileToc = document.getElementById('mobile-toc');
  var sectionsContainer = document.getElementById('sections-container');
  var searchInput = document.getElementById('library-search');
  var clearBtn = document.getElementById('search-clear');
  var kbdHint = document.getElementById('search-kbd');
  var statusEl = document.getElementById('filter-status');
  var formatButtons = Array.prototype.slice.call(document.querySelectorAll('[data-format]'));

  var activeFormat = 'all';
  var activeQuery = '';

  // Render TOC & simple resource cards ONCE into a DocumentFragment
  var indexedSections = [];
  var emptyStateEl = null;

  function buildInitialDom() {
    if (!sectionsContainer) return;

    var tocFrag = document.createDocumentFragment();
    var mobileFrag = document.createDocumentFragment();
    var mainFrag = document.createDocumentFragment();

    for (var c = 0; c < CATEGORIES.length; c++) {
      var cat = CATEGORIES[c];
      var items = RESOURCES.filter(function (item) { return item.category === cat.id; });
      if (!items.length) continue;

      if (tocList) {
        var tocLink = document.createElement('a');
        tocLink.href = '#' + cat.id;
        tocLink.className = 'sidebar-link';
        tocLink.setAttribute('data-spy-link', cat.id);

        var tocLabel = document.createElement('span');
        tocLabel.textContent = cat.title;
        var tocBadge = document.createElement('span');
        tocBadge.className = 'sidebar-count';
        tocBadge.textContent = String(items.length);

        tocLink.appendChild(tocLabel);
        tocLink.appendChild(tocBadge);
        tocFrag.appendChild(tocLink);
      }

      if (mobileToc) {
        var pill = document.createElement('a');
        pill.href = '#' + cat.id;
        pill.className = 'mobile-toc-pill';
        pill.textContent = cat.title;
        mobileFrag.appendChild(pill);
      }

      var section = document.createElement('section');
      section.className = 'library-section';

      var header = document.createElement('div');
      header.className = 'section-header';

      var h2 = document.createElement('h2');
      h2.id = cat.id;
      h2.textContent = cat.title;

      var countEl = document.createElement('span');
      countEl.className = 'section-count';
      countEl.textContent = String(items.length);

      header.appendChild(h2);
      header.appendChild(countEl);
      section.appendChild(header);

      var ol = document.createElement('ol');
      ol.className = 'resource-grid';

      var cardModels = [];
      for (var i = 0; i < items.length; i++) {
        var item = items[i];
        var li = document.createElement('li');
        li.className = 'resource-card';
        li.id = 'res-' + item.id;

        var a = document.createElement('a');
        a.className = 'resource-card-link';
        a.href = item.url;
        if (item.url && item.url.indexOf('http') === 0) {
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        }

        var num = document.createElement('span');
        num.className = 'resource-num';
        num.textContent = String(i + 1).padStart(2, '0');

        var titleEl = document.createElement('span');
        titleEl.className = 'resource-title';
        titleEl.textContent = item.title;

        var arrow = document.createElement('span');
        arrow.className = 'link-arrow';
        arrow.setAttribute('aria-hidden', 'true');
        arrow.textContent = '↗';

        a.appendChild(num);
        a.appendChild(titleEl);
        a.appendChild(arrow);
        li.appendChild(a);
        ol.appendChild(li);

        cardModels.push({
          el: li,
          format: formatOf(item),
          searchText: [item.title, item.creator, item.source, item.code, item.scope].join(' ').toLowerCase(),
          hidden: false
        });
      }

      section.appendChild(ol);
      mainFrag.appendChild(section);

      indexedSections.push({
        el: section,
        countEl: countEl,
        cards: cardModels,
        lastCount: items.length,
        hidden: false
      });
    }

    emptyStateEl = document.createElement('div');
    emptyStateEl.className = 'empty-state';
    emptyStateEl.innerHTML = '<p><strong>No matches.</strong></p>';
    mainFrag.appendChild(emptyStateEl);

    if (tocList) {
      tocList.innerHTML = '';
      tocList.appendChild(tocFrag);
    }
    if (mobileToc) {
      mobileToc.innerHTML = '';
      mobileToc.appendChild(mobileFrag);
    }
    sectionsContainer.innerHTML = '';
    sectionsContainer.appendChild(mainFrag);
  }

  var filterScheduled = false;
  function scheduleFilter() {
    if (filterScheduled) return;
    filterScheduled = true;
    requestAnimationFrame(applyFilters);
  }

  function applyFilters() {
    filterScheduled = false;
    var visibleCount = 0;

    for (var s = 0; s < indexedSections.length; s++) {
      var sec = indexedSections[s];
      var secVisible = 0;

      for (var c = 0; c < sec.cards.length; c++) {
        var card = sec.cards[c];
        var formatMatch = activeFormat === 'all' || card.format === activeFormat;
        var queryMatch = !activeQuery || card.searchText.indexOf(activeQuery) !== -1;
        var showCard = formatMatch && queryMatch;

        if (card.hidden === showCard) {
          card.hidden = !showCard;
          card.el.classList.toggle('is-hidden', card.hidden);
        }
        if (showCard) {
          secVisible += 1;
          visibleCount += 1;
        }
      }

      var hideSec = secVisible === 0;
      if (sec.hidden !== hideSec) {
        sec.hidden = hideSec;
        sec.el.classList.toggle('is-hidden', hideSec);
      }
      if (!hideSec && sec.lastCount !== secVisible) {
        sec.lastCount = secVisible;
        sec.countEl.textContent = String(secVisible);
      }
    }

    if (emptyStateEl) {
      emptyStateEl.classList.toggle('visible', visibleCount === 0);
    }
    if (statusEl) {
      statusEl.textContent = String(visibleCount);
    }
  }

  function setupScrollSpy() {
    var spyLinks = Array.prototype.slice.call(document.querySelectorAll('[data-spy-link]'));
    var headings = [];
    var spyMap = Object.create(null);

    spyLinks.forEach(function (a) {
      var id = a.dataset.spyLink;
      if (!id) return;
      if (!spyMap[id]) {
        var h = document.getElementById(id);
        if (h) {
          headings.push(h);
          spyMap[id] = [];
        }
      }
      if (spyMap[id]) spyMap[id].push(a);
    });

    if (!('IntersectionObserver' in window) || !headings.length) return;
    var activeSpyId = '';
    var obs = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].isIntersecting) {
          var nextId = entries[i].target.id;
          if (nextId !== activeSpyId) {
            if (activeSpyId && spyMap[activeSpyId]) {
              spyMap[activeSpyId].forEach(function (el) { el.classList.remove('active'); });
            }
            activeSpyId = nextId;
            if (spyMap[activeSpyId]) {
              spyMap[activeSpyId].forEach(function (el) { el.classList.add('active'); });
            }
          }
          break;
        }
      }
    }, { rootMargin: '-15% 0px -75% 0px' });

    headings.forEach(function (h) { obs.observe(h); });
  }

  formatButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      activeFormat = btn.dataset.format || 'all';
      formatButtons.forEach(function (b) {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      applyFilters();
    });
  });

  if (searchInput) {
    searchInput.addEventListener('input', function () {
      activeQuery = searchInput.value.trim().toLowerCase();
      if (clearBtn) clearBtn.classList.toggle('visible', activeQuery.length > 0);
      if (kbdHint) kbdHint.style.display = activeQuery.length > 0 ? 'none' : '';
      scheduleFilter();
    });
  }

  if (clearBtn && searchInput) {
    clearBtn.addEventListener('click', function () {
      searchInput.value = '';
      activeQuery = '';
      clearBtn.classList.remove('visible');
      if (kbdHint) kbdHint.style.display = '';
      searchInput.focus();
      applyFilters();
    });
  }

  document.addEventListener('keydown', function (e) {
    if (
      (e.key === '/' && document.activeElement !== searchInput && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) ||
      ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')
    ) {
      e.preventDefault();
      if (searchInput) searchInput.focus();
    } else if (e.key === 'Escape' && document.activeElement === searchInput) {
      searchInput.value = '';
      activeQuery = '';
      if (clearBtn) clearBtn.classList.remove('visible');
      if (kbdHint) kbdHint.style.display = '';
      searchInput.blur();
      applyFilters();
    }
  });

  buildInitialDom();
  setupScrollSpy();
})();

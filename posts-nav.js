/* Post page navigation chrome. Every block is independently guarded so a
   failure in one feature cannot take down the others or the page. */
(function () {
  'use strict';

  var STORAGE_KEY = 'postsSidebarCollapsed';
  var WIDE = 1280;

  function readCollapsed() {
    try {
      var stored = localStorage.getItem(STORAGE_KEY);
      if (stored === '1') return true;
      if (stored === '0') return false;
    } catch (e) { /* private mode — fall through to the default */ }
    return window.innerWidth < WIDE;
  }

  function writeCollapsed(value) {
    try { localStorage.setItem(STORAGE_KEY, value ? '1' : '0'); } catch (e) { /* ignore */ }
  }

  // ── sidebar collapse ────────────────────────────────────────────
  try {
    var shell = document.querySelector('.post-shell');
    var chev = document.getElementById('post-chev');
    var scrim = document.getElementById('post-scrim');

    if (shell && chev) {
      var narrow = function () { return window.innerWidth < WIDE; };

      if (scrim) scrim.hidden = false;

      var sync = function () {
        var open = narrow() ? shell.classList.contains('is-open')
                            : !shell.classList.contains('is-collapsed');
        chev.innerHTML = open ? '&lsaquo;' : '&rsaquo;';
        chev.setAttribute('aria-expanded', String(open));
        if (scrim) scrim.setAttribute('aria-hidden', String(!(narrow() && shell.classList.contains('is-open'))));
      };

      if (readCollapsed()) {
        shell.classList.add('is-no-anim', 'is-collapsed');
        requestAnimationFrame(function () {
          requestAnimationFrame(function () { shell.classList.remove('is-no-anim'); });
        });
      }

      chev.addEventListener('click', function () {
        if (narrow()) {
          shell.classList.toggle('is-open');
        } else {
          shell.classList.toggle('is-collapsed');
          writeCollapsed(shell.classList.contains('is-collapsed'));
        }
        sync();
      });

      if (scrim) scrim.addEventListener('click', function () {
        shell.classList.remove('is-open');
        sync();
      });

      window.addEventListener('resize', sync);
      sync();
    }
  } catch (e) { /* sidebar unavailable — page still reads fine */ }

  // ── sidebar category accordions ─────────────────────────────────
  try {
    var groups = document.querySelectorAll('.post-side-group');
    var hasOpen = document.querySelector('.post-side-group.is-open');
    var allCount = (window.POSTS || []).length;

    // On listing page (no current post), open all categories when the library is small
    if (!hasOpen && groups.length && allCount <= 8) {
      Array.prototype.forEach.call(groups, function (g) {
        g.classList.add('is-open');
        var b = g.querySelector('.post-side-cat');
        if (b) b.setAttribute('aria-expanded', 'true');
      });
    }

    Array.prototype.forEach.call(groups, function (group) {
      var button = group.querySelector('.post-side-cat');
      if (!button) return;
      button.addEventListener('click', function () {
        var wasOpen = group.classList.contains('is-open');
        Array.prototype.forEach.call(groups, function (g) {
          g.classList.remove('is-open');
          var b = g.querySelector('.post-side-cat');
          if (b) b.setAttribute('aria-expanded', 'false');
        });
        if (!wasOpen) {
          group.classList.add('is-open');
          button.setAttribute('aria-expanded', 'true');
        }
      });
    });

    // Nested series sub-accordions inside categories
    var seriesGroups = document.querySelectorAll('.post-side-series');
    Array.prototype.forEach.call(seriesGroups, function (series) {
      var head = series.querySelector('.post-side-series-head');
      if (!head) return;
      head.addEventListener('click', function () {
        var nowOpen = series.classList.toggle('is-open');
        head.setAttribute('aria-expanded', String(nowOpen));
      });
    });
  } catch (e) { /* accordions unavailable — links still render */ }

  // ── TOC scroll-spy ──────────────────────────────────────────────
  try {
    var tocLinks = document.querySelectorAll('.post-toc-link');
    var barCurrent = document.getElementById('sheet-current');

    if (tocLinks.length && 'IntersectionObserver' in window) {
      var byId = {};
      Array.prototype.forEach.call(tocLinks, function (link) {
        byId[link.getAttribute('href').slice(1)] = link;
      });

      var headings = Object.keys(byId)
        .map(function (id) { return document.getElementById(id); })
        .filter(Boolean);

      var setActive = function (id) {
        Array.prototype.forEach.call(tocLinks, function (l) { l.classList.remove('is-active'); });
        var link = byId[id];
        if (!link) return;
        link.classList.add('is-active');
        if (barCurrent) barCurrent.textContent = link.textContent;
      };

      var visible = new Set();
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        });
        // Pick the earliest heading currently on screen; if none, the last one passed.
        var current = headings.filter(function (h) { return visible.has(h.id); })[0];
        if (!current) {
          var passed = headings.filter(function (h) { return h.getBoundingClientRect().top < 120; });
          current = passed[passed.length - 1];
        }
        if (current) setActive(current.id);
      }, { rootMargin: '-88px 0px -70% 0px', threshold: 0 });

      headings.forEach(function (h) { observer.observe(h); });
      if (headings.length) setActive(headings[0].id);
    }
  } catch (e) { /* scroll-spy unavailable — TOC links still work as anchors */ }

  // ── mobile bottom sheet ─────────────────────────────────────────
  try {
    var bar = document.getElementById('sheet-bar');
    var sheet = document.getElementById('post-sheet');
    var sheetScrim = document.getElementById('sheet-scrim');
    var segSections = document.getElementById('seg-sections');
    var segPosts = document.getElementById('seg-posts');
    var filterWrap = document.getElementById('sheet-filter');
    var filterInput = document.getElementById('sheet-filter-input');
    var scrollArea = document.getElementById('sheet-scroll');

    if (bar && sheet && scrollArea) {
      var EXPAND_ALL_MAX = 8;   // at or below this, every category starts open
      var FILTER_MIN = 12;      // above this, the filter box appears
      var tab = 'sections';
      var openCat = null;
      var allPosts = window.POSTS || [];
      var allCats = window.POST_CATEGORIES || [];
      var currentUrl = location.pathname.split('/').pop();
      var currentCat = (allPosts.filter(function (p) { return p.url === currentUrl; })[0] || {}).category || null;

      var escapeHtml = function (s) {
        return String(s).replace(/[&<>"]/g, function (c) {
          return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
        });
      };

      var renderSections = function () {
        var links = document.querySelectorAll('.post-toc-link');
        if (!links.length) return '<div class="sheet-empty">No sections in this post.</div>';
        return Array.prototype.map.call(links, function (l) {
          var lvl = l.classList.contains('post-toc-l3') ? ' lvl3' : '';
          var active = l.classList.contains('is-active') ? ' is-active' : '';
          return '<a class="sheet-sec' + lvl + active + '" href="' + l.getAttribute('href') + '">'
            + escapeHtml(l.textContent) + '</a>';
        }).join('');
      };

      var renderPosts = function (query) {
        var q = (query || '').trim().toLowerCase();
        var expandAll = allPosts.length <= EXPAND_ALL_MAX;
        var html = '';
        var matched = 0;

        allCats.forEach(function (cat) {
          var inCat = allPosts.filter(function (p) {
            return p.category === cat.dir && (!q || p.title.toLowerCase().indexOf(q) !== -1);
          });
          if (!inCat.length) return;
          matched += inCat.length;
          var open = q ? true : (openCat === null ? (expandAll || cat.dir === currentCat) : openCat === cat.dir);
          html += '<div class="sheet-group' + (open ? ' is-open' : '') + '" data-cat="' + cat.dir + '">'
            + '<button type="button" class="sheet-cat" aria-expanded="' + open + '">'
            + '<span class="sheet-cat-caret">&#9656;</span>'
            + '<span class="sheet-cat-name">' + escapeHtml(cat.name) + '</span>'
            + '<span class="sheet-cat-count">' + inCat.length + '</span></button>'
            + '<div class="sheet-list">'
            + inCat.map(function (p) {
                return '<a class="sheet-post' + (p.url === currentUrl ? ' is-current' : '') + '" href="'
                  + p.url + '">' + escapeHtml(p.title) + '</a>';
              }).join('')
            + '</div></div>';
        });

        return matched ? html : '<div class="sheet-empty">No posts match that filter.</div>';
      };

      var render = function () {
        if (tab === 'sections') {
          if (filterWrap) filterWrap.hidden = true;
          scrollArea.innerHTML = renderSections();
        } else {
          if (filterWrap) filterWrap.hidden = allPosts.length <= FILTER_MIN;
          scrollArea.innerHTML = renderPosts(filterInput ? filterInput.value : '');
        }
      };

      var setOpen = function (open) {
        sheet.hidden = !open;
        if (sheetScrim) sheetScrim.hidden = !open;
        bar.setAttribute('aria-expanded', String(open));
        if (open) render();
      };

      bar.addEventListener('click', function () { setOpen(sheet.hidden); });
      if (sheetScrim) sheetScrim.addEventListener('click', function () { setOpen(false); });

      if (segSections) segSections.addEventListener('click', function () {
        tab = 'sections';
        segSections.classList.add('is-on');  segSections.setAttribute('aria-selected', 'true');
        if (segPosts) { segPosts.classList.remove('is-on'); segPosts.setAttribute('aria-selected', 'false'); }
        render();
      });

      if (segPosts) segPosts.addEventListener('click', function () {
        tab = 'posts';
        segPosts.classList.add('is-on');  segPosts.setAttribute('aria-selected', 'true');
        if (segSections) { segSections.classList.remove('is-on'); segSections.setAttribute('aria-selected', 'false'); }
        render();
      });

      if (filterInput) filterInput.addEventListener('input', function () { render(); });

      scrollArea.addEventListener('click', function (event) {
        var catBtn = event.target.closest ? event.target.closest('.sheet-cat') : null;
        if (catBtn) {
          var group = catBtn.parentNode;
          openCat = group.classList.contains('is-open') ? '' : group.getAttribute('data-cat');
          render();
          return;
        }
        if (event.target.closest && event.target.closest('.sheet-sec')) setOpen(false);
      });

      setOpen(false);
    }
  } catch (e) { /* sheet unavailable — nav still reachable via the listing page */ }

  // ── synced code tabs (e.g. Databricks | Snowflake) ──────────────
  try {
    var tabGroups = document.querySelectorAll('.code-tabs');
    if (tabGroups.length) {
      var activateGroup = function (groupName, tabId, save) {
        var matching = document.querySelectorAll('.code-tabs[data-tab-group="' + groupName + '"]');
        Array.prototype.forEach.call(matching, function (box) {
          var btns = box.querySelectorAll('.code-tab');
          var panels = box.querySelectorAll('.code-tab-panel');
          Array.prototype.forEach.call(btns, function (b) {
            var on = b.getAttribute('data-tab') === tabId;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-selected', String(on));
          });
          Array.prototype.forEach.call(panels, function (p) {
            var on = p.getAttribute('data-tab-panel') === tabId;
            p.classList.toggle('is-active', on);
            p.hidden = !on;
          });
        });
        if (save) {
          try { localStorage.setItem('postCodeTab:' + groupName, tabId); } catch (e) { /* ignore */ }
        }
      };

      var seenGroups = {};
      Array.prototype.forEach.call(tabGroups, function (box) {
        var groupName = box.getAttribute('data-tab-group') || 'default';
        box.addEventListener('click', function (event) {
          var btn = event.target.closest ? event.target.closest('.code-tab') : null;
          if (!btn) return;
          activateGroup(groupName, btn.getAttribute('data-tab'), true);
        });
        if (!seenGroups[groupName]) {
          seenGroups[groupName] = true;
          try {
            var saved = localStorage.getItem('postCodeTab:' + groupName);
            if (saved && box.querySelector('.code-tab[data-tab="' + saved + '"]')) {
              activateGroup(groupName, saved, false);
            }
          } catch (e) { /* ignore */ }
        }
      });
    }
  } catch (e) { /* tabs unavailable — default tab still visible */ }
}());

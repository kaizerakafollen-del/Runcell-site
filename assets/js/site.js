/* =========================================================================
   site.js — общее для всех страниц сайта:
     • initTheme   — кнопка светлой и тёмной темы (выбор помнит localStorage);
     • initNews    — фильтр новостей по темам;
     • initEvents  — список событий с поиском и фильтрами;
     • initHelpToc — подсветка пункта оглавления на странице помощи.
   Каждая часть сама проверяет, есть ли на странице её элементы.
   ========================================================================= */

(function () {
  'use strict';

  var root = document.documentElement;

  /* ---- Тема ---------------------------------------------------------------- */
  function initTheme() {
    var btn = document.getElementById('themeBtn');
    if (!btn) return;
    function sync() {
      var light = root.getAttribute('data-theme') === 'light';
      btn.setAttribute('aria-label', light ? btn.dataset.labelDark : btn.dataset.labelLight);
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', light ? '#F6F7F5' : '#0B0D0F');
    }
    btn.addEventListener('click', function () {
      var light = root.getAttribute('data-theme') !== 'light';
      if (light) root.setAttribute('data-theme', 'light');
      else root.removeAttribute('data-theme');
      try { localStorage.setItem('rc-theme', light ? 'light' : 'dark'); } catch (e) {}
      sync();
    });
    sync();
  }

  /* ---- Кнопки-фильтры: одна нажата из группы ------------------------------ */
  function press(group, btn) {
    group.querySelectorAll('.chip').forEach(function (b) {
      b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
    });
  }

  /* ---- Новости ------------------------------------------------------------- */
  function initNews() {
    var group = document.querySelector('[data-filter="news"]');
    if (!group) return;
    var items = document.querySelectorAll('.news-item');
    group.addEventListener('click', function (e) {
      var btn = e.target.closest('.chip');
      if (!btn) return;
      press(group, btn);
      var tag = btn.dataset.tag;
      items.forEach(function (li) { li.hidden = tag !== 'all' && li.dataset.tag !== tag; });
    });
  }

  /* ---- События --------------------------------------------------------------

     Данные — /assets/data/events.json, массив:
       { "title": {"en","ru"}, "summary": {"en","ru"}, "mode": "capture"|"hunt",
         "city": {"en","ru"}, "country": {"en","ru"},
         "starts": "2026-12-05", "ends": "2026-12-19",
         "players": 412, "prize": {"en","ru"} }
     Статус считается по датам: до старта — набор, между датами — идёт,
     после конца — прошло. Прошедшие старше 30 дней не показываем. */
  function initEvents() {
    var box = document.getElementById('eventList');
    if (!box) return;
    var d = box.dataset, lang = d.lang;
    var filters = box.querySelector('.filters');
    var q = box.querySelector('#evq'), sel = box.querySelector('#evc');
    var cityBox = box.querySelector('[data-role="city"]'), phaseBox = box.querySelector('[data-role="phase"]');
    var grid = box.querySelector('.ev-grid'), count = box.querySelector('.count');
    var empty = box.querySelector('.empty');
    var state = { q: '', country: '', city: '', phase: '' };
    var all = [];

    function txt(v) { return v && typeof v === 'object' ? (v[lang] || v.en || '') : (v || ''); }
    function day(s) { return new Date(s + 'T00:00:00'); }
    function phaseOf(e) {
      var now = new Date(), start = day(e.starts), end = day(e.ends);
      end.setDate(end.getDate() + 1);
      if (now < start) return 'soon';
      if (now < end) return 'live';
      return 'done';
    }
    function plural(n) {
      if (lang !== 'ru') return n === 1 ? d.one : d.few;
      var m10 = n % 10, m100 = n % 100;
      if (m10 === 1 && m100 !== 11) return d.one;
      if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return d.few;
      return d.many;
    }
    function fmt(s) {
      return day(s).toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'short' });
    }
    function el(tag, cls, text) {
      var x = document.createElement(tag);
      if (cls) x.className = cls;
      if (text != null) x.textContent = text;
      return x;
    }
    function chips(boxEl, values, key, labels) {
      boxEl.replaceChildren();
      values.forEach(function (v) {
        var b = el('button', 'chip', labels[v] || v);
        b.type = 'button';
        b.setAttribute('aria-pressed', state[key] === v ? 'true' : 'false');
        b.addEventListener('click', function () { state[key] = v; if (key === 'country') state.city = ''; render(); });
        boxEl.appendChild(b);
      });
    }
    function card(e) {
      var c = el('article', 'ev');
      var top = el('div', 'ev-top');
      top.appendChild(el('span', 'ev-mode', d[e.mode] || e.mode));
      top.appendChild(el('span', 'ev-phase ev-phase--' + e.phase, d[e.phase]));
      c.appendChild(top);
      c.appendChild(el('h2', '', txt(e.title)));
      c.appendChild(el('div', 'ev-place', txt(e.city) + ', ' + txt(e.country)));
      if (e.summary) c.appendChild(el('p', '', txt(e.summary)));
      var facts = el('div', 'ev-facts');
      facts.appendChild(el('span', '', fmt(e.starts) + ' – ' + fmt(e.ends)));
      if (e.players) facts.appendChild(el('span', '', e.players + ' ' + d.players));
      if (e.prize) facts.appendChild(el('span', '', d.prize + ': ' + txt(e.prize)));
      c.appendChild(facts);
      var a = el('a', '', d.join);
      a.href = 'https://apps.apple.com/app/id6789668249';
      c.appendChild(a);
      return c;
    }
    function render() {
      var countries = [];
      all.forEach(function (e) { var c = txt(e.country); if (countries.indexOf(c) < 0) countries.push(c); });
      countries.sort();
      sel.replaceChildren();
      [''].concat(countries).forEach(function (c) {
        var o = el('option', '', c || d.allCountries);
        o.value = c;
        if (c === state.country) o.selected = true;
        sel.appendChild(o);
      });
      var inCountry = all.filter(function (e) { return !state.country || txt(e.country) === state.country; });
      var cities = [];
      inCountry.forEach(function (e) { var c = txt(e.city); if (cities.indexOf(c) < 0) cities.push(c); });
      cities.sort();
      chips(cityBox, [''].concat(cities), 'city', { '': d.all });
      chips(phaseBox, ['', 'live', 'soon', 'done'], 'phase', { '': d.all, live: d.live, soon: d.soon, done: d.done });

      var term = state.q.trim().toLowerCase();
      var list = inCountry.filter(function (e) {
        if (state.city && txt(e.city) !== state.city) return false;
        if (state.phase && e.phase !== state.phase) return false;
        if (!term) return true;
        var hay = [e.city.en, e.city.ru, e.country.en, e.country.ru, txt(e.title)].join(' ').toLowerCase();
        return hay.indexOf(term) >= 0;
      });
      grid.replaceChildren.apply(grid, list.map(card));
      count.textContent = list.length + ' ' + plural(list.length);
      empty.hidden = list.length > 0;
      empty.querySelector('.empty-all').hidden = all.length > 0;
      empty.querySelector('.empty-filter').hidden = all.length === 0;
    }

    q.addEventListener('input', function () { state.q = q.value; render(); });
    sel.addEventListener('change', function () { state.country = sel.value; state.city = ''; render(); });

    fetch(d.src, { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : []; })
      .catch(function () { return []; })
      .then(function (data) {
        var order = { live: 0, soon: 1, done: 2 }, monthAgo = new Date();
        monthAgo.setDate(monthAgo.getDate() - 30);
        all = (Array.isArray(data) ? data : []).filter(function (e) {
          return e && e.starts && e.ends && e.city && e.country && day(e.ends) >= monthAgo;
        }).map(function (e) { e.phase = phaseOf(e); return e; });
        all.sort(function (a, b) { return order[a.phase] - order[b.phase] || day(a.starts) - day(b.starts); });
        filters.hidden = all.length === 0;
        count.hidden = all.length === 0;
        render();
      });
  }

  /* ---- Оглавление помощи --------------------------------------------------- */
  function initHelpToc() {
    var links = document.querySelectorAll('.help-toc a');
    if (!links.length || !('IntersectionObserver' in window)) return;
    var byId = {};
    links.forEach(function (a) { byId[a.hash.slice(1)] = a; });
    var obs = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        links.forEach(function (a) { a.removeAttribute('aria-current'); });
        var a = byId[en.target.id];
        if (a) a.setAttribute('aria-current', 'true');
      });
    }, { rootMargin: '-84px 0px -65% 0px' });
    document.querySelectorAll('.guide').forEach(function (s) { obs.observe(s); });
  }

  initTheme();
  initNews();
  initEvents();
  initHelpToc();
})();

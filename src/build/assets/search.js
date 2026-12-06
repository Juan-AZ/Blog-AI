// src/build/assets/search.js
// Buscador del lado del cliente: descarga un índice JSON estático y filtra sin servidor.
// Solo usa textContent (nunca innerHTML), así que no hay riesgo de XSS con la consulta.
(function () {
  'use strict';
  var form = document.getElementById('search-form');
  var input = document.getElementById('q');
  var list = document.getElementById('results');
  var status = document.getElementById('search-status');
  if (!form || !input || !list || !status) return;

  var index = null;
  // Textos según el idioma de la página (<html lang>).
  var ES = (document.documentElement.getAttribute('lang') || '').slice(0, 2) === 'es';
  // El índice está junto a la raíz del sitio, que puede no ser la del dominio
  // (por ejemplo https://usuario.github.io/Blog-AI/). Se calcula desde la URL de este script.
  var script = document.currentScript;
  var indexUrl = script && script.src ? new URL('../search-index.json', script.src).href : '/search-index.json';

  function norm(s) {
    return String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function loadIndex() {
    if (index) return Promise.resolve(index);
    return fetch(indexUrl, { credentials: 'omit' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) {
        index = Array.isArray(data) ? data : [];
        index.forEach(function (d) {
          d._t = norm(d.t);
          d._e = norm(d.e);
          d._k = norm((d.k || []).join(' ') + ' ' + (d.c || ''));
        });
        return index;
      });
  }

  function search(q) {
    var terms = norm(q).split(/\s+/).filter(function (t) { return t.length > 1; });
    if (!terms.length) return [];
    return index
      .map(function (d) {
        var score = 0;
        for (var i = 0; i < terms.length; i++) {
          var t = terms[i];
          var hit = false;
          if (d._t.indexOf(t) !== -1) { score += 5; hit = true; }
          if (d._k.indexOf(t) !== -1) { score += 3; hit = true; }
          if (d._e.indexOf(t) !== -1) { score += 1; hit = true; }
          if (!hit) return null;
        }
        return { d: d, s: score };
      })
      .filter(Boolean)
      .sort(function (a, b) { return b.s - a.s || (b.d.p > a.d.p ? 1 : -1); })
      .slice(0, 50)
      .map(function (x) { return x.d; });
  }

  function render(q, results) {
    while (list.firstChild) list.removeChild(list.firstChild);
    status.textContent = !q ? '' : ES
      ? results.length + ' resultado' + (results.length === 1 ? '' : 's') + ' para «' + q + '»'
      : results.length + ' result' + (results.length === 1 ? '' : 's') + ' for “' + q + '”';
    results.forEach(function (d) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = d.u;
      a.textContent = d.t;
      var p = document.createElement('p');
      p.textContent = d.e;
      var meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = (d.c || '') + (d.f ? ' · ' + d.f : '');
      li.appendChild(a);
      li.appendChild(meta);
      li.appendChild(p);
      list.appendChild(li);
    });
  }

  function run(q) {
    if (!q) { render('', []); return; }
    status.textContent = ES ? 'Buscando…' : 'Searching…';
    loadIndex()
      .then(function () { render(q, search(q)); })
      .catch(function () { status.textContent = ES ? 'No se pudo cargar el buscador. Inténtalo de nuevo.' : 'Search could not be loaded. Please try again.'; });
  }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var q = input.value.trim().slice(0, 100);
    var url = new URL(window.location.href);
    url.searchParams.set('q', q);
    window.history.replaceState(null, '', url.pathname + url.search);
    run(q);
  });

  var initial = (new URLSearchParams(window.location.search).get('q') || '').slice(0, 100);
  input.value = initial;
  run(initial);
})();

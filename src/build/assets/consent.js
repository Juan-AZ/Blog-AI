// src/build/assets/consent.js
// Consentimiento de cookies y almacenamiento (RGPD, LSSI-CE y Guía de cookies de la AEPD):
//  - Primera capa con «Aceptar», «Rechazar» y «Configurar» con el mismo peso visual.
//  - Nada opcional se guarda ni se mide en detalle antes de aceptar; rechazar es tan fácil como aceptar.
//  - La elección se guarda solo en este navegador (gt-consent) durante 13 meses y se puede cambiar en
//    cualquier momento con el enlace «Configurar cookies» del pie.
//  - Avisa a gt.js con el evento "gt:consent" para que active o desactive la medición detallada.
(function () {
  'use strict';
  var KEY = 'gt-consent';
  var VERSION = 1;
  var MAX_AGE_MS = 395 * 24 * 3600 * 1000; // 13 meses

  function read() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (!raw) return null;
      var c = JSON.parse(raw);
      if (!c || c.v !== VERSION || typeof c.at !== 'number' || Date.now() - c.at > MAX_AGE_MS) return null;
      return { stats: c.stats === true, at: c.at };
    } catch (e) {
      return null;
    }
  }

  function save(stats) {
    var choice = { v: VERSION, stats: Boolean(stats), at: Date.now() };
    try {
      window.localStorage.setItem(KEY, JSON.stringify(choice));
    } catch (e) {
      // Sin almacenamiento: la elección vale solo para esta página.
    }
    window.gtConsent = { stats: choice.stats, decided: true };
    try {
      document.dispatchEvent(new CustomEvent('gt:consent', { detail: { stats: choice.stats, changed: true } }));
    } catch (e) {
      // Navegador muy antiguo: gt.js leerá la elección en la próxima página.
    }
  }

  var current = read();
  window.gtConsent = { stats: Boolean(current && current.stats), decided: Boolean(current) };

  function init() {
    var banner = document.getElementById('cookie-banner');
    if (!banner) return;
    var prefs = document.getElementById('cookie-prefs');
    var statsBox = document.getElementById('cookie-stats');

    function show(withPrefs) {
      banner.hidden = false;
      if (prefs) prefs.hidden = !withPrefs;
      if (statsBox) statsBox.checked = Boolean(window.gtConsent.stats);
      var first = banner.querySelector('button');
      if (first && withPrefs) first.focus();
    }

    function hide() {
      banner.hidden = true;
    }

    banner.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('button[data-consent]') : null;
      if (!btn) return;
      var action = btn.getAttribute('data-consent');
      if (action === 'accept') {
        save(true);
        hide();
      } else if (action === 'reject') {
        save(false);
        hide();
      } else if (action === 'settings') {
        show(true);
      } else if (action === 'save') {
        save(Boolean(statsBox && statsBox.checked));
        hide();
      }
    });

    document.addEventListener('click', function (ev) {
      var link = ev.target && ev.target.closest ? ev.target.closest('[data-cookie-settings]') : null;
      if (!link) return;
      ev.preventDefault();
      show(true);
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !banner.hidden && window.gtConsent.decided) hide();
    });

    if (!window.gtConsent.decided) show(false);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

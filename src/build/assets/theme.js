// src/build/assets/theme.js
// Tema claro / oscuro / sistema y botón «Copiar enlace». Se carga en <head> sin defer
// para fijar el tema antes de pintar (sin parpadeo). Sin JS, la web sigue el tema del sistema.
(function () {
  'use strict';
  var KEY = 'gt-mode';
  var root = document.documentElement;
  root.classList.add('js');

  function read() {
    try { return localStorage.getItem(KEY) || 'system'; } catch (e) { return 'system'; }
  }

  function apply(mode) {
    if (mode !== 'light' && mode !== 'dark') mode = 'system';
    if (mode === 'system') root.removeAttribute('data-mode');
    else root.setAttribute('data-mode', mode);
    var btns = document.querySelectorAll('[data-set-mode]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-pressed', String(btns[i].getAttribute('data-set-mode') === mode));
    }
    return mode;
  }

  function save(mode) {
    try { localStorage.setItem(KEY, mode); } catch (e) { /* sin almacenamiento: solo esta visita */ }
  }

  function toast(msg) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.classList.remove('on'); }, 1800);
  }

  // Textos según el idioma de la página (<html lang>).
  var ES = (document.documentElement.getAttribute('lang') || '').slice(0, 2) === 'es';
  var MSG = ES
    ? { ok: 'Enlace copiado', fail: 'No se ha podido copiar', manual: 'Copia el enlace desde la barra de direcciones' }
    : { ok: 'Link copied', fail: 'Could not copy the link', manual: 'Copy the link from the address bar' };

  function copyLink(btn) {
    var url = btn.getAttribute('data-url') || location.href;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(
        function () { toast(MSG.ok); },
        function () { toast(MSG.fail); }
      );
    } else {
      toast(MSG.manual);
    }
  }

  apply(read());

  document.addEventListener('DOMContentLoaded', function () {
    apply(read());
    document.addEventListener('click', function (ev) {
      var target = ev.target && ev.target.closest ? ev.target : null;
      if (!target) return;
      var b = target.closest('[data-set-mode]');
      if (b) { save(apply(b.getAttribute('data-set-mode'))); return; }
      var c = target.closest('[data-copy]');
      if (c) { ev.preventDefault(); copyLink(c); }
    });
  });
})();

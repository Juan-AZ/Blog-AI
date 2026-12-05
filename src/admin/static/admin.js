// src/admin/static/admin.js
// Mejoras de usabilidad del panel (sin dependencias). Nunca usa innerHTML con datos.
(function () {
  'use strict';

  function slugify(text) {
    return String(text || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80)
      .replace(/-+$/g, '');
  }

  // Slug automático mientras el usuario no lo edite a mano.
  var source = document.querySelector('[data-slug-source]');
  var target = document.querySelector('[data-slug-target]');
  if (source && target) {
    var manual = target.value.length > 0;
    target.addEventListener('input', function () { manual = target.value.length > 0; });
    source.addEventListener('input', function () { if (!manual) target.value = slugify(source.value); });
  }

  // Contadores de caracteres.
  Array.prototype.forEach.call(document.querySelectorAll('[data-counter]'), function (el) {
    var limit = parseInt(el.getAttribute('data-counter'), 10);
    var label = el.closest('label');
    if (!label || !limit) return;
    var span = document.createElement('span');
    span.className = 'counter';
    label.insertBefore(span, label.firstChild);
    function update() {
      span.textContent = el.value.length + '/' + limit;
      span.classList.toggle('over', el.value.length > limit);
    }
    el.addEventListener('input', update);
    update();
  });

  // Confirmación antes de acciones destructivas.
  Array.prototype.forEach.call(document.querySelectorAll('form.confirm'), function (form) {
    form.addEventListener('submit', function (ev) {
      if (!window.confirm(form.getAttribute('data-confirm') || '¿Seguro?')) ev.preventDefault();
    });
  });
})();

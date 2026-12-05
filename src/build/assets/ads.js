// src/build/assets/ads.js
// Solo se carga con la cuenta de AdSense aprobada (site.json → ads.enabled = true).
//  - Rellena los huecos <ins class="adsbygoogle"> que haya en la página.
//  - El consentimiento de anuncios en la UE lo pide el mensaje certificado de Google (TCF), que carga
//    el propio adsbygoogle.js cuando está creado en AdSense → Privacidad y mensajes.
//  - El enlace «Configurar cookies» del pie reabre ese mensaje para cambiar la elección. Si el mensaje
//    no está disponible (por ejemplo, por un bloqueador), el enlace lleva a la política de cookies.
(function () {
  'use strict';

  window.googlefc = window.googlefc || {};
  window.googlefc.callbackQueue = window.googlefc.callbackQueue || [];

  function fillSlots() {
    var slots = document.querySelectorAll('ins.adsbygoogle');
    for (var i = 0; i < slots.length; i += 1) {
      if (slots[i].getAttribute('data-gt-filled')) continue;
      slots[i].setAttribute('data-gt-filled', '1');
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch (e) {
        // Un hueco que no se rellena no debe romper la página.
      }
    }
  }

  document.addEventListener('click', function (ev) {
    var link = ev.target && ev.target.closest ? ev.target.closest('[data-cookie-settings]') : null;
    if (!link) return;
    // Sin el mensaje de Google cargado, se deja que el enlace abra /cookies/.
    if (typeof window.__tcfapi !== 'function') return;
    ev.preventDefault();
    try {
      window.googlefc.callbackQueue.push(function () {
        if (typeof window.googlefc.showRevocationMessage === 'function') window.googlefc.showRevocationMessage();
      });
    } catch (e) {
      window.location.href = link.getAttribute('href') || '/cookies/';
    }
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fillSlots);
  else fillSlots();
})();

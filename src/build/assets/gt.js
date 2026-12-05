// src/build/assets/gt.js
// Medición propia de GoTrends, ligera y en dos niveles según el consentimiento (consent.js):
//  - Básica, sin consentimiento: solo el recuento agregado de visitas (página, procedencia y UTM) y los 404,
//    sin guardar ni leer nada en el navegador. Se puede apagar con analytics.basicWithoutConsent=false.
//  - Detallada, solo si el visitante acepta «Estadísticas»: sesiones, usuarios nuevos y recurrentes,
//    interacción, lectura, clics y velocidad (estilo GA4). Guarda gt-u (localStorage) y gt-s (sessionStorage).
// Eventos que envía a GoatCounter (rutas agregadas, sin identificadores):
//   sesion/<nuevo|recurrente>/<fuente>/<medio>/<entrada>   inicio de sesión (30 min sin actividad = nueva)
//   sesion-activa/<fuente>/<medio>        sesión con interacción (10 s visibles o 2+ páginas)
//   sesion-paso/<n>                       la sesión llega a 2, 3, 5 o 10 páginas
//   usuario-dia/<nuevo|recurrente>        usuario activo hoy (una vez al día)
//   usuario-mes/<nuevo|recurrente>        usuario activo este mes (una vez al mes)
//   consentimiento/<acepta|rechaza>       elección en el aviso de cookies
//   lectura/<slug>/s<scroll>/t<tiempo>  cuánto se lee cada artículo (un evento por visita, al salir)
//   compartir/<red>/<slug>              clic en un botón de compartir
//   red/<origen>/<slug>/<variante>      llegada desde una red social con UTM
//   titular/<slug>/<a|b>                clic en una tarjeta con titular en prueba A/B
//   relacionado/<slug>                  clic en «También te puede interesar»
//   salida/<dominio>                    clic hacia una fuente externa
//   buscar/<términos>                   búsqueda interna
//   404/<ruta>                          página no encontrada
//   vitales/lcp-<x>/cls-<x>/inp-<x>     velocidad real (muestra del 25 % de visitas)
// Si algo falla, el script se calla: nunca rompe la página.
(function () {
  'use strict';
  try {
    var script = document.currentScript;
    if (!script || !script.src) return;
    var endpoint = script.getAttribute('data-gc') || '';
    if (!/^https:\/\/[a-z0-9-]+\.goatcounter\.com\/count$/.test(endpoint)) return;
    var vitalsRate = Math.min(1, Math.max(0, Number(script.getAttribute('data-vitals')) || 0));
    var basicAllowed = script.getAttribute('data-basic') !== '0';
    // Raíz del sitio (p. ej. "/Blog-AI" en GitHub Pages, "" en un dominio propio): se quita de las rutas
    // para que las estadísticas sigan siendo comparables al pasar a dominio propio.
    var base = new URL('..', script.src).pathname.replace(/\/+$/, '');
    var body = document.body;
    var pageType = (body && body.getAttribute('data-gt')) || 'page';
    var slug = (body && body.getAttribute('data-slug')) || '';

    function optedOut() {
      try {
        return window.localStorage.getItem('gt-no') === '1';
      } catch (e) {
        return false;
      }
    }

    function isBot() {
      try {
        return Boolean(navigator.webdriver) || /bot|crawl|spider|headless|lighthouse|preview/i.test(navigator.userAgent || '');
      } catch (e) {
        return true;
      }
    }

    var host = location.hostname;
    // Se respeta «Do Not Track» (lo anuncia la política de privacidad).
    var dnt = navigator.doNotTrack === '1' || window.doNotTrack === '1';
    var blocked = dnt || optedOut() || isBot() || location.protocol !== 'https:' || host === 'localhost' || host === '127.0.0.1';

    // ¿Ha aceptado el visitante las estadísticas detalladas? (lo fija consent.js antes de este script)
    function detailed() {
      return Boolean(window.gtConsent && window.gtConsent.stats);
    }

    function store(kind) {
      try {
        return kind === 'session' ? window.sessionStorage : window.localStorage;
      } catch (e) {
        return null;
      }
    }

    function clean(s, max) {
      return String(s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, max || 60);
    }

    function localPath() {
      var p = location.pathname;
      if (base && p.indexOf(base) === 0) p = p.slice(base.length);
      return p || '/';
    }

    function send(params) {
      if (blocked) return;
      try {
        var q = [];
        for (var k in params) {
          if (Object.prototype.hasOwnProperty.call(params, k) && params[k] !== undefined && params[k] !== '') {
            q.push(encodeURIComponent(k) + '=' + encodeURIComponent(params[k]));
          }
        }
        q.push('rnd=' + Math.random().toString(36).slice(2, 9));
        var url = endpoint + '?' + q.join('&');
        if (navigator.sendBeacon && navigator.sendBeacon(url)) return;
        var img = new Image();
        img.src = url;
      } catch (e) {
        // Sin medición antes que una página rota.
      }
    }

    // Eventos básicos (agregados, sin almacenamiento) y detallados (solo con consentimiento).
    function basicEvent(name) {
      if (!basicAllowed && !detailed()) return;
      send({ p: name.slice(0, 200), t: document.title.slice(0, 120), e: 'true' });
    }

    function event(name) {
      if (!detailed()) return;
      send({ p: name.slice(0, 200), t: document.title.slice(0, 120), e: 'true' });
    }

    var pageviewSent = false;

    function pageview() {
      if (pageType === 'panel' || pageviewSent) return;
      if (!basicAllowed && !detailed()) return;
      pageviewSent = true;
      if (pageType === '404') {
        basicEvent('404' + localPath().slice(0, 120));
        return;
      }
      var ref = document.referrer || '';
      try {
        if (ref && new URL(ref).host === location.host) ref = new URL(ref).pathname.replace(base, '') || '/';
      } catch (e) {
        ref = '';
      }
      send({
        p: localPath(),
        t: document.title.slice(0, 120),
        r: ref,
        q: location.search.slice(0, 300),
        s: detailed() ? [screen.width, screen.height, window.devicePixelRatio || 1].join(',') : '',
      });
    }

    // Fuente y medio de la sesión, como en GA4: UTM si hay; si no, según la web de procedencia.
    function sourceMedium() {
      try {
        var params = new URLSearchParams(location.search);
        var us = clean(params.get('utm_source'), 30);
        if (us) return { src: us, med: clean(params.get('utm_medium'), 20) || 'referral' };
        var ref = document.referrer ? new URL(document.referrer) : null;
        if (!ref || ref.host === location.host) return { src: 'direct', med: 'none' };
        var h = ref.hostname.replace(/^www\./, '').toLowerCase();
        var engine = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|yandex|brave|qwant|startpage|baidu)\./.exec(h);
        if (engine) return { src: h.indexOf('news.google') === 0 ? 'google-news' : engine[2], med: 'organic' };
        var NETS = { 't.co': 'x', 'x.com': 'x', 'twitter.com': 'x', 'facebook.com': 'facebook', 'fb.me': 'facebook', 'instagram.com': 'instagram', 'linkedin.com': 'linkedin', 'lnkd.in': 'linkedin', 't.me': 'telegram', 'telegram.org': 'telegram', 'whatsapp.com': 'whatsapp', 'wa.me': 'whatsapp', 'bsky.app': 'bluesky', 'reddit.com': 'reddit', 'youtube.com': 'youtube', 'tiktok.com': 'tiktok', 'threads.net': 'threads' };
        for (var domain in NETS) {
          if (h === domain || h.slice(-(domain.length + 1)) === '.' + domain) return { src: NETS[domain], med: 'social' };
        }
        if (/chatgpt|openai|perplexity|claude\.ai|gemini|copilot/.test(h)) return { src: clean(h, 30), med: 'ai' };
        return { src: clean(h, 30), med: 'referral' };
      } catch (e) {
        return { src: 'direct', med: 'none' };
      }
    }

    function todayKey() {
      var d = new Date();
      return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
    }

    // Sesiones y usuarios (solo con consentimiento). No se envía ningún identificador: solo recuentos.
    var session = null;

    function trackSession() {
      if (!detailed() || pageType === 'panel' || pageType === '404') return;
      var ss = store('session');
      var ls = store('local');
      var now = Date.now();
      try {
        session = ss ? JSON.parse(ss.getItem('gt-s') || 'null') : null;
      } catch (e) {
        session = null;
      }
      var user = null;
      try {
        user = ls ? JSON.parse(ls.getItem('gt-u') || 'null') : null;
      } catch (e) {
        user = null;
      }
      var isNewUser = !user;
      if (!user) user = { f: todayKey(), d: '', m: '' };
      var day = todayKey();
      var month = day.slice(0, day.lastIndexOf('-'));
      if (user.d !== day) event('usuario-dia/' + (isNewUser ? 'nuevo' : 'recurrente'));
      if (user.m !== month) event('usuario-mes/' + (isNewUser || user.f.indexOf(month + '-') === 0 ? 'nuevo' : 'recurrente'));
      user.d = day;
      user.m = month;
      if (!session || now - (session.last || 0) > 30 * 60 * 1000) {
        var sm = sourceMedium();
        session = { n: 1, src: sm.src, med: sm.med, engaged: false, last: now };
        var landing = pageType === 'article' ? 'articulo' : pageType;
        event('sesion/' + (isNewUser ? 'nuevo' : 'recurrente') + '/' + sm.src + '/' + sm.med + '/' + landing + (slug ? '-' + slug.slice(0, 60) : ''));
      } else {
        session.n += 1;
        session.last = now;
        if (session.n === 2 || session.n === 3 || session.n === 5 || session.n === 10) event('sesion-paso/' + session.n);
        if (session.n >= 2) markEngaged();
      }
      saveState(user);
    }

    function saveState(user) {
      try {
        if (session) store('session').setItem('gt-s', JSON.stringify(session));
        if (user) store('local').setItem('gt-u', JSON.stringify(user));
      } catch (e) {
        // Almacenamiento bloqueado: se mide solo esta página.
      }
    }

    function markEngaged() {
      if (!session || session.engaged || !detailed()) return;
      session.engaged = true;
      event('sesion-activa/' + session.src + '/' + session.med);
      saveState(null);
    }

    function forgetState() {
      try {
        store('local').removeItem('gt-u');
        store('session').removeItem('gt-s');
      } catch (e) {
        // Nada que borrar.
      }
      session = null;
    }

    // Llegadas con UTM desde redes (publicaciones automáticas y botones de compartir de los lectores).
    function utmLanding() {
      try {
        var params = new URLSearchParams(location.search);
        var src = clean(params.get('utm_source'), 30);
        if (!src) return;
        var content = clean(params.get('utm_content'), 20) || '-';
        var medium = clean(params.get('utm_medium'), 20) || '-';
        basicEvent('red/' + src + '/' + (slug || clean(localPath(), 80) || 'portada') + '/' + medium + '-' + content);
      } catch (e) {
        // URL rara: se ignora.
      }
    }

    // Titulares A/B en las tarjetas: cada tarjeta muestra al azar el titular A o el B.
    function headlines() {
      var links = document.querySelectorAll('a[data-ab]');
      for (var i = 0; i < links.length; i += 1) {
        var a = links[i];
        var alt = a.getAttribute('data-alt');
        var variant = alt && Math.random() < 0.5 ? 'b' : 'a';
        if (variant === 'b') a.textContent = alt;
        a.setAttribute('data-v', variant);
      }
    }

    function onClick(ev) {
      var a = ev.target && ev.target.closest ? ev.target.closest('a') : null;
      if (!a) return;
      try {
        if (a.hasAttribute('data-ab')) {
          event('titular/' + clean(a.getAttribute('data-ab'), 90) + '/' + (a.getAttribute('data-v') || 'a'));
          return;
        }
        if (a.hasAttribute('data-net')) {
          event('compartir/' + clean(a.getAttribute('data-net'), 20) + '/' + (slug || '-'));
          return;
        }
        if (a.closest('.related')) {
          var target = new URL(a.href, location.href).pathname.replace(base, '').replace(/^\/+|\/+$/g, '');
          event('relacionado/' + clean(target, 90));
          return;
        }
        var url = new URL(a.href, location.href);
        if (/^https?:$/.test(url.protocol) && url.host !== location.host) event('salida/' + clean(url.hostname.replace(/^www\./, ''), 60));
      } catch (e) {
        // Enlace sin URL válida.
      }
    }

    function onSearch(ev) {
      try {
        var input = ev.target && ev.target.querySelector ? ev.target.querySelector('input[name="q"]') : null;
        var term = clean(input && input.value, 40);
        if (term) event('buscar/' + term);
      } catch (e) {
        // Formulario inesperado.
      }
    }

    // Lectura: profundidad máxima de scroll y tiempo con la pestaña visible. Un único evento por visita.
    var maxScroll = 0;
    var visibleMs = 0;
    var visibleSince = document.visibilityState === 'visible' ? Date.now() : 0;
    var readingSent = false;

    function trackScroll() {
      var doc = document.documentElement;
      var content = document.querySelector('.article .content') || doc;
      var rect = content.getBoundingClientRect();
      var total = rect.height || 1;
      var seen = Math.min(total, Math.max(0, window.innerHeight - rect.top));
      var pct = Math.round((seen / total) * 100);
      if (pct > maxScroll) maxScroll = pct;
    }

    function bucketScroll(p) {
      return p >= 90 ? 's100' : p >= 75 ? 's75' : p >= 50 ? 's50' : p >= 25 ? 's25' : 's0';
    }

    function bucketTime(ms) {
      var s = ms / 1000;
      return s < 15 ? 't15' : s < 45 ? 't45' : s < 120 ? 't120' : s < 300 ? 't300' : 't300plus';
    }

    function sendReading() {
      if (readingSent || pageType !== 'article' || !slug) return;
      readingSent = true;
      if (visibleSince) visibleMs += Date.now() - visibleSince;
      visibleSince = 0;
      event('lectura/' + slug + '/' + bucketScroll(maxScroll) + '/' + bucketTime(visibleMs));
    }

    // Velocidad real (Core Web Vitals) en una muestra de visitas.
    var vitals = { lcp: 0, cls: 0, inp: 0 };
    var measureVitals = vitalsRate > 0 && Math.random() < vitalsRate && typeof PerformanceObserver === 'function';
    var vitalsSent = false;

    function observe(type, cb, opts) {
      try {
        var po = new PerformanceObserver(function (list) {
          list.getEntries().forEach(cb);
        });
        var o = { type: type, buffered: true };
        if (opts) for (var k in opts) o[k] = opts[k];
        po.observe(o);
      } catch (e) {
        // Navegador sin soporte para esta métrica.
      }
    }

    function rate(value, good, poor) {
      if (!value) return 'na';
      return value <= good ? 'good' : value <= poor ? 'ni' : 'poor';
    }

    function sendVitals() {
      if (!measureVitals || vitalsSent || pageType === 'panel') return;
      vitalsSent = true;
      event('vitales/lcp-' + rate(vitals.lcp, 2500, 4000) + '/cls-' + (vitals.lcp ? rate(vitals.cls || 0.0001, 0.1, 0.25) : 'na') + '/inp-' + rate(vitals.inp, 200, 500));
    }

    if (measureVitals) {
      observe('largest-contentful-paint', function (e) {
        vitals.lcp = e.startTime;
      });
      observe('layout-shift', function (e) {
        if (!e.hadRecentInput) vitals.cls += e.value;
      });
      observe('event', function (e) {
        if (e.duration > vitals.inp) vitals.inp = e.duration;
      }, { durationThreshold: 40 });
    }

    function onHide() {
      if (document.visibilityState === 'hidden') {
        sendReading();
        sendVitals();
      } else if (!visibleSince) {
        visibleSince = Date.now();
      }
    }

    // Botón del panel para que el dueño no cuente sus propias visitas (se guarda solo en su navegador).
    function ownerToggle() {
      var btn = document.getElementById('gt-optout');
      if (!btn) return;
      function label() {
        btn.textContent = optedOut() ? 'Tus visitas NO se cuentan en este navegador (pulsa para volver a contarlas)' : 'No contar mis visitas en este navegador';
      }
      label();
      btn.hidden = false;
      btn.addEventListener('click', function () {
        try {
          if (optedOut()) window.localStorage.removeItem('gt-no');
          else window.localStorage.setItem('gt-no', '1');
        } catch (e) {
          // Almacenamiento bloqueado por el navegador.
        }
        label();
      });
    }

    function begin() {
      pageview();
      utmLanding();
      trackSession();
      // GA4 considera «con interacción» una sesión con 10 s visibles.
      window.setTimeout(function () {
        if (document.visibilityState === 'visible') markEngaged();
      }, 10000);
    }

    // Cambio de consentimiento en esta misma página.
    document.addEventListener('gt:consent', function (ev) {
      var stats = Boolean(ev && ev.detail && ev.detail.stats);
      basicEvent('consentimiento/' + (stats ? 'acepta' : 'rechaza'));
      if (stats) begin();
      else forgetState();
    });

    function start() {
      ownerToggle();
      headlines();
      if (document.visibilityState === 'prerender') {
        document.addEventListener('visibilitychange', function once() {
          document.removeEventListener('visibilitychange', once);
          begin();
        });
      } else {
        begin();
      }
      document.addEventListener('click', onClick, true);
      var form = document.getElementById('search-form');
      if (form) form.addEventListener('submit', onSearch, true);
      if (pageType === 'article') {
        trackScroll();
        window.addEventListener('scroll', trackScroll, { passive: true });
      }
      document.addEventListener('visibilitychange', onHide);
      window.addEventListener('pagehide', function () {
        sendReading();
        sendVitals();
      });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  } catch (e) {
    // Nunca interrumpir la página por la medición.
  }
})();

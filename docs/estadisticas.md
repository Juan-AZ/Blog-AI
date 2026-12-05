# Estadísticas y experimentos automáticos

GoTrends mide todo lo posible **sin cookies, sin banner y gratis**, y usa los datos para decidir solo
qué funciona mejor. Juan solo supervisa en el panel: https://juan-az.github.io/Blog-AI/panel/

## Cómo se mide

| Qué | Cómo |
|---|---|
| Visitas, páginas, procedencia (redes, buscadores, IA, otras webs), países, navegadores, sistemas, pantallas | GoatCounter (gratis, sin cookies) con el script propio `src/build/assets/gt.js` |
| Qué red trae cada visita | Enlaces con UTM: `utm_source=<red>&utm_medium=social` en las publicaciones automáticas y `utm_medium=share` en los botones de compartir |
| Cuánto se lee cada artículo | Evento `lectura/<slug>/s<scroll>/t<tiempo>` al salir (uno por visita) |
| Veces compartido y en qué red | Evento `compartir/<red>/<slug>` |
| Titulares A/B en portada | Evento `titular/<slug>/<a|b>` al pulsar una tarjeta |
| Búsquedas, 404, clics a fuentes, artículos relacionados | Eventos `buscar/…`, `404/…`, `salida/…`, `relacionado/…` |
| Velocidad real (LCP, CLS, INP) | Evento `vitales/…` en el 25 % de las visitas |
| Me gusta, compartidos y respuestas en redes | `src/analytics/social-metrics.js` (X, Facebook, Instagram con sus credenciales; Bluesky sin credenciales) |

No se mide: bots, navegadores con «Do Not Track», `localhost`, ni las visitas del dueño si pulsa
«No contar mis visitas en este navegador» en el panel.

## Tarea diaria

`.github/workflows/analytics.yml` (cada mañana) ejecuta `node src/cli.js analytics`:

1. Lee 30 días de GoatCounter (API, secreto `GOATCOUNTER_TOKEN`) y las métricas de redes.
2. Guarda el informe agregado en `data/analytics/report.json` (público: sin datos personales; las
   búsquedas solo aparecen si se repiten).
3. Decide los experimentos y los guarda en `data/analytics/decisions.json`.
4. Regenera y publica la web para que el panel muestre los datos nuevos.

## Experimentos (se configuran en `config/site.json` → `experiments`)

- **Horas de publicación**: compara las visitas de los dos primeros días según la hora de publicación.
  Se quedan las mejores franjas y siempre una se dedica a explorar otra hora. Solo elige entre
  `publishHours.candidates`; la publicación se lanza cada hora entre las 8 y las 22 h.
- **Titulares A/B**: cada artículo trae `titleAlt` (`title_alt` en el JSON del redactor). La portada
  enseña uno u otro al azar; con 20+ clics y diferencia clara (z ≥ 1,96) gana uno y se usa desde
  entonces en portada; si en 21 días no hay diferencia se queda el original. El título SEO y el H1 no cambian.
- **Peso de cada sección**: si una categoría rinde mejor, sus temas suben algo en la cola (peso
  0,8-1,3, solo con 100+ visitas y 3+ artículos por categoría). La actualidad sigue mandando.
- **Consejos a la redacción**: `writerTips` llega a cada encargo como `performanceTips`.

Todo cambio automático queda en el historial del panel. Para congelarlo todo: `experiments.enabled: false`.

## Alta de GoatCounter (una sola vez)

1. Crear la cuenta en https://www.goatcounter.com/signup con gotrendses@gmail.com y el código `gotrends`
   (zona horaria Europe/Madrid).
2. Poner el código en `config/site.json` → `analytics.goatcounter.code`.
3. Crear una clave de API con permiso de lectura de estadísticas y guardarla como secreto
   `GOATCOUNTER_TOKEN` en GitHub (Settings → Secrets and variables → Actions).

## Diario de decisiones

Cada paso del sistema queda anotado con su motivo en `data/journal/AAAA-MM-DD-<proceso>.json` (un
fichero por día y proceso, para que dos tareas nunca choquen) y se ve en /panel/ → «Diario de decisiones»:
recogida (cuántas noticias y temas, y los siguientes en la lista), tema elegido (fuentes, recencia,
puesto, sección y su peso), tema descartado (y por qué), artículo redactado (hora programada y por qué
esa franja, titular A/B), actualización, publicación, redes y cada cambio automático con los datos que lo
justifican. El redactor añade `editorial_note` (por qué importa la noticia). Se guardan 90 días.

## Consentimiento de cookies y métricas estilo GA4

- `src/build/assets/consent.js` + `cookieBanner()` (templates.js): aviso con **Rechazar**, **Configurar** y
  **Aceptar** con el mismo peso (Guía de cookies de la AEPD), categorías «Necesarias» (siempre) y
  «Estadísticas» (desmarcada por defecto), elección guardada 13 meses en `gt-consent` y enlace
  «Configurar cookies» en el pie para cambiarla. Solo aparece si la medición está activada.
- Sin consentimiento solo se envía el recuento agregado de páginas, procedencia/UTM y 404, sin guardar ni
  leer nada en el navegador (`analytics.basicWithoutConsent: false` lo apaga del todo).
- Con consentimiento, gt.js añade sesiones (`gt-s`, 30 min), usuarios nuevos/recurrentes (`gt-u`), sesiones
  con interacción (10 s o 2+ páginas), profundidad, fuente/medio, página de entrada, lectura, clics y
  velocidad. Al retirar el consentimiento se borran `gt-u` y `gt-s`.
- El panel muestra usuarios activos, usuarios del mes, sesiones, tasa de interacción, páginas por sesión,
  tiempo de lectura, embudo, fuente/medio, páginas de entrada, tasa de aceptación del aviso y las últimas
  24 horas. El informe se regenera cada hora; los experimentos se deciden una vez al día
  (`node src/cli.js analytics --force` fuerza la decisión).

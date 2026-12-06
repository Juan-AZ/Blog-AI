# Anuncios (AdSense) sin que Google penalice el contenido hecho con IA

Resumen de las reglas de Google (revisadas en diciembre de 2026) y de cómo las cumple GoTrends.
El estado en vivo está en `/panel/` (sección «Anuncios (AdSense) y confianza de Google») y en
`node src/cli.js adsense`.

## Qué dice Google

- **Usar IA no está prohibido.** Lo que Google penaliza es el *abuso de contenido a escala*: muchas
  páginas generadas sobre todo para posicionar, sin valor añadido, da igual si las escribe una IA o
  una persona. Desde 2026 la guía de contenido con IA pide además **verificar los hechos** antes de
  publicar, incluidos títulos, meta descripciones, datos estructurados y textos alternativos.
- **AdSense** no sirve anuncios en páginas que incumplen las políticas de spam de búsqueda, y rechaza
  sitios con «contenido de poco valor» (poco contenido, contenido copiado o sin aportación propia).
- **E-E-A-T**: quién escribe, cómo se trabaja y cómo se corrige debe ser visible (páginas Sobre
  nosotros, Política editorial, Contacto, autor) y coherente con los datos estructurados.
- **Consentimiento en la UE, Reino Unido y Suiza**: para anuncios personalizados hace falta una CMP
  certificada por Google con el TCF de IAB. La de Google (AdSense → Privacidad y mensajes →
  Mensaje de reglamentos europeos) es gratuita y certificada. Sin ella, solo anuncios limitados.
- **Dominio propio**: AdSense exige controlar la raíz del dominio (ads.txt). Un subdominio
  `*.github.io` no se puede añadir como sitio.

## Qué hace el sistema

| Regla | Dónde |
|---|---|
| Un tema = un artículo; las novedades actualizan el existente | `src/pipeline/topics.js`, `docs/redaccion-con-claude.md` |
| Ritmo limitado (`schedule.maxArticlesPerDay`, 3) | `src/pipeline/generate.js` |
| Valor propio obligatorio y descarte de encargos sin hechos | reglas de redacción (`systemPrompt` en `src/pipeline/claude.js`) |
| Verificación de cifras, nombres, citas, títulos, FAQ, infografía y alt | `src/pipeline/claude.js`, `docs/redaccion-con-claude.md` |
| Fuentes enlazadas en cada artículo + nota de transparencia IA con enlace a la política editorial | `src/build/templates.js` |
| Páginas de confianza: Sobre nosotros, Política editorial, Contacto, Aviso legal, Privacidad, Cookies | `content/pages/` |
| Autor como Organization (no se finge una persona) y `publishingPrinciples`/`correctionsPolicy` en schema.org | `src/build/seo.js` |
| Piezas escasas fuera del índice (`seo.noindex`) y sin anuncios | `content/posts/bienvenidos-a-blog-ai.json` |
| Sin anuncios en páginas sin contenido (panel, buscador, 404, noindex) | `adsOn` en `src/build/templates.js` |

## Activar los anuncios (cuando el panel esté en verde)

1. **Juan**: comprar el dominio (gotrends.es) y apuntarlo a GitHub Pages; Claude cambia `url` en
   `config/site.json` y añade el fichero `CNAME`.
2. **Juan**: completar los datos del titular en `content/pages/aviso-legal.json` y del responsable
   en `content/pages/privacidad.json` (nombre o razón social, NIF y domicilio). Son obligatorios
   por la LSSI-CE en cuanto la web tiene ingresos, y AdSense pide los mismos datos para pagar.
3. Esperar a tener al menos 30 artículos útiles publicados (el ritmo normal lo da en pocos días).
4. **Juan**: solicitar AdSense en adsense.google.com con la cuenta de la marca y el dominio.
   Copiar el código `ca-pub-…` en `ads.client`. Con eso la web publica la meta
   `google-adsense-account` y `/ads.txt`, que es lo que AdSense comprueba.
5. **Juan**: en AdSense → Privacidad y mensajes, crear y publicar el **mensaje de reglamentos
   europeos** (gratis). Poner `ads.consentMessageReady: true`.
6. Cuando AdSense apruebe el sitio: `ads.enabled: true`. Opcional: crear bloques de anuncios y
   poner sus códigos en `ads.slots` (`inArticle`, `articleEnd`, `home`); sin ellos funcionan los
   anuncios automáticos.

## Qué cambia en la web con `ads.enabled: true`

- Se carga `adsbygoogle.js`, que trae el mensaje de consentimiento de Google. El aviso propio de
  cookies deja de salir en la UE: las estadísticas propias se activan solo si en el mensaje de
  Google se aceptan la finalidad 1 (almacenar información) y la 8 o 9 (medición).
- «Configurar cookies» del pie reabre el mensaje de Google.
- Las páginas de privacidad, cookies y política editorial muestran sus apartados de publicidad
  (bloques `<!--si-anuncios-->` / `<!--sin-anuncios-->`).
- La CSP pasa a la política permisiva que Google admite para AdSense (sus dominios cambian y una
  lista cerrada rompería los anuncios). Se mantienen `object-src 'none'` y `base-uri 'none'`.
- Los huecos llevan la etiqueta «Publicidad» y reservan altura para no mover el texto (CLS).

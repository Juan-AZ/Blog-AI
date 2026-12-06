# Idiomas: la web pública es solo en inglés

Desde el 6 de diciembre de 2026 GoTrends publica **solo en inglés**, en la raíz del dominio, para
un público internacional (decisión de Juan). El panel de control (`/panel/`) y el panel de
administración siguen en español para Juan.

## Cómo está hecho

- `config/site.json` → `language: "en"`, `locale: "en_US"` y `languages` con solo `en`.
- `src/lib/i18n.js` tiene todos los textos fijos de la web (`STRINGS.es` y `STRINGS.en`), las
  rutas por idioma (`category`, `tag`, `author`, `search` en inglés; `categoria`, `etiqueta`,
  `autor`, `buscar` en español), los slugs de las páginas legales y el formato de fechas.
  Las plantillas usan siempre `t(site, clave)` y los ayudantes `categoryPath`, `tagPath`,
  `authorPath`, `searchPath` y `pagePath`. Cambiar `language` a `es` devuelve la web al español.
- Las categorías mantienen su clave interna (`inteligencia-artificial`, `tecnologia`,
  `coches-electricos`, `finanzas`) en artículos, autores y fuentes; su URL pública sale del
  campo `slug` (`artificial-intelligence`, `technology`, `electric-cars`, `finance`).
- Redacción: `src/pipeline/claude.js` y los encargos (`generate.js`) piden el artículo en inglés.
  Las fuentes en inglés están en `config/sources.yaml`; las españolas quedan desactivadas.

## URLs antiguas

Los 22 artículos publicados en español se adaptaron al inglés con slug nuevo. `config/redirects.json`
(`{"/ruta-antigua/": "/ruta-nueva/"}`) genera en el build páginas de redirección (meta refresh,
`canonical` a la nueva y `noindex`) para artículos, categorías, autores, etiquetas, páginas legales
y el buscador. GitHub Pages no admite redirecciones 301 de servidor. Para añadir una, basta otra
línea en ese fichero. Nunca pisa una página o un artículo que exista.

## Si algún día se vuelve a tener dos idiomas

1. Añadir el segundo idioma en `languages` con su `prefix` (por ejemplo `/es`).
2. Añadir `lang` y `translationOf` a los artículos y pasar `alternates` a las plantillas para los
   `hreflang`.
3. Generar el segundo árbol de páginas bajo su prefijo con `STRINGS` de ese idioma.

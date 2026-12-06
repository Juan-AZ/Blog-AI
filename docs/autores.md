# Firmas editoriales (redactores por sección)

GoTrends firma cada artículo con la **firma editorial de su sección**. Las firmas son seudónimos de la
redacción declarados como tales (decisión de Juan, 2026-12-06): sin fotos de personas, sin biografías ni
currículum inventados. Así el lector ve una cara humana por sección sin engañar a nadie, que es lo que
piden Google (E-E-A-T, políticas de spam) y AdSense.

| Firma | Slug | Secciones |
| --- | --- | --- |
| Lucía Ferrer | `lucia-ferrer` | Inteligencia artificial |
| Pablo Ibarra | `pablo-ibarra` | Tecnología, Inteligencia artificial |
| Marta Llorente | `marta-llorente` | Coches eléctricos |
| Álvaro Serrano | `alvaro-serrano` | Finanzas, Coches eléctricos |
| Redacción GoTrends | `redaccion` | Por defecto (piezas de la casa y secciones sin firma) |

## Cómo funciona

- Se definen en `config/site.json` → `authors`, con `type: "pen-name"` y `categories: [...]`.
- `generate` e `import-article` asignan la firma solos (`src/lib/authors.js` → `pickAuthor`): la de la
  sección; si varias la cubren, la que menos artículos firma en total. Las actualizaciones conservan la firma.
- En el panel local, el selector «Autor» tiene «Automático (firma de la sección)».
- Cada firma tiene su página `/autor/<slug>/` con sus secciones y el aviso de seudónimo; en schema.org es una
  `Person` cuya descripción dice que es un seudónimo editorial de GoTrends. La nota de transparencia de IA del
  artículo nombra el seudónimo.
- La política editorial explica las firmas en «Quién firma los artículos».

## Añadir o cambiar una firma

1. Añade la entrada en `config/site.json` → `authors` (slug en minúsculas con guiones, `name`, `type: "pen-name"`,
   `categories`, `bio`, `about` sin inventar trayectoria).
2. Actualiza la lista de la sección «Quién firma los artículos» en `content/pages/politica-editorial.json`.
3. Reparte los artículos: `node src/cli.js assign-authors --dry-run` y después sin `--dry-run`
   (`--all` reasigna también los que ya tienen firma de su sección). Los artículos manuales no se tocan.

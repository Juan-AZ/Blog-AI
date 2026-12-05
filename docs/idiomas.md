# Idiomas: español hoy, inglés más adelante

GoTrends publica de momento solo en español. La estructura ya está preparada para añadir el inglés
(u otro idioma) sin romper ninguna URL actual.

## Qué hay ya

- `config/site.json` → `languages`: lista de idiomas con su `locale` y su `prefix`. El español
  vive en la raíz (`prefix: ""`), así que las URLs actuales no cambian nunca.
- Cada página declara su idioma en `<html lang>` y sus enlaces `hreflang` (su idioma y
  `x-default`). Cuando una página tenga traducción, basta con pasar `alternates`
  (`{ "en": "/en/ruta/" }`) a la plantilla para que se enlacen entre sí en ambos sentidos.

## Plan para activar el inglés

1. Añadir en `site.json`: `"en": { "locale": "en_US", "prefix": "/en" }`, más el nombre,
   el lema, la descripción y las categorías traducidas.
2. Añadir el campo `lang` a los artículos (`"es"` por defecto) y, en los traducidos,
   `translationOf: <slug del original>` para enlazarlos con `hreflang`.
3. Generar las páginas en inglés bajo `/en/` (portada, categorías, artículos, RSS y sitemap
   propios) y sacar los textos fijos de las plantillas a un diccionario por idioma.
4. Redacción: un encargo por idioma, o traducir y adaptar el artículo español ya publicado
   (no traducir palabra por palabra; adaptar las fuentes y el contexto).
5. Revisar las normas legales de la versión inglesa (aviso legal y privacidad traducidos).

Mientras tanto no hay que hacer nada: el sitio sigue funcionando igual en español.

# GoTrends

Blog de noticias **en inglés** (público internacional; desde el 6/12/2026) sobre **inteligencia artificial, tecnología avanzada y coches eléctricos**. Funciona de forma autónoma: recoge noticias, redacta artículos originales con IA, genera las portadas, publica y lo comparte en redes. También tiene un panel privado para escribir y editar a mano.

- **Seguro por diseño.** La web pública es HTML estático: no hay base de datos, PHP ni servidor que atacar. El panel de administración vive aparte, en tu ordenador o detrás de un acceso protegido, y la web no depende de él.
- **Rápido.** No usa frameworks ni JavaScript en las páginas, salvo el buscador. Las imágenes se sirven en AVIF/WebP responsive y el CSS crítico va en línea.
- **Pensado para SEO.** Incluye schema.org `NewsArticle`, sitemap de Google News, IndexNow, Open Graph y X cards, canonical, RSS, migas de pan y URLs limpias.

---

## Cómo funciona

```
 08:00 y 12:00 (Madrid)                    16:00 – 18:00 (Madrid)
┌───────────────────────┐   ┌──────────────────────────────────────────────────────┐
│ collect               │   │ publish → build → deploy → IndexNow → redes sociales │
│  RSS + Google News +  │   │  (cada artículo tiene su franja: 16:00, 17:00, 18:00)│
│  YouTube (sources.yaml)│  └──────────────────────────────────────────────────────┘
│ generate              │
│  agrupa por temas →   │          Panel privado (npm run admin)
│  (investiga: opcional)│          crear / editar / programar / subir imágenes
│  redacta con Claude → │          → "Sincronizar con GitHub" → despliegue automático
│  portada → programado │
└───────────────────────┘
```

1. **Recogida** (`collect`). Lee los feeds de [`config/sources.yaml`](config/sources.yaml): 19 medios, 5 búsquedas de Google News y 21 canales de YouTube, entre ellos el de Jon Hernández. Solo guarda **título, extracto, fecha y enlace**. Nunca copia el artículo completo (ver [la investigación legal](docs/investigacion-fuentes-y-youtube.md)). Respeta un intervalo mínimo entre consultas, usa ETag/Last-Modified e incluye protección anti-SSRF.
2. **Temas** (`generate`). Agrupa las noticias que hablan de lo mismo. Un tema se considera válido cuando lo publican al menos dos fuentes; las fuentes oficiales y los canales principales cuentan doble. Descarta los temas ya cubiertos en las últimas 72 h.
3. **Redacción.** Sin clave de API (modo gratuito), Actions deja un encargo por tema en `data/briefs/` y una tarea programada de Claude Code lo redacta e importa (ver [docs/redaccion-con-claude.md](docs/redaccion-con-claude.md)). Con `ANTHROPIC_API_KEY`, Claude escribe un artículo **original** con salida estructurada: titular, entradilla, cuerpo en Markdown con secciones, preguntas frecuentes, datos para una infografía, etiquetas, título y descripción SEO, y textos para cada red social. Opcionalmente puede investigar antes con búsqueda web en fuentes primarias (`generation.webResearch`). Cada artículo enlaza sus fuentes e incluye una nota de transparencia sobre el uso de IA.
4. **Portada.** Se genera automáticamente. Por defecto es una plantilla gráfica única por artículo, gratis. Opcionalmente puede ser una ilustración generada con IA.
5. **Publicación por la tarde.** Los artículos programados se publican en su franja. Después se regenera el sitio, se despliega en GitHub Pages, se avisa a los buscadores con IndexNow y se publica en X (y en el resto de redes configuradas).

Por defecto el blog arranca en **modo de coste mínimo**: modelo `claude-haiku-5-5` con esfuerzo medio, sin investigación web previa, 2 artículos por tanda y 3 al día (franjas 16:00, 17:00 y 18:00) y sin guiones de YouTube. Todo se cambia en [`config/site.json`](config/site.json) (`generation`, `schedule` y `video`). Para más calidad, pon `generation.model` en `claude-sonnet-5-5` o `claude-opus-5-5` y `generation.webResearch` en `true`.

## Estructura del repositorio

```
config/
  site.json              Nombre, URL, categorías, autores, franjas de publicación, modelo de IA
  sources.yaml           Fuentes de noticias y canales de YouTube (verificadas)
content/                 ← EL CONTENIDO (se versiona en git, como "la base de datos")
  posts/<slug>.json      Un artículo por fichero (estructura tipo WordPress)
  pages/<slug>.json      Páginas fijas: sobre nosotros, contacto, aviso legal, privacidad, cookies
  media/                 Imágenes originales (portadas y subidas)
data/
  queue/items.json       Noticias recogidas (ventana de 72 h)
  state/                 Estado del recolector, temas cubiertos, pendientes de IndexNow
  videos/                Guiones para el canal de YouTube
  cache/                 Imágenes optimizadas (no se versiona)
docs/                    Investigación de fuentes, marco legal y plan del canal sin cara
src/
  cli.js                 Tareas: build, collect, generate, publish, indexnow, social, video-script
  lib/                   Utilidades: posts, Markdown seguro, imágenes, portadas, fechas, red
  build/                 Generador estático: plantillas, SEO, feeds, sitemaps, CSS y buscador
  pipeline/              Recolector, agrupación por temas, redacción con Claude, publicación, IndexNow
  social/                X (Twitter), Bluesky, Telegram, Facebook, Instagram (+ LinkedIn, TikTok, YouTube preparados)
  admin/                 Panel de administración (servidor, autenticación 2FA, vistas)
  video/                 Generador de guiones para vídeos sin cara
tests/                   Pruebas (node --test)
.github/workflows/       CI, pipeline programado y despliegue
```

### Formato de un artículo (`content/posts/<slug>.json`)

| Campo | Descripción |
|---|---|
| `title`, `slug`, `excerpt` | Titular, URL (`/slug/`) y entradilla |
| `body` | Cuerpo en Markdown. Puede llevar imágenes `![alt](/media/...)`, tablas y citas. `[[infografia]]` marca dónde va el gráfico |
| `status` | `draft`, `scheduled`, `published` o `archived` |
| `publishAt` / `publishedAt` | Fecha programada y fecha real de publicación |
| `category`, `tags`, `author` | Taxonomías (las categorías y autores se definen en `site.json`) |
| `cover` | `{ src, alt, caption, credit }` con la imagen en `content/media/` |
| `seo` | `{ title, description, noindex }` |
| `faq`, `infographic`, `sources` | Preguntas frecuentes, datos del gráfico y fuentes citadas |
| `socialText`, `social` | Textos por red y estado de publicación en cada una (evita duplicados) |

## Puesta en marcha

Necesitas Node.js 22 o superior.

```bash
npm ci
cp .env.example .env        # rellena al menos SITE_URL y ANTHROPIC_API_KEY
npm test                    # 38 pruebas
npm run build               # genera dist/
npm run serve               # vista previa en http://localhost:8080
```

Comandos útiles:

```bash
node src/cli.js collect --force         # recoger noticias ya
node src/cli.js generate --dry-run      # ver qué temas se elegirían, sin gastar en la API
node src/cli.js generate --max=1        # redactar un artículo
node src/cli.js publish                 # publicar los programados cuya hora ha llegado
node src/cli.js social --dry-run        # ver qué se publicaría en redes
node src/cli.js video-script --slug=mi-articulo   # guion de un Short
node src/cli.js video-script --weekly            # guion del resumen semanal
```

## Despliegue gratuito (por defecto)

Todo arranca sin coste y sin claves:

| Pieza | Dónde | Coste |
|---|---|---|
| Web pública | **GitHub Pages** (`https://juan-az.github.io/Blog-AI/`), desplegada con el token interno de Actions | Gratis |
| Automatización | **GitHub Actions** | Gratis con este volumen |
| Redacción | **Tarea programada de Claude Code** que redacta los encargos (ver [docs/redaccion-con-claude.md](docs/redaccion-con-claude.md)) | Incluida en la suscripción de Claude; sin API de pago |
| Portadas | Plantilla generada en el propio build | Gratis |
| IndexNow | Clave pública en `config/site.json` | Gratis |
| Redes sociales | Desactivadas hasta que haya cuentas | — |

### Lo único que hay que hacer una vez en GitHub (Settings del repositorio)

1. *General → Default branch*: elegir `main`. GitHub solo ejecuta los workflows programados en la rama por defecto.
2. *General → Danger Zone → Change visibility*: hacerlo **público**. GitHub Pages es gratis solo en repositorios públicos. El repositorio no contiene ninguna clave.
3. *Pages → Build and deployment → Source*: **GitHub Actions**.

### Pasar a dominio propio o a la API de Claude (opcional, más adelante)

- **Dominio propio:** configúralo en *Settings → Pages → Custom domain* y define la variable `SITE_URL`.
- **Cloudflare Pages:** sigue siendo compatible (el build genera `_headers` con todas las cabeceras de seguridad), pero necesita cuenta y token.
- **API de Claude:** con el secreto `ANTHROPIC_API_KEY` el pipeline redacta él mismo (modo `api`, ver «Costes»). Sin él, usa encargos (modo `session`). Se fuerza con `generation.writer` o con la variable `GENERATION_WRITER`.
- **Search Console y Bing Webmaster Tools:** añade el sitio y envía `sitemap.xml` y `news-sitemap.xml`.

Cada vez que el pipeline o el panel cambian contenido, se guarda un commit en `main` y la web se vuelve a desplegar.

## Nota SEO de cada artículo

Cada artículo recibe una **nota SEO de 0 a 100** (`src/lib/seo-score.js`), basada en las recomendaciones actuales de Google y en las comprobaciones habituales de SEO en la página:
- Título SEO y meta descripción de la longitud adecuada.
- Palabra clave principal en el título, el primer párrafo, un subtítulo y la URL.
- Extensión, estructura con subtítulos, frases y párrafos cortos.
- Enlaces a las fuentes y a otros artículos del blog.
- Portada con texto alternativo, preguntas frecuentes, URL corta y entradilla.

La nota y los consejos para subirla aparecen en el panel. La generación automática añade enlaces internos y no publica nada por debajo de `generation.minSeoScore` (85): la sesión de Claude lo corrige y, con la API, se queda en borrador. `node src/cli.js seo` muestra todas las notas y `--fix` añade enlaces internos a los publicados.

## Panel de administración

**Sin instalar nada:** ábrelo en GitHub Codespaces siguiendo [docs/panel-en-codespaces.md](docs/panel-en-codespaces.md).


```bash
npm run admin:setup   # crea usuario, contraseña y segundo factor (TOTP) — una sola vez
npm run admin         # http://localhost:4321
```

Desde el panel puedes:
- Crear, editar, programar, archivar y borrar artículos.
- Subir la portada o regenerarla automáticamente.
- Editar el SEO, las fuentes, las preguntas frecuentes, la infografía y los textos para redes.
- Subir imágenes para el cuerpo del artículo.
- Lanzar a mano la recogida, la redacción, la publicación, el build y las redes.
- Sincronizar con GitHub (commit + push). Al sincronizar se despliega la web.

**Medidas de seguridad del panel:**
- Contraseña con scrypt (N=2¹⁷) y **2FA obligatorio**, con protección contra la reutilización de códigos.
- Bloqueo tras 5 intentos fallidos.
- Sesiones que rotan al entrar y caducan por inactividad (30 min) o a las 8 h.
- Cookies `HttpOnly` y `SameSite=Strict` (más `__Host-` y `Secure` con HTTPS).
- Token CSRF más comprobación de `Origin`/`Sec-Fetch-Site`.
- Validación de `Host` contra DNS rebinding.
- CSP estricta y sin JavaScript en línea.
- Las imágenes subidas se re-codifican: se eliminan los metadatos y se rechaza SVG.

Por defecto el panel solo escucha en `127.0.0.1` y se niega a escuchar en una IP pública si no tiene HTTPS delante. Si quieres usarlo fuera de casa, ponlo en un VPS detrás de **Cloudflare Access** o **Tailscale** con `ADMIN_PUBLIC_URL=https://...`.

## Seguridad de la web pública

- Es HTML estático, sin base de datos y sin panel en el mismo dominio.
- **CSP:**
  - `default-src 'none'`
  - Scripts solo propios.
  - Estilos solo propios y el bloque en línea autorizado por hash.
  - Sin terceros.
  - `frame-ancestors 'none'`
- **Cabeceras:** HSTS con preload, `nosniff`, `Referrer-Policy`, `Permissions-Policy` y COOP/CORP en Cloudflare Pages (fichero `_headers`). En GitHub Pages no se pueden poner cabeceras propias: la CSP va en una etiqueta `<meta>` de cada página y `github.io` ya fuerza HTTPS con HSTS.
- **Contenido:** todo lo que se escribe, a mano o con IA, pasa por un saneador HTML con lista blanca. No se cuelan scripts, iframes, manejadores de eventos ni enlaces `javascript:`.
- **Sin cookies, sin analítica y sin rastreadores.** Por eso no hace falta banner de cookies.
- **Secretos:** solo en `.env` (ignorado por git) o en los secretos de GitHub. Cada paso del workflow recibe únicamente los que necesita.
- **Revisión independiente:** se hizo una revisión de seguridad del código y se corrigieron sus 4 hallazgos.

## SEO y velocidad

- **URLs limpias:** `/slug/`, `/categoria/x/`, `/etiqueta/x/`, `/autor/x/` y paginación `/page/2/`.
- **Datos estructurados (JSON-LD):**
  - En los artículos: `NewsArticle` (con imágenes, fechas con zona horaria, autor, editor, fuentes citadas), `BreadcrumbList` y `FAQPage`.
  - En la portada: `WebSite` con `SearchAction` y `NewsMediaOrganization`.
- **Sitemaps:** índice de sitemaps, sitemap de artículos con imágenes, sitemap de taxonomías y de páginas, y `news-sitemap.xml` con las últimas 48 h.
- **Feeds:** RSS general y uno por categoría.
- **IndexNow:** se avisa a los buscadores en cada publicación.
- **Etiquetas en cada página:** Open Graph y X cards (imagen 1200×630 generada), canonical y `max-image-preview:large`.
- **Índice:** las etiquetas con un solo artículo se marcan `noindex` para no generar páginas pobres.
- **Imágenes:**
  - Formatos AVIF y WebP en 480, 800, 1200 y 1600 px, con fallback JPEG y `width`/`height` para que la página no salte al cargar.
  - La portada carga con `fetchpriority=high` y el resto en diferido.
- **Ligereza:** el CSS va en línea (unos 9 KB), no hay webfonts y el único JS es el del buscador.

## Redes sociales

| Red | Estado | Qué necesitas |
|---|---|---|
| **X (Twitter)** | Lista | En developer.x.com, una app con permisos *Read and write* y las 4 claves OAuth 1.0a de usuario |
| Bluesky | Lista | Usuario y contraseña de aplicación |
| Telegram | Lista | Un bot que sea administrador de tu canal |
| Facebook (página) | Lista | ID de la página y token de página |
| Instagram | Lista | Cuenta profesional vinculada a la página y token. Usa la imagen OG del artículo |
| LinkedIn | Preparada | Una app aprobada para la Community Management API |
| TikTok | Preparada | Una app auditada (Content Posting API). Publicará los vídeos del canal |
| YouTube | Preparada | Se alimenta del flujo de vídeos, con revisión humana antes de subir |

Cada artículo trae sus textos por red, generados por la IA y editables en el panel. Nunca se publica dos veces lo mismo y como máximo se hacen 3 intentos si hay errores.

## Canal de YouTube sin cara

La propuesta completa está en [docs/investigacion-fuentes-y-youtube.md](docs/investigacion-fuentes-y-youtube.md):
- Un **Short diario** y un **resumen semanal**.
- Voz sintética con licencia comercial.
- Montaje automático con las portadas e infografías del blog.
- Revisión humana antes de publicar.

Lo que ya está hecho es el primer paso: `node src/cli.js video-script` genera el guion (gancho, segmentos con narración, texto en pantalla y visual, título, descripción, etiquetas y texto de miniatura) en `data/videos/`. Los siguientes pasos son la voz (TTS), el montaje y la subida.

**Desactivado por defecto para ahorrar costes.** Para activarlo pon `video.enabled` en `true` en `config/site.json`, o genera un guion suelto con `node src/cli.js video-script --force`.

## Costes orientativos

**Por defecto el coste es 0:** redacción con la tarea programada de Claude Code (incluida en la suscripción), alojamiento en GitHub Pages y automatización en GitHub Actions.

Si más adelante se activa la API de Claude (`ANTHROPIC_API_KEY`), estas son las estimaciones con sus precios (no consumos medidos):

| Modo | Configuración | Coste por artículo | Al mes (3 al día) |
|---|---|---|---|
| Mínimo | `claude-haiku-5-5`, esfuerzo medio, sin investigación web | ~0,004 $ | **< 1 $** |
| Equilibrado | `claude-sonnet-5-5` + investigación web | ~0,05–0,10 $ | ~5–9 $ |
| Máxima calidad | `claude-opus-5-5` + investigación web, esfuerzo alto | ~0,30–0,50 $ | ~30–45 $ |

- **Gratis:** GitHub Pages, GitHub Actions (con este volumen), portadas ilustradas generadas por código (16 dibujos temáticos propios), IndexNow y la publicación en X dentro del plan gratuito de su API.
- **Desactivado por defecto:** guiones de YouTube (`video.enabled`), portadas con IA (`COVER_PROVIDER=openai`) e investigación web (`generation.webResearch` o `CLAUDE_WEB_RESEARCH=true`).
- La Batch API no compensa a este volumen: el ahorro sería de céntimos y retrasaría la publicación.

## Pendiente de rellenar antes de abrir al público

- `config/site.json`: nombre definitivo, `url`, perfiles sociales y autores.
- Los datos legales del titular en `content/pages/aviso-legal.json` y `privacidad.json`, y el correo de `contacto.json`.
- Revisar la lista de fuentes (`config/sources.yaml`). Las URLs de The Verge y Ars Technica están sin verificar.

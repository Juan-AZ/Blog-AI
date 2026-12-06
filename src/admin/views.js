// src/admin/views.js
// Vistas HTML del panel de administración (escape automático con html``).

import { html, raw } from '../lib/html.js';
import { zonedParts, formatDateEs } from '../lib/time.js';
import { scoreArticle, scoreGrade, focusKeywordOf } from '../lib/seo-score.js';

const STATUS_LABEL = { draft: 'Borrador', scheduled: 'Programado', published: 'Publicado', archived: 'Archivado' };

export function page({ title, body, session, flash, siteName }) {
  return `<!doctype html>${html`<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title} · Panel ${siteName}</title>
<link rel="stylesheet" href="/static/admin.css">
<script src="/static/admin.js" defer></script>
</head>
<body>
<header class="top">
<a class="brand" href="/">Panel · ${siteName}</a>
${session?.user ? html`<nav>
<a href="/">Artículos</a>
<a href="/posts/new">Nuevo</a>
<a href="/media">Medios</a>
<a href="/pipeline">Automatización</a>
<form method="post" action="/logout" class="inline"><input type="hidden" name="csrf" value="${session.csrf}"><button class="link">Salir</button></form>
</nav>` : ''}
</header>
<main>
${flash ? html`<div class="flash ${flash.type}" role="status">${flash.message}</div>` : ''}
${raw(body)}
</main>
</body>
</html>`}`;
}

export function loginView({ csrf, error }) {
  return html`<section class="card narrow">
<h1>Acceso al panel</h1>
${error ? html`<p class="error" role="alert">${error}</p>` : ''}
<form method="post" action="/login" autocomplete="on">
<input type="hidden" name="csrf" value="${csrf}">
<label>Usuario<input name="username" autocomplete="username" required maxlength="40" autofocus></label>
<label>Contraseña<input name="password" type="password" autocomplete="current-password" required maxlength="1024"></label>
<label>Código de verificación (2FA)<input name="totp" inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code" required maxlength="6"></label>
<button class="primary">Entrar</button>
</form>
</section>`;
}

function fmtDate(iso, tz) {
  if (!iso) return '—';
  const p = zonedParts(new Date(iso), tz);
  return `${formatDateEs(iso, tz)} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

/** Insignia de color con la nota SEO. */
function seoBadge(score) {
  return html`<span class="seo-badge ${scoreGrade(score)}" title="Nota SEO de 0 a 100">${String(score)}</span>`;
}

export function dashboardView({ posts, site, filter, csrf }) {
  const counts = posts.reduce((acc, p) => ({ ...acc, [p.status]: (acc[p.status] || 0) + 1 }), {});
  const shown = filter ? posts.filter((p) => p.status === filter) : posts;
  const scores = new Map(posts.map((p) => [p.slug, scoreArticle(p, { siteUrl: site.url }).score]));
  const avg = posts.length ? Math.round([...scores.values()].reduce((a, b) => a + b, 0) / posts.length) : 0;
  return html`<section>
<div class="row"><h1>Artículos</h1><a class="button primary" href="/posts/new">+ Nuevo artículo</a></div>
<p class="filters">
<a href="/"${raw(!filter ? ' aria-current="page"' : '')}>Todos (${String(posts.length)})</a>
${Object.entries(STATUS_LABEL).map(([k, v]) => html`<a href="/?estado=${k}"${raw(filter === k ? ' aria-current="page"' : '')}>${v} (${String(counts[k] || 0)})</a>`)}
</p>
<p class="seo-summary">Nota SEO media: ${seoBadge(avg)} <span class="muted">Verde 85 o más · Ámbar 65-84 · Rojo menos de 65. Abre un artículo para ver qué mejorar.</span></p>
<table class="list">
<thead><tr><th>Título</th><th>SEO</th><th>Estado</th><th>Categoría</th><th>Fecha</th><th>Origen</th><th>Redes</th><th></th></tr></thead>
<tbody>
${shown.map(
  (p) => html`<tr>
<td><a href="/posts/${p.slug}/edit">${p.title}</a><div class="muted">/${p.slug}/</div></td>
<td>${seoBadge(scores.get(p.slug) ?? 0)}</td>
<td><span class="status ${p.status}">${STATUS_LABEL[p.status] || p.status}</span></td>
<td>${site.categories[p.category]?.name || p.category}</td>
<td>${p.status === 'scheduled' ? fmtDate(p.publishAt, site.timezone) : fmtDate(p.publishedAt || p.updatedAt, site.timezone)}</td>
<td>${p.origin === 'auto' ? 'IA' : 'Manual'}</td>
<td>${Object.entries(p.social || {}).map(([n, s]) => html`<span class="tag ${s.status}" title="${s.error || s.url || ''}">${n}</span> `)}</td>
<td class="actions">
${p.status === 'published' ? html`<a href="${site.url}/${p.slug}/" rel="noopener noreferrer" target="_blank">Ver</a>` : html`<a href="/posts/${p.slug}/preview">Vista previa</a>`}
<form method="post" action="/posts/${p.slug}/delete" class="inline confirm" data-confirm="¿Eliminar definitivamente «${p.title}»?"><input type="hidden" name="csrf" value="${csrf}"><button class="link danger">Eliminar</button></form>
</td>
</tr>`,
)}
</tbody>
</table>
${shown.length === 0 ? html`<p>No hay artículos en este estado.</p>` : ''}
</section>`;
}

function toLocalInput(iso, tz) {
  if (!iso) return '';
  const p = zonedParts(new Date(iso), tz);
  const pad = (n) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** Panel con la nota SEO y la lista de comprobaciones de un artículo. */
function seoPanel(p, site) {
  const { score, checks } = scoreArticle(p, { siteUrl: site.url });
  const pending = checks.filter((c) => !c.ok);
  return html`<fieldset class="seo-panel"><legend>Nota SEO</legend>
<p class="seo-score">${seoBadge(score)} <span class="muted">de 100 · se recalcula al guardar</span></p>
${pending.length ? html`<p><strong>Para subir la nota:</strong></p><ul class="seo-checks">${pending.map((c) => html`<li class="todo">${c.tip} <span class="muted">(+${String(c.max - c.points)})</span></li>`)}</ul>` : html`<p class="ok-line">Cumple todas las comprobaciones.</p>`}
<details><summary>Ver todas las comprobaciones</summary><ul class="seo-checks">${checks.map((c) => html`<li class="${c.ok ? 'done' : 'todo'}">${c.ok ? '✓' : '✗'} ${c.label} <span class="muted">${String(c.points)}/${String(c.max)}</span></li>`)}</ul></details>
</fieldset>`;
}

export function editView({ post, site, csrf, isNew, error }) {
  const p = post || {};
  const sources = (p.sources || []).map((s) => `${s.url} | ${s.title || ''} | ${s.name || ''}`).join('\n');
  const faq = (p.faq || []).map((f) => `${f.q} | ${f.a}`).join('\n');
  const infographic = p.infographic ? p.infographic.items.map((i) => `${i.label} | ${i.value}`).join('\n') : '';
  return html`<section>
<div class="row"><h1>${isNew ? 'Nuevo artículo' : 'Editar artículo'}</h1>${!isNew ? html`<a href="/posts/${p.slug}/preview" class="button">Vista previa</a>` : ''}</div>
${error ? html`<p class="error" role="alert">${error}</p>` : ''}
<form method="post" action="/posts/save" enctype="multipart/form-data" class="editor">
<input type="hidden" name="csrf" value="${csrf}">
<input type="hidden" name="previousSlug" value="${isNew ? '' : p.slug}">
<input type="hidden" name="id" value="${p.id || ''}">
<div class="cols">
<div class="main-col">
<label>Título<input name="title" value="${p.title || ''}" required maxlength="160" data-counter="160" data-slug-source></label>
<label>Slug (URL)<input name="slug" value="${p.slug || ''}" maxlength="90" pattern="[a-z0-9]+(-[a-z0-9]+)*" data-slug-target></label>
<label>Entradilla<textarea name="excerpt" rows="3" maxlength="400" data-counter="400">${p.excerpt || ''}</textarea></label>
<label>Cuerpo (Markdown)<textarea name="body" rows="28" class="mono" maxlength="200000">${p.body || ''}</textarea></label>
<p class="help">Usa ## para secciones, **negrita**, [enlaces](https://...) e imágenes ![texto](/media/...). Escribe [[infografia]] en una línea para colocar la infografía.</p>
<fieldset><legend>Preguntas frecuentes</legend>
<textarea name="faq" rows="4" placeholder="¿Pregunta? | Respuesta">${faq}</textarea></fieldset>
<fieldset><legend>Infografía (gráfico de barras)</legend>
<label>Título<input name="infographicTitle" value="${p.infographic?.title || ''}" maxlength="120"></label>
<label>Unidad<input name="infographicUnit" value="${p.infographic?.unit || ''}" maxlength="20"></label>
<label>Fuente<input name="infographicSource" value="${p.infographic?.source || ''}" maxlength="160"></label>
<label>Datos (una línea por barra: etiqueta | valor)<textarea name="infographicItems" rows="4">${infographic}</textarea></label>
</fieldset>
<fieldset><legend>Fuentes</legend>
<textarea name="sources" rows="4" placeholder="https://... | Título | Medio">${sources}</textarea></fieldset>
</div>
<aside class="side-col">
<fieldset><legend>Publicación</legend>
<label>Estado<select name="status">${Object.entries(STATUS_LABEL).map(([k, v]) => html`<option value="${k}"${raw(p.status === k || (!p.status && k === 'draft') ? ' selected' : '')}>${v}</option>`)}</select></label>
<label>Programar para (hora de ${site.timezone})<input type="datetime-local" name="publishAt" value="${toLocalInput(p.publishAt, site.timezone)}"></label>
<label>Categoría<select name="category">${Object.entries(site.categories).map(([k, c]) => html`<option value="${k}"${raw(p.category === k ? ' selected' : '')}>${c.name}</option>`)}</select></label>
<label>Etiquetas (separadas por comas)<input name="tags" value="${(p.tags || []).join(', ')}" maxlength="500"></label>
<label>Autor<select name="author"><option value=""${raw(!p.author ? ' selected' : '')}>Automático (firma de la sección)</option>${Object.entries(site.authors).map(([k, a]) => html`<option value="${k}"${raw(p.author === k ? ' selected' : '')}>${a.name}${a.type === 'pen-name' ? ' (seudónimo)' : ''}</option>`)}</select></label>
</fieldset>
<fieldset><legend>Portada</legend>
${p.cover?.src ? html`<img class="cover-preview" src="/media-file/${p.cover.src}" alt="">` : ''}
<input type="hidden" name="coverSrc" value="${p.cover?.src || ''}">
<label>Subir imagen (JPG, PNG, WebP; máx. 10 MB)<input type="file" name="coverFile" accept="image/jpeg,image/png,image/webp,image/avif"></label>
<label class="check"><input type="checkbox" name="regenerateCover" value="1"${raw(!p.cover?.src ? ' checked' : '')}> Generar portada automática</label>
<label>Texto alternativo<input name="coverAlt" value="${p.cover?.alt || ''}" maxlength="200"></label>
<label>Pie de foto<input name="coverCaption" value="${p.cover?.caption || ''}" maxlength="300"></label>
<label>Crédito<input name="coverCredit" value="${p.cover?.credit || ''}" maxlength="120"></label>
</fieldset>
${!isNew ? seoPanel(p, site) : ''}
<fieldset><legend>SEO</legend>
<label>Palabra clave principal (si se deja vacía, se usa la primera etiqueta)<input name="focusKeyword" value="${p.seo?.focusKeyword || ''}" maxlength="60" placeholder="${focusKeywordOf({ tags: p.tags || [] })}"></label>
<label>Título SEO<input name="seoTitle" value="${p.seo?.title || ''}" maxlength="70" data-counter="60"></label>
<label>Meta descripción<textarea name="seoDescription" rows="3" maxlength="170" data-counter="160">${p.seo?.description || ''}</textarea></label>
<label class="check"><input type="checkbox" name="noindex" value="1"${raw(p.seo?.noindex ? ' checked' : '')}> No indexar (noindex)</label>
</fieldset>
<fieldset><legend>Redes sociales</legend>
<label>Texto para X<textarea name="socialTwitter" rows="3" maxlength="255" data-counter="250">${p.socialText?.twitter || ''}</textarea></label>
<label>Texto para Instagram<textarea name="socialInstagram" rows="3" maxlength="2200">${p.socialText?.instagram || ''}</textarea></label>
<label>Texto para Facebook<textarea name="socialFacebook" rows="2" maxlength="2200">${p.socialText?.facebook || ''}</textarea></label>
</fieldset>
<button class="primary wide">Guardar</button>
</aside>
</div>
</form>
</section>`;
}

export function previewView({ post, contentHtml, site }) {
  return html`<section class="preview">
<p class="muted">Vista previa · ${site.categories[post.category]?.name || ''} · <a href="/posts/${post.slug}/edit">Volver a editar</a></p>
<h1>${post.title}</h1>
<p class="lead">${post.excerpt}</p>
${post.cover?.src ? html`<img class="cover-preview big" src="/media-file/${post.cover.src}" alt="${post.cover.alt || ''}">` : ''}
<article class="content">${raw(contentHtml)}</article>
</section>`;
}

export function mediaView({ files, csrf }) {
  return html`<section>
<h1>Medios</h1>
<form method="post" action="/media/upload" enctype="multipart/form-data" class="card">
<input type="hidden" name="csrf" value="${csrf}">
<label>Subir imagen para usar en artículos<input type="file" name="file" accept="image/jpeg,image/png,image/webp,image/avif" required></label>
<button class="primary">Subir</button>
<p class="help">Las imágenes se re-codifican al subirlas: se eliminan los metadatos (GPS, cámara) y cualquier contenido oculto.</p>
</form>
<ul class="media-grid">
${files.map((f) => html`<li><img src="/media-file/${f}" alt="" loading="lazy"><code>![Descripción](/media/${f})</code></li>`)}
</ul>
</section>`;
}

export function pipelineView({ csrf, jobs, queueInfo }) {
  return html`<section>
<h1>Automatización</h1>
<p>El recolector y el redactor se ejecutan solos con GitHub Actions (8:00 y 12:00, publicación por la tarde). Desde aquí puedes lanzarlos a mano.</p>
<p class="muted">Noticias en cola: ${String(queueInfo.total)} (${String(queueInfo.unused)} sin usar). Última actualización: ${queueInfo.updatedAt || '—'}</p>
<div class="buttons">
${[
  ['collect', 'Recoger noticias ahora'],
  ['generate', 'Redactar artículos ahora'],
  ['publish', 'Publicar programados vencidos'],
  ['build', 'Generar el sitio (dist/)'],
  ['social', 'Publicar en redes pendientes'],
  ['sync', 'Sincronizar con GitHub (commit + push)'],
].map(([job, label]) => html`<form method="post" action="/pipeline/${job}" class="inline"><input type="hidden" name="csrf" value="${csrf}"><button>${label}</button></form>`)}
</div>
<h2>Últimas ejecuciones</h2>
<table class="list"><thead><tr><th>Tarea</th><th>Inicio</th><th>Estado</th><th>Detalle</th></tr></thead>
<tbody>${jobs.map((j) => html`<tr><td>${j.name}</td><td>${j.startedAt}</td><td><span class="status ${j.status}">${j.status}</span></td><td class="mono small">${j.detail || ''}</td></tr>`)}</tbody></table>
</section>`;
}

export function errorView(status, message) {
  return html`<section class="card narrow"><h1>Error ${String(status)}</h1><p>${message}</p><p><a href="/">Volver</a></p></section>`;
}

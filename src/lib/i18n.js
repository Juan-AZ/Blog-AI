// src/lib/i18n.js
// Idioma de la web pública: textos fijos de las plantillas, rutas y fechas.
// El idioma lo decide site.language ("es" o "en"). El panel de control (/panel/) y el panel de
// administración son solo para Juan y siguen en español; aquí solo va lo que ve el lector.

export const SUPPORTED = ['es', 'en'];

/** Rutas de archivo por idioma. Las de los artículos (/slug/) no llevan prefijo. */
export const ROUTES = {
  es: { category: 'categoria', tag: 'etiqueta', author: 'autor', search: 'buscar' },
  en: { category: 'category', tag: 'tag', author: 'author', search: 'search' },
};

/**
 * Páginas fijas con un papel concreto (los enlaces de la nota de IA, el pie, el JSON-LD...).
 * Clave interna → slug de la página en cada idioma.
 */
export const PAGE_SLUGS = {
  es: { editorial: 'politica-editorial', contact: 'contacto', cookies: 'cookies', privacy: 'privacidad', legal: 'aviso-legal', about: 'sobre-nosotros' },
  en: { editorial: 'editorial-policy', contact: 'contact', cookies: 'cookies', privacy: 'privacy', legal: 'legal-notice', about: 'about' },
};

const MONTHS = {
  es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

/** Textos fijos. {nombre} se sustituye por vars.nombre. */
export const STRINGS = {
  es: {
    forYou: 'Para ti',
    search: 'Buscar',
    sections: 'Secciones',
    sectionsAndTopics: 'Secciones y temas',
    mainNav: 'Principal',
    colorTheme: 'Tema de color',
    themeLight: 'Tema claro',
    themeDark: 'Tema oscuro',
    themeSystem: 'Tema del sistema',
    light: 'Claro',
    dark: 'Oscuro',
    system: 'Sistema',
    skip: 'Saltar al contenido',
    goHome: '{site}, ir a la portada',
    info: 'Información',
    cookieSettings: 'Configurar cookies',
    followUs: 'Síguenos',
    rights: 'Todos los derechos reservados.',
    ad: 'Publicidad',
    cookieAdsGoogle: 'La publicidad la gestiona Google con su propio aviso de consentimiento.',
    cookieNoAds: 'No hay publicidad ni seguimiento entre webs.',
    cookieTitle: 'Tu privacidad',
    cookieText: 'Con tu permiso guardamos en tu navegador un dato anónimo para medir cómo se usa {site} (sesiones, visitas que vuelven, lectura) y mejorar la web. {ads} Puedes cambiar de opinión cuando quieras en «Configurar cookies», al pie de la página.',
    moreInfo: 'Más información',
    cookieNecessary: 'Necesarias',
    cookieNecessaryText: '(siempre activas): recuerdan tu elección de cookies y el tema claro u oscuro.',
    cookieStats: 'Estadísticas',
    cookieStatsText: ': sesiones, usuarios nuevos y recurrentes, tiempo de lectura y clics, de forma agregada y sin identificarte.',
    cookieSave: 'Guardar mi elección',
    reject: 'Rechazar',
    configure: 'Configurar',
    accept: 'Aceptar',
    pagination: 'Paginación',
    newer: '← Más recientes',
    older: 'Más antiguos →',
    featured: 'Destacado',
    in30s: 'En 30 segundos',
    minRead: '{n} min de lectura',
    min: '{n} min',
    latestPage: 'Últimas noticias · Página {n}',
    homeIntro: 'Lo que se mueve hoy en inteligencia artificial, tecnología, coches eléctricos y finanzas.',
    noPosts: 'Todavía no hay artículos publicados.',
    moreNews: 'Más noticias',
    latestArticles: 'Últimos artículos',
    story: 'noticia',
    stories: 'noticias',
    sectionTopics: 'Temas de esta sección',
    noPostsYet: 'No hay artículos todavía.',
    authorSections: 'Secciones:',
    penNameNote: '{name} es un seudónimo editorial: una firma de la redacción de {site}, no un periodista concreto. Por eso no lleva foto ni biografía personal. Lo explicamos en la <a href="{editorial}#quien-firma-los-articulos">política editorial</a>.',
    howWeWork: 'Cómo trabajamos, qué papel tiene la inteligencia artificial y cómo corregimos los errores: <a href="{editorial}">política editorial</a>. Para correcciones o sugerencias: <a href="{contact}">contacto</a>',
    or: 'o',
    breadcrumbs: 'Migas de pan',
    share: 'Compartir',
    shareColon: 'Compartir:',
    home: 'Portada',
    articles: 'Artículos',
    infographicData: 'Ver datos de la infografía',
    concept: 'Concepto',
    value: 'Valor',
    penRole: 'Firma editorial de {section}',
    updatedOn: 'Actualizado el',
    copyLink: 'Copiar enlace',
    articleContents: 'Contenido del artículo',
    whatYouWillRead: 'Lo que vas a leer',
    faq: 'Preguntas frecuentes',
    sources: 'Fuentes consultadas',
    notice: 'Aviso:',
    aiNote: 'Este artículo{pen} ha sido elaborado por la redacción de {site} con ayuda de herramientas de inteligencia artificial, a partir de las fuentes citadas, y sus datos se han contrastado con ellas antes de publicarlo. Así trabajamos: <a href="{editorial}">política editorial</a>. ¿Ves un error? <a href="{contact}">Avísanos</a>.',
    aiNotePen: ', firmado con el seudónimo editorial {name},',
    related: 'Artículos relacionados',
    youMayLike: 'Te puede interesar',
    seeMore: 'Ver más',
    searchTerms: 'Términos de búsqueda',
    searchPlaceholder: 'Busca noticias: IA, Tesla, chips…',
    searchNoJs: 'El buscador necesita JavaScript. También puedes navegar por <a href="/">la portada</a> o por secciones.',
    notFound: 'Página no encontrada',
    notFoundText: 'Lo sentimos, la página que buscas no existe o se ha movido.',
    backHome: 'Volver a la portada',
    goSearch: 'Ir al buscador',
    latestNews: 'Últimas noticias',
    pageN: 'Página {n}',
    tagTitle: 'Noticias sobre {tag}',
    tagDescription: 'Todas las noticias y análisis de {site} sobre {tag}.',
    searchDescription: 'Busca en todas las noticias de {site}.',
    penNameLd: 'Seudónimo editorial de la redacción de {site}.',
  },
  en: {
    forYou: 'For you',
    search: 'Search',
    sections: 'Sections',
    sectionsAndTopics: 'Sections and topics',
    mainNav: 'Main',
    colorTheme: 'Color theme',
    themeLight: 'Light theme',
    themeDark: 'Dark theme',
    themeSystem: 'System theme',
    light: 'Light',
    dark: 'Dark',
    system: 'System',
    skip: 'Skip to content',
    goHome: '{site}, go to the home page',
    info: 'Information',
    cookieSettings: 'Cookie settings',
    followUs: 'Follow us',
    rights: 'All rights reserved.',
    ad: 'Advertisement',
    cookieAdsGoogle: 'Ads are managed by Google with its own consent notice.',
    cookieNoAds: 'There are no ads and no cross-site tracking.',
    cookieTitle: 'Your privacy',
    cookieText: 'With your permission we store an anonymous value in your browser to measure how {site} is used (sessions, returning visits, reading) and improve the site. {ads} You can change your mind at any time in “Cookie settings” at the bottom of the page.',
    moreInfo: 'More information',
    cookieNecessary: 'Necessary',
    cookieNecessaryText: '(always on): they remember your cookie choice and the light or dark theme.',
    cookieStats: 'Statistics',
    cookieStatsText: ': sessions, new and returning users, reading time and clicks, aggregated and without identifying you.',
    cookieSave: 'Save my choice',
    reject: 'Reject',
    configure: 'Settings',
    accept: 'Accept',
    pagination: 'Pagination',
    newer: '← Newer',
    older: 'Older →',
    featured: 'Featured',
    in30s: 'In 30 seconds',
    minRead: '{n} min read',
    min: '{n} min',
    latestPage: 'Latest news · Page {n}',
    homeIntro: 'What is moving today in artificial intelligence, technology, electric cars and finance.',
    noPosts: 'No articles have been published yet.',
    moreNews: 'More news',
    latestArticles: 'Latest articles',
    story: 'story',
    stories: 'stories',
    sectionTopics: 'Topics in this section',
    noPostsYet: 'No articles yet.',
    authorSections: 'Sections:',
    penNameNote: '{name} is an editorial pen name: a byline of the {site} newsroom, not a specific journalist. That is why there is no photo or personal biography. We explain it in our <a href="{editorial}#who-signs-the-articles">editorial policy</a>.',
    howWeWork: 'How we work, what role artificial intelligence plays and how we correct mistakes: <a href="{editorial}">editorial policy</a>. For corrections or suggestions: <a href="{contact}">contact</a>',
    or: 'or',
    breadcrumbs: 'Breadcrumbs',
    share: 'Share',
    shareColon: 'Share:',
    home: 'Home',
    articles: 'Articles',
    infographicData: 'See the infographic data',
    concept: 'Item',
    value: 'Value',
    penRole: '{section} editorial byline',
    updatedOn: 'Updated',
    copyLink: 'Copy link',
    articleContents: 'Article contents',
    whatYouWillRead: 'In this article',
    faq: 'Frequently asked questions',
    sources: 'Sources',
    notice: 'Notice:',
    aiNote: 'This article{pen} was produced by the {site} newsroom with the help of artificial intelligence tools, based on the sources cited, and its facts were checked against them before publication. How we work: <a href="{editorial}">editorial policy</a>. Spotted a mistake? <a href="{contact}">Let us know</a>.',
    aiNotePen: ', published under the editorial pen name {name},',
    related: 'Related articles',
    youMayLike: 'You may also like',
    seeMore: 'See more',
    searchTerms: 'Search terms',
    searchPlaceholder: 'Search the news: AI, Tesla, chips…',
    searchNoJs: 'Search needs JavaScript. You can also browse <a href="/">the home page</a> or the sections.',
    notFound: 'Page not found',
    notFoundText: 'Sorry, the page you are looking for does not exist or has moved.',
    backHome: 'Back to the home page',
    goSearch: 'Go to search',
    latestNews: 'Latest news',
    pageN: 'Page {n}',
    tagTitle: '{tag} news',
    tagDescription: 'All {site} news and analysis about {tag}.',
    searchDescription: 'Search all {site} news.',
    penNameLd: 'Editorial pen name of the {site} newsroom.',
  },
};

/** Idioma del sitio ("es" si falta o no está soportado). */
export function langOf(site) {
  const l = String(site?.language || 'es').slice(0, 2).toLowerCase();
  return SUPPORTED.includes(l) ? l : 'es';
}

/**
 * Texto fijo traducido. Si falta en el idioma, usa el español; si tampoco existe, devuelve la clave.
 * @param {object} site configuración del sitio
 * @param {string} key clave de STRINGS
 * @param {object} [vars] sustituciones {nombre}
 */
export function t(site, key, vars = {}) {
  const l = langOf(site);
  const base = STRINGS[l]?.[key] ?? STRINGS.es[key] ?? key;
  return String(base).replace(/\{(\w+)\}/g, (m, name) => (Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name] ?? '') : m));
}

export function routes(site) {
  return ROUTES[langOf(site)];
}

/** Slug público de una categoría (site.categories[clave].slug o la propia clave). */
export function categorySlug(site, key) {
  const c = site?.categories?.[key];
  return c && typeof c.slug === 'string' && c.slug ? c.slug : key;
}

export function categoryPath(site, key) {
  return `/${routes(site).category}/${categorySlug(site, key)}/`;
}

export function tagPath(site, tagSlug) {
  return `/${routes(site).tag}/${tagSlug}/`;
}

export function authorPath(site, authorSlug) {
  return `/${routes(site).author}/${authorSlug}/`;
}

export function searchPath(site) {
  return `/${routes(site).search}/`;
}

/** Ruta de una página fija por su papel: pagePath(site, 'editorial') → /editorial-policy/ */
export function pagePath(site, role) {
  const slug = PAGE_SLUGS[langOf(site)][role] || PAGE_SLUGS.es[role] || role;
  return `/${slug}/`;
}

/** Locale para Intl (es-ES / en-US). */
export function intlLocale(site) {
  return langOf(site) === 'en' ? 'en-US' : 'es-ES';
}

/** Fecha larga: «5 de diciembre de 2026» o «December 5, 2026», en la zona horaria del sitio. */
export function formatDate(site, input, zonedParts) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  // Sin función de zona horaria (o si falla), se usa la fecha en UTC para no romper la página.
  let p = null;
  try {
    if (typeof zonedParts === 'function') p = zonedParts(date, site?.timezone || 'Europe/Madrid');
  } catch {
    p = null;
  }
  if (!p) p = { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
  const l = langOf(site);
  return l === 'en' ? `${MONTHS.en[p.month - 1]} ${p.day}, ${p.year}` : `${p.day} de ${MONTHS.es[p.month - 1]} de ${p.year}`;
}

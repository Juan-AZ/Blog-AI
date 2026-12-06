// src/pipeline/topics.js
// Agrupa noticias de distintas fuentes por tema (similitud de titulares) y puntúa cada tema.
// Un tema es candidato si lo cubren al menos N fuentes distintas (las primarias cuentan doble).

const STOPWORDS = new Set(
  (
    'el la los las un una unos unas de del al a en y o u que se su sus por para con sin sobre entre ' +
    'es son ser ha han hay fue era como mas más pero ya muy este esta estos estas ese esa eso lo le les ' +
    'nuevo nueva nuevos nuevas the a an of to in and or for on with by is are was be has have it its from ' +
    'at as this that new now how why what will can about after into vs ya aqui así asi ' +
    'says said could would should over more than its their they you your our not but just first back up out off'
  ).split(/\s+/),
);

export function tokenize(text) {
  return [
    ...new Set(
      String(text || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length > 2 && !STOPWORDS.has(t)),
    ),
  ];
}

export function jaccard(a, b) {
  if (!a.length || !b.length) return 0;
  const setB = new Set(b);
  let inter = 0;
  for (const t of a) if (setB.has(t)) inter += 1;
  return inter / (a.length + b.length - inter);
}

/** Asigna categoría por palabras clave cuando la fuente cubre varias. */
const CATEGORY_HINTS = {
  'coches-electricos': ['electrico', 'electricos', 'electric', 'tesla', 'byd', 'bateria', 'battery', 'baterias', 'autonomia', 'carga', 'charging', 'cargador', 'vehiculo', 'vehicle', 'coche', 'coches', 'car', 'cars', 'robotaxi', 'waymo', 'rivian', 'polestar', 'hibrido', 'electrek', 'evs', 'hybrid', 'lucid', 'nio', 'xpeng', 'range', 'chargers', 'supercharger', 'autonomous', 'driverless', 'fsd'],
  'inteligencia-artificial': ['inteligencia', 'artificial', 'openai', 'chatgpt', 'anthropic', 'claude', 'gemini', 'deepmind', 'llm', 'modelo', 'model', 'agente', 'agentes', 'agents', 'copilot', 'grok', 'mistral', 'llama', 'genai', 'generativa', 'intelligence', 'chatbot', 'chatbots', 'models', 'agentic', 'xai', 'perplexity', 'deepseek', 'qwen'],
  finanzas: ['bolsa', 'acciones', 'bursatil', 'cotizacion', 'nasdaq', 'wall', 'stock', 'stocks', 'shares', 'earnings', 'ipo', 'opv', 'bitcoin', 'cripto', 'criptomonedas', 'criptomoneda', 'crypto', 'ethereum', 'inversores', 'investors', 'dividendo', 'dividendos', 'mercados', 'markets', 'trading', 'etf', 'fondos', 'ibex', 'beneficios', 'trimestrales', 'fed', 'bce', 'valoracion', 'market', 'wall street', 'revenue', 'profit', 'valuation', 'funding', 'raises', 'investment', 'inflation', 'rates', 'dow', 's&p', 'payrolls', 'jobs', 'treasury', 'bonds', 'coinbase'],
  tecnologia: ['chip', 'chips', 'semiconductor', 'robot', 'robotica', 'cuantico', 'cuantica', 'quantum', 'procesador', 'gpu', 'nvidia', 'satelite', 'smartphone', 'apple', 'samsung', 'robots', 'robotics', 'humanoid', 'processor', 'semiconductors', 'tsmc', 'intel', 'amd', 'qualcomm', 'satellite', 'spacex', 'iphone', 'android', 'qubit', 'qubits'],
};

export function guessCategory(tokens, fallbackCategories, validCategories) {
  let best = null;
  let bestScore = 0;
  for (const [cat, hints] of Object.entries(CATEGORY_HINTS)) {
    if (!validCategories.includes(cat)) continue;
    const score = tokens.filter((t) => hints.includes(t)).length;
    if (score > bestScore) {
      best = cat;
      bestScore = score;
    }
  }
  if (best) return best;
  return fallbackCategories.find((c) => validCategories.includes(c)) || validCategories[0];
}

/**
 * Agrupa elementos por similitud de título.
 * @param {Array} items elementos de la cola (con title, feedId, primary, priority, kind, publishedAt...)
 * @param {{threshold?: number, minSources?: number, now?: Date, validCategories: string[]}} opts
 */
export function clusterTopics(items, opts) {
  const threshold = opts.threshold ?? 0.34;
  const minSources = opts.minSources ?? 2;
  const now = (opts.now || new Date()).getTime();
  const clusters = [];

  const sorted = [...items].sort((a, b) => (a.priority ?? 2) - (b.priority ?? 2));
  for (const item of sorted) {
    const tokens = tokenize(item.title);
    if (tokens.length < 2) continue;
    let target = null;
    let bestSim = 0;
    for (const c of clusters) {
      const sim = jaccard(tokens, c.tokens);
      if (sim > bestSim) {
        bestSim = sim;
        target = c;
      }
    }
    if (target && bestSim >= threshold) {
      target.items.push(item);
      // El vocabulario del tema se amplía con moderación (intersección + nuevas palabras clave fuertes).
      target.tokens = [...new Set([...target.tokens, ...tokens])].slice(0, 40);
    } else {
      clusters.push({ tokens, items: [item] });
    }
  }

  return clusters
    .map((c) => {
      const sources = new Map();
      for (const it of c.items) {
        const key = it.publisher || it.feedId;
        const weight = it.primary || (it.kind === 'youtube' && it.priority === 1) ? 2 : 1;
        sources.set(key, Math.max(sources.get(key) || 0, weight));
      }
      const sourceScore = [...sources.values()].reduce((a, b) => a + b, 0);
      const newest = Math.max(...c.items.map((i) => new Date(i.publishedAt || i.collectedAt).getTime() || 0));
      const ageHours = Math.max(0, (now - newest) / 3600_000);
      const bestPriority = Math.min(...c.items.map((i) => i.priority ?? 3));
      const score = sourceScore * 10 + (4 - bestPriority) * 3 - ageHours * 0.5;
      const cats = c.items.flatMap((i) => i.categories || []);
      const category = guessCategory(c.tokens, cats, opts.validCategories);
      const lead = [...c.items].sort((a, b) => (a.priority ?? 3) - (b.priority ?? 3) || (b.summary?.length || 0) - (a.summary?.length || 0))[0];
      return {
        key: c.tokens.slice(0, 8).sort().join('-'),
        title: lead.title,
        tokens: c.tokens,
        category,
        sourceScore,
        distinctSources: sources.size,
        score: Math.round(score * 10) / 10,
        items: c.items,
        eligible: sourceScore >= minSources,
      };
    })
    .sort((a, b) => b.score - a.score);
}

/** true si el tema ya se ha cubierto (similitud con titulares recientes de artículos propios). */
/**
 * Parecido entre dos titulares (0-1). Además de Jaccard, si comparten al menos 3 palabras
 * significativas que suponen la mitad o más del titular más corto, se considera el mismo tema
 * (p. ej. «Nuevo pódcast: el vicepresidente de Google DeepMind revela…» y «El vicepresidente de
 * Google DeepMind advierte…»).
 */
export function titleSimilarity(a, b) {
  if (!a.length || !b.length) return 0;
  const setB = new Set(b);
  let inter = 0;
  for (const t of a) if (setB.has(t)) inter += 1;
  const j = inter / (a.length + b.length - inter);
  const overlap = inter >= 3 ? inter / Math.min(a.length, b.length) : 0;
  return overlap >= 0.5 ? Math.max(j, overlap) : j;
}

/** Conjuntos de palabras de un tema: su titular principal y el de cada noticia agrupada. */
export function topicTokenSets(topic) {
  const sets = [];
  if (topic?.title) sets.push(tokenize(topic.title));
  for (const i of Array.isArray(topic?.items) ? topic.items : []) if (i?.title) sets.push(tokenize(i.title));
  if (!sets.length && Array.isArray(topic?.tokens)) sets.push(topic.tokens);
  return sets.filter((t) => t.length);
}

/** Máximo parecido entre cualquier titular del tema y un texto. */
export function topicSimilarity(topic, text) {
  const target = tokenize(text);
  let best = Array.isArray(topic?.tokens) ? jaccard(topic.tokens, target) : 0;
  for (const set of topicTokenSets(topic)) best = Math.max(best, titleSimilarity(set, target));
  return best;
}

export function isAlreadyCovered(topic, coveredTitles, threshold = 0.3) {
  return coveredTitles.some((t) => topicSimilarity(topic, t) >= threshold);
}

/**
 * Busca un artículo ya existente (publicado o programado) que trate el mismo tema.
 * Compara el tema con el titular del artículo y con los titulares de sus fuentes (que están en el
 * mismo idioma que las noticias recogidas). Una URL de fuente compartida cuenta como mismo tema.
 * @param {{tokens: string[], items: Array<{id?: string, url?: string}>}} topic
 * @param {Array} posts
 * @param {number} [threshold]
 * @returns {{post: object, similarity: number, newItems: Array} | null}
 */
export function findRelatedPost(topic, posts, threshold = 0.3) {
  if (!topic || !Array.isArray(posts)) return null;
  const items = Array.isArray(topic.items) ? topic.items : [];
  let best = null;
  for (const post of posts) {
    if (!post || !post.slug || !['published', 'scheduled'].includes(post.status)) continue;
    const sources = Array.isArray(post.sources) ? post.sources : [];
    const postUrls = new Set(sources.map((s) => s && s.url).filter(Boolean));
    const postItemIds = new Set(Array.isArray(post.sourceItemIds) ? post.sourceItemIds : []);
    const sharedUrl = items.some((i) => (i.url && postUrls.has(i.url)) || (i.id && postItemIds.has(i.id)));
    const texts = [post.title, ...sources.map((s) => s && s.title)].filter(Boolean);
    let similarity = 0;
    for (const text of texts) similarity = Math.max(similarity, topicSimilarity(topic, text));
    if (sharedUrl) similarity = Math.max(similarity, 1);
    if (similarity >= threshold && (!best || similarity > best.similarity)) {
      const newItems = items.filter((i) => !(i.url && postUrls.has(i.url)) && !(i.id && postItemIds.has(i.id)));
      best = { post, similarity, newItems };
    }
  }
  return best;
}

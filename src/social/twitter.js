// src/social/twitter.js
// Publicación en X (Twitter) con la API v2 (POST /2/tweets) y OAuth 1.0a de usuario.
// Claves necesarias (app con permisos "Read and write"):
//   X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_TOKEN_SECRET
// La tarjeta con imagen se genera sola a partir de las etiquetas twitter:card del artículo.

import { oauth1Header } from './oauth1.js';
import { requestJson, fitText } from './http.js';

const ENDPOINT = process.env.X_API_BASE ? `${process.env.X_API_BASE}/2/tweets` : 'https://api.x.com/2/tweets';
const URL_LENGTH = 23; // X acorta todos los enlaces a 23 caracteres (t.co)

export const twitter = {
  name: 'twitter',
  label: 'X (Twitter)',
  isConfigured() {
    return ['X_API_KEY', 'X_API_SECRET', 'X_ACCESS_TOKEN', 'X_ACCESS_TOKEN_SECRET'].every((k) => Boolean(process.env[k]));
  },
  compose(post, url) {
    const base = post.socialText?.twitter || post.title;
    const text = fitText(base, 280 - URL_LENGTH - 2);
    return `${text}\n\n${url}`;
  },
  async publish(post, url) {
    const text = this.compose(post, url);
    const auth = oauth1Header({
      method: 'POST',
      url: ENDPOINT,
      consumerKey: process.env.X_API_KEY,
      consumerSecret: process.env.X_API_SECRET,
      token: process.env.X_ACCESS_TOKEN,
      tokenSecret: process.env.X_ACCESS_TOKEN_SECRET,
    });
    const data = await requestJson(ENDPOINT, {
      method: 'POST',
      headers: { Authorization: auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    const id = data?.data?.id;
    if (!id) throw new Error('X no devolvió el id del post');
    return { id, url: `https://x.com/i/web/status/${id}` };
  },
};

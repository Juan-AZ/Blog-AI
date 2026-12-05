// src/social/others.js
// Resto de redes. Cada adaptador expone: name, label, isConfigured(), compose(post, url), publish(post, url, ctx).
//  - bluesky: listo (usuario + contraseña de aplicación).
//  - telegram: listo (bot administrador de un canal).
//  - facebook: listo (página de Facebook con token de página).
//  - instagram: listo (cuenta profesional vinculada a una página; necesita URL pública de imagen).
//  - linkedin, tiktok, youtube: preparados; requieren aprobación de app por la plataforma (ver README).

import { requestJson, fitText } from './http.js';

const GRAPH = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || 'v23.0'}`;

export const bluesky = {
  name: 'bluesky',
  label: 'Bluesky',
  isConfigured() {
    return Boolean(process.env.BLUESKY_HANDLE && process.env.BLUESKY_APP_PASSWORD);
  },
  compose(post) {
    return fitText(post.socialText?.twitter || post.title, 290);
  },
  async publish(post, url) {
    const service = process.env.BLUESKY_SERVICE || 'https://bsky.social';
    const session = await requestJson(`${service}/xrpc/com.atproto.server.createSession`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: process.env.BLUESKY_HANDLE, password: process.env.BLUESKY_APP_PASSWORD }),
    });
    const record = {
      $type: 'app.bsky.feed.post',
      text: this.compose(post),
      createdAt: new Date().toISOString(),
      langs: ['es'],
      embed: { $type: 'app.bsky.embed.external', external: { uri: url, title: post.title, description: post.excerpt || '' } },
    };
    const data = await requestJson(`${service}/xrpc/com.atproto.repo.createRecord`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.accessJwt}` },
      body: JSON.stringify({ repo: session.did, collection: 'app.bsky.feed.post', record }),
    });
    const rkey = String(data?.uri || '').split('/').pop();
    return { id: data?.uri, url: rkey ? `https://bsky.app/profile/${process.env.BLUESKY_HANDLE}/post/${rkey}` : '' };
  },
};

export const telegram = {
  name: 'telegram',
  label: 'Telegram',
  isConfigured() {
    return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHANNEL_ID);
  },
  compose(post, url) {
    const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    return `<b>${esc(post.title)}</b>\n\n${esc(fitText(post.excerpt || '', 600))}\n\n<a href="${esc(url)}">Leer el artículo</a>`;
  },
  async publish(post, url) {
    const data = await requestJson(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHANNEL_ID, text: this.compose(post, url), parse_mode: 'HTML', link_preview_options: { is_disabled: false } }),
    });
    return { id: String(data?.result?.message_id || ''), url: '' };
  },
};

export const facebook = {
  name: 'facebook',
  label: 'Facebook',
  isConfigured() {
    return Boolean(process.env.FACEBOOK_PAGE_ID && process.env.FACEBOOK_PAGE_TOKEN);
  },
  compose(post) {
    return fitText(post.socialText?.facebook || post.excerpt || post.title, 1500);
  },
  async publish(post, url) {
    const body = new URLSearchParams({ message: this.compose(post), link: url, access_token: process.env.FACEBOOK_PAGE_TOKEN });
    const data = await requestJson(`${GRAPH()}/${encodeURIComponent(process.env.FACEBOOK_PAGE_ID)}/feed`, { method: 'POST', body });
    return { id: data?.id, url: data?.id ? `https://www.facebook.com/${data.id}` : '' };
  },
};

export const instagram = {
  name: 'instagram',
  label: 'Instagram',
  isConfigured() {
    return Boolean(process.env.INSTAGRAM_USER_ID && process.env.INSTAGRAM_TOKEN);
  },
  compose(post, url) {
    const text = post.socialText?.instagram || `${post.title}\n\n${post.excerpt || ''}`;
    return fitText(`${text}\n\nLee el artículo completo en el enlace de la bio. ${url}`, 2100);
  },
  async publish(post, url, ctx) {
    if (!ctx?.imageUrl) throw new Error('Instagram necesita una imagen pública (portada del artículo)');
    const base = `${GRAPH()}/${encodeURIComponent(process.env.INSTAGRAM_USER_ID)}`;
    const token = process.env.INSTAGRAM_TOKEN;
    const container = await requestJson(`${base}/media`, {
      method: 'POST',
      body: new URLSearchParams({ image_url: ctx.imageUrl, caption: this.compose(post, url), access_token: token }),
    });
    if (!container?.id) throw new Error('Instagram no devolvió el contenedor');
    // Espera a que Instagram procese la imagen (máx. ~60 s).
    for (let i = 0; i < 12; i += 1) {
      const st = await requestJson(`${GRAPH()}/${container.id}?fields=status_code&access_token=${encodeURIComponent(token)}`);
      if (st?.status_code === 'FINISHED') break;
      if (st?.status_code === 'ERROR') throw new Error('Instagram no pudo procesar la imagen');
      await new Promise((r) => setTimeout(r, 5000));
    }
    const published = await requestJson(`${base}/media_publish`, {
      method: 'POST',
      body: new URLSearchParams({ creation_id: container.id, access_token: token }),
    });
    return { id: published?.id, url: '' };
  },
};

function notReady(name, label, envs, help) {
  return {
    name,
    label,
    isConfigured() {
      return envs.every((k) => Boolean(process.env[k]));
    },
    compose(post) {
      return post.socialText?.[name] || post.title;
    },
    async publish() {
      throw new Error(`${label}: integración preparada pero no activada. ${help}`);
    },
  };
}

export const linkedin = notReady('linkedin', 'LinkedIn', ['LINKEDIN_TOKEN', 'LINKEDIN_ORG_ID'], 'Requiere app aprobada para la Community Management API.');
export const tiktok = notReady('tiktok', 'TikTok', ['TIKTOK_ACCESS_TOKEN'], 'La Content Posting API exige auditoría de la app y publica vídeo, no enlaces: se usará con los vídeos del canal sin cara.');
export const youtube = notReady('youtube', 'YouTube', ['YOUTUBE_REFRESH_TOKEN'], 'La subida de vídeos se hará con el flujo de vídeo (npm run video-script) y revisión humana antes de publicar.');

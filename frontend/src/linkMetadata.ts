import { Capacitor } from '@capacitor/core';
import { fetchLinkMetadata } from './api';
import { fromBase64 } from './e2e';

const MAX_TITLE = 200;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type PagePreview = { title: string | null; image: Blob | null };

/**
 * The native apps read the page themselves (Capacitor's fetch has no CORS), so sites that block the server's datacenter
 * address still get a preview; a browser can't read other sites, so it asks the server. Null when there's nothing to show.
 */
export async function pagePreview(url: string): Promise<PagePreview | null> {
  const page = await (Capacitor.isNativePlatform() ? fromPage(url) : fromServer(url)).catch(() => null);
  return page && (page.title || page.image) ? page : null;
}

async function fromServer(url: string): Promise<PagePreview | null> {
  const metadata = await fetchLinkMetadata(url);
  if (!metadata) return null;
  const [header, data] = metadata.image?.split(',') ?? [];
  return { title: metadata.title || null, image: data ? new Blob([fromBase64(data)], { type: header.slice('data:'.length).split(';')[0] }) : null };
}

// ponytail: the whole page is read into memory; fine for articles, cap the read if huge pages turn up.
async function fromPage(url: string): Promise<PagePreview | null> {
  const res = await fetch(url);
  if (!res.ok || !res.headers.get('content-type')?.toLowerCase().startsWith('text/html')) return null;
  const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
  const meta = (key: string) => doc.querySelector(`meta[property="${key}"], meta[name="${key}"]`)?.getAttribute('content')?.trim() || null;
  const src = meta('og:image') ?? meta('twitter:image');
  const imageUrl = src ? new URL(src, res.url || url) : null;
  return {
    title: clean(meta('og:title') ?? meta('twitter:title') ?? doc.title),
    image: imageUrl && /^https?:$/.test(imageUrl.protocol) ? await fetchImage(imageUrl.href).catch(() => null) : null,
  };
}

// SVG is left out: it can carry script and isn't a photo to shrink.
async function fetchImage(url: string) {
  const res = await fetch(url);
  const image = res.ok ? await res.blob() : null;
  return image && image.type.startsWith('image/') && !image.type.startsWith('image/svg') && image.size <= MAX_IMAGE_BYTES ? image : null;
}

function clean(text: string) {
  const title = text.replace(/\s+/g, ' ').trim();
  return !title ? null : title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE)}…` : title;
}

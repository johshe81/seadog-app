import { fetchLinkMetadata } from './api';
import { fromBase64 } from './e2e';

export type PagePreview = { title: string | null; image: Blob | null };

/** The server fetches the page and image so the device never contacts the linked site. Null when there's nothing to show. */
export async function pagePreview(url: string): Promise<PagePreview | null> {
  try {
    const metadata = await fetchLinkMetadata(url);
    if (!metadata) return null;
    const [header, data] = metadata.image?.split(',') ?? [];
    const title = metadata.title || null;
    const image = data ? new Blob([fromBase64(data)], { type: header.slice('data:'.length).split(';')[0] }) : null;
    return title || image ? { title, image } : null;
  } catch {
    return null;
  }
}

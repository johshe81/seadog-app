import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { decrypt } from './e2e';

const native = Capacitor.isNativePlatform();

const encryptedFiles = new Map<string, { key: CryptoKey; type: string; context: string }>();

/** Chat files are stored encrypted; once registered, useFileSrc and downloadFile decrypt the file at `url` with `key`. */
export const registerFile = (url: string, key: CryptoKey, type: string, context: string) => encryptedFiles.set(url, { key, type, context });

async function fetchFile(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  const file = encryptedFiles.get(url);
  return file ? new Blob([await decrypt(file.key, new Uint8Array(await res.arrayBuffer()), file.context)], { type: file.type }) : res.blob();
}

// Encrypted files are fetched and decrypted into blob URLs. The native apps fetch even plain files that way: they load the
// server cross-origin, so <img>/<audio> can't send the auth cookie, but Capacitor's patched fetch goes through the OS cookie jar.
// All of `urls` are fetched at once, each into its own place in the result, so a gallery has every photo ready before it's shown.
// A file still loading, or that failed, is ''.
export function useFileSrcs(urls: string[]) {
  const fetched = (url: string) => native || encryptedFiles.has(url);
  const [blobUrls, setBlobUrls] = useState(new Map<string, string>());
  // A key rather than the array, so callers can pass a fresh array every render.
  const list = urls.filter(fetched).join('\n');
  useEffect(() => {
    if (!list) return;
    const made = new Map<string, string>();
    let cancelled = false;
    for (const url of new Set(list.split('\n'))) {
      fetchFile(url)
        .then(b => {
          if (cancelled) return;
          made.set(url, URL.createObjectURL(b));
          setBlobUrls(m => new Map(m).set(url, made.get(url)!));
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
      made.forEach(u => URL.revokeObjectURL(u));
      setBlobUrls(m => new Map([...m].filter(([url, u]) => made.get(url) !== u)));
    };
  }, [list]);
  return urls.map(url => fetched(url) ? blobUrls.get(url) ?? '' : url);
}

export const useFileSrc = (url: string) => useFileSrcs([url])[0];

const base64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve((reader.result as string).split(',')[1]);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

// Web: a download link to the decrypted blob. Native: a WebView can't download, so the file is written to the app cache
// and handed to the share sheet (Save to Files / Photos / Downloads).
export async function downloadFile(url: string, name: string) {
  const blob = await fetchFile(url);
  if (!native) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    return;
  }
  const { uri } = await Filesystem.writeFile({ path: name, data: await base64(blob), directory: Directory.Cache });
  await Share.share({ files: [uri] }).catch((e: unknown) => {
    if (!/cancel/i.test(String(e))) throw e;
  });
}

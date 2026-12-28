import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useFileSrcs } from '../attachments';
import { isPageZoomed, usePhotoGestures } from '../usePhotoGestures';
import { Button } from './Button';
import { DownloadButton } from './DownloadButton';
import styles from './ImageAttachment.module.css';
import { Lightbox } from './Lightbox';
import './tokens.css';

type ImageAttachmentProps = {
  src: string;
  alt?: string;
  /** The photo's pixel size, so it takes its shape before it loads. */
  width?: number | null;
  height?: number | null;
  /** Sources of photos sent together with this one: they peek out behind it, and the viewer steps through all of them. */
  others?: string[];
  /** Called with the place of the photo shown in the viewer: 0 for `src`, then `others` in order.
   * Resolves to whether it worked; if not, the viewer closes, as it would cover the error. */
  onDownload: (index: number) => Promise<boolean>;
};

const LAYERS_BEHIND = 2;

export function ImageAttachment({ src, alt = 'Photo', width, height, others = [], onDownload }: ImageAttachmentProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const photos = [src, ...others];
  const urls = useFileSrcs(photos).map(u => u || undefined);
  const url = urls[0];
  const [ratio, setRatio] = useState(width && height ? width / height : undefined);
  const [loaded, setLoaded] = useState(false);
  const [picked, setPicked] = useState(0);
  // The photo being viewed can be deleted by its sender.
  const shown = Math.min(picked, photos.length - 1);

  const stacked = photos.length > 1;
  const step = (by: number) => setPicked((shown + by + photos.length) % photos.length);
  const label = stacked ? `${alt} ${shown + 1} of ${photos.length}` : alt;

  // The controls sit around the photo where there's room, so CSS needs where its edges are on screen. Followed by element, not
  // by index: a photo first shown alone becomes a new element when the rest of its batch arrives and it turns into a gallery.
  const [shownImg, setShownImg] = useState<HTMLImageElement | null>(null);
  const { resetZoom, gestures } = usePhotoGestures(dialog, shownImg, step);
  useEffect(() => {
    const box = dialog.current;
    const img = shownImg;
    if (!box || !img) return;
    const place = () => {
      resetZoom();
      const r = img.getBoundingClientRect();
      for (const [edge, px] of [['top', r.top], ['right', r.right], ['bottom', r.bottom], ['left', r.left]] as const) box.style.setProperty(`--img-${edge}`, `${px}px`);
    };
    const observer = new ResizeObserver(place);
    observer.observe(img);
    observer.observe(box);
    return () => observer.disconnect();
  }, [shownImg, resetZoom]);

  // An attribute rather than state, so zooming the page doesn't re-render every photo in the chat.
  useEffect(() => {
    const update = () => dialog.current?.toggleAttribute('data-page-zoomed', isPageZoomed());
    update();
    window.visualViewport?.addEventListener('resize', update);
    return () => window.visualViewport?.removeEventListener('resize', update);
  }, []);

  return (
    <>
      <button type="button" className={`${styles.thumb}${loaded ? '' : ` ${styles.loading}`}${stacked ? ` ${styles.stacked}` : ''}`}
        aria-label={stacked ? `Open ${photos.length} ${alt.toLowerCase()}s` : `Open ${alt.toLowerCase()}`}
        onClick={() => {
          setPicked(0);
          resetZoom();
          dialog.current?.showModal();
        }}>
        {others.slice(0, LAYERS_BEHIND).map((s, i) =>
          <img key={s} className={styles.behind} data-layer={i + 1} src={urls[i + 1]} alt="" loading="lazy" draggable={false} />)}
        {/* Long-pressing an image would open the browser's image menu instead of revealing the message's actions. */}
        <img src={url} alt={alt} loading="lazy" draggable={false} onContextMenu={e => e.preventDefault()}
          style={ratio ? { '--ratio': ratio } as CSSProperties : undefined}
          onLoad={e => {
            setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight);
            setLoaded(true);
          }} />
        {stacked && <span className={styles.count} aria-hidden="true">+{others.length}</span>}
      </button>
      <Lightbox ref={dialog} label={label} className={styles.viewer} {...gestures}
        onKeyDown={e => {
          if (!stacked || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
          e.preventDefault();
          step(e.key === 'ArrowLeft' ? -1 : 1);
        }}>
        {stacked
          ? <div className={styles.gallery}>
              {/* Every photo stays mounted and decoded, so stepping only swaps which one shows. */}
              {photos.map((p, i) => <img key={p} ref={i === shown ? setShownImg : undefined} className={styles.full} src={urls[i]} alt={label} hidden={i !== shown} draggable={false} />)}
              <Button type="button" variant="icon" className={styles.previous} icon="back" aria-label="Previous photo" title="Previous" onClick={() => step(-1)} />
              <Button type="button" variant="icon" className={styles.next} icon="next" aria-label="Next photo" title="Next" onClick={() => step(1)} />
              <span className={styles.counter} aria-live="polite">{shown + 1} / {photos.length}</span>
            </div>
          : <img ref={setShownImg} className={styles.full} src={url} alt={alt} />}
        <DownloadButton className={styles.download} label="Download photo" onDownload={async () => { if (!await onDownload(shown)) dialog.current?.close(); }} />
      </Lightbox>
    </>
  );
}

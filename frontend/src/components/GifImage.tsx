import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import styles from './GifImage.module.css';
import './tokens.css';

type GifImageProps = {
  src: string;
  width: number;
  height: number;
  alt: string;
  paused?: boolean;
};

function freeze(i: HTMLImageElement | null, c: HTMLCanvasElement | null) {
  if (!i?.complete || !c) return;
  c.width = i.naturalWidth;
  c.height = i.naturalHeight;
  c.getContext('2d')?.drawImage(i, 0, 0);
}

// An <img> can't pause a GIF, so pausing paints the current frame onto a canvas and shows that instead.
// Cross-origin GIFs taint the canvas, which only blocks reading pixels back, not showing them.
export function GifImage({ src, width, height, alt, paused = false }: GifImageProps) {
  const img = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [loaded, setLoaded] = useState(false);

  useLayoutEffect(() => {
    if (paused) freeze(img.current, canvas.current);
  }, [paused]);

  return (
    <div className={loaded ? styles.gif : `${styles.gif} ${styles.loading}`} style={{ '--ratio': width / height } as CSSProperties}>
      <img ref={img} src={src} width={width} height={height} alt={alt} hidden={paused} loading="lazy" referrerPolicy="no-referrer" draggable={false}
        onLoad={() => {
          setLoaded(true);
          if (paused) freeze(img.current, canvas.current);
        }} onContextMenu={e => e.preventDefault()} />
      <canvas ref={canvas} width={width} height={height} role="img" aria-label={alt} hidden={!paused} />
    </div>
  );
}

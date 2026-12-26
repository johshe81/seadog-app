import { useFileSrc } from '../attachments';
import styles from './LinkPreview.module.css';
import './tokens.css';

type LinkPreviewProps = {
  url: string;
  title?: string | null;
  /** The image's URL; chat files registered as encrypted are decrypted first (see useFileSrc). */
  image?: string;
  className?: string;
};

function PreviewImage({ src }: { src: string }) {
  const url = useFileSrc(src);
  return <img className={styles.image} src={url || undefined} alt="" draggable={false} />;
}

export function LinkPreview({ url, title, image, className }: LinkPreviewProps) {
  if (!title && !image) return null;
  return (
    <a className={`${styles.preview}${className ? ` ${className}` : ''}`} href={url} target="_blank" rel="noopener noreferrer" aria-label={title || url}>
      {image && <PreviewImage src={image} />}
      {title && <span className={styles.title}>{title}</span>}
    </a>
  );
}

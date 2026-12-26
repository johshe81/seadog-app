import { Icon } from './Icon';
import styles from './FileAttachment.module.css';
import './tokens.css';

type FileAttachmentProps = {
  /** The uploaded file name; files sent before names were kept have none. */
  name?: string | null;
  /** The file's kind, e.g. "PDF document". */
  label: string;
  onOpen: () => void;
};

export function FileAttachment({ name, label, onOpen }: FileAttachmentProps) {
  return (
    <button type="button" className={styles.file} aria-label={`Download ${name ?? label.toLowerCase()}`} onClick={onOpen}>
      <Icon name="file" />
      <span className={styles.text}>
        <span className={styles.name}>{name ?? label}</span>
        {name && <span className={styles.kind}>{label}</span>}
      </span>
    </button>
  );
}

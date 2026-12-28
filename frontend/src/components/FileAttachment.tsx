import { useBusy } from '../useBusy';
import { Icon } from './Icon';
import styles from './FileAttachment.module.css';
import './tokens.css';

type FileAttachmentProps = {
  /** The uploaded file name; files sent before names were kept have none. */
  name?: string | null;
  /** The file's kind, e.g. "PDF document". */
  label: string;
  /** Shows a spinner and ignores further taps until this settles. */
  onOpen: () => Promise<unknown>;
};

export function FileAttachment({ name, label, onOpen }: FileAttachmentProps) {
  const [opening, open] = useBusy(onOpen);
  return (
    <button type="button" className={styles.file} aria-label={`Download ${name ?? label.toLowerCase()}`} aria-disabled={opening} onClick={open}>
      <Icon name={opening ? 'loader' : 'file'} />
      <span className={styles.text}>
        <span className={styles.name}>{name ?? label}</span>
        {name && <span className={styles.kind}>{label}</span>}
      </span>
    </button>
  );
}

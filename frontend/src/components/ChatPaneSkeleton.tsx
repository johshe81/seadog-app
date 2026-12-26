import { ChatSkeleton } from './ChatSkeleton';
import styles from './ChatPaneSkeleton.module.css';
import { Skeleton } from './Skeleton';
import './tokens.css';

/** Stands in for a whole chat pane before it's known which chat will open. */
export function ChatPaneSkeleton() {
  return (
    <>
      <div className={styles.header}><Skeleton text width="30%" /></div>
      <ol className={styles.messages} aria-busy="true"><ChatSkeleton /></ol>
      <Skeleton />
    </>
  );
}

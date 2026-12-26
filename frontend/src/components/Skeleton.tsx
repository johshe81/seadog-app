import styles from './Skeleton.module.css';
import './tokens.css';

type SkeletonProps = {
  as?: 'div' | 'li';
  width?: string;
  /** One line of text tall instead of one control tall. */
  text?: boolean;
};

export function Skeleton({ as: Tag = 'div', width, text }: SkeletonProps) {
  return <Tag className={text ? `${styles.bar} ${styles.text}` : styles.bar} style={{ width }} aria-hidden="true" />;
}

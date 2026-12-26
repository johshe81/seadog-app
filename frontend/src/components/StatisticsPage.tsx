import { Note } from './Note';
import { Page } from './Page';
import { PaneHeader } from './PaneHeader';
import styles from './StatisticsPage.module.css';
import './tokens.css';

export type Statistics = { registeredUsers: number; messagesLastWeek: number };

type StatisticsPageProps = {
  /** `undefined` while loading. */
  stats?: Statistics;
  error?: string;
  onBack: () => void;
};

export function StatisticsPage({ stats, error, onBack }: StatisticsPageProps) {
  return (
    <Page>
      <PaneHeader title="Statistics" onBack={onBack} />
      {error && <Note tone="error">{error}</Note>}
      {!stats && !error && <Note>Loading…</Note>}
      {stats && (
        <dl className={styles.stats}>
          <div><dt>Registered users</dt><dd>{stats.registeredUsers.toLocaleString()}</dd></div>
          <div><dt>Messages sent, last 7 days</dt><dd>{stats.messagesLastWeek.toLocaleString()}</dd></div>
        </dl>
      )}
    </Page>
  );
}

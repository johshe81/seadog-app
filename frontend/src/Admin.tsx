import { useCallback, useEffect, useState, useTransition } from 'react';
import { api, appLink, message } from './api';
import { InvitesPage, type InviteView } from './components/InvitesPage';
import { StatisticsPage, type Statistics } from './components/StatisticsPage';

const inviteLink = (id: string) => appLink(`/register/${id}`);

export function InvitesPane({ onChanged, onBack }: { onChanged: () => void; onBack: () => void }) {
  const [invites, setInvites] = useState<InviteView[]>();
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  const load = useCallback(() => api<InviteView[]>('/api/invites').then(setInvites, e => setError(message(e))), []);
  useEffect(() => { load(); }, [load]);

  const review = (id: string, action: 'approve' | 'deny', body: object = {}) => startTransition(async () => {
    setError('');
    try {
      await api(`/api/invites/${encodeURIComponent(id)}/${action}`, body);
      await load();
      onChanged();
    } catch (e) {
      setError(message(e));
    }
  });

  return <InvitesPage invites={invites} error={error} pending={pending} linkFor={inviteLink}
    onApprove={(id, twoFactorOff) => review(id, 'approve', { twoFactorOff })} onDeny={id => review(id, 'deny')} onBack={onBack} />;
}

export function StatisticsPane({ onBack }: { onBack: () => void }) {
  const [stats, setStats] = useState<Statistics>();
  const [error, setError] = useState('');

  useEffect(() => { api<Statistics>('/api/statistics').then(setStats, e => setError(message(e))); }, []);

  return <StatisticsPage stats={stats} error={error} onBack={onBack} />;
}

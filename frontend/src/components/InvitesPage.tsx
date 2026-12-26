import { useState } from 'react';
import { dayLabel } from '../dayLabel';
import { Button } from './Button';
import { Heading } from './Heading';
import { Input } from './Input';
import { List, ListActions } from './List';
import { Note } from './Note';
import { Page } from './Page';
import { PaneHeader } from './PaneHeader';

/** 	woFactorOff: the invited user registers with two-factor authentication turned off. */
export type InviteView = { id: string; email: string; requestedAt: string; approved: boolean; twoFactorOff?: boolean };

type InvitesPageProps = {
  /** `undefined` while loading. */
  invites?: InviteView[];
  error?: string;
  pending?: boolean;
  /** The one-time registration link for an approved invite. */
  linkFor: (id: string) => string;
  onApprove: (id: string, twoFactorOff: boolean) => void;
  onDeny: (id: string) => void;
  onBack: () => void;
};

export function InvitesPage({ invites, error, pending, linkFor, onApprove, onDeny, onBack }: InvitesPageProps) {
  const [copied, setCopied] = useState<string>();
  const waiting = invites?.filter(i => !i.approved);
  const approved = invites?.filter(i => i.approved);
  const copy = (id: string) => navigator.clipboard.writeText(linkFor(id)).then(() => setCopied(id), () => {});

  return (
    <Page scroll>
      <PaneHeader title="Invites" onBack={onBack} />
      {error && <Note tone="error">{error}</Note>}
      <section>
        <Heading level={3}>Pending</Heading>
        {!invites && !error && <Note>Loading…</Note>}
        {waiting?.length === 0 && <Note>No pending invite requests.</Note>}
        <List>
          {waiting?.map(i => (
            <li key={i.id}>
              <span>{i.email} · <time dateTime={i.requestedAt}>{dayLabel(i.requestedAt)}</time></span>
              <ListActions>
                <Button variant="small" onClick={() => onApprove(i.id, false)} disabled={pending}>Approve</Button>
                <Button variant="small" onClick={() => onApprove(i.id, true)} disabled={pending}>Approve without 2FA</Button>
                <Button variant="small" onClick={() => onDeny(i.id)} disabled={pending}>Deny</Button>
              </ListActions>
            </li>
          ))}
        </List>
      </section>
      {!!approved?.length && (
        <section>
          <Heading level={3}>Approved</Heading>
          <Note>Send each person their link. It works once.</Note>
          <List>
            {approved.map(i => (
              <li key={i.id}>
                <label>{i.email}{i.twoFactorOff && ' · without 2FA'}<Input readOnly value={linkFor(i.id)} onFocus={e => e.currentTarget.select()} /></label>
                <Button variant="icon" icon={copied === i.id ? 'check' : 'copy'} aria-label={copied === i.id ? 'Copied' : `Copy link for ${i.email}`} title="Copy link" onClick={() => copy(i.id)} />
              </li>
            ))}
          </List>
        </section>
      )}
    </Page>
  );
}

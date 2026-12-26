import { Button } from './Button';
import { Heading } from './Heading';
import type { PushPermission } from '../notifications';
import { Note } from './Note';
import './tokens.css';

type NotificationSettingsProps = {
  permission: PushPermission;
  onEnable: () => void;
};

export function NotificationSettings({ permission, onEnable }: NotificationSettingsProps) {
  return (
    <section>
      <Heading level={3}>Notifications</Heading>
      {permission === 'default' && <Button variant="small" onClick={onEnable}>Enable notifications</Button>}
      {permission === 'granted' && <Note>You'll be notified of new messages and likes.</Note>}
      {permission === 'denied' && <Note>Notifications are blocked. Allow them in your browser's site settings or the app's system settings.</Note>}
      {permission === 'unsupported' && <Note>This browser doesn't support notifications. On iPhone, open SeaDog in Safari, tap Share → Add to Home Screen, and open it from there.</Note>}
    </section>
  );
}

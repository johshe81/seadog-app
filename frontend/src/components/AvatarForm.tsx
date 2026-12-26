import { useRef } from 'react';
import type { UserView } from '../api';
import { Avatar } from './Avatar';
import styles from './AvatarForm.module.css';
import { Button } from './Button';
import { Heading } from './Heading';
import { Note } from './Note';
import './tokens.css';

type AvatarFormProps = {
  user: UserView;
  pending?: boolean;
  error?: string;
  onUpload: (file: File) => void;
};

export function AvatarForm({ user, pending, error, onUpload }: AvatarFormProps) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <section>
      <Heading level={3}>Your avatar</Heading>
      <div className={styles.row}>
        <Avatar user={user} size="large" />
        <input ref={picker} type="file" accept="image/*" hidden aria-label="Avatar image"
          onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) onUpload(file);
          }} />
        <Button variant="small" loading={pending} onClick={() => picker.current?.click()}>{user.avatarId ? 'Change photo' : 'Upload photo'}</Button>
      </div>
      {error && <Note tone="error">{error}</Note>}
    </section>
  );
}

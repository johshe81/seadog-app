import { useRef } from 'react';
import { displayName, type UserView } from '../api';
import { Avatar } from './Avatar';
import { Button } from './Button';
import styles from './FriendCard.module.css';
import { Lightbox } from './Lightbox';
import { Note } from './Note';
import './tokens.css';

type FriendCardProps = {
  user: UserView;
  /** Shows the photo controls; the server refuses photos of anyone else. */
  friend?: boolean;
  pending?: boolean;
  error?: string;
  /** Sets a photo of the person that only the signed-in user sees. */
  onChangePhoto: (file: File) => void;
  /** Goes back to the person's own photo. */
  onResetPhoto: () => void;
  onClose: () => void;
};

const open = (dialog: HTMLDialogElement | null) => {
  if (dialog && !dialog.open) dialog.showModal();
};

/** A person's large avatar, name and email in a modal that opens as it mounts; unmount it on `onClose`. */
export function FriendCard({ user, friend, pending, error, onChangePhoto, onResetPhoto, onClose }: FriendCardProps) {
  const picker = useRef<HTMLInputElement>(null);
  const name = displayName(user);
  return (
    <Lightbox ref={open} label={name} onClose={onClose}>
      <div className={styles.card}>
        <Avatar user={user} size="xlarge" />
        <h2 className={styles.name}>{name}</h2>
        {user.name && <p className={styles.email}>{user.email}</p>}
        {friend && (
          <>
            <input ref={picker} type="file" accept="image/*" hidden aria-label={`Photo of ${name}`}
              onChange={e => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) onChangePhoto(file);
              }} />
            <div className={styles.actions}>
              <Button variant="small" loading={pending} onClick={() => picker.current?.click()}>{user.customAvatarId ? 'Change photo' : 'Add your own photo'}</Button>
              {user.customAvatarId && <Button variant="small" disabled={pending} onClick={onResetPhoto}>Reset photo</Button>}
            </div>
            <Note>Only you see this photo.</Note>
          </>
        )}
        {error && <Note tone="error">{error}</Note>}
      </div>
    </Lightbox>
  );
}

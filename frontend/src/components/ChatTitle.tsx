import { useState } from 'react';
import { Button } from './Button';
import styles from './ChatTitle.module.css';
import { Input } from './Input';
import './tokens.css';

const MAX_TITLE_LENGTH = 120;

type ChatTitleProps = {
  /** Empty when the chat has neither a custom title nor a text message yet. */
  title: string;
  /** Called with the trimmed title on Enter or blur; empty resets it to the first message. */
  onRename: (title: string) => void;
};

export function ChatTitle({ title, onRename }: ChatTitleProps) {
  const [editing, setEditing] = useState(false);

  if (!editing)
    return (
      <Button type="button" variant="link" className={styles.title} title="Rename chat" onClick={() => setEditing(true)}>
        {title || <span className={styles.placeholder}>Add a title</span>}
      </Button>
    );

  return (
    <Input
      className={styles.input}
      aria-label="Chat title"
      placeholder="Chat title"
      defaultValue={title}
      maxLength={MAX_TITLE_LENGTH}
      autoFocus
      onFocus={e => e.currentTarget.select()}
      onKeyDown={e => {
        if (e.key === 'Escape') e.currentTarget.value = title;
        if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
      }}
      onBlur={e => {
        setEditing(false);
        const next = e.currentTarget.value.trim();
        if (next !== title) onRename(next);
      }}
    />
  );
}

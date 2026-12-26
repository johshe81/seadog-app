import type { FormEvent } from 'react';
import { Button } from './Button';
import { Heading } from './Heading';
import { Input } from './Input';
import styles from './NameForm.module.css';
import './tokens.css';

type NameFormProps = {
  name?: string | null;
  pending?: boolean;
  onSave: (name: string) => void;
};

export function NameForm({ name, pending, onSave }: NameFormProps) {
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onSave(String(new FormData(e.currentTarget).get('name')));
  };

  return (
    <section>
      <Heading level={3}>Your name</Heading>
      <form className={styles.row} onSubmit={submit}>
        <Input name="name" aria-label="Your name" placeholder="Shown instead of your email" maxLength={100} defaultValue={name ?? ''} />
        <Button disabled={pending}>Save</Button>
      </form>
    </section>
  );
}

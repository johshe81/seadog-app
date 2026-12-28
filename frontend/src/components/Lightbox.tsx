import type { ComponentProps, KeyboardEvent, ReactNode, Ref } from 'react';
import { Button } from './Button';
import styles from './Lightbox.module.css';
import './tokens.css';

const TABBABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

type LightboxProps = {
  /** Open it with `ref.current.showModal()`. */
  ref: Ref<HTMLDialogElement>;
  label: string;
  children: ReactNode;
  /** Classes for the dialog. Setting `--close-top` and `--close-right` on it moves the close button from the corner. */
  className?: string;
  onClose?: () => void;
  /** Keys pressed anywhere in the open lightbox, e.g. arrows to step through a gallery. */
  onKeyDown?: (e: KeyboardEvent<HTMLDialogElement>) => void;
} & Pick<ComponentProps<'dialog'>, 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel'>;

/** A full-screen modal over a dark backdrop for viewing one thing large; closes on the backdrop, the close button or Escape. Tab cycles
 * through its controls without leaving it. */
export function Lightbox({ ref, label, children, className, onClose, onKeyDown, ...pointerHandlers }: LightboxProps) {
  return (
    <dialog
      {...pointerHandlers}
      ref={ref}
      className={className ? `${styles.dialog} ${className}` : styles.dialog}
      aria-label={label}
      onClose={onClose}
      onKeyDown={e => {
        onKeyDown?.(e);
        if (e.key !== 'Tab') return;
        // The close button comes last, so only the first stop needs looking up.
        const close = e.currentTarget.lastElementChild as HTMLElement;
        const first = [...e.currentTarget.querySelectorAll<HTMLElement>(TABBABLE)]
          .find(el => !el.closest('[hidden]') && el.checkVisibility?.() !== false) ?? close;
        const [from, to] = e.shiftKey ? [first, close] : [close, first];
        if (document.activeElement !== from) return;
        e.preventDefault();
        to.focus();
      }}
      onClick={e => {
        // Keeps the click from reaching the chat bubble behind it.
        e.stopPropagation();
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      {children}
      <Button variant="icon" className={styles.close} icon="close" aria-label="Close" autoFocus onClick={e => e.currentTarget.closest('dialog')?.close()} />
    </dialog>
  );
}

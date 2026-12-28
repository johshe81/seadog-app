import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type DragEvent, type FormEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import type { Gif, Message, UserView } from '../api';
import { dayLabel } from '../dayLabel';
import { ACCEPT, documentLabel } from '../fileTypes';
import { firstLink, linkify } from '../linkify';
import { AudioClip } from './AudioClip';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { DownloadButton } from './DownloadButton';
import { FileAttachment } from './FileAttachment';
import { GifImage } from './GifImage';
import { GifPicker } from './GifPicker';
import styles from './ChatThread.module.css';
import { ChatSkeleton } from './ChatSkeleton';
import { ChatTitle } from './ChatTitle';
import { EmojiPicker } from './EmojiPicker';
import { Icon } from './Icon';
import { ImageAttachment } from './ImageAttachment';
import { LinkPreview } from './LinkPreview';
import { Note } from './Note';
import { PaneHeader } from './PaneHeader';
import { TypingDots } from './TypingDots';
import { UploadProgress } from './UploadProgress';
import './tokens.css';

type ChatThreadProps = {
  title: string;
  /** The editable chat title shown centered in the header; `undefined` while loading. */
  chatTitle?: string;
  onRename?: (title: string) => void;
  messages?: Message[];
  firstMessageIndex?: number;
  /** More messages precede `messages`; scrolling near the top calls `onLoadOlder` to prepend them. */
  hasOlder?: boolean;
  onLoadOlder?: () => void;
  meId: string;
  /** A chat with only yourself: its empty state invites notes instead of a hello. */
  alone?: boolean;
  /** When given, other people's messages start with their avatar. */
  members?: UserView[];
  /** Clicking an avatar calls this with the person's id. */
  onOpenMember?: (id: string) => void;
  nameOf: (id: string) => string;
  text: string;
  sending?: boolean;
  editing?: boolean;
  error?: string;
  /** Someone's security key changed; shown until `onTrustKey` accepts it. */
  keyWarning?: string;
  onTrustKey?: () => void;
  /** People typing right now, shown as animated dots after the last message. */
  typing?: string[];
  onTextChange: (text: string) => void;
  onSend: () => void;
  /** Files being sent right now, shown as a bubble of yours after the last message until they're all sent. */
  uploading?: ComponentProps<typeof UploadProgress>;
  /** Called once with every file picked or dropped together, in order. */
  onAttach: (files: File[]) => void;
  onSendGif: (gif: Gif) => void;
  attachmentUrl: (id: string) => string;
  /** The attachment URL of the clip playing in the bottom player, if any. */
  playingAudio?: string;
  onPlayAudio: (src: string, title: string) => void;
  /** Resolves to whether every file was downloaded. */
  onDownloadAttachments: (ids: string[]) => Promise<boolean>;
  /** Called once with every file of a bubble: one, or all the photos of a stack. */
  onDeleteAttachments: (ids: string[]) => void;
  onDeleteGif: (index: number) => void;
  onLikeChange: (index: number, liked: boolean) => void;
  onEdit: (index: number) => void;
  onCancelEdit: () => void;
  onBack: () => void;
  headerActions?: ReactNode;
};

const LONG_PRESS_MS = 300;
const DOUBLE_TAP_MS = 300;
// checked at render only, so the button can outlive the window until the next refresh; the server rejects late edits.
const EDIT_WINDOW_MS = 3 * 60 * 1000;
const LOAD_OLDER_PX = 200;
const DIVIDER_GAP_MS = 30 * 60 * 1000;
const NEAR_BOTTOM_PX = 120;

const photoGroup = (m: Message) => m.attachment?.contentType.startsWith('image/') ? m.attachment.group : undefined;
// Photos sent together show as one stack, as long as nothing came between them.
const sameStack = (a: Message, b: Message) => !!photoGroup(a) && photoGroup(a) === photoGroup(b) && a.senderId === b.senderId;

const stamp = (sentAt: string) => `${dayLabel(sentAt)} ${new Date(sentAt).toLocaleTimeString([], { timeStyle: 'short' })}`;

export function ChatThread({ title, chatTitle, onRename, messages, firstMessageIndex = 0, hasOlder, onLoadOlder, meId, alone, members, onOpenMember, nameOf, text, sending, editing, error, keyWarning, onTrustKey, typing, onTextChange, onSend, uploading, onAttach, onSendGif, attachmentUrl, playingAudio, onPlayAudio, onDownloadAttachments, onDeleteAttachments, onDeleteGif, onLikeChange, onEdit, onCancelEdit, onBack, headerActions }: ChatThreadProps) {
  const list = useRef<HTMLOListElement>(null);
  const bottom = useRef<HTMLLIElement>(null);
  const fromBottom = useRef(0);
  const filePicker = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const pressTimer = useRef<number>(undefined);
  const [revealed, setRevealed] = useState<number | null>(null);
  const touchY = useRef(0);
  const [titleHidden, setTitleHidden] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const [blinking, setBlinking] = useState<number | null>(null);
  const [reduceMotion] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  // Focusing on touch devices pops the keyboard, which shrinks the viewport and scrolls the thread.
  const [touch] = useState(() => window.matchMedia?.('(pointer: coarse)').matches ?? false);
  const [toggledGifs, setToggledGifs] = useState(new Set<number>());
  const toggleGif = (i: number) => setToggledGifs(s => s.has(i) ? new Set([...s].filter(x => x !== i)) : new Set(s).add(i));

  const lastTap = useRef({ index: -1, time: 0 });

  const endPress = () => clearTimeout(pressTimer.current);
  // Double-tap timed off clicks rather than dblclick, which iOS Safari doesn't fire on touch.
  const revealProps = (index: number, toggleLike?: () => void) => ({
    onClick: (e: MouseEvent) => {
      e.stopPropagation();
      setRevealed(index);
      if (!toggleLike || (e.target as Element).closest('a, button, dialog')) return;
      const now = Date.now();
      if (lastTap.current.index === index && now - lastTap.current.time < DOUBLE_TAP_MS) {
        lastTap.current.index = -1;
        toggleLike();
      } else lastTap.current = { index, time: now };
    },
    onMouseDown: (e: MouseEvent) => {
      if (toggleLike && e.detail > 1) e.preventDefault();
    },
    onPointerDown: (e: PointerEvent) => {
      // A second finger (a pinch) must not leave the first finger's timer running.
      endPress();
      if (e.pointerType === 'touch' && !(e.target as Element).closest('dialog')) pressTimer.current = window.setTimeout(() => setRevealed(index), LONG_PRESS_MS);
    },
    onPointerUp: endPress,
    onPointerCancel: endPress,
  });

  const loading = !messages && !error;
  // Counted from the chat's start, so prepending older messages doesn't read as a new one.
  const newest = messages && firstMessageIndex + messages.length;
  const [seenNewest, setSeenNewest] = useState(newest);
  if (newest !== seenNewest) {
    setSeenNewest(newest);
    // The first load is entering the chat, which keeps the title showing; any later message makes room for the thread.
    if (seenNewest !== undefined && newest !== undefined && newest > seenNewest) setTitleHidden(true);
  }
  const entered = useRef(false);
  useEffect(() => {
    if (newest === undefined) return;
    // Jump on entry: a smooth scroll from the top would pass the load-older threshold on its way down.
    bottom.current?.scrollIntoView({ behavior: entered.current ? 'smooth' : 'instant' });
    entered.current = true;
  }, [newest]);

  // People who stopped typing stay shown, fading out, until their bubble's animation ends.
  const [shownTyping, setShownTyping] = useState(typing ?? []);
  const [seenTyping, setSeenTyping] = useState(typing);
  if (typing !== seenTyping) {
    setSeenTyping(typing);
    setShownTyping(shown => [...new Set([...shown, ...(typing ?? [])])]);
  }

  // Only follows the dots when the reader is already at the newest messages, not while they read older ones.
  const typingCount = typing?.length ?? 0;
  useEffect(() => {
    const el = list.current;
    if (el && typingCount && el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX) bottom.current?.scrollIntoView({ behavior: 'smooth' });
  }, [typingCount]);

  const isUploading = !!uploading;
  useEffect(() => {
    if (isUploading) bottom.current?.scrollIntoView({ behavior: 'smooth' });
  }, [isUploading]);

  // Keeps the same message under the reader's eye when older ones are prepended above it.
  useLayoutEffect(() => {
    const el = list.current;
    if (el && fromBottom.current) el.scrollTop = el.scrollHeight - fromBottom.current;
  }, [firstMessageIndex]);

  // When the pane shrinks or grows (audio player, keyboard), keep the bottom edge in place so the messages there stay visible.
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    let height = el.clientHeight;
    const observer = new ResizeObserver(() => {
      el.scrollTop += height - el.clientHeight;
      height = el.clientHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // A page too short to scroll can't be scrolled up, so keep loading until it fills the pane or runs out.
  useEffect(() => {
    const el = list.current;
    if (el && hasOlder && el.scrollHeight <= el.clientHeight) onLoadOlder?.();
  }, [hasOlder, messages, onLoadOlder]);

  const insertEmoji = (emoji: string) => {
    const { selectionStart = text.length, selectionEnd = text.length } = box.current ?? {};
    onTextChange(text.slice(0, selectionStart) + emoji + text.slice(selectionEnd));
    const caret = selectionStart + emoji.length;
    // No focus(): the picker stays open for more picks, and focusing would pop the mobile keyboard over it.
    requestAnimationFrame(() => box.current?.setSelectionRange(caret, caret));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSend();
  };

  const [dropping, setDropping] = useState(false);
  // Only file drags are taken, so dragging text into the message box still works; files can't be sent while editing.
  const canDrop = (e: DragEvent) => !editing && e.dataTransfer.types.includes('Files');

  return (
    <div className={`${styles.thread}${titleHidden ? ` ${styles.titleHidden}` : ''}${dropping ? ` ${styles.dropping}` : ''}`}
      onDragOver={e => {
        if (!canDrop(e)) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={e => {
        if (!canDrop(e)) return;
        e.preventDefault();
        setDropping(false);
        const files = [...e.dataTransfer.files];
        if (files.length && !sending) onAttach(files);
      }}>
      <PaneHeader title={title} onBack={onBack}>
        <div className={styles.chatTitle}>{chatTitle !== undefined && onRename && <ChatTitle title={chatTitle} onRename={onRename} />}</div>
        {headerActions && <div className={styles.headerActions}>{headerActions}</div>}
      </PaneHeader>
      <ol ref={list} className={`${styles.messages}${members ? ` ${styles.withAvatars}` : ''}${alone ? ` ${styles.alone}` : ''}`} aria-live="polite" aria-busy={loading} onClick={() => setRevealed(null)}
        onScroll={e => {
          const el = e.currentTarget;
          fromBottom.current = el.scrollHeight - el.scrollTop;
          if (hasOlder && el.scrollTop < LOAD_OLDER_PX) onLoadOlder?.();
        }}
        // Wheel/touch rather than scroll events, so the auto-scroll to the newest message doesn't hide the title.
        onWheel={e => setTitleHidden(e.deltaY > 0)}
        onTouchStart={e => { touchY.current = e.touches[0].clientY; }}
        onTouchMove={e => {
          const y = e.touches[0].clientY;
          if (Math.abs(y - touchY.current) < 10) return;
          setTitleHidden(y < touchY.current);
          touchY.current = y;
        }}>
        {loading && <ChatSkeleton />}
        {!hasOlder && firstMessageIndex > 0 && <li className={styles.joined}><Note>Messages sent before you joined aren't visible.</Note></li>}
        {messages?.length === 0 && firstMessageIndex === 0 && <li className={styles.empty}><Note>{alone ? 'This is your space. Draft messages, jot down notes, keep links and files handy.' : 'No messages yet. Say hi.'}</Note></li>}
        {messages?.map((m, i) => {
          if (i > 0 && sameStack(messages[i - 1], m)) return null;
          const stack = [m];
          while (i + stack.length < messages.length && sameStack(m, messages[i + stack.length])) stack.push(messages[i + stack.length]);
          const stacked = stack.length > 1;
          // UI state is keyed by the chat-wide index, which stays put when older messages are prepended.
          const n = firstMessageIndex + i;
          const mine = m.senderId === meId;
          const liked = m.likedBy.includes(meId);
          const likedTitle = m.likedBy.length > 0 ? `Liked by ${m.likedBy.map(id => id === meId ? 'you' : nameOf(id)).join(', ')}` : undefined;
          const gifPaused = reduceMotion !== toggledGifs.has(n);
          const editable = mine && !m.attachment && !!m.text && Date.now() - Date.parse(m.sentAt) < EDIT_WINDOW_MS;
          const link = m.text ? firstLink(m.text) : undefined;
          const toggleLike = () => {
            if (!liked) setBlinking(n);
            onLikeChange(i, !liked);
          };
          const likeCount = m.likedBy.length > 1 && <span className={styles.count}>{m.likedBy.length}</span>;
          const divider = i === 0 ? !hasOlder : Date.parse(m.sentAt) - Date.parse(messages[i - 1].sentAt) > DIVIDER_GAP_MS;
          // One avatar per run of messages from the same person.
          const avatar = members && !mine && (divider || i === 0 || messages[i - 1].senderId !== m.senderId)
            && (members.find(u => u.id === m.senderId) ?? { id: m.senderId, email: nameOf(m.senderId) });
          return (
            <Fragment key={n}>
            {divider && <li className={styles.divider}><Note><time dateTime={m.sentAt}>{stamp(m.sentAt)}</time></Note></li>}
            <li className={`${mine ? styles.mine : styles.theirs}${revealed === n ? ` ${styles.revealed}` : ''}${m.gif || m.attachment?.contentType.startsWith('image/') ? ` ${styles.media}` : ''}${blinking === n ? ` ${styles.blink}` : ''}`}
              {...revealProps(n, mine ? undefined : toggleLike)} onAnimationEnd={e => e.target === e.currentTarget && setBlinking(null)}>
              {avatar && <span className={styles.avatar}><Avatar size="small" user={avatar} onOpen={onOpenMember && (() => onOpenMember(m.senderId))} /></span>}
              {m.attachment && (m.attachment.contentType.startsWith('image/')
                ? <ImageAttachment src={attachmentUrl(m.attachment.id)} width={m.attachment.width} height={m.attachment.height}
                    others={stack.slice(1).map(s => attachmentUrl(s.attachment!.id))} onDownload={shown => onDownloadAttachments([stack[shown].attachment!.id])} />
                : m.attachment.contentType.startsWith('audio/')
                  ? <AudioClip src={attachmentUrl(m.attachment.id)} playing={playingAudio === attachmentUrl(m.attachment.id)}
                      onToggle={() => onPlayAudio(attachmentUrl(m.attachment!.id), m.attachment!.name ?? `Audio from ${mine ? 'you' : nameOf(m.senderId)}`)} />
                  : <FileAttachment name={m.attachment.name} label={documentLabel(m.attachment.contentType)} onOpen={() => onDownloadAttachments([m.attachment!.id])} />)}
              {(m.attachment || m.text || m.gif) && (
                <div className={styles.actions}>
                  {editable && <Button type="button" variant="icon" icon="edit" aria-label="Edit message" title="Edit" onClick={() => onEdit(i)} />}
                  {m.text && <Button type="button" variant="icon" icon={copied === n ? 'check' : 'copy'} aria-label={copied === n ? 'Copied' : 'Copy message'} title="Copy" onClick={() => navigator.clipboard.writeText(m.text).then(() => { setCopied(n); setTimeout(() => setCopied(null), 1500); }, () => {})} />}
                  {m.attachment && <DownloadButton label={stacked ? `Download ${stack.length} photos` : 'Download file'} title={stacked ? 'Download all' : 'Download'}
                    onDownload={() => onDownloadAttachments(stack.map(s => s.attachment!.id))} />}
                  {mine && m.gif && <Button type="button" variant="icon" icon="trash" aria-label="Delete GIF" title="Delete" onClick={() => confirm('Delete this GIF for everyone?') && onDeleteGif(i)} />}
                  {m.gif && <Button type="button" variant="icon" icon={gifPaused ? 'play' : 'pause'} aria-label={gifPaused ? 'Play GIF' : 'Pause GIF'} aria-pressed={gifPaused} title={gifPaused ? 'Play' : 'Pause'} onClick={() => toggleGif(n)} />}
                  {mine && m.attachment && <Button type="button" variant="icon" icon="trash" aria-label={stacked ? `Delete ${stack.length} photos` : 'Delete file'} title="Delete"
                    onClick={() => confirm(stacked ? `Delete these ${stack.length} photos for everyone?` : 'Delete this file for everyone?') && onDeleteAttachments(stack.map(s => s.attachment!.id))} />}
                </div>
              )}
              {m.gif && <GifImage src={m.gif.url} width={m.gif.width} height={m.gif.height} alt={m.gif.title || 'GIF'} paused={gifPaused} />}
              {m.text && <p className={styles.text}>{linkify(m.text)}</p>}
              {m.editedAt && <span className={styles.edited}>Edited</span>}
              {link && m.preview && <LinkPreview className={styles.preview} url={link} title={m.preview.title} image={m.preview.imageId ? attachmentUrl(m.preview.imageId) : undefined} />}
              {/* File and GIF messages have no text, so an empty message is one whose file or GIF was deleted. */}
              {!m.text && !m.attachment && !m.gif && <p className={styles.deleted}>Message deleted</p>}
              <time className={styles.time} dateTime={m.sentAt}>{mine ? '' : `${nameOf(m.senderId)} · `}{stamp(m.sentAt)}</time>
              {mine
                ? likedTitle && <span className={styles.liked} role="img" aria-label={likedTitle} title={likedTitle}><Icon name="heart" />{likeCount}</span>
                : <Button variant="icon" className={styles.like} icon="heart" aria-label="Like message" aria-pressed={liked} title={likedTitle} onClick={toggleLike}>{likeCount}</Button>}
            </li>
            </Fragment>
          );
        })}
        {uploading && <li className={styles.mine}><UploadProgress {...uploading} /></li>}
        {shownTyping.map(id => {
          const leaving = !typing?.includes(id);
          return (
          <li key={`typing-${id}`} className={`${styles.theirs}${leaving ? ` ${styles.leaving}` : ''}`} aria-hidden={leaving || undefined}
            onAnimationEnd={e => leaving && e.target === e.currentTarget && setShownTyping(s => s.filter(x => x !== id))}>
            {members && <span className={styles.avatar}><Avatar size="small" user={members.find(u => u.id === id) ?? { id, email: nameOf(id) }} /></span>}
            <TypingDots label={`${nameOf(id)} is typing`} />
          </li>
          );
        })}
        <li ref={bottom} aria-hidden="true" />
      </ol>
      {keyWarning && <>
        <Note tone="error">{keyWarning}</Note>
        <Button type="button" variant="small" className={styles.trust} onClick={onTrustKey}>Trust new key</Button>
      </>}
      {error && <Note tone="error">{error}</Note>}
      <form className={styles.composer} onSubmit={submit}>
        <input
          ref={filePicker}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          onChange={e => {
            const files = [...e.target.files ?? []];
            e.target.value = '';
            if (files.length) onAttach(files);
          }}
        />
        <textarea
          ref={box}
          rows={1}
          aria-label={editing ? 'Edit message' : 'Message'}
          placeholder="Type a message…"
          value={text}
          onChange={e => onTextChange(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Escape' && editing) onCancelEdit();
            if (e.key === 'Enter' && !e.shiftKey && !touch && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onSend();
            }
          }}
          autoFocus={!touch}
        />
        <EmojiPicker disabled={sending} onPick={insertEmoji} />
        {editing
          ? <Button type="button" variant="icon" icon="close" aria-label="Cancel edit" title="Cancel" onClick={onCancelEdit} />
          : !text && <>
              <GifPicker disabled={sending} onPick={onSendGif} />
              <Button type="button" variant="icon" icon="attach" aria-label="Attach a file" title="Attach files" disabled={sending} onClick={() => filePicker.current?.click()} />
            </>}
        <Button variant="icon" className={styles.send} icon={editing ? 'check' : 'send'} aria-label={editing ? 'Save' : 'Send'} title={editing ? 'Save' : 'Send'} disabled={sending || !text.trim()} />
      </form>
    </div>
  );
}

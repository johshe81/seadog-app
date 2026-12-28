import { Capacitor } from '@capacitor/core';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { api, apiBase, ApiError, AVATAR_SIDE, displayName, message, type Chat, type EncryptedChat, type Gif, type LinkPreview, type UserView } from './api';
import { onChatChanged, onTyping } from './chatHub';
import { context, currentKey, decryptChat, keyChangedMessage, newEpoch, trustKey, untrustedKeys } from './chatKeys';
import { emojify } from './emoji';
import { downloadFiles, registerFile } from './attachments';
import { compressImage, imageSize } from './compressImage';
import { encrypt, encryptText, type PrivateKey } from './e2e';
import { firstLink } from './linkify';
import { pagePreview, type PagePreview } from './linkMetadata';
import { safeName, withType } from './fileTypes';
import { AddPeopleMenu } from './components/AddPeopleMenu';
import { ChatThread } from './components/ChatThread';
import { FriendCard } from './components/FriendCard';
import { playClip, useNowPlaying } from './nowPlaying';
import { navigate, onBack } from './router';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_FILES_AT_ONCE = 10;
const PAGE_SIZE = 20;
const LINK_IMAGE_SIDE = 640;
const PREVIEW_AFTER_MS = 300;
// Shown a little longer than the typist's ping interval, so steady typing never flickers off between pings.
const TYPING_PING_MS = 3000;
const TYPING_SHOWN_MS = 5000;

const attachmentUrl = (chatId: string, id: string) => `${apiBase}/api/chats/${chatId}/attachments/${id}`;

type PendingPreview = { ready: boolean; page: PagePreview | null; loaded: Promise<PagePreview | null> };

type ChatViewProps = {
  chatId: string;
  meId: string;
  /** This device's private key, which opens the chat keys. */
  privateKey: PrivateKey;
  friends: UserView[];
  onSend?: () => void;
  onRead?: () => void;
  /** After a friend's photo changes, so the friends and chat lists show it too. */
  onFriendsChanged?: () => void;
};

const keyUnusable = (c: Chat) => c.needsNewKey || !c.keys.has(c.epoch) || !c.keyVerified;

export function ChatView({ chatId, meId, privateKey, friends, onSend, onRead, onFriendsChanged }: ChatViewProps) {
  const [chat, setChat] = useState<Chat | null>(null);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [sending, startSend] = useTransition();
  const [uploading, setUploading] = useState<{ done: number; total: number; photos: boolean }>();
  const [adding, startAdd] = useTransition();

  // Only a focused window counts as seen, so messages arriving in a background window stay unread.
  const markRead = useCallback(async () => {
    if (!document.hasFocus()) return;
    await api(`/api/chats/${chatId}/read`, {});
    onRead?.();
  }, [chatId, onRead]);

  const [typing, setTyping] = useState<string[]>([]);
  const typingTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const stopTyping = useCallback((id: string) => {
    clearTimeout(typingTimers.current.get(id));
    if (typingTimers.current.delete(id)) setTyping([...typingTimers.current.keys()]);
  }, []);
  useEffect(() => {
    const timers = typingTimers.current;
    const off = onTyping((id, userId) => {
      if (id !== chatId || userId === meId) return;
      clearTimeout(timers.get(userId));
      timers.set(userId, setTimeout(() => stopTyping(userId), TYPING_SHOWN_MS));
      setTyping([...timers.keys()]);
    });
    return () => {
      off();
      timers.forEach(clearTimeout);
    };
  }, [chatId, meId, stopTyping]);
  // A message from someone typing replaces their dots.
  const newestSeen = useRef<number>(undefined);
  const lastPing = useRef(0);

  const latestLoad = useRef(0);
  // Reloads keep every page already loaded, so scrolling up isn't undone by a new message.
  const from = useRef<number>(undefined);
  // The members' public keys the chat key was last replaced for.
  const rekeyedFor = useRef<string>(undefined);
  // People whose new key the user hasn't accepted; nothing is sent until they do.
  const [untrusted, setUntrusted] = useState<UserView[]>([]);
  const fetchChat = useCallback((start?: number) => {
    const id = ++latestLoad.current;
    return api<EncryptedChat>(`/api/chats/${chatId}${start === undefined ? '' : `?from=${start}`}`).then(async encrypted => {
      const c = await decryptChat(encrypted, privateKey);
      if (id !== latestLoad.current) return;
      for (const m of c.messages) {
        const key = c.keys.get(m.epoch);
        if (!key) continue;
        if (m.attachment) registerFile(attachmentUrl(chatId, m.attachment.id), key, m.attachment.contentType, context(chatId, m.epoch, 'file'));
        if (m.preview?.imageId) registerFile(attachmentUrl(chatId, m.preview.imageId), key, 'image/jpeg', context(chatId, m.epoch, 'link-image'));
      }
      from.current = c.firstMessageIndex;
      const newest = c.firstMessageIndex + c.messages.length;
      if (newestSeen.current !== undefined && newest > newestSeen.current) c.messages.slice(newestSeen.current - newest).forEach(m => stopTyping(m.senderId));
      newestSeen.current = Math.max(newestSeen.current ?? 0, newest);
      setChat(c);
      // On every load, since a key can change while the chat is open. Asked in the page: a confirm() popping up mid-typing could
      // be accepted by the Enter meant to send.
      const changed = untrustedKeys(meId, c.members);
      setUntrusted(changed);
      // Someone reset their password (or a share was made wrongly), so the current key can't be opened by everyone, or no
      // member provably made it (see decryptChat); whoever opens the chat first replaces it, once per set of public keys so
      // that devices that can't open each other's keys don't replace them forever.
      const publicKeys = c.members.map(m => m.publicKey).join();
      if (keyUnusable(c) && rekeyedFor.current !== publicKeys && !changed.length) {
        rekeyedFor.current = publicKeys;
        const { keys, title } = await newEpoch(meId, privateKey, c.members.filter(m => m.publicKey), { text: c.customTitle, chatId, epoch: c.epoch + 1 });
        // A conflict means someone else got there first.
        await api(`/api/chats/${chatId}/keys`, { epoch: c.epoch, keys, title }).catch(() => {});
      }
      return markRead();
    }).catch(e => setError(message(e)));
  }, [chatId, meId, privateKey, markRead, stopTyping]);

  /** The key to encrypt with for `epoch` (the current one by default), refused while a changed key isn't accepted. */
  const keyFor = (c: Chat, epoch = c.epoch) => {
    if (untrusted.length) throw new Error('Trust the new security key first.');
    if (epoch === c.epoch) return currentKey(c);
    const key = c.keys.get(epoch);
    if (!key) throw new Error('This message can’t be edited on this device.');
    return key;
  };
  const load = useCallback(() => fetchChat(from.current), [fetchChat]);

  const trustNewKeys = () => {
    untrusted.forEach(u => trustKey(meId, u));
    setError('');
    load();
  };

  const loadingOlder = useRef(false);
  const loadOlder = () => {
    if (!chat?.hasOlder || loadingOlder.current) return;
    loadingOlder.current = true;
    fetchChat(Math.max(0, chat.firstMessageIndex - PAGE_SIZE)).finally(() => { loadingOlder.current = false; });
  };

  useEffect(() => {
    const onFocus = () => markRead().catch(e => setError(message(e)));
    addEventListener('focus', onFocus);
    return () => removeEventListener('focus', onFocus);
  }, [markRead]);

  useEffect(() => {
    load();
    return onChatChanged(id => {
      if (!id || id === chatId) load();
    });
  }, [load, chatId]);

  // Edits aren't new messages, so they don't count as typing.
  const changeText = (value: string) => {
    setText(value);
    if (!value.trim() || editing !== null || !chat || chat.participants.every(p => p === meId) || Date.now() - lastPing.current < TYPING_PING_MS) return;
    lastPing.current = Date.now();
    api(`/api/chats/${chatId}/typing`, {}).catch(() => {});
  };

  const startEdit = (index: number) => {
    setEditing((chat?.firstMessageIndex ?? 0) + index);
    setText(chat?.messages[index].text ?? '');
  };

  const cancelEdit = () => {
    setEditing(null);
    setText('');
  };
  const isEditing = editing !== null;
  useEffect(() => isEditing ? onBack(() => { setEditing(null); setText(''); }) : undefined, [isEditing]);

  // A 409 means the chat's key changed meanwhile (someone joined); reloading picks up the new one.
  const failed = (err: unknown) => {
    setError(message(err));
    const blocked = !!chat && keyUnusable(chat);
    // Replacing the key may have failed, so trying to send tries that again too.
    if (blocked) rekeyedFor.current = undefined;
    if (blocked || (err instanceof ApiError && err.status === 409)) load();
  };

  const uploadLinkImage = async (key: CryptoKey, epoch: number, image: Blob) => {
    const form = new FormData();
    form.append('file', new Blob([await encrypt(key, await image.arrayBuffer(), context(chatId, epoch, 'link-image'))], { type: 'image/jpeg' }), 'file');
    return (await api<{ id: string }>(`/api/chats/${chatId}/link-images?epoch=${epoch}`, form)).id;
  };

  // Built and encrypted by the sender, so readers' devices never fetch the link or tell the server which links they see.
  // Sending never waits for it: a preview that isn't ready yet is added to the message once it is. The native apps start loading
  // while the link is typed; a browser asks the server (see pagePreview), so it only does that for links actually sent.
  const previews = useRef(new Map<string, PendingPreview>());
  const previewOf = useCallback((link: string) => {
    const existing = previews.current.get(link);
    if (existing) return existing;
    const loaded = pagePreview(link)
      .then(async p => p && { ...p, image: p.image && await compressImage(p.image, LINK_IMAGE_SIDE).catch(() => null) })
      .catch(() => null);
    const entry: PendingPreview = { ready: false, page: null, loaded };
    loaded.then(page => {
      entry.ready = true;
      entry.page = page;
    });
    previews.current.set(link, entry);
    return entry;
  }, []);
  const draftLink = firstLink(text);
  useEffect(() => {
    if (!draftLink || !Capacitor.isNativePlatform()) return;
    const timer = setTimeout(() => previewOf(draftLink), PREVIEW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [draftLink, previewOf]);

  const seal = async (key: CryptoKey, epoch: number, page: PagePreview | null): Promise<LinkPreview | undefined> => {
    const title = page?.title ? await encryptText(key, page.title, context(chatId, epoch, 'link-title')) : null;
    const imageId = page?.image ? await uploadLinkImage(key, epoch, page.image).catch(() => null) : null;
    return title || imageId ? { title, imageId } : undefined;
  };

  // The link each message is still waiting on a preview for; sending (an edit of) that message again cancels the wait.
  const awaiting = useRef(new Map<number, string>());
  const addLater = (index: number, link: string, key: CryptoKey, epoch: number, loaded: Promise<PagePreview | null>) => {
    awaiting.current.set(index, link);
    loaded.then(async page => {
      if (awaiting.current.get(index) !== link) return;
      awaiting.current.delete(index);
      const preview = await seal(key, epoch, page);
      if (!preview) return;
      await api(`/api/chats/${chatId}/messages/${index}/preview`, preview, 'PUT');
      await load();
    }).catch(() => {});
  };

  const send = () => {
    if (!text.trim() || sending || !chat) return;
    onSend?.();
    const plain = emojify(text);
    startSend(async () => {
      setError('');
      try {
        // Edits keep the message's own epoch, so everyone who could read it still can.
        const edited = editing === null ? undefined : chat.messages[editing - chat.firstMessageIndex];
        const epoch = edited?.epoch ?? chat.epoch;
        const key = keyFor(chat, epoch);
        const link = firstLink(plain);
        // An edit that keeps the link keeps the message's preview, re-sealed since edits replace it.
        const kept = edited?.preview && link === firstLink(edited.text) ? edited.preview : undefined;
        const pending = !kept && link ? previewOf(link) : undefined;
        const preview = kept
          ? { title: kept.title ? await encryptText(key, kept.title, context(chatId, epoch, 'link-title')) : null, imageId: kept.imageId ?? null }
          : pending?.ready ? await seal(key, epoch, pending.page) : undefined;
        const body = { text: await encryptText(key, plain, context(chatId, epoch, 'text')), ...(preview && { preview }) };
        let index = editing;
        if (index === null) index = (await api<{ index: number }>(`/api/chats/${chatId}/messages`, { ...body, epoch })).index;
        else await api(`/api/chats/${chatId}/messages/${index}`, body, 'PUT');
        awaiting.current.delete(index);
        if (link && pending && !pending.ready) addLater(index, link, key, epoch, pending.loaded);
        setText('');
        setEditing(null);
        lastPing.current = 0;
        await load();
      } catch (err) {
        failed(err);
      }
    });
  };

  const prepare = async (file: File, key: CryptoKey, epoch: number, group: string | null) => {
    const typed = withType(file);
    // An SVG can carry script, which would run if it were opened from its blob URL on the app's origin.
    if (typed.type === 'image/svg+xml') throw new Error('SVG images can’t be sent. Save it as a PNG first.');
    // GIFs stay animated; re-encoding would flatten them.
    const image = typed.type.startsWith('image/') && typed.type !== 'image/gif';
    const upload = image ? await compressImage(typed) : typed;
    if (upload.size > MAX_UPLOAD_BYTES) throw new Error('File is larger than 25 MB.');
    const size = typed.type.startsWith('image/') ? await imageSize(upload).catch(() => null) : null;
    const name = await encryptText(key, image ? `${file.name.replace(/\.[^.]*$/, '')}.jpg` : file.name, context(chatId, epoch, 'file-name'));
    const form = new FormData();
    // The part keeps the file's type, which the server checks and keeps; the name and epoch go in the query.
    form.append('file', new Blob([await encrypt(key, await upload.arrayBuffer(), context(chatId, epoch, 'file'))], { type: upload.type }), 'file');
    return { form, query: `epoch=${epoch}&name=${encodeURIComponent(name)}${size ? `&width=${size.width}&height=${size.height}` : ''}${group ? `&group=${group}` : ''}` };
  };

  const attach = (files: File[]) => {
    if (sending || !chat || !files.length) return;
    onSend?.();
    const photos = files.every(f => withType(f).type.startsWith('image/'));
    // Set outside the transition: state set inside it would only show once the whole batch is done.
    setUploading({ done: 0, total: files.length, photos });
    startSend(async () => {
      setError('');
      let uploaded = 0;
      try {
        if (files.length > MAX_FILES_AT_ONCE) throw new Error(`You can send up to ${MAX_FILES_AT_ONCE} files at once.`);
        const key = keyFor(chat);
        // Files sent together are shown as one stack.
        const group = files.length > 1 ? crypto.randomUUID() : null;
        // Every file is checked before any is sent, so one bad file doesn't leave the batch half sent.
        const prepared = [];
        for (const file of files) {
          try {
            prepared.push(await prepare(file, key, chat.epoch, group));
          } catch (err) {
            throw files.length > 1 ? new Error(`${file.name}: ${message(err)}`) : err;
          }
        }
        // One at a time, so the files arrive in the order they were picked.
        for (const { form, query } of prepared) {
          await api(`/api/chats/${chatId}/attachments?${query}`, form);
          uploaded++;
          setUploading({ done: uploaded, total: files.length, photos });
        }
        await load();
      } catch (err) {
        failed(err);
        if (uploaded) await load().catch(() => {});
      } finally {
        setUploading(undefined);
      }
    });
  };

  const sendGif = ({ url, width, height, title }: Gif) => {
    if (sending || !chat) return;
    onSend?.();
    startSend(async () => {
      setError('');
      try {
        const key = keyFor(chat);
        await api(`/api/chats/${chatId}/gifs`, {
          url: await encryptText(key, url, context(chatId, chat.epoch, 'gif-url')), width, height,
          title: title ? await encryptText(key, title, context(chatId, chat.epoch, 'gif-title')) : null, epoch: chat.epoch,
        });
        await load();
      } catch (err) {
        failed(err);
      }
    });
  };

  const fileUrl = (id: string) => attachmentUrl(chatId, id);

  const downloadAttachments = async (ids: string[]) => {
    setError('');
    const files = ids.flatMap(id => {
      const attachment = chat?.messages.find(m => m.attachment?.id === id)?.attachment;
      return attachment ? [{ url: fileUrl(id), name: safeName(attachment.name, attachment.contentType) }] : [];
    });
    try {
      await downloadFiles(files);
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    }
  };

  const deleteAttachments = async (ids: string[]) => {
    setError('');
    try {
      // One at a time: every delete writes to the same chat.
      for (const id of ids) await api(`/api/chats/${chatId}/attachments/${id}`, {}, 'DELETE');
    } catch (e) {
      setError(message(e));
    }
    await load().catch(() => {});
  };

  const deleteGif = (index: number) => {
    setError('');
    api(`/api/chats/${chatId}/messages/${(chat?.firstMessageIndex ?? 0) + index}/gif`, {}, 'DELETE').then(load, e => setError(message(e)));
  };

  const setLiked = (index: number, liked: boolean) => {
    setError('');
    api(`/api/chats/${chatId}/messages/${(chat?.firstMessageIndex ?? 0) + index}/likes`, {}, liked ? 'POST' : 'DELETE').then(load, e => setError(message(e)));
  };

  // Joining starts a new key, sealed to everyone including the newcomer, so they can't read what came before.
  const addPerson = (person: UserView) => startAdd(async () => {
    if (!chat) return;
    setError('');
    try {
      keyFor(chat);
      const { keys, title } = await newEpoch(meId, privateKey, [...chat.members.filter(m => m.publicKey), person], { text: chat.customTitle, chatId, epoch: chat.epoch + 1 });
      await api(`/api/chats/${chatId}/participants/${person.id}`, { epoch: chat.epoch, keys, title });
      await load();
    } catch (err) {
      failed(err);
    }
  });

  const rename = async (title: string) => {
    if (!chat) return;
    setError('');
    try {
      await api(`/api/chats/${chatId}/title`, { title: title && await encryptText(keyFor(chat), title, context(chatId, chat.epoch, 'title')), epoch: chat.epoch }, 'PUT');
      await load();
    } catch (err) {
      failed(err);
    }
  };

  const [cardId, setCardId] = useState<string>();
  const [photoError, setPhotoError] = useState('');
  const [savingPhoto, startPhoto] = useTransition();
  const cardUser = chat?.members.find(m => m.id === cardId);
  const openCard = (id: string) => {
    setPhotoError('');
    setCardId(id);
  };
  const savePhoto = (request: () => Promise<unknown>) => startPhoto(async () => {
    setPhotoError('');
    try {
      await request();
      onFriendsChanged?.();
      await load();
    } catch (err) {
      setPhotoError(message(err));
    }
  });
  const photoPath = `/api/users/me/friends/${cardId}/avatar`;
  const changePhoto = (file: File) => savePhoto(async () => {
    const form = new FormData();
    form.append('file', await compressImage(file, AVATAR_SIDE), 'avatar.jpg');
    await api(photoPath, form);
  });
  const resetPhoto = () => savePhoto(() => api(photoPath, {}, 'DELETE'));

  const nowPlaying = useNowPlaying();

  const nameOf = (id: string) => {
    if (id === meId) return 'You';
    const member = chat?.members.find(m => m.id === id);
    return member ? displayName(member) : id;
  };

  return (
    <>
      <ChatThread
        title={chat ? chat.participants.filter(p => p !== meId).map(nameOf).join(', ') || 'You' : 'Loading…'}
        chatTitle={chat?.title}
        onRename={rename}
        messages={chat?.messages}
        firstMessageIndex={chat?.firstMessageIndex}
        hasOlder={chat?.hasOlder}
        onLoadOlder={loadOlder}
        meId={meId}
        alone={chat?.participants.every(p => p === meId)}
        members={chat?.members}
        onOpenMember={openCard}
        nameOf={nameOf}
        text={text}
        sending={sending}
        editing={editing !== null}
        error={error}
        keyWarning={untrusted.length ? keyChangedMessage(untrusted) : undefined}
        onTrustKey={trustNewKeys}
        typing={typing}
        onTextChange={changeText}
        onSend={send}
        onAttach={attach}
        uploading={uploading}
        onSendGif={sendGif}
        onDeleteAttachments={deleteAttachments}
        onDeleteGif={deleteGif}
        attachmentUrl={fileUrl}
        playingAudio={nowPlaying.playing ? nowPlaying.track?.src : undefined}
        onPlayAudio={(src, title) => playClip({ src, title })}
        onDownloadAttachments={downloadAttachments}
        onLikeChange={setLiked}
        onEdit={startEdit}
        onCancelEdit={cancelEdit}
        onBack={() => navigate('/')}
        headerActions={chat && <AddPeopleMenu people={friends.filter(f => !chat.participants.includes(f.id))} pending={adding} onAdd={addPerson} />}
      />
      {cardUser && <FriendCard user={cardUser} friend={friends.some(f => f.id === cardUser.id)} pending={savingPhoto} error={photoError}
        onChangePhoto={changePhoto} onResetPhoto={resetPhoto} onClose={() => setCardId(undefined)} />}
    </>
  );
}

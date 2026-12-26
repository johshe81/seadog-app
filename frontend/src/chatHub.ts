import { Capacitor } from '@capacitor/core';
import { HubConnectionBuilder, HttpTransportType } from '@microsoft/signalr';
import { apiBase } from './api';

// chatId is undefined after (re)connecting, when any chat may have changed unseen.
type Listener = (chatId?: string) => void;

const retryMs = 5000;
const listeners = new Set<Listener>();
const notify: Listener = chatId => listeners.forEach(l => l(chatId));

export function onChatChanged(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

type TypingListener = (chatId: string, userId: string) => void;
const typingListeners = new Set<TypingListener>();

export function onTyping(listener: TypingListener) {
  typingListeners.add(listener);
  return () => { typingListeners.delete(listener); };
}

export function connectChatHub() {
  // The default policy gives up after four attempts, and pushes are the only refresh.
  const hub = new HubConnectionBuilder()
    // ponytail: native WebSockets can't send the SameSite=Strict cookie cross-origin, so they long-poll through native HTTP; switch to token auth if latency matters.
    .withUrl(apiBase + '/api/hubs/chats', Capacitor.isNativePlatform() ? { transport: HttpTransportType.LongPolling } : {})
    .withAutomaticReconnect({ nextRetryDelayInMilliseconds: () => retryMs })
    .build();
  hub.on('chatChanged', notify);
  hub.on('typing', (chatId: string, userId: string) => typingListeners.forEach(l => l(chatId, userId)));
  hub.onreconnected(() => notify());

  let stopped = false;
  let retry: ReturnType<typeof setTimeout>;
  const start = () => hub.start().then(() => notify(), () => {
    if (!stopped) retry = setTimeout(start, retryMs);
  });
  start();
  hub.onclose(() => {
    if (!stopped) start();
  });

  return () => {
    stopped = true;
    clearTimeout(retry);
    hub.stop();
  };
}

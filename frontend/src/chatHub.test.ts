import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const hub = vi.hoisted(() => ({
  handlers: {} as Record<string, (...args: unknown[]) => void>,
  start: vi.fn<() => Promise<void>>(),
  stop: vi.fn(),
}));

vi.mock('@microsoft/signalr', () => {
  const connection = {
    on: (name: string, fn: (...args: unknown[]) => void) => { hub.handlers[name] = fn; },
    onreconnected: (fn: () => void) => { hub.handlers.reconnected = fn; },
    onclose: (fn: () => void) => { hub.handlers.close = fn; },
    start: hub.start,
    stop: hub.stop,
  };
  class HubConnectionBuilder {
    withUrl() { return this; }
    withAutomaticReconnect() { return this; }
    build() { return connection; }
  }
  return { HubConnectionBuilder, HttpTransportType: { LongPolling: 4 } };
});

const { connectChatHub, onChatChanged, onTyping } = await import('./chatHub');

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  hub.start.mockReset();
});

it('tells listeners which chat changed, and that anything may have changed after (re)connecting', async () => {
  hub.start.mockResolvedValue();
  const listener = vi.fn();
  const off = onChatChanged(listener);
  const disconnect = connectChatHub();
  await vi.runOnlyPendingTimersAsync();

  expect(listener).toHaveBeenLastCalledWith(undefined);
  hub.handlers.chatChanged('chat-1');
  expect(listener).toHaveBeenLastCalledWith('chat-1');
  hub.handlers.reconnected();
  expect(listener).toHaveBeenLastCalledWith(undefined);

  off();
  hub.handlers.chatChanged('chat-2');
  expect(listener).not.toHaveBeenCalledWith('chat-2');
  disconnect();
});

it('tells typing listeners who is typing in which chat', () => {
  hub.start.mockResolvedValue();
  const listener = vi.fn();
  const off = onTyping(listener);
  const disconnect = connectChatHub();

  hub.handlers.typing('chat-1', 'ann');
  expect(listener).toHaveBeenCalledWith('chat-1', 'ann');

  off();
  hub.handlers.typing('chat-1', 'bob');
  expect(listener).toHaveBeenCalledTimes(1);
  disconnect();
});

it('keeps retrying a failed start until stopped', async () => {
  hub.start.mockRejectedValue(new Error('offline'));
  const disconnect = connectChatHub();
  await vi.advanceTimersByTimeAsync(5000);
  expect(hub.start).toHaveBeenCalledTimes(2);

  disconnect();
  await vi.advanceTimersByTimeAsync(10000);
  expect(hub.start).toHaveBeenCalledTimes(2);
  expect(hub.stop).toHaveBeenCalled();
});

it('restarts after the connection closes', async () => {
  hub.start.mockResolvedValue();
  const disconnect = connectChatHub();
  hub.handlers.close();
  expect(hub.start).toHaveBeenCalledTimes(2);
  disconnect();
  hub.handlers.close();
  expect(hub.start).toHaveBeenCalledTimes(2);
});

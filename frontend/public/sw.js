self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  const { title, body, chatId, url } = e.data.json();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(clients => {
    const watching = clients.some(c => c.focused && new URL(c.url).pathname.endsWith(`/${chatId}`));
    if (!watching) return self.registration.showNotification(title, { body, tag: chatId, data: url });
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = e.notification.data;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(([client]) => {
    if (!client) return self.clients.openWindow(url);
    client.postMessage({ navigate: url });
    return client.focus();
  }));
});

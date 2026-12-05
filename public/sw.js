self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data?.text() || 'Ada pembaruan pesanan.' };
  }
  event.waitUntil(self.registration.showNotification(data.title || 'Pesanan baru', {
    body: data.body || 'Ada pesanan baru yang perlu diperiksa.',
    icon: '/favicon.ico',
    badge: '/favicon.ico',
    tag: data.tag || 'restaurant-order',
    renotify: true,
    silent: Boolean(data.silent),
    data: { url: data.url || '/#/Pesanan' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = new URL(event.notification.data?.url || '/#/Pesanan', self.location.origin).href;
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
    const appClient = windowClients.find((client) => new URL(client.url).origin === self.location.origin);
    if (appClient) {
      return appClient.navigate(targetUrl).then(() => appClient.focus());
    }
    return clients.openWindow(targetUrl);
  }));
});

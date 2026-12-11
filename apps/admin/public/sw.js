self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Transy Admin', body: event.data ? event.data.text() : 'Actualización de conductores' };
  }

  const title = data.title || 'Transy Admin';
  const options = {
    body: data.body || 'Cambio en el estado o ubicación de un conductor',
    icon: '/favicon.ico',
    badge: '/favicon.ico',
    tag: data.tag || 'transy-admin-alert',
    data: { url: data.url || '/' }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

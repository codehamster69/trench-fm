// Trench FM service worker: makes the app installable and opens the right page when an alert notification is clicked.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/";
  e.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (url.startsWith("/") || url.startsWith(self.location.origin)) {
        const open = all.find((c) => c.url.startsWith(self.location.origin));
        if (open) return open.focus();
      }
      return self.clients.openWindow(url);
    })(),
  );
});

// Imported into the generated service worker. A push carries no data, so ask
// the app what airs today.
self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let body = "New episodes are out today.";
      try {
        const now = new Date();
        const today = new Date(now - now.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 10);
        const res = await fetch(`/api/upcoming?today=${today}`);
        const items = (await res.json()).items.filter((i) => i.date === today);
        const names = [...new Set(items.map((i) => i.name))];
        if (names.length)
          body =
            names.slice(0, 3).join(", ") +
            (names.length > 3 ? ` and ${names.length - 3} more` : "");
      } catch {
        // Signed out or offline: keep the general message.
      }
      await self.registration.showNotification("Airing today", {
        body,
        icon: "/icon-192.png",
        tag: "airing-today",
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/upcoming"));
});

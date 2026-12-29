/*eslint no-restricted-globals: ["error"]*/
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("push", event => {
    let message;
    try {
        message = event.data.json();
    } catch {
        message = {};
    }
    event.waitUntil(
        self.registration.showNotification(message.title || "New file in Paste Feed", {
            body: message.body,
            icon: "/logo192.png",
            data: { url: message.url || "/" },
        }),
    );
});

self.addEventListener("notificationclick", event => {
    event.notification.close();
    const url = new URL(event.notification.data?.url || "/", self.location.origin);
    if (url.origin !== self.location.origin) return;
    event.waitUntil(
        (async () => {
            const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
            const alreadyOpen = windows.find(client => new URL(client.url).pathname === url.pathname);
            if (alreadyOpen) return alreadyOpen.focus();
            return self.clients.openWindow(url.href);
        })(),
    );
});

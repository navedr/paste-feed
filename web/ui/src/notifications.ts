export const notificationsSupported = () =>
    "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/service-worker.js").catch(error => {
        console.error("Service Worker registration failed:", error);
    });
}

export async function CurrentSubscription(): Promise<PushSubscription | null> {
    return (await navigator.serviceWorker.ready).pushManager.getSubscription();
}

/** Must be called directly from a tap: iPhones refuse to ask for permission otherwise. */
export async function Subscribe(vapid: string): Promise<PushSubscription> {
    if ((await Notification.requestPermission()) !== "granted") {
        throw new Error("Notifications are blocked. Allow them for Paste Feed in your device settings.");
    }
    const { pushManager } = await navigator.serviceWorker.ready;
    return (
        (await pushManager.getSubscription()) ??
        pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapid) })
    );
}

function urlBase64ToUint8Array(base64String: string) {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const rawData = window.atob(base64);
    return Uint8Array.from([...rawData].map(char => char.charCodeAt(0)));
}

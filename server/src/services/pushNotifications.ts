import webPush from 'web-push';
import type { PushSubscription, NotificationSettings } from '../models/types.js';

/** Notify every subscription about a new file, and return those that no longer exist. */
export async function sendPushNotification(
  feedName: string,
  itemName: string,
  subscriptions: PushSubscription[],
  notificationSettings: NotificationSettings,
): Promise<PushSubscription[]> {
  const payload = JSON.stringify({
    title: `${itemName} is ready`,
    body: `Tap to open it in ${feedName}`,
    url: `/${encodeURIComponent(feedName)}`,
  });
  const expired: PushSubscription[] = [];

  await Promise.all(subscriptions.map(async subscription => {
    try {
      await webPush.sendNotification(
        { endpoint: subscription.endpoint, keys: { auth: subscription.keys.auth, p256dh: subscription.keys.p256dh } },
        payload,
        {
          vapidDetails: {
            subject: 'mailto:ybfeed@tynsoe.org',
            publicKey: notificationSettings.VAPIDPublicKey,
            privateKey: notificationSettings.VAPIDPrivateKey,
          },
          TTL: 24 * 60 * 60, // keep trying for a day if the device is offline
          urgency: 'high',
          timeout: 15000,
        },
      );
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) expired.push(subscription);
      else console.error('Sending push notification failed:', status ?? '', (err as Error).message);
    }
  }));
  return expired;
}

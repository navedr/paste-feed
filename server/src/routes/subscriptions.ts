import { Router, Request, Response } from 'express';
import { FeedManager } from '../models/feedManager.js';
import { getSecret } from '../middleware/auth.js';
import { AppError } from '../utils/errors.js';
import type { PushSubscription } from '../models/types.js';

function readSubscription(body: any): PushSubscription {
  const { endpoint, keys, device } = body ?? {};
  if (typeof endpoint !== 'string' || !endpoint.startsWith('https://') ||
      typeof keys?.auth !== 'string' || typeof keys?.p256dh !== 'string') {
    throw new AppError('invalid subscription', 400);
  }
  return { endpoint, keys: { auth: keys.auth, p256dh: keys.p256dh }, ...(typeof device === 'string' && { device }) };
}

export function subscriptionsRouter(feedManager: FeedManager): Router {
  const router = Router({ mergeParams: true });

  // POST /api/feeds/:feedName/subscription
  router.post('/', (req: Request, res: Response) => {
    try {
      const feedName = req.params.feedName;
      const { secret } = getSecret(req);
      const feed = feedManager.getFeedWithAuth(feedName, secret);

      const subscription = readSubscription(req.body);
      feed.config.addSubscription(subscription);
      res.sendStatus(200);
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.statusCode).send(err.message);
      } else {
        res.status(500).send(String(err));
      }
    }
  });

  // POST /api/feeds/:feedName/subscription/status
  router.post('/status', (req: Request, res: Response) => {
    try {
      const { secret } = getSecret(req);
      const feed = feedManager.getFeedWithAuth(req.params.feedName, secret);
      res.json({ subscribed: feed.config.Subscriptions.some(sub => sub.endpoint === req.body?.endpoint) });
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.statusCode).send(err.message);
      } else {
        res.status(500).send(String(err));
      }
    }
  });

  // DELETE /api/feeds/:feedName/subscription
  router.delete('/', (req: Request, res: Response) => {
    try {
      const feedName = req.params.feedName;
      const { secret } = getSecret(req);
      const feed = feedManager.getFeedWithAuth(feedName, secret);

      const subscription = readSubscription(req.body);
      feed.config.deleteSubscription(subscription);
      res.sendStatus(200);
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.statusCode).send(err.message);
      } else {
        res.status(500).send(String(err));
      }
    }
  });

  return router;
}

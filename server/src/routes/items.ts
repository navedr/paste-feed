import { Router, Request, Response } from 'express';
import path from 'node:path';
import { FeedManager } from '../models/feedManager.js';
import { getSecret } from '../middleware/auth.js';
import { AppError } from '../utils/errors.js';

// Only types a browser can show without running anything from the file.
// Everything else, such as HTML or SVG, is served as plain bytes.
const CONTENT_TYPES: Record<string, string> = {
  '.txt': 'text/plain',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.mov': 'video/quicktime',
  '.mp4': 'video/mp4',
  '.m4v': 'video/x-m4v',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.pdf': 'application/pdf',
};

function getContentType(itemName: string): string {
  return CONTENT_TYPES[path.extname(itemName).toLowerCase()] ?? 'application/octet-stream';
}

export function itemsRouter(feedManager: FeedManager): Router {
  const router = Router({ mergeParams: true });

  // GET /api/feeds/:feedName/items/:itemName
  router.get('/:itemName', (req: Request, res: Response) => {
    try {
      const feedName = req.params.feedName;
      const itemName = req.params.itemName;
      const { secret } = getSecret(req);
      const feed = feedManager.getFeedWithAuth(feedName, secret);

      const filePath = feed.getItemPath(itemName);
      if (req.query.download) res.attachment(itemName);
      res.set('Content-Type', getContentType(itemName));
      res.set('X-Content-Type-Options', 'nosniff');
      res.set('Cache-Control', 'private, no-cache');
      res.sendFile(path.basename(filePath), { root: path.dirname(filePath), dotfiles: 'allow', cacheControl: false }, err => {
        if (err && !res.headersSent) res.sendStatus(500);
      });
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.statusCode).send(err.message);
      } else {
        res.status(500).send(String(err));
      }
    }
  });

  // POST /api/feeds/:feedName/items/:itemName
  router.post('/:itemName', (req: Request, res: Response) => {
    try {
      const feedName = req.params.feedName;
      const itemName = req.params.itemName;
      const { secret } = getSecret(req);
      const feed = feedManager.getFeedWithAuth(feedName, secret);

      const name = req.body?.name;
      if (typeof name !== 'string' || name.length === 0) {
        res.status(400).send('Name must be a nonempty string');
        return;
      }
      feed.setItemNameOverride(itemName, name);

      res.json({ originalName: itemName, displayName: name });
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.statusCode).send(err.message);
      } else {
        res.status(500).send(String(err));
      }
    }
  });

  // DELETE /api/feeds/:feedName/items/:itemName
  router.delete('/:itemName', (req: Request, res: Response) => {
    try {
      const feedName = req.params.feedName;
      const itemName = req.params.itemName;
      const { secret } = getSecret(req);
      const feed = feedManager.getFeedWithAuth(feedName, secret);

      feed.removeItem(itemName, true);
      res.send('Item Removed');
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.statusCode).send(err.message);
      } else {
        res.status(500).send(String(err));
      }
    }
  });

  // DELETE /api/feeds/:feedName/items
  router.delete('/', (req: Request, res: Response) => {
    try {
      const feedName = req.params.feedName;
      const { secret } = getSecret(req);
      const feed = feedManager.getFeedWithAuth(feedName, secret);

      feed.empty();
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

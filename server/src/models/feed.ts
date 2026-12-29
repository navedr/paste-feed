import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { FeedConfig } from './feedConfig.js';
import {
  type PublicFeed,
  type PublicFeedItem,
  type PushSubscription,
  type NotificationSettings,
  getItemType,
} from './types.js';
import {
  FeedAlreadyExistsError,
  FeedNotFoundError,
  InvalidSecretError,
  IncorrectSecretError,
  ItemNotFoundError,
  InvalidFeedItemError,
} from '../utils/errors.js';
import { availableName, isInternalFile, safeFileName } from '../utils/fileNames.js';
import { sendPushNotification } from '../services/pushNotifications.js';

export class Feed {
  path: string;
  config: FeedConfig;
  notificationSettings: NotificationSettings | null = null;
  websocketManager: any = null;
  masterPin: string | null = null;

  private constructor(feedPath: string, config: FeedConfig) {
    this.path = feedPath;
    this.config = config;
  }

  static newFeed(feedPath: string): Feed {
    if (fs.existsSync(feedPath)) {
      throw new FeedAlreadyExistsError();
    }

    fs.mkdirSync(feedPath, { mode: 0o700 });

    const config = new FeedConfig(feedPath);
    config.secret = uuidv4();
    const feed = new Feed(feedPath, config);
    config.write();

    return feed;
  }

  static getFeed(feedPath: string): Feed {
    if (!fs.existsSync(feedPath)) {
      throw new FeedNotFoundError(path.basename(feedPath));
    }

    const config = FeedConfig.load(feedPath);
    return new Feed(feedPath, config);
  }

  name(): string {
    return path.basename(this.path);
  }

  public(): PublicFeed {
    const items = this.publicItems();
    const result: PublicFeed = {
      name: this.name(),
      items,
      secret: this.config.secret,
      vapidpublickey: this.notificationSettings?.VAPIDPublicKey ?? '',
    };
    return result;
  }

  publicItems(): PublicFeedItem[] {
    const entries = fs.readdirSync(this.path, { withFileTypes: true });
    const items: PublicFeedItem[] = [];

    for (const entry of entries) {
      if (isInternalFile(entry.name)) continue;

      const stat = fs.statSync(path.join(this.path, entry.name));
      const item: PublicFeedItem = {
        name: entry.name,
        date: stat.mtime.toISOString(),
        size: stat.size,
        type: getItemType(entry.name),
        feed: { name: this.name() },
      };

      if (this.config.itemNameOverrides[entry.name]) {
        item.displayName = this.config.itemNameOverrides[entry.name];
      }

      items.push(item);
    }

    items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return items;
  }

  empty(): void {
    const items = this.publicItems();
    for (const item of items) {
      this.removeItem(item.name, false);
    }
    if (this.websocketManager) {
      this.websocketManager.notifyEmpty(this.name());
    }
  }

  getPublicItem(itemName: string): PublicFeedItem {
    if (isInternalFile(itemName)) {
      throw new InvalidFeedItemError();
    }

    const safeName = path.join('/', itemName);
    const itemPath = path.join(this.path, safeName);
    let stat: fs.Stats;

    try {
      stat = fs.statSync(itemPath);
    } catch {
      throw new ItemNotFoundError(itemName);
    }

    const item: PublicFeedItem = {
      name: itemName,
      date: stat.mtime.toISOString(),
      size: stat.size,
      type: getItemType(itemName),
      feed: { name: this.name(), secret: this.config.secret },
    };

    if (this.config.itemNameOverrides[itemName]) {
      item.displayName = this.config.itemNameOverrides[itemName];
    }

    return item;
  }

  /** Absolute path of a stored item, for streaming it to a client. */
  getItemPath(itemName: string): string {
    const filePath = path.resolve(this.path, itemName);
    if (path.dirname(filePath) !== path.resolve(this.path) || isInternalFile(itemName)) {
      throw new ItemNotFoundError(itemName);
    }
    if (!fs.statSync(filePath, { throwIfNoEntry: false })?.isFile()) {
      throw new ItemNotFoundError(itemName);
    }
    return filePath;
  }

  isSecretValid(secret: string): void {
    if (!secret) {
      throw new InvalidSecretError();
    }

    if (secret.length === 4) {
      if (this.masterPin && secret === this.masterPin) {
        return;
      }
      this.config.validatePIN(secret);
    } else {
      if (this.config.secret !== secret) {
        throw new IncorrectSecretError();
      }
    }
  }

  /** Move a finished upload into the feed. `from` is the kind of device that sent it. */
  addItem(filename: string, uploadPath: string, from?: string): void {
    const fullName = availableName(safeFileName(filename), fs.readdirSync(this.path));
    fs.chmodSync(uploadPath, 0o600);
    fs.renameSync(uploadPath, path.join(this.path, fullName));

    // Remove any existing name override for this item
    if (this.config.itemNameOverrides[fullName]) {
      delete this.config.itemNameOverrides[fullName];
      this.config.write();
    }

    if (this.websocketManager) {
      this.websocketManager.notifyAdd(this.getPublicItem(fullName));
    }

    // The sending device does not need to hear about its own file.
    const subscriptions = this.config.Subscriptions.filter(sub => !from || sub.device !== from);
    if (this.notificationSettings && subscriptions.length > 0) {
      sendPushNotification(this.name(), fullName, subscriptions, this.notificationSettings)
        .then(expired => this.forgetSubscriptions(expired))
        .catch(err => console.error('Error sending push notification:', err));
    }
  }

  private forgetSubscriptions(expired: PushSubscription[]): void {
    if (expired.length === 0) return;
    // Reload: the configuration may have changed while notifications were in flight.
    const config = FeedConfig.load(this.path);
    for (const subscription of expired) config.deleteSubscription(subscription);
  }

  removeItem(itemName: string, notify: boolean): void {
    const safeName = path.join('/', itemName);
    const itemPath = path.join(this.path, safeName);

    // Save public item before deletion for notification
    const publicItem = this.getPublicItem(itemName);

    try {
      fs.unlinkSync(itemPath);
    } catch {
      throw new ItemNotFoundError(itemName);
    }

    if (this.websocketManager && notify) {
      this.websocketManager.notifyRemove(publicItem);
    }
  }

  setPIN(pin: string): void {
    this.config.setPIN(pin);
  }

  setItemNameOverride(itemName: string, displayName: string): void {
    const publicItem = this.getPublicItem(itemName);
    this.config.itemNameOverrides[itemName] = displayName;
    this.config.write();

    publicItem.displayName = displayName;

    if (this.websocketManager) {
      this.websocketManager.notifyUpdate(publicItem);
    }
  }
}

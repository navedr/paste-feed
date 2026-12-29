import { Feed } from "./Feed";

// Larger text files are offered as files; highlighting them would freeze the page.
const MAX_TEXT_PREVIEW = 1024 * 1024;

export const isTextPreview = (item: FeedItem) => item.type === 0 && (item.size ?? 0) <= MAX_TEXT_PREVIEW;

export const itemUrl = (item: FeedItem) =>
    "/api/feeds/" + encodeURIComponent(item.feed.name) + "/items/" + encodeURIComponent(item.name);

export interface FeedItem {
    name: string;
    displayName: string;
    date: string;
    size?: number;
    type: number;
    feed: Feed;
}

// @vitest-environment jsdom
import fs from 'node:fs';
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { SaveItemButton } from '../src/Feed/Components/SaveItemButton';
import { NotificationToggleComponent } from '../src/Feed/Components/NotificationToggleComponent';
import { shortcutAddress } from '../src/Feed/Components/PhoneSetupModal';
import { Connector } from '../src/Feed/FeedConnector';
import { clipboardFiles } from '../src/paste';

const item = { name: 'trip #1 100%.mov', displayName: '', date: 'now', type: 2, feed: { name: 'review' } } as any;
let coarse = true;
const define = (target: object, name: string, value: unknown) => Object.defineProperty(target, name, { value, configurable: true });
beforeEach(() => {
  coarse = true;
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('coarse') && coarse, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  define(navigator, 'maxTouchPoints', 5);
  define(navigator, 'canShare', () => true);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const show = (node: React.ReactNode) => render(<MantineProvider>{node}</MantineProvider>);

test('a phone shares the file under its own name and type', async () => {
  const share = vi.fn().mockResolvedValue(undefined);
  define(navigator, 'share', share);
  const get = vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['movie'], { type: 'video/quicktime' }) });
  vi.stubGlobal('fetch', get);
  show(<SaveItemButton item={item} />);
  fireEvent.click(screen.getByRole('button', { name: 'Save or share' }));
  await waitFor(() => expect(share).toHaveBeenCalled());
  expect(get).toHaveBeenCalledWith('/api/feeds/review/items/trip%20%231%20100%25.mov');
  expect(share.mock.calls[0][0].files[0]).toMatchObject({ name: item.name, type: 'video/quicktime' });
});
test('a slow download asks for a second tap instead of failing', async () => {
  const share = vi.fn().mockRejectedValueOnce(new DOMException('', 'NotAllowedError')).mockResolvedValueOnce(undefined);
  define(navigator, 'share', share);
  const get = vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['movie']) });
  vi.stubGlobal('fetch', get);
  show(<SaveItemButton item={item} />);
  fireEvent.click(screen.getByRole('button'));
  fireEvent.click(await screen.findByRole('button', { name: 'Ready: tap again' }));
  await waitFor(() => expect(share).toHaveBeenCalledTimes(2));
  expect(get).toHaveBeenCalledTimes(1);
});
test('a computer gets a plain download link', () => {
  coarse = false;
  show(<SaveItemButton item={item} />);
  expect(screen.getByRole('link', { name: 'Download' }).getAttribute('href')).toBe('/api/feeds/review/items/trip%20%231%20100%25.mov?download=1');
});
test('copied pictures get a clear name while copied files keep theirs', () => {
  const paste = (name: string) => clipboardFiles({ clipboardData: { items: [{ kind: 'file', getAsFile: () => new File(['a'], name, { type: 'image/png' }) }] } } as any)[0].name;
  expect(paste('image.png')).toBe('Pasted Image.png');
  expect(paste('chart.png')).toBe('chart.png');
});
test('shortcut addresses are escaped and mark which device sends', () => {
  expect(shortcutAddress('https://x.test', 'a b', 's&1', 'iphone')).toBe('https://x.test/api/feeds/a%20b?secret=s%261&from=iphone');
  expect(shortcutAddress('https://x.test', 'mac', 's')).toBe('https://x.test/api/feeds/mac?secret=s');
});
test('the bell reflects this feed and turning it off keeps other feeds subscribed', async () => {
  const unsubscribe = vi.fn();
  const subscription = { endpoint: 'https://push.test/1', toJSON: () => ({ endpoint: 'https://push.test/1' }), unsubscribe };
  define(navigator, 'serviceWorker', { ready: Promise.resolve({ pushManager: { getSubscription: async () => subscription } }), register: async () => {} });
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', { requestPermission: async () => 'granted' });
  vi.spyOn(Connector, 'IsSubscribed').mockImplementation(async feed => feed === 'one');
  const add = vi.spyOn(Connector, 'AddSubscription').mockResolvedValue(true);
  const remove = vi.spyOn(Connector, 'RemoveSubscription').mockResolvedValue(true);
  show(<><NotificationToggleComponent vapid="AAAA" feedName="one" /><NotificationToggleComponent vapid="AAAA" feedName="two" /></>);
  fireEvent.click(await screen.findByRole('button', { name: 'Turn off notifications' }));
  await waitFor(() => expect(remove).toHaveBeenCalledWith('one', { endpoint: 'https://push.test/1' }));
  expect(unsubscribe).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.getAllByRole('button', { name: 'Turn on notifications' })).toHaveLength(2));
  fireEvent.click(screen.getAllByRole('button', { name: 'Turn on notifications' })[1]);
  await waitFor(() => expect(add).toHaveBeenCalledWith('two', { endpoint: 'https://push.test/1' }));
});
test('service worker shows the file name and opens the right feed when tapped', async () => {
  const handlers: Record<string, (event: any) => void> = {};
  const showNotification = vi.fn(async () => {});
  const openWindow = vi.fn(async () => {});
  const focus = vi.fn(async () => {});
  let windows: any[] = [];
  const self = { addEventListener: (n: string, h: any) => { handlers[n] = h; }, skipWaiting() {}, location: { origin: 'https://x.test' }, registration: { showNotification }, clients: { claim() {}, matchAll: async () => windows, openWindow } };
  new Function('self', fs.readFileSync('web/ui/public/service-worker.js', 'utf8'))(self);
  const run = async (name: string, event: object) => { let work: any; handlers[name]({ ...event, waitUntil: (p: any) => { work = p; } }); await work; };
  await run('push', { data: { json: () => ({ title: 'a.mov is ready', body: 'b', url: '/review' }) } });
  expect(showNotification).toHaveBeenCalledWith('a.mov is ready', expect.objectContaining({ data: { url: '/review' } }));
  await run('push', { data: null });
  expect(showNotification).toHaveBeenCalledTimes(2);
  const notification = { close() {}, data: { url: '/review' } };
  await run('notificationclick', { notification });
  expect(openWindow).toHaveBeenCalledWith('https://x.test/review');
  windows = [{ url: 'https://x.test/review', focus }];
  await run('notificationclick', { notification });
  expect(focus).toHaveBeenCalled();
  expect(openWindow).toHaveBeenCalledTimes(1);
});

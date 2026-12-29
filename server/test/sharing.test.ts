import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import webPush from 'web-push';
import { createServer, redactSecret } from '../src/server.js';
import { FeedManager } from '../src/models/feedManager.js';
import { WebSocketManager } from '../src/services/websocketManager.js';

const MAX = 64 * 1024;
let dir: string;
let origin: string;
let base: string;
let server: ReturnType<typeof createServer>['server'];
beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paste-feed-share-'));
  const ws = new WebSocketManager();
  const fm = new FeedManager(dir, ws);
  fm.notificationSettings = { VAPIDPublicKey: 'public', VAPIDPrivateKey: 'private' };
  ws.setFeedManager(fm);
  ({ server } = createServer({ feedManager: fm, wsManager: ws, version: 'test', vapidPublicKey: '', maxBodySize: MAX, uiDistPath: 'web/ui/dist' }));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as any).port}`;
  base = `${origin}/api/feeds/review`;
});
afterEach(async () => {
  vi.restoreAllMocks();
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
  fs.rmSync(dir, { recursive: true, force: true });
});
const createFeed = async (): Promise<string> => (await (await fetch(base)).json()).secret;
const send = (secret: string, name: string, type: string, data: BlobPart = 'data', query = '') => {
  const form = new FormData();
  form.append('file', new Blob([data], { type }), name);
  return fetch(`${base}?secret=${secret}${query}`, { method: 'POST', body: form });
};
const items = async (secret: string) => (await (await fetch(`${base}?secret=${secret}`)).json()).items as any[];
const leftovers = () => fs.existsSync(path.join(dir, '.uploads')) ? fs.readdirSync(path.join(dir, '.uploads')) : [];

test.each([
  ['IMG_1234.JPG', 'image/jpeg', 1],
  ['holiday.jpeg', 'image/jpeg', 1],
  ['diagram.png', 'image/png', 1],
  ['notes.txt', 'text/plain', 0],
  ['Résumé 東京.pdf', 'application/pdf', 2],
  ['Screenshot 2026-12-29 at 8.27.40\u202fAM.png', 'image/png', 1],
])('shared file %s keeps its name', async (name, mime, type) => {
  const secret = await createFeed();
  expect((await send(secret, name, mime)).status).toBe(200);
  const [item] = await items(secret);
  expect(item).toMatchObject({ name, type, size: 4 });
  const download = await fetch(`${base}/items/${encodeURIComponent(name)}?secret=${secret}`);
  expect(await download.text()).toBe('data');
});

test('files with the same name are kept side by side, even if only case differs', async () => {
  const secret = await createFeed();
  for (const name of ['a.b.png', 'a.b.png', 'A.B.PNG']) await send(secret, name, 'image/png');
  expect((await items(secret)).map(i => i.name).sort()).toEqual(['A.B 2.PNG', 'a.b 1.png', 'a.b.png']);
});

test('unsafe and internal names cannot hide, escape or replace feed files', async () => {
  const secret = await createFeed();
  const config = fs.readFileSync(path.join(dir, 'review/config.json'), 'utf8');
  for (const name of ['config.json', 'CONFIG.JSON', 'secret', 'pin', '.hidden', '../../escape.txt', `${'é'.repeat(300)}.mov`])
    expect((await send(secret, name, 'application/octet-stream')).status).toBe(200);
  expect(fs.readFileSync(path.join(dir, 'review/config.json'), 'utf8')).toBe(config);
  expect(await items(secret)).toHaveLength(7);
  expect(fs.readdirSync(dir)).not.toContain('escape.txt');
  const long = (await items(secret)).find(i => i.name.endsWith('.mov'));
  expect(Buffer.byteLength(long.name)).toBeLessThanOrEqual(255);
});

test('uploads leave no temporary files, whether saved, empty, oversized or unauthenticated', async () => {
  const secret = await createFeed();
  expect((await send(secret, 'ok.bin', 'application/octet-stream')).status).toBe(200);
  expect((await send(secret, 'empty.bin', 'application/octet-stream', '')).status).toBe(400);
  expect((await send(secret, 'big.bin', 'application/octet-stream', 'x'.repeat(MAX + 1))).status).toBe(413);
  expect((await send('wrong', 'no.bin', 'application/octet-stream')).status).toBe(401);
  expect(leftovers()).toEqual([]);
  expect((await items(secret)).map(i => i.name)).toEqual(['ok.bin']);
  expect(fs.statSync(path.join(dir, 'review/ok.bin')).mode & 0o777).toBe(0o600);
});

test('an upload dropped halfway is discarded', async () => {
  const secret = await createFeed();
  await new Promise<void>(resolve => {
    const req = http.request(`${base}?secret=${secret}`, { method: 'POST', headers: { 'Content-Type': 'multipart/form-data; boundary=b', 'Content-Length': 50000 } });
    req.on('error', () => resolve());
    req.write('--b\r\nContent-Disposition: form-data; name="file"; filename="half.mov"\r\nContent-Type: video/quicktime\r\n\r\n' + 'x'.repeat(20000));
    setTimeout(() => req.destroy(new Error('dropped')), 100);
  });
  await vi.waitFor(() => expect(leftovers()).toEqual([]), { timeout: 2000 });
  expect(await items(secret)).toEqual([]);
});

test('media is served with its real type, ranges and a download option, but never as a web page', async () => {
  const secret = await createFeed();
  await send(secret, 'clip.MOV', 'video/quicktime', '0123456789');
  await send(secret, 'page.html', 'text/html', '<script>1</script>');
  const url = (name: string, extra = '') => `${base}/items/${name}?secret=${secret}${extra}`;
  const part = await fetch(url('clip.MOV'), { headers: { Range: 'bytes=2-4' } });
  expect(part.status).toBe(206);
  expect(part.headers.get('content-type')).toBe('video/quicktime');
  expect(await part.text()).toBe('234');
  expect((await fetch(url('clip.MOV', '&download=1'))).headers.get('content-disposition')).toContain('attachment; filename="clip.MOV"');
  const page = await fetch(url('page.html'));
  expect(page.headers.get('content-type')).toBe('application/octet-stream');
  expect(page.headers.get('x-content-type-options')).toBe('nosniff');
  expect((await fetch(url('config.json'))).status).toBe(404);
});

test.each(['cf-connecting-ip', 'cf-ray', 'x-forwarded-for', 'forwarded'])('public requests (%s) use existing feeds but cannot create them', async header => {
  const headers = { [header]: '203.0.113.9' };
  expect((await fetch(base, { headers })).status).toBe(403);
  expect(fs.existsSync(path.join(dir, 'review'))).toBe(false);
  const secret = await createFeed();
  expect((await fetch(`${base}?secret=${secret}`, { headers })).status).toBe(200);
  expect((await fetch(base, { headers })).status).toBe(401);
});

test.each(['..', '.uploads', '..%2Foutside', 'a%2Fb', 'a%5Cb'])('feed name %s is rejected', async name => {
  const response = await new Promise<number>((resolve, reject) => {
    const { hostname, port } = new URL(origin);
    http.get({ hostname, port, path: `/api/feeds/${name}` }, res => { res.resume(); resolve(res.statusCode!); }).on('error', reject);
  });
  expect(response).toBe(400);
  expect(fs.readdirSync(dir).filter(n => n !== '.uploads')).toEqual([]);
});

const sub = (id: string, device?: string) => ({ endpoint: `https://push.example/${id}`, keys: { auth: id, p256dh: id }, ...(device && { device }) });
const subscription = (secret: string, method: string, body: unknown, suffix = '') =>
  fetch(`${base}/subscription${suffix}?secret=${secret}`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('notifications name the file, link to the feed, last a day and skip the sending device', async () => {
  const push = vi.spyOn(webPush, 'sendNotification').mockResolvedValue({} as any);
  const secret = await createFeed();
  await subscription(secret, 'POST', sub('phone', 'iphone'));
  await subscription(secret, 'POST', sub('mac'));
  await send(secret, 'vacation.mov', 'video/quicktime');
  await vi.waitFor(() => expect(push).toHaveBeenCalledTimes(2));
  const [, payload, options] = push.mock.calls[0];
  expect(JSON.parse(payload as string)).toMatchObject({ title: 'vacation.mov is ready', url: '/review' });
  expect(payload).not.toContain(secret);
  expect(options).toMatchObject({ TTL: 86400, urgency: 'high' });
  push.mockClear();
  await send(secret, 'photo.heic', 'image/heic', 'data', '&from=iphone');
  await vi.waitFor(() => expect(push).toHaveBeenCalledTimes(1));
  expect(push.mock.calls[0][0].endpoint).toBe('https://push.example/mac');
});

test('subscription state is per feed and expired devices are forgotten', async () => {
  const secret = await createFeed();
  const status = async () => (await (await subscription(secret, 'POST', sub('phone'), '/status')).json()).subscribed;
  expect(await status()).toBe(false);
  await subscription(secret, 'POST', sub('phone', 'iphone'));
  expect(await status()).toBe(true);
  await subscription(secret, 'DELETE', sub('phone'));
  expect(await status()).toBe(false);
  await subscription(secret, 'POST', sub('phone'));
  vi.spyOn(webPush, 'sendNotification').mockRejectedValue(Object.assign(new Error('gone'), { statusCode: 410 }));
  await send(secret, 'a.pdf', 'application/pdf');
  await vi.waitFor(async () => expect(await status()).toBe(false));
  expect((await subscription(secret, 'POST', { endpoint: 'nope' })).status).toBe(400);
});

test('secrets are kept out of the access log', () => {
  expect(redactSecret('/api/feeds/x?secret=abc-123&from=iphone')).toBe('/api/feeds/x?secret=***&from=iphone');
});

test('the notification script and app manifest are never cached', async () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'paste-feed-dist-'));
  for (const name of ['service-worker.js', 'manifest.webmanifest', 'index.html', 'logo.png']) fs.writeFileSync(path.join(dist, name), 'x');
  const ws = new WebSocketManager();
  const { server: other } = createServer({ feedManager: new FeedManager(dir, ws), wsManager: ws, version: 'test', vapidPublicKey: '', maxBodySize: MAX, uiDistPath: dist });
  await new Promise<void>(resolve => other.listen(0, '127.0.0.1', resolve));
  const cache = async (name: string) => (await fetch(`http://127.0.0.1:${(other.address() as any).port}/${name}`)).headers.get('cache-control');
  try {
    expect(await cache('service-worker.js')).toBe('no-store');
    expect(await cache('manifest.webmanifest')).toBe('no-store');
    expect(await cache('')).toBe('no-store');
    expect(await cache('logo.png')).not.toBe('no-store');
  } finally {
    other.closeAllConnections();
    await new Promise<void>(resolve => other.close(() => resolve()));
    fs.rmSync(dist, { recursive: true, force: true });
  }
});

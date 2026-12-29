import type { Request } from 'express';

// Added by Cloudflare or another reverse proxy in front of the public address.
// Visitors cannot remove them, and requests made directly on the home network have none.
const PROXY_HEADERS = ['cf-connecting-ip', 'cf-ray', 'x-forwarded-for', 'forwarded'];

export function isDirectRequest(req: Request): boolean {
  return PROXY_HEADERS.every(header => req.headers[header] === undefined);
}

import path from 'node:path';

const INTERNAL_FILES = new Set(['secret', 'pin', 'config.json']);
const MAX_NAME_BYTES = 200; // leaves room for a " 12" suffix within the usual 255-byte limit

/** Files a feed keeps for itself. Case-insensitive because some disks are. */
export function isInternalFile(name: string): boolean {
  return INTERNAL_FILES.has(name.toLowerCase());
}

function truncateBytes(text: string, limit: number): string {
  let result = '';
  let bytes = 0;
  for (const char of text) {
    bytes += Buffer.byteLength(char);
    if (bytes > limit) break;
    result += char;
  }
  return result;
}

/** Turn a client-supplied name into one that is safe to store, changing as little as possible. */
export function safeFileName(original: string): string {
  const base = (original.split(/[/\\]/).pop() ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/^[.\s]+/, '')
    .trim();
  const extension = truncateBytes(path.extname(base), 32);
  const stem = truncateBytes(base.slice(0, base.length - path.extname(base).length), MAX_NAME_BYTES - Buffer.byteLength(extension));
  return `${stem || 'File'}${extension}`;
}

/** First free variant of a name: "a.png", "a 1.png", "a 2.png"... */
export function availableName(name: string, existing: string[]): string {
  const taken = new Set(existing.map(entry => entry.toLowerCase()));
  const extension = path.extname(name);
  const stem = name.slice(0, name.length - extension.length);
  for (let index = 0; ; index++) {
    const candidate = `${stem}${index ? ` ${index}` : ''}${extension}`;
    if (!taken.has(candidate.toLowerCase()) && !isInternalFile(candidate)) return candidate;
  }
}

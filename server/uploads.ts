import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { MediaAttachment } from './types.ts';

const DATA_DIR = path.resolve(process.env.VIBER_DATA_DIR || './data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_TYPES: Record<
  string,
  { ext: string; kind: MediaAttachment['type'] }
> = {
  'image/jpeg': { ext: '.jpg', kind: 'image' },
  'image/png': { ext: '.png', kind: 'image' },
  'image/webp': { ext: '.webp', kind: 'image' },
  'image/gif': { ext: '.gif', kind: 'image' },
  'application/pdf': { ext: '.pdf', kind: 'document' },
  'text/plain': { ext: '.txt', kind: 'document' },
  'audio/webm': { ext: '.webm', kind: 'voice' },
  'audio/ogg': { ext: '.ogg', kind: 'voice' },
  'audio/mpeg': { ext: '.mp3', kind: 'voice' },
  'audio/wav': { ext: '.wav', kind: 'voice' },
  'video/mp4': { ext: '.mp4', kind: 'video' },
  'video/webm': { ext: '.webm', kind: 'video' },
};

const MAGIC_BYTES: { mime: string; check: (buf: Buffer) => boolean }[] = [
  { mime: 'image/jpeg', check: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', check: (b) => b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { mime: 'image/gif', check: (b) => b.length >= 4 && b.subarray(0, 4).toString('ascii') === 'GIF8' },
  { mime: 'image/webp', check: (b) => b.length >= 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP' },
  { mime: 'application/pdf', check: (b) => b.length >= 4 && b.subarray(0, 4).toString('ascii') === '%PDF' },
];

export function ensureUploadDir(): void {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
}

export function resolveSafeUploadPath(filename: string): string | null {
  if (!filename || typeof filename !== 'string') return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return null;
  const resolved = path.resolve(UPLOAD_DIR, filename);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) return null;
  return resolved;
}

export function saveBase64Upload(params: {
  dataBase64: string;
  mimeType: string;
  originalName: string;
  durationSec?: number;
  caption?: string;
}): MediaAttachment {
  ensureUploadDir();
  const cleanMime = params.mimeType.split(';')[0].trim().toLowerCase();
  const meta = ALLOWED_TYPES[cleanMime];
  if (!meta) {
    throw new Error('Tipo de ficheiro não permitido.');
  }

  const base64Clean = params.dataBase64.replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(base64Clean, 'base64');

  if (!buffer.length) {
    throw new Error('Ficheiro vazio.');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('O ficheiro excede o limite de 5 MB.');
  }

  // Validate binary signature when applicable
  const sigCheck = MAGIC_BYTES.find((entry) => entry.mime === cleanMime);
  if (sigCheck && !sigCheck.check(buffer)) {
    throw new Error('O conteúdo do ficheiro não corresponde ao formato indicado.');
  }

  // Block dangerous script payloads in text/plain files
  if (cleanMime === 'text/plain') {
    const sample = buffer.subarray(0, 4096).toString('utf8').toLowerCase();
    if (sample.includes('<script') || sample.includes('javascript:')) {
      throw new Error('O documento contém conteúdo potencialmente inseguro.');
    }
  }

  const storedName = `${crypto.randomUUID()}${meta.ext}`;
  const targetPath = resolveSafeUploadPath(storedName);
  if (!targetPath) {
    throw new Error('Caminho de armazenamento inválido.');
  }

  fs.writeFileSync(targetPath, buffer);

  const safeDisplayName = params.originalName
    .replace(/[^a-zA-Z0-9._\-\s]/g, '')
    .trim()
    .slice(0, 80) || `ficheiro${meta.ext}`;

  return {
    id: `att_${crypto.randomBytes(6).toString('hex')}`,
    url: `/api/uploads/${storedName}`,
    type: meta.kind,
    name: safeDisplayName,
    mimeType: cleanMime,
    sizeBytes: buffer.length,
    durationSec: typeof params.durationSec === 'number' ? Math.max(0, Math.min(600, Math.round(params.durationSec))) : undefined,
    caption: params.caption?.slice(0, 240),
  };
}

export function getMimeFromFilename(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  const entry = Object.entries(ALLOWED_TYPES).find(([, v]) => v.ext === ext);
  return entry ? entry[0] : 'application/octet-stream';
}

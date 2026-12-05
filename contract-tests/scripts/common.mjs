import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const baseline = JSON.parse(fs.readFileSync(path.join(root, 'baseline.json'), 'utf8'));
export const runtime = path.join(root, '.runtime');
export const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}
export function loopbackOrigin(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('baseUrl must be a loopback origin');
  return url.origin;
}
export function environmentValues(env) {
  const result = {};
  for (const item of env.values ?? []) if (item.enabled !== false) {
    if (Object.hasOwn(result, item.key)) throw new Error(`Duplicate environment key ${item.key}`);
    result[item.key] = item.value;
  }
  return result;
}
export function signToken(secret, claims) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const input = `${header}.${payload}`;
  return `${input}.${crypto.createHmac('sha256', crypto.createHash('sha256').update(secret).digest()).update(input).digest('base64url')}`;
}
export function hash(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
export function safeError(error) {
  // Connection diagnostics never print credentials, connection strings or request headers.
  return error.code ?? error.errorNum ?? error.name ?? 'Error';
}

import assert from 'node:assert/strict';
import { hash } from './common.mjs';

export const meaningfulHeaders = ['content-type', 'content-disposition', 'access-control-allow-origin', 'access-control-allow-methods', 'access-control-allow-headers', 'access-control-allow-credentials', 'access-control-expose-headers'];
export function exactJson(text, numbers) {
  const generated = new WeakSet();
  const body = JSON.parse(text, (key, value, context) => {
    if (typeof value !== 'number') return value;
    if (!context?.source) throw new Error('Node runtime lacks lossless JSON reviver support');
    // Keep every number as an exact decimal, including fractions and exponents.
    const [mantissa, exponent = '0'] = context.source.toLowerCase().split('e');
    const negative = mantissa.startsWith('-');
    const [whole, fraction = ''] = mantissa.replace(/^-/, '').split('.');
    let digits = (whole + fraction).replace(/^0+/, '') || '0';
    let power = BigInt(exponent) - BigInt(fraction.length);
    while (digits.length > 1 && digits.endsWith('0')) { digits = digits.slice(0, -1); power++; }
    const token = { $number: `${negative && digits !== '0' ? '-' : ''}${digits}e${digits === '0' ? 0 : power}` };
    generated.add(token); return token;
  });
  function walk(value, pointer) {
    if (value && typeof value === 'object') {
      if (generated.has(value)) { if (numbers) numbers[pointer] = value.$number; return; }
      for (const [key, child] of Object.entries(value)) walk(child, `${pointer}/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`);
    }
  }
  walk(body, ''); return body;
}
export function captureResponse(response) {
  const headers = {};
  for (const header of response.headers.all()) {
    const key = header.key.toLowerCase();
    if (meaningfulHeaders.includes(key)) headers[key] = header.value;
  }
  const bytes = Buffer.from(response.stream ?? []);
  const type = headers['content-type'] ?? '';
  const charset = /charset\s*=\s*"?([^;"\s]+)/i.exec(type)?.[1]?.toLowerCase() ?? 'utf-8';
  const decode = () => ['iso-8859-1','latin1','latin-1'].includes(charset)
    ? bytes.toString('latin1') : new TextDecoder(charset, {fatal:true}).decode(bytes);
  if (/\b(?:application\/json|application\/[\w.+-]+\+json)\b/i.test(type)) {
    const numbers = {};
    const body = exactJson(new TextDecoder('utf-8', {fatal:true}).decode(bytes), numbers);
    return { status: response.code, headers, format: 'json', body, numbers };
  }
  if (/^(?:text\/|application\/(?:xml|xhtml\+xml))/i.test(type)) {
    return { status: response.code, headers, format: 'text', body: decode(), rawTextBase64: bytes.toString('base64') };
  }
  return { status: response.code, headers, format: 'binary', body: { base64: bytes.toString('base64'), bytes: bytes.length, sha256: hash(bytes) } };
}

function visit(node, segments, callback) {
  if (!segments.length) return callback(node);
  if (node === null || typeof node !== 'object') throw new Error('Normalization path traverses non-object');
  const [head, ...tail] = segments;
  const keys = head === '*' ? Object.keys(node) : [head];
  for (const key of keys) {
    if (!Object.hasOwn(node, key)) throw new Error(`Missing normalization path: ${key}`);
    node[key] = visit(node[key], tail, callback);
  }
  return node;
}
export function normalize(response, rules, aliases) {
  let result = structuredClone(response);
  for (const rule of rules) {
    if(['jwt','timestampNow','uuid','requestCode'].includes(rule.kind)){
      const keys=rule.path.slice(1).split('/');let value=result;for(const key of keys)value=value?.[key];
      const marker=({jwt:'$verifiedJwt',timestampNow:'$now',uuid:'$generated',requestCode:rule.alias?'$requestCode':'$generated'})[rule.kind];
      if(!value||!Object.hasOwn(value,marker))throw new Error('Volatile value lacks validated capture projection');
      continue;
    }
    if (!rule.path.startsWith('/body/') && !(rule.kind === 'fixtureFilename' && rule.path === '/headers/content-disposition')) throw new Error('Normalization pointer is not allowed');
    const segments = rule.path.slice(1).split('/').map(x => x.replaceAll('~1', '/').replaceAll('~0', '~'));
    result = visit(result, segments, value => {
      if(rule.kind === 'fixtureFilename') {
        const match=typeof value === 'string' && /^attachment; filename="lab_(\d+)\.pdf"$/.exec(value);
        const matches=match && rule.aliases.filter(alias=>String(aliases[alias])===match[1]);
        if(!matches || matches.length!==1) throw new Error('Unexpected PDF fixture filename');
        return `attachment; filename="lab_@${matches[0]}.pdf"`;
      }
      if (rule.kind === 'fixtureId') {
        if (!value || typeof value.$number !== 'string' || Object.keys(value).length !== 1) throw new Error('Fixture ID must remain a JSON number');
        const matches = rule.aliases.filter(alias => Object.hasOwn(aliases, alias) && exactJson(String(aliases[alias])).$number === value.$number);
        if (matches.length !== 1) throw new Error('Fixture ID did not resolve to exactly one whitelisted alias');
        return { $fixture: matches[0], type: 'number' };
      }
      throw new Error(`Unknown normalization kind: ${rule.kind}`);
    });
    for (const pointer of Object.keys(result.numbers ?? {})) {
      const pattern = rule.path.slice('/body'.length).split('/');
      const parts = pointer.split('/');
      if (pattern.length === parts.length && pattern.every((part, i) => part === '*' || part === parts[i])) {
        const matches = rule.aliases.filter(alias => Object.hasOwn(aliases, alias) && exactJson(String(aliases[alias])).$number === result.numbers[pointer]);
        if (matches.length !== 1) throw new Error('Number provenance does not match fixture');
        result.numbers[pointer] = `fixture:${matches[0]}`;
      }
    }
  }
  return result;
}
export function compareRuns(java, local, policy) {
  if (java.metadata.target !== 'java' || local.metadata.target !== 'local') throw new Error('Expected Java capture followed by PHP capture');
  for (const key of ['baselineCommit', 'fixtureVersion', 'manifestHash', 'collectionHash'])
    assert.equal(local.metadata[key], java.metadata[key], `Mismatched capture metadata: ${key}`);
  assert.equal(java.metadata.baselineCommit, policy.baselineCommit, 'Policy baseline differs');
  if (java.metadata.source !== 'live-http' || local.metadata.source !== 'live-http') throw new Error('Only live HTTP captures can be compared');
  if (java.metadata.transportErrors || local.metadata.transportErrors || java.metadata.redactions || local.metadata.redactions) throw new Error('Transport errors or redacted payloads cannot be used as parity evidence');
  const left = new Map(java.cases.map(x => [x.id, x]));
  const right = new Map(local.cases.map(x => [x.id, x]));
  if (left.size !== java.cases.length || right.size !== local.cases.length || !left.size) throw new Error('Empty or duplicate capture cases');
  for (const run of [java, local]) assert.deepStrictEqual(run.cases.map(x => x.id).sort(), [...run.metadata.expectedCaseIds].sort(), 'Incomplete capture');
  const differences = [];
  for (const id of new Set([...left.keys(), ...right.keys()])) {
    const a = left.get(id), b = right.get(id);
    if (!a || !b) { differences.push({ id, reason: 'Missing case' }); continue; }
    try { assert.deepStrictEqual(normalize(a.response, policy.cases[id] ?? [], java.aliases), normalize(b.response, policy.cases[id] ?? [], local.aliases)); }
    catch (error) { differences.push({ id, reason: error.message }); }
  }
  return { compared: left.size, differences, assertionFailures: { java: java.metadata.assertionFailures, local: local.metadata.assertionFailures }, pass: differences.length === 0 && !java.metadata.runtimeFailures && !local.metadata.runtimeFailures && !java.metadata.assertionFailures && !local.metadata.assertionFailures };
}
export function sanitize(value, secrets) {
  let text = JSON.stringify(value);
  for (const secret of secrets.filter(x => typeof x === 'string' && x.length >= 8)) text = text.split(secret).join('[REDACTED]');
  return JSON.parse(text.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED_JWT]'));
}
export function sanitizedReport(report, secrets) {
  const safe = sanitize(report, secrets);
  // Fail closed: redaction is for safe storage, never a normalization rule.
  safe.metadata.redactions = JSON.stringify(report) === JSON.stringify(safe) ? 0 : 1;
  if(safe.metadata.redactions){
    // Do not retain a base64 copy of a secret that was removed from decoded text.
    const scrub=value=>{if(value&&typeof value==='object'){delete value.rawTextBase64;for(const child of Object.values(value))scrub(child);}};scrub(safe);
  }
  return safe;
}

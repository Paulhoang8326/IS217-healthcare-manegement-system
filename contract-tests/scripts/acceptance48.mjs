import { isDeepStrictEqual as equal } from 'node:util';
import assert from 'node:assert/strict';
import { compareRuns, normalize } from './snapshot.mjs';

const parts = pointer => pointer.slice(1).split('/').map(s => s.replaceAll('~1', '/').replaceAll('~0', '~'));
const at = (value, pointer) => parts(pointer).reduce((node, key) => node?.[key], value);
const same = (a, b) => equal(a, b);
const numericId = value => {
  const number = Number(value?.$number);
  assert(Number.isSafeInteger(number) && number > 0 && Object.keys(value).length === 1, 'Expected a positive numeric ID');
  return number;
};

function timestamp(value, metadata, precision) {
  assert(typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?$/.test(value), 'Invalid LocalDateTime');
  const second = value.slice(0, 19);
  const millis = Date.parse(second + 'Z');
  assert(Number.isFinite(millis) && new Date(millis).toISOString().slice(0, 19) === second, 'Invalid calendar date');
  const fraction = value.split('.')[1] ?? '';
  assert(fraction.length <= precision, 'Invalid timestamp precision');
  const instant = BigInt(millis) * 1000000n + BigInt(fraction.padEnd(9, '0'));
  const first = BigInt(Math.floor(Date.parse(metadata.startedAt) / 1000) * 1000) * 1000000n;
  const last = BigInt(Date.parse(metadata.finishedAt) + 1) * 1000000n;
  assert(instant >= first && instant < last, 'Timestamp outside capture window');
  return instant;
}

function rollbackProved(run, state, suite, required) {
  assert(state?.target === run.metadata.target && state.suite === suite && state.pass === true, 'Missing rollback evidence');
  assert.equal(state.collectionHash, run.metadata.collectionHash);
  assert.equal(state.manifestHash, run.metadata.manifestHash);
  const elapsed = Date.parse(state.checkedAt) - Date.parse(run.metadata.finishedAt);
  assert(elapsed >= 0 && elapsed < 60000, 'Rollback evidence belongs to another run');
  for (const name of required) {
    const matches = state.checks.filter(check => check.name === name);
    assert(matches.length === 1 && matches[0].pass === true && same(matches[0].actual, matches[0].expected), 'Rollback check failed');
  }
}

function anchorId(run, binding, caseMap) {
  if (binding[0] === 'alias') {
    const value = run.aliases[binding[1]];
    assert(Number.isSafeInteger(value) && value > 0, 'Missing typed fixture alias');
    return value;
  }
  assert(binding[0] === 'case', 'Unknown binding type');
  const source = caseMap.get(binding[1])?.response;
  assert(source?.status >= 200 && source.status < 300, 'ID source failed');
  return numericId(at(source, binding[2]));
}

function idProjection(value, binding, run, caseMap, kind) {
  const expected = anchorId(run, binding, caseMap);
  if (!kind) {
    assert.equal(numericId(value), expected, 'ID does not reference the bound entity');
    return { $boundId: binding };
  }
  assert(typeof value === 'string', 'Expected text carrying an identifier');
  const pattern = kind === 'suffix' ? /(\d+)$/ : /\b(?:MR|PR)-(\d+)\b/i;
  const match = value.match(pattern);
  assert(match && Number(match[1]) === expected, 'Text ID does not reference the bound entity');
  return kind === 'suffix' ? value.slice(0, -match[1].length) + '<bound-id>' :
    value.replace(pattern, token => token.slice(0, -match[1].length) + '<bound-id>');
}

function orderRows(java, php, pointer, key) {
  const left = at(java, pointer);
  const right = at(php, pointer);
  const getKey = item => key ? item[key] : item;
  assert(Array.isArray(left) && Array.isArray(right) && left.length === right.length, 'List membership changed');
  const old = [...right];
  const available = [...right];
  const ordered = left.map(item => {
    const index = available.findIndex(other => same(getKey(item), getKey(other)));
    assert(index >= 0, 'List membership changed');
    return available.splice(index, 1)[0];
  });
  right.splice(0, right.length, ...ordered);
  return !same(old, right);
}

function applyPair(java, php, pointer, project) {
  const [key, ...parents] = parts(pointer).reverse();
  const a = parents.reduceRight((value, k) => value?.[k], java);
  const b = parents.reduceRight((value, k) => value?.[k], php);
  assert(a && b && Object.hasOwn(a, key) && Object.hasOwn(b, key), 'Field absent');
  if (same(a[key], b[key])) return false;
  const left = project(a[key], 0);
  const right = project(b[key], 1);
  assert(same(left, right), 'Projected values differ');
  a[key] = left;
  b[key] = right;
  return true;
}

function indexNumbers(value, pointer = '', numbers = {}) {
  if (value && typeof value === 'object') {
    if (Object.hasOwn(value, '$number')) numbers[pointer] = value.$number;
    else if (Object.hasOwn(value, '$fixture')) numbers[pointer] = 'fixture:' + value.$fixture;
    else for (const [key, child] of Object.entries(value)) indexNumbers(child, pointer + '/' + key.replaceAll('~','~0').replaceAll('/','~1'), numbers);
  }
  return numbers;
}

export function compareAcceptance({ suite, java, php, policy, rawJava = java, rawPhp = php, scope, states = [] }) {
  const strict = compareRuns(java, php, policy);
  const strictIds = new Set(strict.differences.map(item => item.id));
  const runs = [rawJava, rawPhp];
  const rawCases = runs.map(run => new Map(run.cases.map(item => [item.id, item])));
  const prepared = [java, php].map(run => new Map(run.cases.map(item => [item.id, item])));
  const approved = [];
  const remaining = [];
  const rejected = [];

  for (const id of strictIds) {
    const entries = scope[id] ?? {};
    const a = prepared[0].get(id)?.response;
    const b = prepared[1].get(id)?.response;
    if (!a || !b || a.status !== b.status || a.format !== b.format) {
      remaining.push({ id, fields: ['/status-or-format'] });
      continue;
    }
    let pair;
    try {
      pair = [a, b].map((response, i) => normalize(response, policy.cases[id] ?? [], (i ? php : java).aliases));
      for (const response of pair) {
        if (response.format === 'json') {
          assert(same(response.numbers, indexNumbers(response.body)), 'Numeric capture index differs from the payload');
        }
      }
    } catch {
      remaining.push({ id, fields: ['/existing-comparison-policy'] });
      continue;
    }
    const [left, right] = pair;
    const fields = [];
    const attempt = (group, pointer, check) => {
      try {
        if (check()) fields.push({ group, pointer });
      } catch (error) {
        rejected.push({ id, group, pointer, reason: error.message.split('\n')[0] });
      }
    };
    for (const [pointer, key] of Object.entries(entries.ordering ?? {})) {
      attempt('ordering', pointer, () => orderRows(left, right, pointer, key));
    }
    for (const [pointer, [binding, kind]] of Object.entries(entries.ids ?? {})) {
      attempt('generatedId', pointer, () => {
        const changed = applyPair(left, right, pointer, (value, index) => idProjection(value, binding, runs[index], rawCases[index], kind));
        if (changed && pointer === '/body') {
          left.rawTextBase64 = Buffer.from(left.body).toString('base64');
          right.rawTextBase64 = Buffer.from(right.body).toString('base64');
        }
        return changed;
      });
    }
    for (const [pointer, [binding, pattern, requestIdKey]] of Object.entries(entries.codes ?? {})) {
      attempt('generatedId', pointer, () => applyPair(left, right, pointer, (value, index) => {
        const source = rawCases[index].get(binding[1])?.response;
        assert(typeof value === 'string' && new RegExp(pattern).test(value) && value === at(source, binding[2]), 'Generated code changed or has invalid format');
        const parent = pointer.slice(0, pointer.lastIndexOf('/'));
        const sourceParent = binding[2].slice(0, binding[2].lastIndexOf('/'));
        assert.equal(
          numericId(at(rawCases[index].get(id).response, parent + '/' + requestIdKey)),
          numericId(at(source, sourceParent + '/' + requestIdKey)),
          'Code references another request',
        );
        return { $boundCode: binding };
      }));
    }
    const times = (entries.timestamps ?? []).map(pointer => {
      try {
        return runs.map((run, i) => timestamp(at(rawCases[i].get(id).response, pointer), run.metadata, i ? 6 : 9));
      } catch { return null; }
    });
    for (const [index, pointer] of (entries.timestamps ?? []).entries()) {
      const marker = pointer + '/$now/fractionDigits';
      attempt('timestamp', pointer, () => {
        assert(times[index], 'Timestamp is missing, invalid or outside the run');
        const parent = pointer.slice(0, pointer.lastIndexOf('/'));
        for (const [i, other] of (entries.timestamps ?? []).entries()) {
          if (other.slice(0, other.lastIndexOf('/')) !== parent || !times[i]) continue;
          const [j1, p1] = times[index];
          const [j2, p2] = times[i];
          assert(!((j1 < j2 && p1 > p2) || (j1 > j2 && p1 < p2) || (j1 === j2 && p1 !== p2)), 'Timestamp order changed');
        }
        const projected = at(left, marker) !== undefined && at(right, marker) !== undefined;
        return applyPair(left, right, projected ? marker : pointer, () => projected ? '<validated-width>' : '<validated-timestamp>');
      });
    }
    if (entries.diagnostic) {
      attempt('databaseDiagnostic', '/body', () => {
        const { javaPattern, phpText, checks } = entries.diagnostic;
        assert(a.status === 500 && b.status === 500 && a.format === 'text' && b.format === 'text', 'Diagnostic status or media type changed');
        assert(new RegExp(javaPattern).test(a.body) && b.body === phpText, 'Different diagnostic');
        runs.forEach((run, i) => rollbackProved(run, states[i], suite, checks));
        return applyPair(left, right, '/body', () => {
          left.rawTextBase64 = right.rawTextBase64 = Buffer.from('<verified-diagnostic>').toString('base64');
          return '<verified-diagnostic>';
        });
      });
    }
    if (left.format === 'json') {
      left.numbers = indexNumbers(left.body);
      right.numbers = indexNumbers(right.body);
    }
    if (fields.length) approved.push({ id, fields });
    if (!same(left, right)) remaining.push({ id, fields: differingPaths(left, right) });
  }
  const validAssertions = [java, php].every(run => run.metadata.assertionFailures === 0 && run.metadata.runtimeFailures === 0);
  return { strict, approved, rejected, remaining, pass: validAssertions && remaining.length === 0 };
}

function differingPaths(java, php, pointer = '') {
  if (same(java, php)) return [];
  if (!java || !php || typeof java !== 'object' || typeof php !== 'object' ||
      Array.isArray(java) !== Array.isArray(php) || java.$number || php.$number) return [pointer];
  const keys = new Set([...Object.keys(java), ...Object.keys(php)]);
  return [...keys].flatMap(key => differingPaths(java[key], php[key], pointer + '/' + key.replaceAll('~','~0').replaceAll('/','~1')));
}

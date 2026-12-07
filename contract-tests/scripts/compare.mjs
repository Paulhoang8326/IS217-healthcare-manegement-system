import path from 'node:path';
import { root, readJson, writeJson } from './common.mjs';
import { compareRuns } from './snapshot.mjs';
try {
  const name = process.argv[2] ?? 'bootstrap';
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error('Invalid collection name');
  const result = compareRuns(readJson(path.join(root, 'reports', `java-${name}.json`)), readJson(path.join(root, 'reports', `local-${name}.json`)), readJson(path.join(root, 'normalization.json')));
  writeJson(path.join(root, 'reports', `comparison-${name}.json`), result);
  console.log(`${result.compared} cases compared: ${result.differences.length} mismatches. ${result.pass ? 'PASS' : 'FAIL'}`);
  for (const mismatch of result.differences) console.log(`${mismatch.id}: mismatch (details in sanitized report)`);
  if (!result.pass) process.exitCode = 1;
} catch (error) { console.error(`Comparison failed: ${error.message}`); process.exitCode = 1; }

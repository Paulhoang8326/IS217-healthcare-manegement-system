import path from 'node:path';
import { readJson, runtime, safeError } from './common.mjs';
import { seed } from './fixtures.mjs';
import { readPinnedCapture48 } from './pinned48.mjs';
import { run } from './run.mjs';
import { runMedical19 } from './run-medical-record19.mjs';
import { runLab19 } from './run-lab19.mjs';
import { runService19 } from './run-service19.mjs';
import { runAdmission19 } from './run-admission19.mjs';

const suites20 = ['account', 'auth', 'catalog', 'facility', 'patient', 'payment', 'pharmacy', 'rbac', 'staff'];
const catalogFixtureAliases = ['specialtyActive', 'specialtyInactive', 'lab', 'service', 'fee', 'feeInactive'];
const catalogFixtureError = 'Catalog fixture IDs differ from the pinned seed. Start with a freshly migrated healthcare_contract18 schema without pre-seeding.';

async function replay(catalogOnly) {
  const suites = catalogOnly ? suites20.slice(0, suites20.indexOf('catalog') + 1) : suites20;
  const results = [];
  for (const suite of suites) {
    await seed('local');
    // The pinned Catalog capture follows two ordinary fixture seeds.
    if (catalogOnly && suite !== 'catalog') continue;
    if (suite === 'catalog') {
      const pinned = readPinnedCapture48(suite).aliases;
      const local = readJson(path.join(runtime, 'local.fixture-state.json')).aliases;
      if (catalogFixtureAliases.some(alias => local[alias] !== pinned[alias])) throw new Error(catalogFixtureError);
    }
    const { failed } = await run('local', suite);
    results.push(!failed);
  }
  if (!catalogOnly) {
    results.push((await runMedical19('local', 'medical-record')).pass);
    results.push((await runMedical19('local', 'medical-record-services')).pass);
    results.push((await runLab19('local', 'lab-request-result')).pass);
    results.push((await runService19('local', 'service-request-result')).pass);
    results.push((await runAdmission19('local')).pass);
  }

  if (results.some(passed => !passed)) process.exitCode = 1;
  await import('./compare-acceptance48.mjs');
}

const [suite, extra] = process.argv.slice(2);
if (extra || (suite && suite !== 'catalog')) {
  console.error('Usage: node scripts/replay-acceptance48.mjs [catalog]');
  process.exitCode = 1;
} else {
  process.env.CONTRACT_USE_PINNED_JAVA48 = '1';
  try {
    await replay(suite === 'catalog');
  } catch (error) {
    console.error('Acceptance replay failed: ' + (error.message === catalogFixtureError ? error.message : safeError(error)));
    process.exitCode = 1;
  }
}

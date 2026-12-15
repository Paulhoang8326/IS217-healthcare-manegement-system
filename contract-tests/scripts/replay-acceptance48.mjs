import { safeError } from './common.mjs';
import { seed } from './fixtures.mjs';
import { run } from './run.mjs';
import { runMedical19 } from './run-medical-record19.mjs';
import { runLab19 } from './run-lab19.mjs';
import { runService19 } from './run-service19.mjs';
import { runAdmission19 } from './run-admission19.mjs';

process.env.CONTRACT_USE_PINNED_JAVA48 = '1';

try {
  const results = [];
  for (const suite of ['account', 'auth', 'catalog', 'facility', 'patient', 'payment', 'pharmacy', 'rbac', 'staff']) {
    await seed('local');
    const { failed } = await run('local', suite);
    results.push(!failed);
  }
  results.push((await runMedical19('local', 'medical-record')).pass);
  results.push((await runMedical19('local', 'medical-record-services')).pass);
  results.push((await runLab19('local', 'lab-request-result')).pass);
  results.push((await runService19('local', 'service-request-result')).pass);
  results.push((await runAdmission19('local')).pass);

  if (results.some(passed => !passed)) process.exitCode = 1;
  await import('./compare-acceptance48.mjs');
} catch (error) {
  console.error('Acceptance replay failed: ' + safeError(error));
  process.exitCode = 1;
}

import path from 'node:path';
import {root,writeJson,safeError} from './common.mjs';
import {seedMedical19} from './fixtures-medical-record19.mjs';
import {run} from './run.mjs';
import {verifyMedical19} from './verify-medical-record19.mjs';
export async function runMedical19(target,suite) {
  if(!['java','local'].includes(target)||!['medical-record','medical-record-services'].includes(suite))throw new Error('Usage: java|local medical-record|medical-record-services');
  await seedMedical19(target);
  const h=await run(target,suite),db=await verifyMedical19(target,suite);
  const r={target,suite,source:'live-http-and-database',responses:h.report.cases.length,assertions:h.report.metadata.assertions,assertionFailures:h.report.metadata.assertionFailures,httpPassed:!h.failed,databasePassed:db.pass,pass:!h.failed&&db.pass};
  writeJson(path.join(root,'reports',`${target}-${suite}-acceptance19.json`),r);return r;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','run-medical-record19.mjs')){try{if(!(await runMedical19(process.argv[2],process.argv[3])).pass)process.exitCode=1;}catch(e){console.error(`MedicalRecord run failed: ${safeError(e)} ${e.message?.replace(/'[^']*'/g,"'<redacted>'")}`);process.exitCode=1;}}

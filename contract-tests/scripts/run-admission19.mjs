import path from 'node:path';
import {root,writeJson,safeError} from './common.mjs';
import {seedAdmission19} from './fixtures-admission19.mjs';
import {run} from './run.mjs';
import {verifyAdmission19} from './verify-admission19.mjs';
export async function runAdmission19(target){
  if(!['java','local'].includes(target))throw new Error('Usage: java|local');
  await seedAdmission19(target);
  const http=await run(target,'admission'),db=await verifyAdmission19(target);
  const result={target,suite:'admission',source:'live-http-and-database',responses:http.report.cases.length,assertions:http.report.metadata.assertions,assertionFailures:http.report.metadata.assertionFailures,httpPassed:!http.failed,databasePassed:db.pass,pass:!http.failed&&db.pass};
  writeJson(path.join(root,'reports',`${target}-admission-acceptance19.json`),result);return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','run-admission19.mjs')){try{if(!(await runAdmission19(process.argv[2])).pass)process.exitCode=1;}catch(e){console.error(`Admission run: ${safeError(e)}`);process.exitCode=1;}}

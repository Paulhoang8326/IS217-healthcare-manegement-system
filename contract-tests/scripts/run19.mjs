import path from 'node:path';
import {root,safeError,writeJson} from './common.mjs';
import {seed19} from './fixtures19.mjs';
import {run} from './run.mjs';
import {verifyState19} from './verify-state19.mjs';

export async function run19(target,suite) {
  if(!['java','local'].includes(target)||!['scheduling','appointment'].includes(suite))throw new Error('Usage: node scripts/run19.mjs java|local scheduling|appointment');
  await seed19(target); // Every collection starts with an independently verified equivalent fixture.
  const http=await run(target,suite);
  const state=await verifyState19(target,suite);
  const result={target,suite,baselineCommit:http.report.metadata.baselineCommit,collectionHash:http.report.metadata.collectionHash,manifestHash:http.report.metadata.manifestHash,
    source:'live-http-and-database',responses:http.report.cases.length,assertions:http.report.metadata.assertions,assertionFailures:http.report.metadata.assertionFailures,
    httpPassed:!http.failed,databasePassed:state.pass,pass:!http.failed&&state.pass};
  writeJson(path.join(root,'reports',`${target}-${suite}-acceptance19.json`),result);
  return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','run19.mjs')) {
  try{if(!(await run19(process.argv[2],process.argv[3])).pass)process.exitCode=1;}catch(error){console.error(`Run19 failed: ${safeError(error)}; ${error.message?.replace(/'[^']*'/g,"'<redacted>'")}`);process.exitCode=1;}
}

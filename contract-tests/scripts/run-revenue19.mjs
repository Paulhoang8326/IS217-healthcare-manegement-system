import path from 'node:path';
import {root,runtime,readJson,writeJson,safeError} from './common.mjs';
import {seedRevenue19} from './fixtures-revenue19.mjs';
import {run} from './run.mjs';
import {snapshotRevenue19,verifyRevenue19} from './verify-revenue19.mjs';
export async function runRevenue19(target){
  if(!['java','local'].includes(target))throw new Error('Usage: java|local');
  await seedRevenue19(target);writeJson(path.join(runtime,`${target}.revenue-before19.json`),await snapshotRevenue19(target));
  const http=await run(target,'revenue'),state=await verifyRevenue19(target),manifest=readJson(path.join(root,'revenue-cases19.json'));
  const sameDate=[http.report.metadata.startedAt,http.report.metadata.finishedAt].every(t=>t.slice(0,10)===manifest.today);
  const result={target,suite:'revenue',source:'live-http-full-db-snapshot-and-independent-reference',responses:http.report.cases.length,assertions:http.report.metadata.assertions,assertionFailures:http.report.metadata.assertionFailures,httpPassed:!http.failed,databasePassed:state.databasePassed,referencePassed:state.reference.pass,utcAnchorUnchanged:sameDate,pass:!http.failed&&state.pass&&sameDate};
  writeJson(path.join(root,'reports',`${target}-revenue-acceptance19.json`),result);return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','run-revenue19.mjs')){try{if(!(await runRevenue19(process.argv[2])).pass)process.exitCode=1;}catch(e){console.error(`Revenue run: ${safeError(e)}`);process.exitCode=1;}}

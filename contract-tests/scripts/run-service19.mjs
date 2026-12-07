import path from 'node:path';
import {root,runtime,readJson,writeJson,safeError} from './common.mjs';
import {seedService19} from './fixtures-service19.mjs';
import {run} from './run.mjs';
import {verifyService19} from './verify-service19.mjs';
import {isolateServiceFiles19,verifyServiceFiles19} from './service-pdf-files19.mjs';
export async function runService19(target,suite){
  if(!['java','local'].includes(target)||!['service-request-result','service-pdf'].includes(suite))throw new Error('Usage: java|local service-request-result|service-pdf');
  await seedService19(target);const aliases=readJson(path.join(runtime,`${target}.fixture-state.json`)).aliases;
  const restore=suite==='service-pdf'?isolateServiceFiles19(target,aliases):()=>{};
  try{
    const h=await run(target,suite),s=await verifyService19(target,suite),files=suite==='service-pdf'?verifyServiceFiles19(target,aliases):{inspected:false,pass:null};
    const r={target,suite,source:'live-http-db-and-controlled-files',responses:h.report.cases.length,assertions:h.report.metadata.assertions,assertionFailures:h.report.metadata.assertionFailures,httpPassed:!h.failed,statePassed:s.pass,files,pass:!h.failed&&s.pass&&files.pass!==false};
    writeJson(path.join(root,'reports',`${target}-${suite}-acceptance19.json`),r);return r;
  }finally{restore();}
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','run-service19.mjs')){try{if(!(await runService19(process.argv[2],process.argv[3])).pass)process.exitCode=1;}catch(e){console.error(`Service run: ${safeError(e)} ${e.message?.replace(/'[^']*'/g,"'<redacted>'")}`);process.exitCode=1;}}

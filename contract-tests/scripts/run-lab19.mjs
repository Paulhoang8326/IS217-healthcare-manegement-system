import path from 'node:path';
import {root,runtime,readJson,writeJson,safeError} from './common.mjs';
import {seedLab19} from './fixtures-lab19.mjs';
import {run} from './run.mjs';
import {verifyLab19} from './verify-lab19.mjs';
import {isolateLabFiles19,verifyLabFiles19} from './lab-pdf-files19.mjs';
export async function runLab19(target,suite){
  if(!['java','local'].includes(target)||!['lab-request-result','lab-pdf'].includes(suite))throw new Error('Usage: java|local lab-request-result|lab-pdf');
  await seedLab19(target);const aliases=readJson(path.join(runtime,`${target}.fixture-state.json`)).aliases;
  const restore=suite==='lab-pdf'?isolateLabFiles19(target,aliases):()=>{};
  try{
    const h=await run(target,suite),s=await verifyLab19(target,suite),files=suite==='lab-pdf'?verifyLabFiles19(target,aliases):{inspected:false,pass:null};
    const r={target,suite,source:'live-http-db-and-controlled-files',responses:h.report.cases.length,assertions:h.report.metadata.assertions,assertionFailures:h.report.metadata.assertionFailures,httpPassed:!h.failed,statePassed:s.pass,files,pass:!h.failed&&s.pass&&files.pass!==false};
    writeJson(path.join(root,'reports',`${target}-${suite}-acceptance19.json`),r);return r;
  }finally{restore();}
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','run-lab19.mjs')){try{if(!(await runLab19(process.argv[2],process.argv[3])).pass)process.exitCode=1;}catch(e){console.error(`Lab run: ${safeError(e)} ${e.message?.replace(/'[^']*'/g,"'<redacted>'")}`);process.exitCode=1;}}

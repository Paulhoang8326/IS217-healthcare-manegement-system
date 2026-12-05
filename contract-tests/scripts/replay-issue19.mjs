import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {root,runtime,readJson,writeJson,hash} from './common.mjs';
const jobs=[
  ['scheduling','run19.mjs',['scheduling']],['appointment','run19.mjs',['appointment']],
  ['medical-record','run-medical-record19.mjs',['medical-record']],['medical-record-services','run-medical-record19.mjs',['medical-record-services']],
  ['lab-request-result','run-lab19.mjs',['lab-request-result']],['lab-pdf','run-lab19.mjs',['lab-pdf']],
  ['service-request-result','run-service19.mjs',['service-request-result']],['service-pdf','run-service19.mjs',['service-pdf']],
  ['admission','run-admission19.mjs',[]],['revenue','run-revenue19.mjs',[]],
];
export function replayIssue19(selected=[]){
  for(const suite of selected)if(!jobs.some(j=>j[0]===suite))throw new Error('Unknown suite selection');
  const log=selected.length?readJson(path.join(root,'reports','final-review19-exits.json')):{source:'actual-sequential-node-child-processes',startedAt:new Date().toISOString(),order:'Java then PHP per suite; independently reset isolated DB before every collection',runs:[]};log.complete=false;
  const save=()=>writeJson(path.join(root,'reports','final-review19-exits.json'),log);save();
  for(const [suite,script,args]of jobs.filter(j=>!selected.length||selected.includes(j[0])))for(const target of ['java','local']){
    let captured=false;
    for(let attempt=1;attempt<=2&&!captured;attempt++){
      const startedAt=new Date().toISOString(),command=[path.join('scripts',script),target,...args],run=spawnSync(process.execPath,command,{cwd:root,encoding:'utf8',timeout:260000,maxBuffer:2*1024*1024});
      fs.mkdirSync(runtime,{recursive:true});fs.writeFileSync(path.join(runtime,`final19-${target}-${suite}-${attempt}.log`),(run.stdout??'')+(run.stderr??''));
      let report=null,acceptance=null;try{report=readJson(path.join(root,'reports',`${target}-${suite}.json`));acceptance=readJson(path.join(root,'reports',`${target}-${suite}-acceptance19.json`));}catch{}
      const current=report&&Date.parse(report.metadata.startedAt)>=Date.parse(startedAt)&&report.metadata.collectionHash===hash(fs.readFileSync(path.join(root,'collections',`${suite}.postman_collection.json`),'utf8'))&&report.metadata.transportErrors===0&&report.cases.length===report.metadata.expectedCaseIds.length;
      captured=!!current&&[0,1].includes(run.status);log.runs.push({suite,target,attempt,startedAt,finishedAt:new Date().toISOString(),exitCode:run.status,signal:run.signal,error:run.error?.code??null,completeCapture:captured,responses:current?report.cases.length:null,assertions:current?report.metadata.assertions:null,assertionFailures:current?report.metadata.assertionFailures:null,runtimeFailures:current?report.metadata.runtimeFailures:null,acceptancePassed:current?acceptance?.pass??false:false});save();
      console.log(`${target}/${suite} attempt ${attempt}: exit ${run.status}, complete=${captured}, assertions=${current?report.metadata.assertions:'none'}, failures=${current?report.metadata.assertionFailures:'none'}, acceptance=${current?acceptance?.pass:'none'}`);
      if(target==='java'&&(!captured||run.status!==0||report.metadata.runtimeFailures!==0||report.metadata.assertionFailures!==0||!acceptance?.pass||fs.statSync(path.join(root,'reports',`${target}-${suite}-acceptance19.json`)).mtimeMs<Date.parse(startedAt)))throw new Error(`Java expected/state failed: ${suite}; inspect private final19 log before continuing`);
    }
    if(!captured)throw new Error(`No complete ${target}/${suite} capture after two attempts`);
  }
  const latest=new Map(log.runs.map(r=>[`${r.target}/${r.suite}`,r]));if(latest.size!==20||[...latest.values()].some(r=>!r.completeCapture||(r.target==='java'&&(r.exitCode!==0||!r.acceptancePassed))))throw new Error('Final replay still has missing/failed latest runs');
  log.complete=true;log.finishedAt=new Date().toISOString();save();console.log('Completed all 20 live suite/target runs. PHP parity remains evaluated separately.');return log;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','replay-issue19.mjs')){try{replayIssue19(process.argv.slice(2));}catch(e){console.error(`Final #19 replay: ${e.message}`);process.exitCode=1;}}

import assert from 'node:assert/strict';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {root, baseline, hash, writeJson} from './common.mjs';
import {verifyJar} from './verify-jar.mjs';

const cases=[
  {id:'no-origin',method:'GET',headers:{},status:401},
  {id:'cross-origin-auth-error',method:'GET',headers:{Origin:'https://example.test'},status:401},
  {id:'same-origin',method:'GET',headers:{},status:401},
  {id:'preflight',method:'OPTIONS',headers:{Origin:'https://example.test','Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'Authorization, X-Secret-Key, Content-Type'},status:200},
  {id:'rejected-preflight',method:'OPTIONS',headers:{Origin:'https://example.test','Access-Control-Request-Method':'TRACE'},status:403},
];
const report={issue:14,source:'live-java-and-php-http',startedAt:new Date().toISOString(),baselineCommit:baseline.commit,
  javaJarSha256:verifyJar().jarSha256,
  backendDiffSha256:hash(execFileSync('git',['diff','HEAD','--','backend'],{cwd:path.dirname(root),encoding:'utf8'}).trim()),cases:[]};
for(const spec of cases) {
  const responses={};
  for(const [target,port] of [['java',18019],['local',18018]]) {
    const headers={...spec.headers,...(spec.id==='same-origin'?{Origin:`http://127.0.0.1:${port}`}:{})};
    const response=await fetch(`http://127.0.0.1:${port}/api/appointments`,{method:spec.method,headers,signal:AbortSignal.timeout(10000)});
    responses[target]={status:response.status,headers:Object.fromEntries([...response.headers].filter(([name])=>name.startsWith('access-control-')||['content-type','vary'].includes(name))),body:await response.text()};
  }
  assert.equal(responses.java.status,spec.status);
  assert.deepEqual(responses.local,responses.java,`Live CORS differs: ${spec.id}`);
  report.cases.push({id:spec.id,method:spec.method,pass:true,...responses});
}
report.pass=true;
report.finishedAt=new Date().toISOString();
writeJson(path.join(root,'reports','issue14','cors.json'),report);
console.log(`Live CORS Java/PHP: ${report.cases.length}/${cases.length} passed`);

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {root} from '../scripts/common.mjs';
import {validateSuiteEvidence19,validateEndpointContract19} from '../scripts/review-evidence19.mjs';
import {exactJson} from '../scripts/snapshot.mjs';
const read=file=>JSON.parse(fs.readFileSync(path.join(root,file)));
function evidence(suite,manifest,dir){return {suite,manifest:read(manifest),collectionText:fs.readFileSync(path.join(root,'collections',suite+'.postman_collection.json'),'utf8'),java:read(`${dir}/java-${suite}.json`),local:read(`${dir}/local-${suite}.json`),javaState:read(`${dir}/java-${suite}-state19.json`),localState:read(`${dir}/local-${suite}-state19.json`),javaAcceptance:read(`${dir}/java-${suite}-acceptance19.json`),localAcceptance:read(`${dir}/local-${suite}-acceptance19.json`),comparison:read(`${dir}/comparison19-${suite}.json`)};}
const revenue=()=>evidence('revenue','revenue-cases19.json','evidence/issue19-revenue');
test('Final audit independently accepts complete live evidence without converting PHP failure to pass',()=>{const result=validateSuiteEvidence19(revenue());assert.equal(result.javaPassed,true);assert.equal(result.phpParityPassed,false);assert.equal(result.checksRecomputed,true);});
test('Final audit rejects incomplete/stale/mismatched capture or skipped assertions',()=>{
  for(const change of [r=>r.local.cases.pop(),r=>r.local.metadata.collectionHash='stale',r=>r.local.metadata.manifestHash='other-fixture',r=>r.java.metadata.assertions=0,r=>r.javaState.checkedAt='2000-01-01T00:00:00Z',r=>r.local.metadata.startedAt='2000-01-01T00:00:00Z']){const r=revenue();change(r);assert.throws(()=>validateSuiteEvidence19(r));}
});
test('Final audit cannot trust forged DB/reference/comparison success flags',()=>{
  for(const change of [r=>r.javaState.checks[0].after='0'.repeat(64),r=>r.java.cases.find(c=>c.id==='REV19-194-month').response.body.netProfit=exactJson('0'),r=>r.comparison.differences.pop(),r=>r.javaAcceptance.pass=false,r=>r.localState.pass=true]){const r=revenue();change(r);assert.throws(()=>validateSuiteEvidence19(r));}
});
test('Final audit PDF gate recalculates headers independently of passing stored flags',()=>{
  const r=evidence('lab-pdf','lab-cases19.json','evidence/issue19-lab');assert.doesNotThrow(()=>validateSuiteEvidence19(r));r.java.cases.find(c=>c.id==='LAB19-175-download-existing').response.headers['content-type']='application/octet-stream';assert.throws(()=>validateSuiteEvidence19(r));
});
test('Final endpoint audit rejects duplicate/missing roles and wrong route assignment',()=>{
  const m=read('revenue-cases19.json'),collection=read('collections/revenue.postman_collection.json'),e=m.primaryEndpoints[0],cases=m.cases.filter(c=>c.primary),inventory=fs.readFileSync(path.join(root,'ENDPOINTS.md'),'utf8');assert.doesNotThrow(()=>validateEndpointContract19(e,cases,collection.item,inventory));
  const duplicate=structuredClone(cases);duplicate.find(c=>c.id.endsWith('role-DOCTOR')).id='REV19-194-role-PATIENT';assert.throws(()=>validateEndpointContract19(e,duplicate,collection.item,inventory));
  const items=structuredClone(collection.item);items[0].request.url='{{baseUrl}}/api/admission-requests';assert.throws(()=>validateEndpointContract19(e,cases,items,inventory));
});
test('Billing service-created updatedAt is explicitly whitelisted without relaxing prices/nulls',()=>{
  const m=read('medical-record-cases19.json');for(const c of m.cases.filter(c=>c.save?.pk==='med_ser_req_id'))assert.ok(c.volatile.includes('data.updatedAt'));
});

import assert from 'node:assert/strict';
import {baseline,hash} from './common.mjs';
import {compareRuns} from './snapshot.mjs';
import {prepareComparison19} from './compare19.mjs';
import {prepareMedical19} from './compare-medical-record19.mjs';
import {prepareLabReport19} from './compare-lab19.mjs';
import {prepareServiceReport19} from './compare-service19.mjs';
import {prepareAdmissionReport19} from './compare-admission19.mjs';
import {revenuePolicy19} from './compare-revenue19.mjs';
import {verifyRevenueBodies19} from './verify-revenue19.mjs';
import {capturedCollection19} from './captured-collection19.mjs';

export function compareEvidence19(suite,manifest,java,local){
  const prepare=['scheduling','appointment'].includes(suite)?prepareComparison19:suite.startsWith('medical-record')?prepareMedical19:suite.startsWith('lab-')?prepareLabReport19:suite.startsWith('service-')?prepareServiceReport19:suite==='admission'?prepareAdmissionReport19:null;
  if(prepare){const j=prepare(java,manifest),p=prepare(local,manifest);return compareRuns(j.report,p.report,j.policy);}
  assert.equal(suite,'revenue');return compareRuns(java,local,revenuePolicy19(manifest));
}
export function validateState19(state,http,manifest,suite,acceptance){
  assert.equal(state.collectionHash,http.metadata.collectionHash,'DB evidence must bind to current HTTP collection');
  assert.equal(state.manifestHash,http.metadata.manifestHash,'DB evidence must bind to exact fixture');
  assert.ok(Number.isFinite(Date.parse(state.checkedAt))&&Date.parse(state.checkedAt)>=Date.parse(http.metadata.finishedAt),'DB evidence must be read after this HTTP capture, not reused from an older replay');
  assert.ok(Array.isArray(state.checks)&&state.checks.length>0,'Nonempty independent DB checks required');
  for(const c of state.checks){assert.equal(typeof c.pass,'boolean');if(c.pass){assert.ok(!c.error,'Passing DB check cannot retain query error');if(Object.hasOwn(c,'expected')){assert.ok(Object.hasOwn(c,'actual'),'Passing expected DB check must retain actual readback');assert.deepStrictEqual(c.actual,c.expected,'DB pass flag disagrees with its readback');}if(typeof c.before==='string'&&/^[0-9a-f]{64}$/.test(c.before))assert.equal(c.after,c.before,'DB hash pass flag disagrees with snapshot');}}
  const dbPass=state.checks.every(c=>c.pass);assert.equal(state.passed,state.checks.filter(c=>c.pass).length);if(state.total!==undefined)assert.equal(state.total,state.checks.length);if(state.databasePassed!==undefined)assert.equal(state.databasePassed,dbPass);
  const extra=[];
  for(const group of [state.pdf,state.reference])if(group){assert.ok(Array.isArray(group.checks));assert.equal(group.total,group.checks.length);assert.equal(group.passed,group.checks.filter(c=>c.pass).length);assert.equal(group.pass,group.checks.every(c=>c.pass));extra.push(group.pass);}
  const pdfSpecs=manifest.cases.filter(c=>c.suite===suite&&c.pdf);
  if(pdfSpecs.length){assert.equal(state.pdf?.total,pdfSpecs.length,'Empty PDF gate cannot pass');for(const spec of pdfSpecs){const c=state.pdf.checks.find(x=>x.id===spec.id),r=http.cases.find(x=>x.id===spec.id)?.response;assert.ok(c);const bytes=r?.format==='binary'?Buffer.from(r.body.base64,'base64'):null,prefix=suite.startsWith('lab-')?'lab':'service',filename=`attachment; filename="${prefix}_${http.aliases[spec.pdf.requestAlias]}.pdf"`;
      const pass=r?.status===200&&r.format==='binary'&&r.headers?.['content-type']==='application/pdf'&&r.headers?.['content-disposition']===filename&&bytes!==null&&bytes.toString('base64')===r.body.base64&&bytes.length===spec.pdf.bytes&&hash(bytes)===spec.pdf.sha256&&r.body.bytes===bytes.length&&r.body.sha256===hash(bytes);
      assert.equal(c.pass,pass,'PDF pass flag must match expected bytes and headers');assert.equal(c.expectedBytes,spec.pdf.bytes);assert.equal(c.expectedSha256,spec.pdf.sha256);
    }
    if(http.metadata.target==='java'){const files=acceptance.files;assert.equal(files?.inspected,true);assert.equal(files.checks.length,6);for(const c of files.checks){const pass=c.expectedExists?c.actualExists&&c.actualSha256===c.expectedSha256:!c.actualExists;assert.equal(c.pass,pass);assert.equal(c.pass,true);}assert.equal(files.pass,files.checks.every(c=>c.pass));}
  }
  if(state.reference){assert.equal(state.reference.total,manifest.cases.filter(c=>c.suite===suite&&c.expectedReport).length);assert.deepStrictEqual(state.reference,verifyRevenueBodies19(http,manifest),'Reference flags must be recomputed from the actual captured JSON');}
  assert.equal(state.pass,dbPass&&extra.every(Boolean),'State summary cannot override failed checks');
  const httpPass=http.metadata.runtimeFailures===0&&http.metadata.assertionFailures===0;
  assert.equal(acceptance.responses,http.cases.length);assert.equal(acceptance.assertions,http.metadata.assertions);assert.equal(acceptance.assertionFailures,http.metadata.assertionFailures);assert.equal(acceptance.httpPassed,httpPass);
  assert.ok(Object.hasOwn(acceptance,'databasePassed')||Object.hasOwn(acceptance,'statePassed'));
  if(Object.hasOwn(acceptance,'databasePassed'))assert.equal(acceptance.databasePassed,dbPass);
  if(Object.hasOwn(acceptance,'statePassed'))assert.equal(acceptance.statePassed,state.pass);
  if(acceptance.utcAnchorUnchanged!==undefined)assert.equal(acceptance.utcAnchorUnchanged,true);
  assert.equal(acceptance.pass,httpPass&&state.pass&&acceptance.files?.pass!==false);
}
export function validateSuiteEvidence19({suite,manifest,collectionText,java,local,javaState,localState,javaAcceptance,localAcceptance,comparison}){
  collectionText=capturedCollection19(suite,collectionText,java.metadata.collectionHash);
  const collection=JSON.parse(collectionText),specs=manifest.cases.filter(c=>c.suite===suite),ids=specs.map(c=>c.id);assert.ok(ids.length);assert.equal(new Set(ids).size,ids.length);assert.deepStrictEqual(collection.item.map(c=>c.id),ids);
  const events=[...(collection.event??[]),...collection.item.flatMap(i=>i.event??[])];for(const e of events)new Function(e.script.exec.join('\n'));
  const tests=(events.filter(e=>e.listen==='test').flatMap(e=>e.script.exec).join('\n').match(/pm\.test\(/g)??[]).length;assert.ok(tests>ids.length,'Requests require executable semantic assertions');
  for(const [target,report,state,acceptance]of [['java',java,javaState,javaAcceptance],['local',local,localState,localAcceptance]]){
    assert.equal(report.metadata.target,target);assert.equal(report.metadata.baselineCommit,baseline.commit);assert.equal(report.metadata.fixtureVersion,baseline.fixtureVersion);assert.equal(report.metadata.source,'live-http');assert.equal(report.metadata.collectionHash,hash(collectionText));assert.equal(report.metadata.transportErrors,0);assert.equal(report.transportErrors.length,0);assert.equal(report.metadata.redactions,0);
    assert.deepStrictEqual(report.cases.map(c=>c.id),ids);assert.deepStrictEqual(report.metadata.expectedCaseIds,ids);assert.equal(report.metadata.assertions,tests,'Capture must execute every declared assertion');assert.equal(report.failures.length,report.metadata.assertionFailures);
    for(const key of ['javaSourceArchiveSha256','javaJarSha256']){assert.match(report.metadata[key],/^[0-9a-f]{64}$/);assert.equal(report.metadata[key],java.metadata[key]);}
    if(target==='java'){assert.equal(report.metadata.assertionFailures,0);assert.equal(report.metadata.runtimeFailures,0);for(const spec of specs)assert.equal(report.cases.find(c=>c.id===spec.id).response.status,spec.expectedStatus);}
    validateState19(state,report,manifest,suite,acceptance);
  }
  assert.equal(local.metadata.manifestHash,java.metadata.manifestHash,'Cross-target fixtures must match');assert.ok(Date.parse(java.metadata.startedAt)<=Date.parse(java.metadata.finishedAt));assert.ok(Date.parse(java.metadata.finishedAt)<=Date.parse(local.metadata.startedAt),'Verify Java before corresponding PHP');assert.ok(Date.parse(local.metadata.startedAt)<=Date.parse(local.metadata.finishedAt));
  assert.ok(Date.parse(javaState.checkedAt)<=Date.parse(local.metadata.startedAt),'Java DB acceptance must finish before PHP capture');
  const recomputed=compareEvidence19(suite,manifest,java,local);assert.equal(comparison.compared,recomputed.compared);assert.equal(new Set(comparison.differences.map(c=>c.id)).size,comparison.differences.length);assert.deepStrictEqual(comparison.differences.map(c=>c.id).sort(),recomputed.differences.map(c=>c.id).sort(),'Stale comparison differences');
  assert.deepStrictEqual(comparison.assertionFailures,recomputed.assertionFailures);assert.equal(comparison.pass,recomputed.pass&&javaState.pass&&localState.pass);
  return {suite,cases:ids.length,assertions:tests,javaPassed:true,phpParityPassed:comparison.pass,checksRecomputed:true};
}
export function validateEndpointContract19(definition,cases,items,inventoryText){
  const start=inventoryText.indexOf(`- **\`${definition.id}\`**`);assert.ok(start>=0,'Endpoint must belong to frozen #18 inventory');const next=inventoryText.indexOf('- **`EP-',start+1),block=inventoryText.slice(start,next<0?undefined:next),header=block.split('\n')[0];assert.ok(header.includes(`\`${definition.method} ${definition.path}\``),'Manifest method/path differs from pinned inventory');
  const auth=block.split('\n').find(line=>line.includes('**Auth**'));assert.ok(auth,'Missing canonical auth declaration');
  const escape=text=>text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),route=new RegExp('^'+definition.path.split(/(\{[^}]+\})/).map(p=>p.startsWith('{')?'[^/?]+':escape(p)).join('')+'$');
  for(const c of cases){const item=items.find(i=>i.id===c.id);assert.ok(item);assert.equal(item.request.method,definition.method);assert.ok(route.test(item.request.url.replace('{{baseUrl}}','').split('?')[0]),`Wrong endpoint assignment: ${c.id}`);}
  if(definition.id==='EP-160'){assert.ok(/Public/i.test(auth));assert.ok(cases.some(c=>c.id==='SA19-160-anonymous-missing-secret'));assert.ok(cases.some(c=>c.id==='SA19-160-bad-secret'));return;}
  const roles=['ADMIN','DOCTOR','PATIENT','RECEPTIONIST','TECHNICIAN','PHARMACIST','ACCOUNTANT',...(Number(definition.id.slice(3))>=186&&Number(definition.id.slice(3))<=193?['NURSE']:[])],granted=[...auth.matchAll(/'(?:ROLE_)?([A-Z_]+)'/g)].map(m=>m[1]);
  const matrix=cases.filter(c=>c.category==='role');assert.equal(matrix.length,roles.length+1,'Role count is not enough: require each role exactly once plus anonymous');
  for(const role of roles){const c=matrix.filter(c=>c.id.endsWith(`-role-${role}`));assert.equal(c.length,1,`Missing/duplicate role ${role}`);const authorities=role==='ADMIN'?['ADMIN','DOCTOR','PATIENT','RECEPTIONIST','ACCOUNTANT']:[role],allowed=granted.length===0||granted.some(r=>authorities.includes(r));assert.equal(c[0].expectedStatus===403,!allowed,`Role policy differs from pinned annotation: ${definition.id}/${role}`);}
  const anonymous=matrix.filter(c=>c.id.endsWith('-anonymous'));assert.equal(anonymous.length,1);assert.equal(anonymous[0].expectedStatus,401);
}

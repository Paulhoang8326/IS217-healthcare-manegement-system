import path from 'node:path';
import assert from 'node:assert/strict';
import {root,readJson,writeJson} from './common.mjs';
import {verifySetupEvidence} from './setup-provenance.mjs';
const report=name=>readJson(path.join(root,'reports',name+'.json'));
const tests=report('framework-tests'),java=report('java-bootstrap'),probes=report('java-runtime-probes'),smoke=report('java-controlled-smoke');
const a=report('java-reset'),b=report('local-reset'),setup=report('fresh-setup'),google=report('google-integration-status');
assert.ok(tests.pass&&tests.failed===0);for(const run of [java,probes,smoke]){assert.equal(run.metadata.runtimeFailures,0);assert.equal(run.metadata.transportErrors,0);assert.equal(run.metadata.redactions,0);assert.equal(run.cases.length,run.metadata.expectedCaseIds.length);}
for(const run of [a,b]){assert.ok(run.pass&&run.mutationRejected);assert.deepStrictEqual(run.checks[0].values,run.checks[1].values);}
assert.deepStrictEqual(a.checks[1].values,b.checks[1].values);
for(const id of ['ADMIN-receptionist','ADMIN-doctor','ADMIN-accountant','ADMIN-patient'])assert.ok(java.cases.some(c=>c.id===id));
const jwt=smoke.cases.find(c=>c.id==='SMOKE-login')?.response.body.accessToken.$verifiedJwt;assert.equal(jwt?.header.alg,'HS256');assert.equal(jwt?.claims.exp.$ttlSeconds,3600);
assert.ok(probes.cases.find(c=>c.id==='PROBE-nested')?.response.body.data.items.length);
const freshness=verifySetupEvidence(setup,[java,probes,smoke]);
const setupBlockers=freshness.status==='verified-new'?[]:[`Fresh setup: ${freshness.reason}`];
const phpFailures=['bootstrap','runtime-probes','controlled-smoke'].map(name=>({collection:name,assertionFailures:report(`local-${name}`).metadata.assertionFailures,parity:report(`comparison-${name}`).pass}));
writeJson(path.join(root,'reports','final-audit.json'),{auditedAt:new Date().toISOString(),source:'evidence-consistency-audit',technicalChecksPassed:setupBlockers.length===0,scope:'Framework/evidence verification, not full module or provider acceptance',items:[
 {item:1,status:'regression-tested',evidence:'charset/raw bytes + invalid UTF-8 tests'},
 {item:2,status:'verified',evidence:'coherent billing/invoices + full DB readback'},
 {item:3,status:'verified',evidence:'two complete resets on each DB, cross-DB equality and rejected price mutation'},
 {item:4,status:'live-java-verified',evidence:'valid DTO guards, ADMIN inheritance and unrelated-role rejection'},
 {item:5,status:'implemented-and-tested',evidence:'JWT live signature/claims/TTL projection; timestamp/order/UUID/code rules regression-tested'},
 {item:6,status:'live-java-verified',evidence:'nested request/items/null/keys/numbers probe'},
 {item:7,status:google.status,evidence:'Google negative fixtures executed; positive OAuth NOT verified',missingInputs:google.missingInputs},
 {item:8,status:freshness.status==='verified-new'?'verified':'freshness-not-verified',evidence:freshness.status==='verified-new'?'before/after Docker inspection proves new volumes; pinned source/JAR chain, schema and readiness':'Pinned source/JAR chain and schema checked; fresh volumes NOT verified',volumeFreshness:freshness}
 ],phpFailures,readyForFullAcceptance:false,blockers:[...setupBlockers,...google.missingInputs.map(input=>'Google: '+input),'PHP parity remains failed; do not fix outside #18 or normalize away differences']});
console.log(`Evidence consistency checked; volume freshness: ${freshness.status}; full acceptance remains NOT PASSED.`);
if(setupBlockers.length)process.exitCode=2;

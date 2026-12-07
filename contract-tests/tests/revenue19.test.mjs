import test from 'node:test';
import assert from 'node:assert/strict';
import {buildRevenue19} from '../scripts/build-revenue19.mjs';
import {expectedRevenue19,cents19} from '../scripts/revenue-expected19.mjs';
import {revenuePolicy19,isMissingRevenueRoute19} from '../scripts/compare-revenue19.mjs';
import {verifyRevenueBodies19} from '../scripts/verify-revenue19.mjs';
import {scenario} from '../fixtures/scenario.mjs';
import {scenarioRevenue19} from '../fixtures/revenue19.mjs';
import {baseline} from '../scripts/common.mjs';
import {exactJson,compareRuns} from '../scripts/snapshot.mjs';
const today=new Date().toISOString().slice(0,10),built=buildRevenue19(today),month={fromDate:'2030-05-01',toDate:'2030-05-31'};
test('Revenue covers the single primary endpoint, seven roles/anonymous and compiles every script',()=>{
  assert.equal(built.manifest.primaryEndpointCount,1);assert.equal(built.manifest.primaryEndpoints[0].id,'EP-194');assert.equal(built.manifest.supportingEndpoints[0].id,'EP-064');
  const all=[...built.collection.event,...built.items.flatMap(i=>i.event)];for(const e of all)new Function(e.script.exec.join('\n'));
  const roles=built.manifest.cases.filter(c=>c.category==='role');assert.equal(roles.length,8);for(const c of roles)assert.equal(c.expectedStatus,c.id.endsWith('anonymous')?401:/role-(ADMIN|ACCOUNTANT)$/.test(c.id)?200:403);
  assert.equal(built.manifest.cases.filter(c=>!c.primary).length,1);
});
test('Revenue prerequisite rejects remote origins, stale UTC anchor and wrong fixture',()=>{
  const fn=new Function('pm',built.collection.event.flatMap(e=>e.script.exec).join('\n'));
  const pm=(baseUrl='http://127.0.0.1:18019',anchor=today,version='issue19-revenue-v1')=>({environment:{get:key=>({baseUrl,r19Today:anchor,r19FixtureVersion:version,fixtureReady:'true'})[key]}});
  assert.doesNotThrow(()=>fn(pm()));for(const bad of [pm('https://remote.test'),pm('http://127.0.0.1:8080'),pm(undefined,'2000-01-01'),pm(undefined,today,'wrong')])assert.throws(()=>fn(bad));
});
test('Revenue fixture preserves FK order, non-null/positive amount constraints and null-price control',()=>{
  const seen=new Set(),rows=[...scenario('<bcrypt>'),...scenarioRevenue19()];for(const r of rows){assert.ok(!seen.has(r.alias));for(const v of Object.values(r.values))if(v?.ref)assert.ok(seen.has(v.ref));seen.add(r.alias);}
  for(const r of rows.filter(r=>r.table==='payment_transaction'))assert.ok(r.values.transfer_amount>0);
  assert.equal(rows.find(r=>r.alias==='rLot_nullPrice').values.import_price,null);assert.equal(rows.find(r=>r.alias==='rLot_expiredInactive').values.is_active,0);assert.equal(rows.find(r=>r.alias==='rTxn_out').values.transfer_type,'out');
});
test('Hand-calculated month totals and nonalphabetic group order pin the independent cent ledger',()=>{
  const r=expectedRevenue19(month,today);assert.equal(cents19(0.10)+cents19(0.20),30n);assert.equal(r.totalRevenue,112.73);assert.equal(r.totalExpense,207.33);assert.equal(r.netProfit,-94.6);assert.equal(r.transactionCount,8);
  assert.deepStrictEqual(r.revenueByDate,[{key:'2030-05-01',totalAmount:10.31,transactionCount:3},{key:'2030-05-02',totalAmount:20.02,transactionCount:1},{key:'2030-05-15',totalAmount:37.8,transactionCount:2},{key:'2030-05-31',totalAmount:44.6,transactionCount:2}]);
  assert.deepStrictEqual(r.revenueByGateway.map(x=>x.key),['ZETA','CASH','UNKNOWN',' CASH ','ALPHA']);assert.deepStrictEqual(r.revenueByOwnerType,[{key:'PRESCRIPTION',totalAmount:7.87,transactionCount:2},{key:'APPOINTMENT',totalAmount:60.26,transactionCount:3},{key:'MEDICAL_RECORD',totalAmount:44.6,transactionCount:3}]);
});
test('Hand-calculated boundary/filter/default/quantity cases keep all expenses and exact cents',()=>{
  const first=expectedRevenue19({fromDate:'2030-05-01',toDate:'2030-05-01'},today),last=expectedRevenue19({fromDate:'2030-05-31',toDate:'2030-05-31'},today);assert.equal(first.totalRevenue,10.31);assert.equal(first.totalExpense,20.02);assert.equal(last.totalRevenue,44.6);assert.equal(last.totalExpense,60.06);
  const expanded=expectedRevenue19({...month,toDate:'2030-06-01'},today);assert.equal(expanded.totalRevenue,1112.72);assert.equal(expanded.totalExpense,216.33);
  assert.deepStrictEqual(expectedRevenue19({toDate:'2030-05-31'},today),expectedRevenue19(month,today));
  const cash=expectedRevenue19({...month,gateway:'  cAsH  '},today);assert.equal(cash.totalRevenue,30.23);assert.equal(cash.totalExpense,207.33);assert.equal(cash.transactionCount,2);
  const expense=expectedRevenue19({...month,gateway:'missing',ownerType:'APPOINTMENT'},today,3);assert.equal(expense.totalRevenue,0);assert.equal(expense.totalExpense,119.83);assert.equal(expense.netProfit,-119.83);
  assert.equal(expectedRevenue19(month,today,3).netProfit,-7.1);assert.deepStrictEqual(expectedRevenue19({fromDate:'2000-01-01',toDate:'2000-01-31'},today).revenueByDate,[]);
});
const spec={cases:[{id:'report',primary:true,expectedStatus:200,expectedReport:expectedRevenue19(month,today)}]};
function report(target,body=spec.cases[0].expectedReport){const numbers={};return {metadata:{target,baselineCommit:baseline.commit,fixtureVersion:baseline.fixtureVersion,manifestHash:'same',collectionHash:'same',source:'live-http',transportErrors:0,redactions:0,runtimeFailures:0,assertionFailures:0,expectedCaseIds:['report']},aliases:{},cases:[{id:'report',response:{status:200,format:'json',headers:{'content-type':'application/json'},body:exactJson(JSON.stringify(body),numbers),numbers}}]};}
test('Revenue comparison never normalizes money/count/null/date/wrapper/header or breakdown order',()=>{
  assert.equal(compareRuns(report('java'),report('local'),revenuePolicy19(spec)).pass,true);
  for(const change of [r=>r.totalRevenue='112.73',r=>r.totalRevenue=112.74,r=>r.transactionCount=7,r=>r.totalExpense=0,r=>r.netProfit=94.6,r=>r.fromDate='2030-05-02',r=>r.toDate=null,r=>r.revenueByDate.reverse(),r=>r.revenueByGateway.sort((a,b)=>a.key.localeCompare(b.key)),r=>r.revenueByOwnerType[0].extra=true,r=>delete r.totalExpense]){const b=structuredClone(spec.cases[0].expectedReport);change(b);assert.equal(compareRuns(report('java'),report('local',b),revenuePolicy19(spec)).pass,false);}
  assert.equal(compareRuns(report('java'),report('local',{data:spec.cases[0].expectedReport}),revenuePolicy19(spec)).pass,false);const header=report('local');header.cases[0].response.headers['access-control-allow-origin']='*';assert.equal(compareRuns(report('java'),header,revenuePolicy19(spec)).pass,false);
});
test('Independent Revenue expected gate rejects two identical wrong captures',()=>{
  assert.equal(verifyRevenueBodies19(report('java'),spec).pass,true);const bad=structuredClone(spec.cases[0].expectedReport);bad.totalExpense=0;assert.equal(verifyRevenueBodies19(report('java',bad),spec).pass,false);assert.equal(verifyRevenueBodies19(report('local',bad),spec).pass,false);
});
test('Revenue pending classifier cannot hide business 400, generic 500 or other module routes',()=>{
  for(const route of ['reports/revenue','medicine-lots/123'])assert.equal(isMissingRevenueRoute19({status:404,format:'json',body:{message:`The route api/${route} could not be found.`}}),true);
  for(const r of [{status:400,format:'text',body:'fromDate must be before or equal to toDate'},{status:500,format:'json',body:{message:'The route api/reports/revenue could not be found.'}},{status:404,format:'json',body:{message:'The route api/patients/1 could not be found.'}}])assert.equal(isMissingRevenueRoute19(r),false);
});

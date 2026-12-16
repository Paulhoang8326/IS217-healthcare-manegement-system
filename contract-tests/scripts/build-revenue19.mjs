import fs from 'node:fs';
import path from 'node:path';
import {root,baseline,writeJson} from './common.mjs';
import {roles} from '../fixtures/scenario.mjs';
import {revenueFixtureVersion} from '../fixtures/revenue19.mjs';
import {expectedRevenue19} from './revenue-expected19.mjs';
export const revenueEndpoints=[[194,'GET','/api/reports/revenue']];
const test=(name,code)=>`pm.test(${JSON.stringify(name)},function(){${code}});`;
export function buildRevenue19(today=new Date().toISOString().slice(0,10)){
  if(!/^\d{4}-\d\d-\d\d$/.test(today))throw new Error('Explicit UTC anchor date required');
  const cases=[],items=[],month={fromDate:'2030-05-01',toDate:'2030-05-31'};
  function add(suffix,{query=month,status=200,token='tokenADMIN',text,prefix=false,category='filter',quantity=10}={}){
    const id=`REV19-194-${suffix}`,expected=status===200?expectedRevenue19(query,today,quantity):null;
    const checks=[test('HTTP status',`pm.expect(pm.response.code).to.eql(${status});`),test('Content-Type',`pm.expect(pm.response.headers.get('Content-Type')).to.match(${status===200?'/^application\\/json(?:;|$)/i':'/^text\\/plain(?:;|$)/i'});`)];
    if(expected)checks.push(test('exact unwrapped report, amounts/counts, dates, keys and group order',`pm.expect(pm.response.json()).to.eql(${JSON.stringify(expected)});`),test('numeric amounts/counts including breakdowns',"const b=pm.response.json();for(const k of ['totalRevenue','totalExpense','netProfit','transactionCount'])pm.expect(b[k],k).to.be.a('number');for(const k of ['revenueByDate','revenueByGateway','revenueByOwnerType'])for(const g of b[k]){pm.expect(g).to.have.all.keys('key','totalAmount','transactionCount');pm.expect(g.totalAmount).to.be.a('number');pm.expect(g.transactionCount).to.be.a('number');}"));
    if(text)checks.push(test('exact Java message',`pm.expect(pm.response.text()).to.eql(${JSON.stringify(text)});`));
    if(prefix)checks.push(test('Java query conversion handler',"pm.expect(pm.response.text()).to.match(/^An unexpected error occurred: /);"));
    const qs=new URLSearchParams(query).toString(),url=`{{baseUrl}}/api/reports/revenue${qs?'?'+qs:''}`;
    items.push({id,name:`${id} ${suffix}`,description:'Issue #19 / implementation #45 / EP-194. Expected from independent fixture ledger, never learned from target responses.',request:{method:'GET',url,header:token===false?[]:[{key:'Authorization',value:`Bearer {{${token}}}`} ]},event:[{listen:'test',script:{type:'text/javascript',exec:checks}}]});
    cases.push({id,suite:'revenue',endpoint:'EP-194',issue:45,primary:true,category,query,quantity,expectedStatus:status,expectedText:text??null,expectedReport:expected});
  }
  for(const role of roles)add(`role-${role}`,{token:`token${role}`,status:['ADMIN','ACCOUNTANT'].includes(role)?200:403,text:['ADMIN','ACCOUNTANT'].includes(role)?undefined:'You do not have permission to perform this action',category:'role'});
  add('anonymous',{token:false,status:401,text:'Missing Authorization Bearer token',category:'role'});
  add('reversed-interval',{query:{fromDate:'2030-06-01',toDate:'2030-05-31'},status:400,text:'fromDate must be before or equal to toDate',category:'validation'});
  for(const [suffix,query]of [['bad-from',{...month,fromDate:'wrong'}],['bad-to',{...month,toDate:'2030-13-01'}],['wrong-date-format',{...month,fromDate:'01/05/2030'}],['bad-owner',{...month,ownerType:'wrong'}],['lower-owner',{...month,ownerType:'appointment'}]])add(suffix,{query,status:500,prefix:true,category:'parsing'});
  for(const [suffix,query]of [
    ['month',month],['default-from-with-explicit-to',{toDate:'2030-05-31'}],
    ['default-to-with-explicit-from',{fromDate:`${today.slice(0,7)}-01`}],['all-defaults',{}],['empty-dates-default',{fromDate:'',toDate:''}],
    ['empty-owner',{...month,ownerType:''}],['empty-gateway',{...month,gateway:''}],['blank-gateway',{...month,gateway:'   '}],
    ['gateway-case',{...month,gateway:'cash'}],['gateway-trim',{...month,gateway:'  cAsH  '}],['gateway-zeta',{...month,gateway:'ZeTa'}],
    ['gateway-no-match-expense-retained',{...month,gateway:'missing-gateway'}],
    ...['APPOINTMENT','MEDICAL_RECORD','PRESCRIPTION'].map(ownerType=>[`owner-${ownerType}`,{...month,ownerType}]),
    ['gateway-owner-appointment',{...month,gateway:'cash',ownerType:'APPOINTMENT'}],
    ['gateway-owner-medical',{...month,gateway:'alpha',ownerType:'MEDICAL_RECORD'}],
    ['gateway-owner-prescription',{...month,gateway:'zeta',ownerType:'PRESCRIPTION'}],
    ['gateway-owner-no-match',{...month,gateway:'cash',ownerType:'PRESCRIPTION'}],
    ['first-day',{fromDate:'2030-05-01',toDate:'2030-05-01'}],['last-day',{fromDate:'2030-05-31',toDate:'2030-05-31'}],
    ['two-days',{fromDate:'2030-05-01',toDate:'2030-05-02'}],['lower-bound-before-and-first',{fromDate:'2030-04-30',toDate:'2030-05-01'}],
    ['upper-bound-next-day-included',{...month,toDate:'2030-06-01'}],
    ['expense-only',{fromDate:'2030-05-14',toDate:'2030-05-14'}],['null-import-price-only',{fromDate:'2030-05-10',toDate:'2030-05-10'}],
    ['zero-quantity-no-revenue',{fromDate:'2030-05-20',toDate:'2030-05-20'}],['revenue-zero-cost-lot',{fromDate:'2030-05-02',toDate:'2030-05-02'}],
    ['no-data',{fromDate:'2000-01-01',toDate:'2000-01-31'}],['unknown-query-ignored',{...month,page:'99',size:'1',sort:'totalAmount,desc',status:'FAILED'}],
  ])add(suffix,{query});
  // Supporting #28 caller changes quantity through the real API; no dispense/race claim.
  const supportId='REV19-064-reduce-current-quantity';
  items.push({id:supportId,name:supportId,description:'Supporting EP-064 / implementation #28. Reduces current quantity 10 -> 3; Revenue primary count remains one.',request:{method:'PUT',url:'{{baseUrl}}/api/medicine-lots/{{rLot_reduced}}',header:[{key:'Authorization',value:'Bearer {{tokenPHARMACIST}}'},{key:'Content-Type',value:'application/json'}],body:{mode:'raw',raw:'{"medicineId":{{medicine}},"lotNumber":"CT19-REPORT-reduced","manufacturingDate":"2019-01-01","expiryDate":"2040-01-01","quantity":3,"importPrice":12.5,"importDate":"2030-05-15"}'}},event:[{listen:'test',script:{type:'text/javascript',exec:[test('HTTP status',"pm.expect(pm.response.code).to.eql(200);"),test('Content-Type',"pm.expect(pm.response.headers.get('Content-Type')).to.match(/^application\\/json(?:;|$)/i);"),test('exact supporting lot response and unchanged price/date',"const b=pm.response.json();pm.expect(b).to.eql({medicineLotId:Number(pm.environment.get('rLot_reduced')),medicineId:Number(pm.environment.get('medicine')),medicineName:'Contract medicine',lotNumber:'CT19-REPORT-reduced',manufacturingDate:'2019-01-01',expiryDate:'2040-01-01',quantity:3,importPrice:12.5,active:true,importDate:'2030-05-15'});")]}}]});
  cases.push({id:supportId,suite:'revenue',endpoint:'EP-064',issue:28,primary:false,category:'support',expectedStatus:200,expectedReport:null});
  add('after-quantity-change',{quantity:3,category:'quantity-change'});
  add('after-quantity-change-filtered',{query:{...month,gateway:'missing-gateway',ownerType:'APPOINTMENT'},quantity:3,category:'quantity-change'});
  const collection={info:{name:'Issue 19 Revenue/Report',schema:'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',description:`One Revenue #45 primary contract plus supporting MedicineLot #28 call. Java ${baseline.commit}; #18 framework unchanged.`},event:[{listen:'prerequest',script:{type:'text/javascript',exec:["if(!['http://127.0.0.1:18018','http://127.0.0.1:18019','http://localhost:18018','http://localhost:18019'].includes(pm.environment.get('baseUrl')))throw new Error('Dedicated loopback required');",`if(pm.environment.get('r19FixtureVersion')!=='${revenueFixtureVersion}'||pm.environment.get('r19Today')!=='${today}'||pm.environment.get('fixtureReady')!=='true')throw new Error('Seed current Revenue19 fixture first');`]}}],item:items};
  const manifest={baselineCommit:baseline.commit,fixtureExtension:revenueFixtureVersion,today,todayZone:'UTC matches Java -Duser.timezone=UTC',primaryEndpointCount:1,primaryEndpoints:[{id:'EP-194',method:'GET',path:'/api/reports/revenue',issue:45}],supportingEndpoints:[{id:'EP-064',method:'PUT',path:'/api/medicine-lots/{id}',issue:28}],cases};
  return {items,manifest,collection};
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','build-revenue19.mjs')){
  const {items,manifest,collection}=buildRevenue19();
  const {cases}=manifest;
  writeJson(path.join(root,'collections','revenue.postman_collection.json'),collection);
  writeJson(path.join(root,'revenue-cases19.json'),manifest);
  fs.writeFileSync(path.join(root,'REVENUE_MATRIX19.md'),['# Issue #19 — Revenue/Report endpoint matrix','',`Java ${baseline.commit}; one primary endpoint EP-194; supporting quantity change separate.`,'','| Endpoint | Method/path | Implementation | Primary | Case IDs |','|---|---|---|---|---|',...manifest.primaryEndpoints.concat(manifest.supportingEndpoints).map(e=>`| ${e.id} | ${e.method} \`${e.path}\` | #${e.issue} | ${e.id==='EP-194'} | ${cases.filter(c=>c.endpoint===e.id).map(c=>c.id).join(', ')} |`),'','Exact expected reports/statuses, query parameters and UTC date anchor: revenue-cases19.json.',''].join('\n'));
  console.log(`Revenue: ${items.length} cases (${cases.filter(c=>c.primary).length} primary / one supporting).`);
}

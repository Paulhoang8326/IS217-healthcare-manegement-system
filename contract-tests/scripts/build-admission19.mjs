import fs from 'node:fs';
import path from 'node:path';
import {root,baseline,writeJson} from './common.mjs';
import {scenario} from '../fixtures/scenario.mjs';
import {admissionRoles,admissionStates,admissionTransitionAllowed19,admissionFixtureVersion,scenarioAdmission19} from '../fixtures/admission19.mjs';
export const admissionEndpoints=[
  [186,'GET','/api/admission-requests'],[187,'GET','/api/admission-requests/{id}'],
  [188,'GET','/api/patients/{patientId}/admissions'],[189,'POST','/api/admission-requests'],
  [190,'PUT','/api/admission-requests/{id}/status'],[191,'GET','/api/admission-requests/{admissionId}/records'],
  [192,'POST','/api/admission-requests/{admissionId}/records'],[193,'PUT','/api/admission-records/{id}'],
];
export const admissionSupportEndpoints=[[32,'GET','/api/rooms/{roomId}/beds'],[34,'PUT','/api/beds/{id}']];
export function admissionRoleAllowed19(ep,role){
  if(role==='ADMIN')return true; // JwtFilter adds DOCTOR, RECEPTIONIST and PATIENT authorities.
  return (ep===186||ep===187?['DOCTOR','RECEPTIONIST']:ep===188?['DOCTOR','PATIENT']:ep===189?['DOCTOR']:ep===190?['DOCTOR','RECEPTIONIST']:['DOCTOR','NURSE']).includes(role);
}
const badBody='Invalid request body. Please check JSON syntax and date format yyyy-MM-dd';
const denied='You do not have permission to perform this action';
const reqKeys='admissionId patientId patientFullName medRecordId bedId bedRoomCode bedRoomPosition admissionDate dischargeDate status totalPrice'.split(' ');
const recordKeys='admissionRecordId admissionId bloodPressure heartRate temperature recordDate'.split(' ');
const test=(name,code)=>`pm.test(${JSON.stringify(name)},function(){${code}});`;
const eq=(key,value)=>test(key,`pm.expect(pm.response.json()[${JSON.stringify(key)}]).to.eql(${JSON.stringify(value)});`);
const bound=(key,alias)=>test(key+' binding',`pm.expect(pm.response.json()[${JSON.stringify(key)}]).to.eql(Number(pm.environment.get('${alias}')));`);
const shape=test('exact unwrapped Admission DTO/null/numeric/date contract',`const b=pm.response.json();pm.expect(b).to.have.all.keys(${JSON.stringify(reqKeys)});for(const k of ['admissionId','patientId','medRecordId','bedId'])pm.expect(b[k],k).to.be.a('number');pm.expect(b.totalPrice===null||typeof b.totalPrice==='number').to.eql(true);pm.expect(b.admissionDate).to.match(/^\\d{4}-\\d\\d-\\d\\d$/);pm.expect(b.dischargeDate===null||/^\\d{4}-\\d\\d-\\d\\d$/.test(b.dischargeDate)).to.eql(true);`);
const recordShape=test('exact unwrapped vital DTO/types',`const b=pm.response.json();pm.expect(b).to.have.all.keys(${JSON.stringify(recordKeys)});for(const k of ['admissionRecordId','admissionId','heartRate','temperature'])pm.expect(b[k],k).to.be.a('number');pm.expect(b.bloodPressure).to.be.a('string');pm.expect(b.recordDate).to.match(/^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d(?:\\.\\d{1,9})?$/);`);
const listShape=(keys=reqKeys)=>test('unwrapped List with exact DTO fields',`const b=pm.response.json();pm.expect(b).to.be.an('array');for(const row of b)pm.expect(row).to.have.all.keys(${JSON.stringify(keys)});`);
const vital={bloodPressure:' 120/80 ',heartRate:72,temperature:36.75};
const createFields={patientId:'PatientId không được để trống',medRecordId:'MedRecordId không được để trống',bedId:'BedId không được để trống',admissionDate:'Ngày nhập viện không được để trống'};
const vitalFields={bloodPressure:'Huyết áp không được để trống',heartRate:'Nhịp tim không được để trống',temperature:'Nhiệt độ không được để trống'};
const raw=value=>typeof value==='string'?value:JSON.stringify(value).replace(/"@(\w+)"/g,'{{$1}}');
export function buildAdmission19(){
  const cases=[],items=[];
  function add(ep,suffix,o={}){
    const def=[...admissionEndpoints,...admissionSupportEndpoints].find(x=>x[0]===ep),id=`ADM19-${ep}-${suffix}`,status=o.status??200,type=o.type??(status<300?'json':'text');
    const url=o.url??def[2].replace(/{\w+}/,o.id??'2140000002'),checks=[test('HTTP status',`pm.expect(pm.response.code).to.eql(${status});`),test('Content-Type',`pm.expect(pm.response.headers.get('Content-Type')).to.match(${type==='json'?'/^application\\/json(?:;|$)/i':'/^text\\/plain(?:;|$)/i'});`)];
    if(o.text)checks.push(test('exact Java message',`pm.expect(pm.response.text()).to.eql(pm.variables.replaceIn(${JSON.stringify(o.text)}));`));
    if(o.fields)checks.push(test('exact constraint map',`pm.expect(pm.response.json()).to.eql(${JSON.stringify(o.fields)});`));
    if(o.prefix)checks.push(test('Java generic handler',"pm.expect(pm.response.text()).to.match(/^An unexpected error occurred: /);"));
    checks.push(...o.tests??[]);
    if(o.save)checks.push(test('bind generated identifier',`const v=pm.response.json()[${JSON.stringify(o.save.path)}];pm.expect(v).to.be.a('number').above(0);pm.environment.set('${o.save.alias}',String(v));`));
    items.push({id,name:`${id} ${suffix}`,description:`Issue #19 / implementation #${ep<186?24:42} / EP-${String(ep).padStart(3,'0')}. ${o.note??''}`,request:{method:def[1],url:`{{baseUrl}}${url}`,header:[...(o.token===false?[]:[{key:'Authorization',value:`Bearer {{${o.token??'tokenADMIN'}}}`}]),...(o.body===undefined?[]:[{key:'Content-Type',value:'application/json'}])],...(o.body===undefined?{}:{body:{mode:'raw',raw:raw(o.body)}})},event:[{listen:'test',script:{type:'text/javascript',exec:checks}}]});
    cases.push({id,suite:'admission',endpoint:`EP-${String(ep).padStart(3,'0')}`,primary:ep>=186,issue:ep<186?24:42,category:o.category??'business',expectedStatus:status,expectedText:o.text??null,save:o.save??null,volatile:o.volatile??[],recordTimes:o.recordTimes??[],note:o.note??''});
  }
  const bodies={189:{patientId:'@patient',medRecordId:2140000002,bedId:'@aBed_rollback',admissionDate:'2028-02-28'},190:{status:'ADMITTED'},192:vital,193:vital};
  for(const [ep]of admissionEndpoints){
    for(const role of admissionRoles){
      const allowed=admissionRoleAllowed19(ep,role),status=allowed?(ep===186?200:404):403;
      add(ep,`role-${role}`,{token:`token${role}`,body:bodies[ep],status,text:!allowed?denied:ep===186?undefined:ep===188?'Patient not found with id: 2140000002':ep===189?'Medical record not found with id: 2140000002':ep===193?'Admission record not found with id: 2140000002':'Admission request not found with id: 2140000002',tests:status===200?[listShape()]:[],category:'role'});
    }
    add(ep,'anonymous',{token:false,body:bodies[ep],status:401,text:'Missing Authorization Bearer token',category:'role'});
  }
  const ids={190:'{{aReq_dischargeGuards}}',192:'{{aReq_vitals_ADMITTED}}',193:'{{aVitals_vitals_ADMITTED}}'};
  for(const ep of [189,190,192,193]){
    const fields=ep===189?createFields:ep===190?{status:'Status không được để trống'}:vitalFields;
    add(ep,'required',{id:ids[ep],body:{},status:400,type:'json',fields,category:'validation'});
    add(ep,'explicit-null',{id:ids[ep],body:Object.fromEntries(Object.keys(fields).map(k=>[k,null])),status:400,type:'json',fields,category:'validation'});
    const wrong=ep===189?{...bodies[ep],patientId:'wrong'}:ep===190?{status:[]}:{...vital,heartRate:[]};
    for(const [suffix,body]of [['malformed','{'],['array-body',[]],['wrong-type',wrong]])add(ep,suffix,{id:ids[ep],body,status:400,text:badBody,category:'parsing'});
    if(ep===192||ep===193)for(const bloodPressure of ['', '   '])add(ep,'blank-'+bloodPressure.length,{id:ids[ep],body:{...vital,bloodPressure},status:400,type:'json',fields:{bloodPressure:vitalFields.bloodPressure},category:'validation'});
  }
  add(190,'invalid-enum',{id:'{{aReq_dischargeGuards}}',body:{status:'discharged'},status:400,text:badBody});
  for(const ep of [187,188,190,191,192,193])add(ep,'bad-path-id',{id:'no-id',body:bodies[ep],status:500,prefix:true,category:'parsing'});
  const rollbackBody={patientId:'@patient',medRecordId:'@aMR_rollback',bedId:'@aBed_rollback',admissionDate:'2028-02-28'};
  for(const [suffix,body,text,status]of [
    ['missing-patient',{patientId:2140000002},'Patient not found with id: 2140000002',404],
    ['missing-mr',{medRecordId:2140000002},'Medical record not found with id: 2140000002',404],
    ['missing-bed',{bedId:2140000002},'Bed not found with id: 2140000002',404],
    ['occupied-bed',{bedId:'@bed'},'Bed is not available, current status: OCCUPIED',400],
    ['maintenance-bed',{bedId:'@aBedMaintenance'},'Bed is not available, current status: MAINTENANCE',400],
    ['duplicate-mr-before-bed',{medRecordId:'@recordadmission',bedId:2140000002},'This medical record already has an admission request',409],
    ['same-day',{dischargeDate:'2028-02-28'},'Discharge date must be after admission date',400],
    ['earlier-day',{dischargeDate:'2028-02-27'},'Discharge date must be after admission date',400],
  ])add(189,suffix,{body:{...rollbackBody,...body},status,text});
  for(const [state,alias]of [['DRAFT','recorddraft'],['IN_PROGRESS','recordinProgress'],['LOCKED','recordlocked']])add(189,`mr-state-${state}`,{body:{...rollbackBody,medRecordId:`@${alias}`,bedId:2140000002},status:400,text:'Medical record must be COMPLETED before requesting admission',note:'MR status guard precedes bed lookup; no extra conclusion/ownership check.'});
  for(const [suffix,admissionDate]of [['wrong-date','2028-13-01'],['wrong-date-format','28/02/2028']])add(189,suffix,{body:{...rollbackBody,admissionDate},status:400,text:badBody});
  add(190,'wrong-discharge-date',{id:'{{aReq_dischargeGuards}}',body:{status:'DISCHARGED',dischargeDate:'2028-13-01'},status:400,text:badBody});
  const seeded=[...scenario('<bcrypt>'),...scenarioAdmission19()].filter(r=>r.table==='admission_request');
  const aliases=seeded.map(r=>r.alias),other=seeded.filter(r=>r.values.patient_id.ref==='aPatientOther').map(r=>r.alias);
  const idsTest=(key,expected)=>test('exact fixture list IDs/count without invented ordering',`pm.expect(pm.response.json().map(x=>x.${key})).to.have.members(${JSON.stringify(expected)}.map(a=>Number(pm.environment.get(a))));`);
  add(186,'all',{tests:[listShape(),idsTest('admissionId',aliases)]});
  add(186,'query-ignored',{url:'/api/admission-requests?page=99&size=1&sort=admissionId,desc&status=INVALID',tests:[listShape(),idsTest('admissionId',aliases)],note:'No filter/Page/ordering parameters are declared; preserve repository order from live baseline.'});
  add(188,'patient-other-no-ownership',{id:'{{aPatientOther}}',token:'tokenPATIENT',tests:[listShape(),idsTest('admissionId',other)],note:'The authenticated patient is a different fixture account; Java does not compare ownership.'});
  add(188,'patient-empty',{id:'{{patientWalkIn}}',token:'tokenPATIENT',tests:[test('existing patient with no admissions',"pm.expect(pm.response.json()).to.eql([]);")]});
  add(187,'detail-null-room',{id:'{{aReq_readNullRoom}}',tests:[shape,eq('bedRoomPosition',null),eq('bedRoomCode','CT18-ROOM'),eq('totalPrice',null),eq('dischargeDate',null)]});
  add(187,'detail-nested-mapping',{id:'{{aReq_vitals_DISCHARGED}}',token:'tokenRECEPTIONIST',tests:[shape,eq('bedRoomCode','CT19-ADMISSION'),eq('bedRoomPosition','Admission19 north'),eq('patientFullName','Admission19 other patient'),eq('totalPrice',2501),eq('dischargeDate','2028-03-01')]});
  const bedCheck=(suffix,alias,status,price=1250.5)=>add(32,suffix,{id:'{{aRoom}}',tests:[test('actual bed status and current price',`const b=pm.response.json();pm.expect(b).to.be.an('array');const x=b.find(x=>x.bedId===Number(pm.environment.get('${alias}')));pm.expect(x).to.have.all.keys('bedId','price','status','roomId');pm.expect(x.status).to.eql('${status}');pm.expect(x.price).to.eql(${price});`)],category:'support'});
  for(const [key,body,token]of [
    ['flow',{patientId:'@patient',medRecordId:'@aMR_flow',bedId:'@aBed_flow',admissionDate:'2028-02-28',ignored:'discard'},'tokenDOCTOR'],
    ['shared',{patientId:'@aPatientOther',medRecordId:'@aMR_shared',bedId:'@aBed_flow',admissionDate:'2032-01-15'},'tokenADMIN'],
    ['provided',{patientId:'@aPatientOther',medRecordId:'@aMR_provided',bedId:'@aBed_provided',admissionDate:'2028-02-28',dischargeDate:'2028-03-05'},'tokenDOCTOR'],
    ['zero',{patientId:'@aPatientOther',medRecordId:'@aMR_zero',bedId:'@aBed_zero',admissionDate:'2020-01-01'},'tokenDOCTOR'],
  ])add(189,`create-${key}`,{body,token,status:201,tests:[shape,eq('status','PENDING'),eq('totalPrice',null),eq('admissionDate',body.admissionDate),eq('dischargeDate',body.dischargeDate??null),bound('patientId',body.patientId.slice(1)),bound('medRecordId',body.medRecordId.slice(1)),bound('bedId',body.bedId.slice(1))],save:{alias:`aCreated_${key}`,path:'admissionId',pk:'admission_id'},note:key==='flow'?'Patient differs from MR patient and COMPLETED MR conclusion is null; Java still allows creation.':''});
  bedCheck('pending-create-does-not-occupy','aBed_flow','AVAILABLE');
  add(189,'duplicate-after-create',{body:{...rollbackBody,medRecordId:'@aMR_flow'},status:409,text:'This medical record already has an admission request'});
  add(187,'read-created',{id:'{{aCreated_flow}}',token:'tokenDOCTOR',tests:[shape,eq('status','PENDING'),bound('admissionId','aCreated_flow')]});
  // Complete 4x4 transition matrix; three allowed transitions and thirteen exact rejections.
  for(const from of admissionStates)for(const to of admissionStates){const allowed=admissionTransitionAllowed19(from,to),key=`transition_${from}_${to}`;
    add(190,`${from}-to-${to}`,{id:`{{aReq_${key}}}`,token:'tokenRECEPTIONIST',body:{status:to,dischargeDate:'2028-03-01'},status:allowed?200:400,...(allowed?{tests:[shape,eq('status',to),eq('totalPrice',to==='DISCHARGED'?2501:null),eq('dischargeDate',to==='DISCHARGED'?'2028-03-01':null)]}:{text:`Cannot transition status from ${from} to ${to}`}),category:'state'});
  }
  for(const [key,status]of [['busyOccupied','OCCUPIED'],['busyMaintenance','MAINTENANCE']])add(190,key,{id:`{{aReq_${key}}}`,body:{status:'ADMITTED'},status:400,text:`Bed is no longer available, status: ${status}`});
  for(const key of ['cancelOccupied','cancelMaintenance'])add(190,key,{id:`{{aReq_${key}}}`,body:{status:'CANCELLED',dischargeDate:'2028-01-01'},tests:[shape,eq('status','CANCELLED'),eq('totalPrice',null),eq('dischargeDate',null)],note:'Cancel only releases OCCUPIED bed; body dischargeDate ignored.'});
  for(const [suffix,dischargeDate]of [['missing',undefined],['same-day','2028-02-28'],['earlier','2028-02-27']])add(190,'discharge-'+suffix,{id:'{{aReq_dischargeGuards}}',body:{status:'DISCHARGED',...(dischargeDate?{dischargeDate}:{})},status:400,text:dischargeDate?'Discharge date must be after admission date':'Discharge date is required upon discharge'});
  add(190,'one-day',{id:'{{aReq_oneDay}}',body:{status:'DISCHARGED',dischargeDate:'2028-02-29'},tests:[shape,eq('totalPrice',1250.5),eq('dischargeDate','2028-02-29')]});
  for(const state of admissionStates){
    const id=`{{aReq_vitals_${state}}}`;
    add(191,`list-${state}`,{id,token:'tokenNURSE',tests:[listShape(recordKeys),idsTest('admissionRecordId',[`aVitals_vitals_${state}`])]});
    if(state!=='ADMITTED')add(192,`create-state-${state}`,{id,token:'tokenNURSE',body:vital,status:400,text:`Vital signs can only be recorded when the patient is admitted. Current status: ${state}`});
    add(193,`edit-state-${state}`,{id:`{{aVitals_vitals_${state}}}`,token:'tokenNURSE',body:{bloodPressure:'unstructured',heartRate:-10,temperature:-2.75,ignored:'discard'},status:state==='DISCHARGED'?400:200,...(state==='DISCHARGED'?{text:'Cannot edit records of a closed admission'}:{tests:[recordShape,eq('bloodPressure','unstructured'),eq('heartRate',-10),eq('temperature',-2.75),eq('recordDate','2026-11-03T10:00:00')]}),category:'state',note:'Only DISCHARGED blocks edit; no medical min/max or blood-pressure pattern.'});
  }
  add(191,'empty-records',{id:'{{aReq_dischargeGuards}}',tests:[test('existing admission with no vitals',"pm.expect(pm.response.json()).to.eql([]);")]});
  for(const ep of [192,193])add(ep,'blood-pressure-db-limit',{id:ep===192?'{{aReq_vitals_ADMITTED}}':'{{aVitals_vitals_ADMITTED}}',token:'tokenNURSE',body:{...vital,bloodPressure:'x'.repeat(21)},status:500,prefix:true,note:'No DTO @Size: database column length 20, live Java generic handler expected; rollback read back.'});
  add(192,'nurse-create',{id:'{{aReq_vitals_ADMITTED}}',token:'tokenNURSE',body:{...vital,heartRate:0,temperature:0},status:201,tests:[recordShape,eq('bloodPressure',' 120/80 '),eq('heartRate',0),eq('temperature',0),test('remember creation timestamp',"pm.environment.set('aNurseDate',pm.response.json().recordDate.slice(0,19));")],save:{alias:'aCreatedNurseVitals',path:'admissionRecordId',pk:'admission_record_id'},volatile:['recordDate']});
  add(192,'doctor-create',{id:'{{aReq_vitals_ADMITTED}}',token:'tokenDOCTOR',body:{bloodPressure:'not a pattern',heartRate:-1,temperature:-1.25},status:201,tests:[recordShape,eq('heartRate',-1),eq('temperature',-1.25)],save:{alias:'aCreatedDoctorVitals',path:'admissionRecordId',pk:'admission_record_id'},volatile:['recordDate']});
  add(191,'list-created-vitals',{id:'{{aReq_vitals_ADMITTED}}',token:'tokenNURSE',tests:[listShape(recordKeys),idsTest('admissionRecordId',['aVitals_vitals_ADMITTED','aCreatedNurseVitals','aCreatedDoctorVitals'])],recordTimes:['aCreatedNurseVitals','aCreatedDoctorVitals']});
  add(193,'doctor-edit-nurse-record',{id:'{{aCreatedNurseVitals}}',token:'tokenDOCTOR',body:{bloodPressure:'  arbitrary  ',heartRate:88,temperature:37.25},tests:[recordShape,eq('bloodPressure','  arbitrary  '),eq('heartRate',88),eq('temperature',37.25),test('recordDate immutable',"pm.expect(pm.response.json().recordDate).to.eql(pm.environment.get('aNurseDate'));")],volatile:['recordDate']});
  add(190,'flow-admit',{id:'{{aCreated_flow}}',token:'tokenRECEPTIONIST',body:{status:'ADMITTED',dischargeDate:'2028-01-01'},tests:[shape,eq('status','ADMITTED'),eq('dischargeDate',null),eq('totalPrice',null)]});
  bedCheck('admitted-occupies','aBed_flow','OCCUPIED');
  add(190,'shared-bed-admit-blocked',{id:'{{aCreated_shared}}',body:{status:'ADMITTED'},status:400,text:'Bed is no longer available, status: OCCUPIED'});
  add(192,'flow-create-vitals',{id:'{{aCreated_flow}}',token:'tokenNURSE',body:vital,status:201,tests:[recordShape],save:{alias:'aFlowVitals',path:'admissionRecordId',pk:'admission_record_id'},volatile:['recordDate']});
  add(34,'current-bed-price-changed',{id:'{{aBed_flow}}',body:{price:2000.25},tests:[test('supporting actual Bed update',"const b=pm.response.json();pm.expect(b).to.have.all.keys('bedId','price','status','roomId');pm.expect(b.price).to.eql(2000.25);pm.expect(b.status).to.eql('OCCUPIED');")],category:'support',note:'Bed #24 supporting caller proves discharge uses the changed current price; not counted as Admission primary endpoint.'});
  add(190,'flow-discharge-current-price-leap-two-days',{id:'{{aCreated_flow}}',token:'tokenRECEPTIONIST',body:{status:'DISCHARGED',dischargeDate:'2028-03-01'},tests:[shape,eq('totalPrice',4000.5),eq('status','DISCHARGED'),eq('dischargeDate','2028-03-01')]});
  bedCheck('discharged-releases','aBed_flow','AVAILABLE',2000.25);
  add(192,'flow-create-after-discharge-blocked',{id:'{{aCreated_flow}}',token:'tokenNURSE',body:vital,status:400,text:'Vital signs can only be recorded when the patient is admitted. Current status: DISCHARGED'});
  add(193,'flow-edit-after-discharge-blocked',{id:'{{aFlowVitals}}',token:'tokenNURSE',body:{...vital,heartRate:999},status:400,text:'Cannot edit records of a closed admission'});
  add(191,'flow-read-after-discharge',{id:'{{aCreated_flow}}',token:'tokenNURSE',tests:[listShape(recordKeys),idsTest('admissionRecordId',['aFlowVitals']),test('blocked edit preserves content',"pm.expect(pm.response.json()[0].heartRate).to.eql(72);")],volatile:['0.recordDate']});
  for(const key of ['provided','zero']){
    add(190,`${key}-admit`,{id:`{{aCreated_${key}}}`,body:{status:'ADMITTED',dischargeDate:'1900-01-01'},tests:[shape,eq('status','ADMITTED'),eq('dischargeDate',key==='provided'?'2028-03-05':null)]});
    add(190,`${key}-discharge`,{id:`{{aCreated_${key}}}`,body:{status:'DISCHARGED',dischargeDate:key==='provided'?'2028-03-01':'2020-01-02'},tests:[shape,eq('totalPrice',key==='provided'?2501:0),eq('dischargeDate',key==='provided'?'2028-03-01':'2020-01-02')]});
  }
  add(187,'read-closed',{id:'{{aCreated_flow}}',tests:[shape,eq('totalPrice',4000.5),eq('status','DISCHARGED')]});
  writeJson(path.join(root,'collections','admission.postman_collection.json'),{info:{name:'Issue 19 Admission',schema:'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',description:`Eight Admission #42 contracts plus supporting Bed #24 calls; Java ${baseline.commit}; #18 framework unchanged.`},event:[{listen:'prerequest',script:{type:'text/javascript',exec:["if(!['http://127.0.0.1:18018','http://127.0.0.1:18019','http://localhost:18018','http://localhost:18019'].includes(pm.environment.get('baseUrl')))throw new Error('Dedicated loopback required');",`if(pm.environment.get('a19FixtureVersion')!=='${admissionFixtureVersion}'||pm.environment.get('fixtureReady')!=='true')throw new Error('Seed Admission19 fixture first');`]}}],item:items});
  const manifest={baselineCommit:baseline.commit,fixtureExtension:admissionFixtureVersion,timestampPersistence:'Oracle ADMISSION_RECORD.RECORD_DATE is DATE: create response has in-memory fraction; later reads/edits preserve the original whole second',primaryEndpointCount:8,primaryEndpoints:admissionEndpoints.map(([n,method,p])=>({id:`EP-${n}`,method,path:p,issue:42})),supportingEndpoints:admissionSupportEndpoints.map(([n,method,p])=>({id:`EP-${String(n).padStart(3,'0')}`,method,path:p,issue:24})),cases};
  writeJson(path.join(root,'admission-cases19.json'),manifest);
  fs.writeFileSync(path.join(root,'ADMISSION_MATRIX19.md'),['# Issue #19 — Admission endpoint matrix','',`Java ${baseline.commit}; 8 primary endpoints EP-186..EP-193; supporting Bed calls remain separate.`,'','| Endpoint | Method/path | Implementation | Primary | Case IDs |','|---|---|---|---|---|',...[...admissionEndpoints,...admissionSupportEndpoints].map(([n,m,p])=>`| EP-${String(n).padStart(3,'0')} | ${m} \`${p}\` | #${n<186?24:42} | ${n>=186} | ${cases.filter(c=>c.endpoint===`EP-${String(n).padStart(3,'0')}`).map(c=>c.id).join(', ')} |`),'','Expected statuses/messages/bindings/timestamp whitelist: admission-cases19.json.',''].join('\n'));
  return {items,manifest};
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','build-admission19.mjs')){const x=buildAdmission19();console.log(`Admission: ${x.items.length} cases; ${x.manifest.cases.filter(c=>c.primary).length} primary cases.`);}

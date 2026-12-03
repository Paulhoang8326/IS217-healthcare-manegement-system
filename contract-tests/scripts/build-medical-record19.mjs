import fs from 'node:fs';
import path from 'node:path';
import {root,baseline,writeJson} from './common.mjs';
import {roles} from '../fixtures/scenario.mjs';
import {mrFixtureVersion} from '../fixtures/medical-record19.mjs';
export const mrEndpoints=[
  [161,'POST','/api/medical-records/from-appointment/{appointmentId}'],[162,'GET','/api/medical-records/{id}'],
  [163,'GET','/api/medical-records'],[164,'PUT','/api/medical-records/{id}'],
  [165,'POST','/api/medical-records/{id}/complete'],[166,'POST','/api/medical-records/{id}/lock'],
];
const keys='medicalRecordId appointmentId patientId patientName doctorId doctorName specialtyName doctorScheduleId appointmentDate initialDiagnosis clinicalConclusion conclusionType clinicalNotes treatmentPlan status totalPrice createdAt updatedAt completedAt lockedAt version'.split(' ');
const invalid='Invalid request body. Please check JSON syntax and date format yyyy-MM-dd';
const denied='You do not have permission to perform this action',stale='Data was changed by another transaction, please try again';
const encode=b=>typeof b==='string'?b:JSON.stringify(b).replace(/"@(\w+)"/g,'{{$1}}');
const t=(name,body)=>`pm.test(${JSON.stringify(name)},function(){${body}});`;
const field=(key,value)=>t(key,`pm.expect(pm.response.json()[${JSON.stringify(key)}]).to.eql(${JSON.stringify(value)});`);
const wrapped=(key,value)=>t(key,`pm.expect(pm.response.json().data[${JSON.stringify(key)}]).to.eql(${JSON.stringify(value)});`);
const shape=t('exact MedicalRecord DTO and numeric/date/null types',String.raw`const b=pm.response.json();pm.expect(b).to.have.all.keys(${JSON.stringify(keys)});for(const k of ['medicalRecordId','appointmentId','patientId','doctorId','doctorScheduleId','totalPrice','version'])pm.expect(b[k],k).to.be.a('number');pm.expect(b.appointmentDate).to.match(/^\d{4}-\d\d-\d\d$/);pm.expect(b.createdAt).to.match(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?$/);`);
const wrapper=t('exact ApiResponse wrapper',"const b=pm.response.json();pm.expect(b).to.have.all.keys('success','message','data');pm.expect(b.success).to.eql(true);pm.expect(b.message).to.eql('Success');");
export function buildMedical19() {
  const suites={'medical-record':[],'medical-record-services':[]},cases=[];
  function add(ep,suffix,o={}) {
    const def=mrEndpoints.find(x=>x[0]===ep),id=`MR19-${ep}-${suffix}`,suite=o.suite??'medical-record',status=o.status??200;
    const url=o.url??def?.[2].replace('{appointmentId}',o.id??'2140000002').replace('{id}',o.id??'2140000002');
    const json=o.type==='json'||(o.type!=='text'&&status<300);
    const exec=[t('HTTP status',`pm.expect(pm.response.code).to.eql(${status});`),t('Content-Type',`pm.expect(pm.response.headers.get('Content-Type')).to.match(${json?'/^application\\/json(?:;|$)/i':'/^text\\/plain(?:;|$)/i'});`)];
    if(o.text)exec.push(t('exact Java message',`pm.expect(pm.response.text()).to.eql(pm.variables.replaceIn(${JSON.stringify(o.text)}));`));
    if(o.fields)exec.push(t('exact constraint map',`pm.expect(pm.response.json()).to.eql(${JSON.stringify(o.fields)});`));
    if(o.prefix)exec.push(t('Java exception prefix',`pm.expect(pm.response.text()).to.match(/^An unexpected error occurred: /);`));
    exec.push(...o.tests??[]);
    if(o.save)exec.push(t('bind returned identifier',`const b=pm.response.json();const v=${o.save.path.split('.').reduce((s,k)=>s+'.'+k,'b')};pm.expect(v).to.be.a('number').above(0);pm.environment.set('${o.save.alias}',String(v));`));
    const item={id,name:`${id} ${o.name??suffix}`,description:`Issue #19; ${def?'EP-'+ep+' implementation #39':'supporting caller only; #22/#23 integration, not full caller-module acceptance'}. ${o.note??''}`,
      request:{method:o.method??def[1],url:`{{baseUrl}}${url}`,header:[...(o.token===false?[]:[{key:'Authorization',value:`Bearer {{${o.token??'tokenDOCTOR'}}}`}]),...(o.body!==undefined?[{key:'Content-Type',value:'application/json'}]:[])],...(o.body!==undefined?{body:{mode:'raw',raw:encode(o.body)}}:{})},event:[{listen:'test',script:{type:'text/javascript',exec}}]};
    suites[suite].push(item);
    cases.push({id,suite,endpoint:def?`EP-${ep}`:null,supportingCaller:!def,method:item.request.method,path:def?.[2]??url,issue:def?39:o.issue??23,expectedStatus:status,expectedText:o.text??null,category:o.category??'business',save:o.save??null,bindings:o.bindings??[],volatile:o.volatile??[],note:o.note??''});
  }
  for(const [ep]of mrEndpoints) {
    for(const role of roles) {
      const read=[162,163].includes(ep),allow=read?role!=='ACCOUNTANT':['DOCTOR','ADMIN'].includes(role);
      const list=ep===163,status=!allow?403:list?(role==='ADMIN'?404:200):404;
      add(ep,`role-${role}`,{token:`token${role}`,body:ep===161?{initialDiagnosis:'Synthetic guard'}:ep===164?{version:0}:undefined,status,
        text:!allow?denied:list?(role==='ADMIN'?'Patient profile not found for account: admin@contract18.test':undefined):ep===161?'Appointment not found with id: 2140000002':'Medical record not found with id: 2140000002',category:'role'});
    }
    add(ep,'anonymous',{token:false,body:ep===161?{initialDiagnosis:'Synthetic guard'}:ep===164?{version:0}:undefined,status:401,text:'Missing Authorization Bearer token',category:'role'});
  }
  for(const ep of [161,164]) {
    const id=ep===161?'{{mApt_createDoctor}}':'{{mMR_updateNotes}}',valid=ep===161?{initialDiagnosis:'Synthetic diagnosis'}:{version:0};
    add(ep,'required',{id,body:{},status:400,type:'json',fields:ep===161?{initialDiagnosis:'Initial diagnosis must not be blank'}:{version:'Version must not be null'},category:'validation'});
    for(const [suffix,body]of [['malformed','{'],['wrong-type',ep===161?{initialDiagnosis:[]}:{version:'wrong'}],['array-body',[]]])add(ep,suffix,{id,body,status:400,text:invalid,category:'parsing'});
    add(ep,'diagnosis-long',{id,body:{...valid,initialDiagnosis:'x'.repeat(1001)},status:400,type:'json',fields:{initialDiagnosis:'Initial diagnosis must not exceed 1000 characters'},category:'validation'});
  }
  add(161,'blank',{id:'{{mApt_createDoctor}}',body:{initialDiagnosis:'   '},status:400,type:'json',fields:{initialDiagnosis:'Initial diagnosis must not be blank'},category:'validation'});
  add(164,'enum-invalid',{id:'{{mMR_updateNotes}}',body:{version:0,conclusionType:'INVALID'},status:400,text:invalid,category:'parsing'});
  for(const [ep,url]of [[161,'/api/medical-records/from-appointment/not-id'],[162,'/api/medical-records/not-id'],[163,'/api/medical-records?date=bad-date'],[163,'/api/medical-records?status=draft'],[163,'/api/medical-records?doctorId=not-id']])add(ep,`parse-${url.split('=')[0].replace(/\W/g,'-')}`,{url,body:ep===161?{initialDiagnosis:'Valid'}:undefined,status:500,prefix:true,category:'parsing'});
  for(const [suffix,id,message]of [['state','mApt_createConfirmed','Medical record can only be created for appointments in progress'],['duplicate','appointmentdraft','Medical record already exists for appointment id: {{appointmentdraft}}'],['other-doctor','mApt_createOther','Doctor is not allowed to access this appointment']])add(161,suffix,{id:`{{${id}}}`,body:{initialDiagnosis:'Synthetic diagnosis'},status:suffix==='duplicate'?409:400,text:message});
  add(162,'patient-cross-owner',{id:'{{mMR_patientOther}}',token:'tokenPATIENT',tests:[shape,field('status','DRAFT')],note:'getById deliberately has no ownership check (QN-06).'});
  add(162,'doctor-cross-owner',{id:'{{mMR_updateOtherDoctor}}',tests:[shape]});
  add(163,'patient-scoped',{token:'tokenPATIENT',tests:[t('only current patient records',"const b=pm.response.json();pm.expect(b).to.have.length(1);pm.expect(b[0].medicalRecordId).to.eql(Number(pm.environment.get('mMR_patientOwned')));")]});
  add(163,'patient-filter-denied',{token:'tokenPATIENT',url:'/api/medical-records?patientId={{mPatient2}}',status:400,text:"Patient is not allowed to access other patients' medical records"});
  for(const [suffix,query,expected]of [['date-boundaries','date=2028-05-01',['mMR_dateLast','mMR_dateLower']],['doctor','doctorId={{mDoctor2}}',['mMR_updateOtherDoctor']],['AND','doctorId={{mDoctor2}}&status=COMPLETED',[]],['empty','patientId=2140000002',[]]])add(163,`filter-${suffix}`,{url:`/api/medical-records?${query}`,tests:[t('exact aliases and order',`pm.expect(pm.response.json().map(x=>x.medicalRecordId)).to.eql(${JSON.stringify(expected)}.map(x=>Number(pm.environment.get(x))));`)]});
  add(163,'combined',{url:'/api/medical-records?patientId={{mPatient2}}&doctorId={{doctor}}&status=DRAFT',token:'tokenRECEPTIONIST',tests:[t('AND filter and createdAt DESC',"const b=pm.response.json();pm.expect(b.length).to.be.above(1);for(const r of b){pm.expect(r.patientId).to.eql(Number(pm.environment.get('mPatient2')));pm.expect(r.doctorId).to.eql(Number(pm.environment.get('doctor')));pm.expect(r.status).to.eql('DRAFT');}pm.expect(b.map(x=>x.createdAt)).to.eql(b.map(x=>x.createdAt).slice().sort().reverse());")]});
  add(163,'doctor-can-list-other-doctor',{url:'/api/medical-records?doctorId={{mDoctor2}}',tests:[t('not auto scoped to current doctor',"pm.expect(pm.response.json()[0].doctorId).to.eql(Number(pm.environment.get('mDoctor2')));")]});
  for(const [suffix,token,apt,alias]of [['doctor','tokenDOCTOR','createDoctor','mCreatedDoctor'],['admin','tokenADMIN','createAdmin','mCreatedAdmin']])add(161,`create-${suffix}`,{id:`{{mApt_${apt}}}`,token,body:{initialDiagnosis:'  Synthetic created diagnosis  ',clinicalNotes:'n'.repeat(1100),treatmentPlan:null,ignoredField:'discard'},status:201,tests:[shape,field('status','DRAFT'),field('version',0),field('totalPrice',0),field('initialDiagnosis','  Synthetic created diagnosis  '),field('clinicalConclusion',null),field('conclusionType',null),field('treatmentPlan',null),field('updatedAt',null),field('completedAt',null),field('lockedAt',null)],save:{alias,path:'medicalRecordId',pk:'med_record_id'},volatile:['createdAt'],note:'Billing.initializePaymentRecord verified through database readback.'});
  add(161,'create-repeat',{id:'{{mApt_createDoctor}}',body:{initialDiagnosis:'Repeat'},status:409,text:'Medical record already exists for appointment id: {{mApt_createDoctor}}'});
  add(164,'other-owner-before-version',{id:'{{mMR_updateOtherDoctor}}',body:{version:99,clinicalNotes:'Denied'},status:400,text:'Doctor is not allowed to access this medical record'});
  add(164,'locked-before-version',{id:'{{mMR_updateLocked}}',body:{version:99,clinicalNotes:'Denied'},status:400,text:'Medical record is not editable'});
  for(const v of [-1,1,99])add(164,`stale-${v}`,{id:'{{mMR_updateNotes}}',body:{version:v,clinicalNotes:'Denied'},status:409,text:stale,category:'version'});
  add(164,'edit-with-pending-request',{id:'{{mMR_updateNotes}}',body:{version:0,clinicalNotes:'Edited notes',initialDiagnosis:null,treatmentPlan:null},tests:[shape,field('status','DRAFT'),field('clinicalNotes','Edited notes'),field('initialDiagnosis','  Synthetic diagnosis  '),field('treatmentPlan','Original plan')],volatile:['updatedAt'],category:'version'});
  add(164,'stale-after-success',{id:'{{mMR_updateNotes}}',body:{version:0,clinicalNotes:'Stale overwrite'},status:409,text:stale,category:'version'});
  add(162,'version-read-after-update',{id:'{{mMR_updateNotes}}',tests:[shape,field('version',1),field('clinicalNotes','Edited notes')],volatile:['updatedAt']});
  add(164,'null-noop',{id:'{{mMR_updateNotes}}',body:{version:1,initialDiagnosis:null,clinicalNotes:null,treatmentPlan:null,clinicalConclusion:null,conclusionType:null},tests:[shape,field('version',1),field('clinicalNotes','Edited notes'),field('treatmentPlan','Original plan')],volatile:['updatedAt'],note:'Null optional fields do not clear values; no dirty update.'});
  for(const [suffix,key,token]of [['draft','updateDraftEmpty','tokenDOCTOR'],['inprogress','updateProgressEmpty','tokenDOCTOR'],['missing-invoice','autoNoInvoice','tokenADMIN']])add(164,`auto-complete-${suffix}`,{id:`{{mMR_${key}}}`,token,body:{version:0,clinicalNotes:'Auto completion edit',initialDiagnosis:''},tests:[shape,field('status','COMPLETED'),field('initialDiagnosis',''),field('clinicalConclusion',null),field('conclusionType',null)],volatile:['updatedAt','completedAt'],note:'Empty requests are ready; no invoice/payment/conclusion requirement.'});
  add(164,'completed-editable',{id:'{{mMR_updateCompleted}}',body:{version:0,clinicalConclusion:'Edited completed conclusion',conclusionType:'ADMISSION_REQUIRED'},tests:[shape,field('status','COMPLETED'),field('clinicalConclusion','Edited completed conclusion'),field('conclusionType','ADMISSION_REQUIRED')],volatile:['updatedAt']});
  for(const [key,status,message]of [['completeCompleted','COMPLETED','Only in-progress or draft medical records can be completed'],['completeLocked','LOCKED','Medical record is not editable'],['completeLabPending','DRAFT','All lab test and medical service requests must have results before completion'],['completeServicePending','IN_PROGRESS','All lab test and medical service requests must have results before completion'],['completeMixed','DRAFT','All lab test and medical service requests must have results before completion']])add(165,`state-${key}`,{id:`{{mMR_${key}}}`,status:400,text:message,category:'state'});
  for(const key of ['completeDraftEmpty','completeProgressEmpty','completeAptAlreadyDone','completeLabDone','completeServiceDone','completeBothDone'])add(165,`complete-${key}`,{id:`{{mMR_${key}}}`,tests:[shape,field('status','COMPLETED'),field('clinicalConclusion',null),field('conclusionType',null)],volatile:['completedAt'],category:'workflow'});
  for(const key of ['lockDraft','lockProgress','lockLocked'])add(166,`state-${key}`,{id:`{{mMR_${key}}}`,status:400,text:'Only completed medical records can be locked',category:'state'});
  add(166,'lock-completed',{id:'{{mMR_lockCompleted}}',tests:[shape,field('status','LOCKED'),field('clinicalConclusion',null),field('conclusionType',null)],volatile:['lockedAt'],note:'No invented conclusion requirement.'});
  add(166,'lock-repeat',{id:'{{mMR_lockCompleted}}',status:400,text:'Only completed medical records can be locked'});
  add(164,'edit-after-lock',{id:'{{mMR_lockCompleted}}',body:{version:1,clinicalNotes:'Denied'},status:400,text:'Medical record is not editable'});

  const support=(id,method,url,o={})=>add('SVC',id,{suite:'medical-record-services',method,url,...o});
  const mrRead=(key,suffix,tests,vol=[])=>support(`read-${key}-${suffix}`,'GET',`/api/medical-records/{{mMR_${key}}}`,{tests:[shape,...tests],volatile:vol});
  for(const state of ['DRAFT','IN_PROGRESS','COMPLETED','LOCKED'])support(`can-create-${state}`,'POST','/api/lab-test-requests',{body:{medRecordId:`@mMR_request${state}`,labTestIds:['@lab']},...(state==='DRAFT'?{tests:[wrapper,wrapped('totalPrice',30000)],save:{alias:'mCreatedRequestDraft',path:'data.labTestRequestId',pk:'lab_test_request_id'},volatile:['data.createdAt']}:{status:400,text:'Requests can only be created while medical record is DRAFT'}),category:'workflow'});
  for(const [name,message,status]of [['Draft','Requests can only be updated after medical record payment is recorded',400],['Unpaid','Medical record must be fully paid before updating requests',400],['Partial','Medical record must be fully paid before updating requests',400],['Missing','Medical record payment record not found for id: {{mMR_statusMissing}}',404],['Completed','Requests can only be updated after medical record payment is recorded',400],['Locked','Requests can only be updated after medical record payment is recorded',400]])support(`can-update-${name}`,'PUT',`/api/lab-test-requests/{{mReq_status${name}_lab}}/status`,{token:'tokenTECHNICIAN',body:{status:'SAMPLE_COLLECTED'},status,text:message,category:'workflow'});
  support('can-update-Paid','PUT','/api/lab-test-requests/{{mReq_statusPaid_lab}}/status',{token:'tokenTECHNICIAN',body:{status:'SAMPLE_COLLECTED'},tests:[wrapper,wrapped('status','SAMPLE_COLLECTED')]});
  for(const key of ['billingZero','billingPartial','billingExact','billingOver','billingMissingInvoice']) {
    support(`bill-lab-${key}`,'POST','/api/lab-test-requests',{body:{medRecordId:`@mMR_${key}`,labTestIds:['@lab']},tests:[wrapper,wrapped('totalPrice',30000)],save:{alias:`mCreatedLab_${key}`,path:'data.labTestRequestId',pk:'lab_test_request_id'},volatile:['data.createdAt'],issue:22});
    support(`bill-service-${key}`,'POST','/api/medical-service-requests',{body:{medRecordId:`@mMR_${key}`,medServiceIds:['@service']},tests:[wrapper,wrapped('totalPrice',20000)],save:{alias:`mCreatedService_${key}`,path:'data.medServiceRequestId',pk:'med_ser_req_id'},volatile:['data.createdAt','data.updatedAt'],issue:22});
    mrRead(key,'billing-total',[field('totalPrice',50000),field('status','DRAFT'),field('version',2)],['updatedAt']);
  }
  support('bill-snapshot-statuses','POST','/api/lab-test-requests',{body:{medRecordId:'@mMR_billingMixed',labTestIds:['@lab']},tests:[wrapper,wrapped('totalPrice',30000)],save:{alias:'mCreatedLab_mixed',path:'data.labTestRequestId',pk:'lab_test_request_id'},volatile:['data.createdAt'],issue:22});
  mrRead('billingMixed','all-status-snapshot-sum',[field('totalPrice',63000)],['updatedAt']);
  support('bill-rollback-missing-item','POST','/api/lab-test-requests',{body:{medRecordId:'@mMR_billingRollback',labTestIds:['@lab',2140000002]},status:404,text:'Lab Test not found with id: 2140000002',issue:22});
  support('bill-rollback-after-sync','POST','/api/payment-records/medical-records/{{mMR_billingRollback}}/cash',{token:'tokenRECEPTIONIST',body:{receivedAmount:1,receiptNumber:'MR19-ROLLBACK',note:'Synthetic rollback'},status:400,text:'Medical record has no payable requests',issue:22});
  support('bill-rollback-created-invoice','POST','/api/payment-records/medical-records/{{mMR_billingZeroMissing}}/cash',{token:'tokenRECEPTIONIST',body:{receivedAmount:1,receiptNumber:'MR19-ROLLBACK2'},status:400,text:'Medical record has no payable requests',issue:22});
  support('bill-zero-even-received','PUT','/api/lab-test-requests/{{mReq_billingZeroTotal_lab}}/status',{token:'tokenTECHNICIAN',body:{status:'SAMPLE_COLLECTED'},tests:[wrapper,wrapped('totalPrice',0)],issue:22});
  support('bill-paid-noop','PUT','/api/lab-test-requests/{{mReq_statusPaid_lab}}/status',{token:'tokenTECHNICIAN',body:{status:'SAMPLE_COLLECTED'},tests:[wrapper,wrapped('status','SAMPLE_COLLECTED')],note:'Repeated same value must not dirty MR or increment MR version.'});
  support('cash-pay-after-billing','POST','/api/payment-records/medical-records/{{mMR_billingZero}}/cash',{token:'tokenRECEPTIONIST',body:{receivedAmount:50000,receiptNumber:'MR19-CASH',note:'Synthetic medical cash'},tests:[field('paymentStatus','PAID'),field('totalPrice',50000),field('receivedAmount',50000),t('one real payment transaction',"pm.expect(pm.response.json().transactions).to.have.length(1);")],bindings:[{alias:'mCreatedCashTransaction',path:'transactions.0.transactionId',pk:'transaction_id'}],volatile:['updatedAt','paidAt','transactions.0.transactionDate'],issue:22});
  mrRead('billingZero','paid-state',[field('status','IN_PROGRESS'),field('totalPrice',50000)],['updatedAt']);
  for(const key of ['resultAutoLab','resultAutoMixed','resultStillPending']) {
    support(`result-${key}`,'POST',`/api/lab-test-requests/{{mReq_${key}_lab}}/results`,{token:'tokenTECHNICIAN',body:{resultData:'Synthetic completed lab result'},tests:[wrapper,wrapped('resultData','Synthetic completed lab result')],save:{alias:`mCreatedResult_${key}`,path:'data.labTestResultId',pk:'lab_test_result_id'},volatile:['data.resultDate'],category:'workflow'});
    mrRead(key,'auto-state',[field('status',key==='resultStillPending'?'IN_PROGRESS':'COMPLETED')],key==='resultStillPending'?[]:['updatedAt','completedAt']);
    if(key!=='resultStillPending')support(`result-edit-after-auto-${key}`,'PUT',`/api/lab-test-results/{{mCreatedResult_${key}}}`,{token:'tokenTECHNICIAN',body:{resultData:'Rejected rewrite'},status:400,text:'Requests can only be updated after medical record payment is recorded'});
  }
  support('service-result-auto','POST','/api/medical-service-requests/{{mReq_resultAutoService_service}}/results',{token:'tokenTECHNICIAN',body:{resultData:'Synthetic completed service result'},tests:[wrapper,wrapped('resultData','Synthetic completed service result')],save:{alias:'mCreatedServiceResult',path:'data.medServiceResultId',pk:'med_service_result_id'},volatile:['data.createdAt']});
  mrRead('resultAutoService','auto-state',[field('status','COMPLETED')],['updatedAt','completedAt']);
  for(const [name,items]of Object.entries(suites))writeJson(path.join(root,'collections',`${name}.postman_collection.json`),{
    info:{name:`Issue 19 ${name}`,schema:'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',description:`Pinned ${baseline.commit}; #39 with real Billing/Workflow callers #22/#23; no added endpoint.`},
    event:[{listen:'prerequest',script:{type:'text/javascript',exec:["if(!/^http:\\/\\/(127\\.0\\.0\\.1|localhost):1801[89]$/.test(pm.environment.get('baseUrl')||''))throw new Error('Dedicated loopback contract18 origin required');",`if(pm.environment.get('m19FixtureVersion')!=='${mrFixtureVersion}'||pm.environment.get('fixtureReady')!=='true')throw new Error('Seed MedicalRecord fixture first');`]}}],item:items});
  const manifest={baselineCommit:baseline.commit,fixtureExtension:mrFixtureVersion,primaryEndpoints:mrEndpoints.map(([n,method,p])=>({id:`EP-${n}`,method,path:p,issue:39})),primaryEndpointCount:6,supportingCallersAreNotFullModuleAcceptance:true,cases};
  writeJson(path.join(root,'medical-record-cases19.json'),manifest);
  const matrix=['# Issue #19 — MedicalRecord / Billing / Workflow matrix','',`Baseline \`${baseline.commit}\`. Six primary endpoints EP-161..EP-166; supporting requests exercise actual service callers only.`,'','| Endpoint | Method/path | Implementation | Case IDs |','|---|---|---|---|',...mrEndpoints.map(([n,m,p])=>`| EP-${n} | ${m} \`${p}\` | #39 | ${cases.filter(c=>c.endpoint===`EP-${n}`).map(c=>c.id).join(', ')} |`),'','Supporting Billing/Workflow cases (#22/#23):',...cases.filter(c=>c.supportingCaller).map(c=>`- \`${c.id}\`: ${c.method} \`${c.path}\` (expected ${c.expectedStatus}; implementation #${c.issue}).`),'','Service-only null/unsaved argument branches, independent transaction lock scope and race acceptance are tracked separately; no fake HTTP endpoint is added.',''];
  fs.writeFileSync(path.join(root,'MEDICAL_RECORD_MATRIX19.md'),matrix.join('\n'));
  return {suites,manifest};
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','build-medical-record19.mjs')){const r=buildMedical19();console.log(Object.entries(r.suites).map(([k,v])=>`${k}: ${v.length} cases`).join('; '));}

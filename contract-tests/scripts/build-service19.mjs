import fs from 'node:fs';
import path from 'node:path';
import {root,baseline,writeJson,hash} from './common.mjs';
import {roles,scenario} from '../fixtures/scenario.mjs';
import {scenarioMedical19} from '../fixtures/medical-record19.mjs';
import {scenarioService19,serviceFixtureVersion,servicePdfIDs} from '../fixtures/service19.mjs';
export const serviceEndpoints=[
  [177,'POST','/api/medical-service-requests'],[178,'GET','/api/medical-service-requests'],[179,'GET','/api/medical-service-requests/{id}'],
  [180,'PUT','/api/medical-service-requests/{id}/status'],
  [181,'POST','/api/medical-service-requests/{requestId}/results'],[182,'GET','/api/medical-service-requests/{requestId}/results'],
  [183,'POST','/api/medical-service-requests/{requestId}/upload-pdf'],[184,'GET','/api/medical-service-requests/{requestId}/download-pdf'],[185,'PUT','/api/medical-service-results/{id}'],
];
const badBody='Invalid request body. Please check JSON syntax and date format yyyy-MM-dd',denied='You do not have permission to perform this action';
const reqKeys='medServiceRequestId medRecordId requestCode status paymentStatus totalPrice currency note createdAt updatedAt confirmedAt cancelledAt paidAt patientName items'.split(' ');
const test=(name,code)=>`pm.test(${JSON.stringify(name)},function(){${code}});`;
const wrapper=test('exact Success wrapper',"const b=pm.response.json();pm.expect(b).to.have.all.keys('success','message','data');pm.expect(b.success).to.eql(true);pm.expect(b.message).to.eql('Success');");
const eq=(k,v)=>test(k,`pm.expect(pm.response.json().data[${JSON.stringify(k)}]).to.eql(${JSON.stringify(v)});`);
const requestShape=test('exact request/items/null/numeric DTO',String.raw`const b=pm.response.json().data;pm.expect(b).to.have.all.keys(${JSON.stringify(reqKeys)});for(const k of ['medServiceRequestId','medRecordId','totalPrice'])pm.expect(b[k],k).to.be.a('number');pm.expect(b.createdAt).to.match(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?$/);pm.expect(b.items).to.be.an('array');for(const i of b.items){pm.expect(i).to.have.all.keys('medServiceId','medicalServiceName','snapshotPrice');pm.expect(i.medServiceId).to.be.a('number');pm.expect(i.snapshotPrice).to.be.a('number');}`);
const resultShape=test('exact result DTO',String.raw`const b=pm.response.json().data;pm.expect(b).to.have.all.keys('medServiceResultId','medServiceRequestId','resultData','createdAt');pm.expect(b.medServiceResultId).to.be.a('number');pm.expect(b.medServiceRequestId).to.be.a('number');pm.expect(b.createdAt).to.match(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?$/);`);
const pageShape=test('exact Page/Pageable metadata',"const p=pm.response.json().data;pm.expect(p).to.have.all.keys('content','empty','first','last','number','numberOfElements','pageable','size','sort','totalElements','totalPages');pm.expect(p.pageable).to.have.all.keys('offset','pageNumber','pageSize','paged','sort','unpaged');pm.expect(p.sort).to.have.all.keys('empty','sorted','unsorted');for(const k of ['number','numberOfElements','size','totalElements','totalPages'])pm.expect(p[k],k).to.be.a('number');pm.expect(p.numberOfElements).to.eql(p.content.length);for(const r of p.content)pm.expect(r).to.have.all.keys("+JSON.stringify(reqKeys)+");");
const raw=b=>typeof b==='string'?b:JSON.stringify(b).replace(/"@(\w+)"/g,'{{$1}}');
export function serviceRoleAllowed19(ep,role){return ep===177?['ADMIN','DOCTOR'].includes(role):[180,181,183,185].includes(ep)?['ADMIN','TECHNICIAN'].includes(role):ep===182?['ADMIN','DOCTOR','PATIENT'].includes(role):['ADMIN','DOCTOR','TECHNICIAN','PATIENT'].includes(role);}
export function buildService19(){
  const dir=path.join(root,'fixtures','service19');fs.mkdirSync(dir,{recursive:true});
  const original=fs.readFileSync(path.join(root,'fixtures','probe.pdf'));
  const binaries={'original.pdf':original,'replacement.pdf':Buffer.from(original.toString('ascii').replace('%PDF-1.4','%PDF-1.5'),'ascii'),'not-pdf.bin':Buffer.from([0,255,1,128,13,10,76,65,66,49,57]),'empty.pdf':Buffer.alloc(0)};
  for(const [name,b]of Object.entries(binaries))fs.writeFileSync(path.join(dir,name),b);
  const suites={'service-request-result':[],'service-pdf':[]},cases=[];
  function add(ep,suffix,o={}){
    const def=serviceEndpoints.find(d=>d[0]===ep),id=`SVC19-${ep}-${suffix}`,suite=o.suite??([183,184].includes(ep)?'service-pdf':'service-request-result'),status=o.status??200,type=o.type??(status<300?'json':'text');
    const endpoint=def[2].replace(/{\w+}/,o.id??'2140000002'),url=o.url??endpoint;
    const checks=[test('HTTP status',`pm.expect(pm.response.code).to.eql(${status});`)];
    if(type==='empty')checks.push(test('empty missing PDF response',"pm.expect(pm.response.size().body).to.eql(0);pm.expect(pm.response.headers.get('Content-Type')).to.eql(undefined);"));
    else checks.push(test('Content-Type',`pm.expect(pm.response.headers.get('Content-Type')).to.match(${type==='json'?'/^application\\/json(?:;|$)/i':type==='pdf'?'/^application\\/pdf(?:;|$)/i':'/^text\\/plain(?:;|$)/i'});`));
    if(o.text)checks.push(test('exact Java message',`pm.expect(pm.response.text()).to.eql(pm.variables.replaceIn(${JSON.stringify(o.text)}));`));
    if(o.fields)checks.push(test('exact constraint map',`pm.expect(pm.response.json()).to.eql(${JSON.stringify(o.fields)});`));
    if(o.prefix)checks.push(test('Java conversion/multipart exception',"pm.expect(pm.response.text()).to.match(/^An unexpected error occurred: /);"));
    if(o.pdf){checks.push(test('exact filename and binary byte length',`pm.expect(pm.response.headers.get('Content-Disposition')).to.eql('attachment; filename="service_'+pm.variables.replaceIn(${JSON.stringify(o.id)})+'.pdf"');pm.expect(pm.response.size().body).to.eql(${binaries[o.pdf].length});pm.expect(pm.response.headers.get('Content-Length')).to.eql(String(${binaries[o.pdf].length}));`));}
    checks.push(...o.tests??[]);
    if(o.save)checks.push(test('bind generated identifier',`const b=pm.response.json();const v=b.${o.save.path};pm.expect(v).to.be.a('number').above(0);pm.environment.set('${o.save.alias}',String(v));`));
    const request={method:def[1],url:`{{baseUrl}}${url}`,header:[...(o.token===false?[]:[{key:'Authorization',value:`Bearer {{${o.token??'tokenADMIN'}}}`}]),...(o.body!==undefined?[{key:'Content-Type',value:'application/json'}]:[])],
      ...(o.body!==undefined?{body:{mode:'raw',raw:raw(o.body)}}:{}),...(o.file?{body:{mode:'formdata',formdata:[{key:'file',type:'file',src:`fixtures/service19/${o.file}`,contentType:o.file.endsWith('.bin')?'application/octet-stream':'application/pdf'}]}}:{}),...(o.missingPart?{body:{mode:'formdata',formdata:[{key:'wrongPart',type:'text',value:'no file'}]}}:{})};
    suites[suite].push({id,name:`${id} ${suffix}`,description:`Issue #19 / implementation #41 / EP-${ep}. ${o.note??''}`,request,event:[{listen:'test',script:{type:'text/javascript',exec:checks}}]});
    cases.push({id,suite,endpoint:`EP-${ep}`,issue:41,expectedStatus:status,expectedText:o.text??null,category:o.category??'business',save:o.save??null,volatile:o.volatile??[],pdf:o.pdf?{fixture:o.pdf,bytes:binaries[o.pdf].length,sha256:hash(binaries[o.pdf]),requestAlias:o.id?.replace(/[{}]/g,'')}:null,note:o.note??''});
  }
  const guardBodies={177:{medRecordId:2140000002,medServiceIds:['@service']},180:{status:'SAMPLE_COLLECTED'},181:{resultData:'Synthetic guard'},185:{resultData:'Synthetic guard'}};
  for(const [ep]of serviceEndpoints){
    const allowed=role=>serviceRoleAllowed19(ep,role);
    for(const role of roles){
      const ok=allowed(role),list=[178].includes(ep),status=!ok?403:list||ep===183?200:404;
      add(ep,`role-${role}`,{token:`token${role}`,body:guardBodies[ep],...(ep===178?{url:'/api/medical-service-requests?size=1000&sort=medServiceRequestId,asc'}:{}),...(ep===183?{id:'{{sPdfRole}}',file:'original.pdf'}:{}),...(ep===184?{id:'{{sPdfMissing}}'}:{}),status,type:ok&&ep===184?'empty':status<300?'json':'text',text:!ok?denied:status===404?(ep===177?'Medical Record not found with id: 2140000002':ep===185?'Medical Service Result not found with id: 2140000002':ep===182?'Medical Service Result not found for request id: 2140000002':ep===184?undefined:'Medical Service Request not found with id: 2140000002'):undefined,
        tests:ok&&list?[wrapper,...(ep===178?[pageShape]:[test('missing MR returns list',"pm.expect(pm.response.json().data).to.eql([]);")])]:ok&&ep===183?[wrapper,test('upload success',"pm.expect(pm.response.json().data).to.eql('Upload PDF thành công');")]:[],category:'role'});
    }
    add(ep,'anonymous',{token:false,body:guardBodies[ep],...(ep===183?{id:'{{sPdfRole}}',file:'original.pdf'}:{}),...(ep===184?{id:'{{sPdfMissing}}'}:{}),status:401,text:'Missing Authorization Bearer token',category:'role'});
  }
  const bodies={177:{medRecordId:'@sMR_create',medServiceIds:['@service']},180:{status:'SAMPLE_COLLECTED'},181:{resultData:'Synthetic result'},185:{resultData:'Synthetic result'}};
  for(const ep of [177,180,181,185]){
    const id=ep===180||ep===181?'{{sReq_flow_0}}':ep===185?'{{sResult_duplicate_0}}':undefined,token=ep===177?'tokenDOCTOR':'tokenTECHNICIAN';
    add(ep,'required',{id,token,body:{},status:400,type:'json',fields:ep===177?{medRecordId:'Medical Record ID is required',medServiceIds:'At least one medical service must be selected'}:ep===180?{status:'Status is required'}:{resultData:'Result data cannot be blank'},category:'validation'});
    for(const [suffix,body]of [['malformed','{'],['wrong-type',ep===177?{...bodies[ep],medRecordId:'wrong'}:ep===180?{status:[]}:{resultData:[]}],['array-body',[]]])add(ep,suffix,{id,token,body,status:400,text:badBody,category:'parsing'});
    if([181,185].includes(ep))add(ep,'blank',{id,token,body:{resultData:'   '},status:400,type:'json',fields:{resultData:'Result data cannot be blank'},category:'validation'});
  }
  add(177,'empty-items',{token:'tokenDOCTOR',body:{medRecordId:'@sMR_create',medServiceIds:[]},status:400,type:'json',fields:{medServiceIds:'At least one medical service must be selected'}});
  add(177,'invalid-item-type',{token:'tokenDOCTOR',body:{medRecordId:'@sMR_create',medServiceIds:['bad-id']},status:400,text:badBody});
  add(180,'invalid-enum',{id:'{{sReq_flow_0}}',token:'tokenTECHNICIAN',body:{status:'cancelled'},status:400,text:badBody});
  for(const [ep,url]of [[178,'/api/medical-service-requests?status=wrong'],[178,'/api/medical-service-requests?medRecordId=no-id'],[179,'/api/medical-service-requests/no-id'],[184,'/api/medical-service-requests/no-id/download-pdf']])add(ep,'parse-'+url.replace(/\W/g,'-'),{url,status:500,prefix:true});
  for(const state of ['IN_PROGRESS','COMPLETED','LOCKED'])add(177,`state-${state}`,{token:'tokenDOCTOR',body:{medRecordId:`@mMR_request${state}`,medServiceIds:['@service']},status:400,text:'Requests can only be created while medical record is DRAFT'});
  add(177,'inactive-service-rejected',{token:'tokenDOCTOR',body:{medRecordId:'@sMR_rollback',medServiceIds:['@service','@sServiceInactive']},status:400,text:'Medical service Service19 inactive is not active',note:'Unlike Lab, inactive service must be rejected and the initial request insert rolled back.'});
  add(179,'snapshot',{id:'{{sReq_snapshot_0}}',token:'tokenPATIENT',tests:[wrapper,requestShape,eq('totalPrice',11005.25),eq('note',null),eq('updatedAt',null),eq('paidAt',null),test('snapshot is not current catalog price',"const b=pm.response.json().data;pm.expect(b.items.map(i=>i.snapshotPrice)).to.eql([11000,5.25]);")]});
  const allRows=[...scenario('<bcrypt>'),...scenarioMedical19(),...scenarioService19()];
  for(const [suffix,query,eligible]of [
    ['global','',allRows.filter(r=>r.table==='medical_service_request'&&r.values.payment_status==='PAID')],
    ['global-status','status=SAMPLE_COLLECTED',allRows.filter(r=>r.table==='medical_service_request'&&r.values.payment_status==='PAID'&&r.values.status==='SAMPLE_COLLECTED')],
    ['mr','medRecordId={{sMR_page}}',allRows.filter(r=>r.table==='medical_service_request'&&r.values.med_record_id?.ref==='sMR_page')],
    ['mr-status','medRecordId={{sMR_page}}&status=NOT_COLLECTED',allRows.filter(r=>r.table==='medical_service_request'&&r.values.med_record_id?.ref==='sMR_page'&&r.values.status==='NOT_COLLECTED')],
  ])add(178,`filter-${suffix}`,{url:`/api/medical-service-requests?${query}${query?'&':''}size=1000&sort=medServiceRequestId,asc`,tests:[wrapper,pageShape,test('exact filtered IDs/count/order',`const p=pm.response.json().data;const ids=${JSON.stringify(eligible.map(r=>r.alias))}.map(x=>Number(pm.environment.get(x))).sort((a,b)=>a-b);pm.expect(p.content.map(r=>r.medServiceRequestId)).to.eql(ids);pm.expect(p.totalElements).to.eql(ids.length);`)]});
  for(const [suffix,query,number,size,aliases]of [
    ['first','page=0&size=2&sort=medServiceRequestId,asc',0,2,['sReq_page_0','sReq_page_1']],
    ['second','page=1&size=2&sort=medServiceRequestId,asc',1,2,['sReq_page_2','sReq_page_3']],
    ['last','page=2&size=2&sort=medServiceRequestId,asc',2,2,['sReq_page_4','sReq_page_5']],
    ['beyond','page=3&size=2&sort=medServiceRequestId,asc',3,2,[]],
    ['negative-page','page=-1&size=2&sort=medServiceRequestId,asc',0,2,['sReq_page_0','sReq_page_1']],
    ['descending','page=0&size=2&sort=medServiceRequestId,desc',0,2,['sReq_page_5','sReq_page_4']],
  ])add(178,`page-${suffix}`,{url:`/api/medical-service-requests?medRecordId={{sMR_page}}&${query}`,tests:[wrapper,pageShape,test('page number/size/offset/total and deterministic content',`const p=pm.response.json().data;pm.expect(p.number).to.eql(${number});pm.expect(p.size).to.eql(${size});pm.expect(p.pageable.offset).to.eql(${number*size});pm.expect(p.totalElements).to.eql(6);pm.expect(p.totalPages).to.eql(3);pm.expect(p.content.map(r=>r.medServiceRequestId)).to.eql(${JSON.stringify(aliases)}.map(x=>Number(pm.environment.get(x))));`)]});
  add(178,'repeated-sort',{url:'/api/medical-service-requests?medRecordId={{sMR_page}}&sort=createdAt,desc&sort=medServiceRequestId,asc',tests:[wrapper,pageShape,test('repeated sort parameters retained',"pm.expect(pm.response.json().data.content.map(r=>r.medServiceRequestId)).to.eql(['sReq_page_5','sReq_page_4','sReq_page_3','sReq_page_2','sReq_page_1','sReq_page_0'].map(x=>Number(pm.environment.get(x))));")]});
  add(178,'empty-page',{url:'/api/medical-service-requests?medRecordId=2140000002',tests:[wrapper,pageShape,test('empty Page',"const p=pm.response.json().data;pm.expect(p.content).to.eql([]);pm.expect(p.totalElements).to.eql(0);pm.expect(p.empty).to.eql(true);")]});
  add(178,'default-page',{url:'/api/medical-service-requests?medRecordId={{sMR_page}}',tests:[wrapper,pageShape,test('Spring default page and unsorted metadata',"const p=pm.response.json().data;pm.expect(p.number).to.eql(0);pm.expect(p.size).to.eql(20);pm.expect(p.sort).to.eql({empty:true,sorted:false,unsorted:true});pm.expect(p.totalElements).to.eql(6);")]});
  for(const [suffix,body,text]of [['missing-item',{medServiceIds:['@service',2140000002]},'Medical Service not found with id: 2140000002'],['duplicate-items',{medServiceIds:['@service','@service']},'Request violates database constraints. Please check unique fields, enum values and data types']])add(177,suffix,{token:'tokenDOCTOR',body:{medRecordId:'@sMR_rollback',...body},status:suffix==='missing-item'?404:500,...(suffix==='duplicate-items'?{prefix:true}:{text}),note:'Rollback is checked in DB; duplicate composite items trigger the live Java generic 500 merge error.'});
  // QUIRK-NEW MedicalServiceRequestServiceImpl#createRequest / Oracle ORA-12899: generic 500, not Bean Validation or handleDataIntegrity 400.
  add(177,'note-db-limit',{token:'tokenDOCTOR',body:{medRecordId:'@sMR_rollback',note:'x'.repeat(501),medServiceIds:['@service']},status:500,prefix:true,note:'Live Java classifies the oversized unvalidated note via generic exception handler; preserve this observed quirk.'});
  add(177,'null-list-item',{token:'tokenDOCTOR',body:{medRecordId:'@sMR_rollback',medServiceIds:[null]},status:500,prefix:true,note:'DTO list has no per-element @NotNull; repository rejects null ID through generic handler.'});
  add(177,'create-active-zero-decimal',{token:'tokenDOCTOR',body:{medRecordId:'@sMR_create',medServiceIds:['@service','@sServiceZero','@sServiceSecond'],note:null,ignored:'discard'},tests:[wrapper,requestShape,eq('totalPrice',21250.5),eq('status','NOT_COLLECTED'),eq('paymentStatus','UNPAID'),eq('note',null),eq('currency','VND'),eq('confirmedAt',null),eq('cancelledAt',null),eq('paidAt',null),test('active catalog and exact decimal/zero snapshots',"const b=pm.response.json().data;pm.expect(b.requestCode).to.match(/^[0-9A-F]{8}-[0-9A-F]$/);pm.expect(b.items.map(i=>i.snapshotPrice)).to.eql([20000,0,1250.5]);")],save:{alias:'sCreatedRequest',path:'data.medServiceRequestId',pk:'med_ser_req_id'},volatile:['data.createdAt','data.updatedAt']});
  add(179,'created-read',{id:'{{sCreatedRequest}}',tests:[wrapper,requestShape,eq('totalPrice',21250.5)],volatile:['data.createdAt','data.updatedAt']});
  for(const ep of [180,181,185]){
    for(const [name,message,status]of [['Draft','Requests can only be updated after medical record payment is recorded',400],['Unpaid','Medical record must be fully paid before updating requests',400],['Partial','Medical record must be fully paid before updating requests',400],['Missing','Medical record payment record not found for id: {{sMR_guardMissing}}',404],['Completed','Requests can only be updated after medical record payment is recorded',400],['Locked','Requests can only be updated after medical record payment is recorded',400]]){
      const id=`{{sReq_guard${name}_0}}`;
      // Result update needs actual existing results; focused state cases below use guaranteed fixtures.
      if(ep===185)continue;
      add(ep,`workflow-${name}`,{id,token:'tokenTECHNICIAN',body:ep===180?{status:'SAMPLE_COLLECTED'}:{resultData:'Rejected'},status,text:message});
    }
  }
  add(181,'sample-not-collected',{id:'{{sReq_flow_0}}',token:'tokenTECHNICIAN',body:{resultData:'Rejected'},status:400,text:'Request must be marked SAMPLE_COLLECTED before adding result'});
  for(const status of ['NOT_COLLECTED','RESULT_AVAILABLE'])add(180,`manual-${status}`,{id:'{{sReq_flow_0}}',token:'tokenTECHNICIAN',body:{status},status:400,text:'Medical service request status can only be updated to SAMPLE_COLLECTED manually'});
  for(const suffix of ['collect','collect-noop'])add(180,suffix,{id:'{{sReq_flow_0}}',token:'tokenTECHNICIAN',body:{status:'SAMPLE_COLLECTED'},tests:[wrapper,requestShape,eq('status','SAMPLE_COLLECTED')],volatile:['data.updatedAt']});
  add(181,'duplicate-400',{id:'{{sReq_duplicate_0}}',token:'tokenTECHNICIAN',body:{resultData:'Duplicate rejected'},status:400,text:'Result already exists for this request'});
  add(181,'result-with-lab-pending',{id:'{{sReq_flow_0}}',token:'tokenADMIN',body:{resultData:'  Synthetic new result  ',ignored:'discard'},tests:[wrapper,resultShape,eq('resultData','  Synthetic new result  ')],save:{alias:'sCreatedResult',path:'data.medServiceResultId',pk:'med_service_result_id'},volatile:['data.createdAt']});
  add(182,'read-result',{id:'{{sReq_flow_0}}',token:'tokenPATIENT',tests:[wrapper,resultShape,eq('resultData','  Synthetic new result  '),test('remember persisted createdAt',"pm.environment.set('sPersistedDate',pm.response.json().data.createdAt);")],volatile:['data.createdAt']});
  add(181,'duplicate-after-result',{id:'{{sReq_flow_0}}',token:'tokenTECHNICIAN',body:{resultData:'Duplicate rejected'},status:400,text:'Result already exists for this request'});
  add(180,'cannot-change-result-available',{id:'{{sReq_flow_0}}',token:'tokenTECHNICIAN',body:{status:'SAMPLE_COLLECTED'},status:400,text:'Cannot update status from RESULT_AVAILABLE'});
  add(185,'edit-result',{id:'{{sCreatedResult}}',token:'tokenADMIN',body:{resultData:'R'.repeat(1100)},tests:[wrapper,resultShape,eq('resultData','R'.repeat(1100)),test('createdAt unchanged',"pm.expect(pm.response.json().data.createdAt).to.eql(pm.environment.get('sPersistedDate'));")],volatile:['data.createdAt']});
  add(182,'read-edited-result',{id:'{{sReq_flow_0}}',token:'tokenDOCTOR',tests:[wrapper,resultShape,eq('resultData','R'.repeat(1100)),test('createdAt remains unchanged',"pm.expect(pm.response.json().data.createdAt).to.eql(pm.environment.get('sPersistedDate'));")],volatile:['data.createdAt']});
  add(182,'technician-denied-existing-result',{id:'{{sReq_flow_0}}',token:'tokenTECHNICIAN',status:403,text:denied,note:'Service GET result excludes TECHNICIAN although update/upload/download allow it.'});
  add(185,'technician-edits-existing-result',{id:'{{sCreatedResult}}',token:'tokenTECHNICIAN',body:{resultData:'R'.repeat(1100)},tests:[wrapper,resultShape,eq('resultData','R'.repeat(1100)),test('createdAt retained across result edit',"pm.expect(pm.response.json().data.createdAt).to.eql(pm.environment.get('sPersistedDate'));")],volatile:['data.createdAt']});
  add(182,'request-exists-result-missing',{id:'{{sReq_missingResult_0}}',status:404,text:'Medical Service Result not found for request id: {{sReq_missingResult_0}}'});
  add(185,'existing-draft-result-blocked',{id:'{{sResult_editDraft_0}}',token:'tokenTECHNICIAN',body:{resultData:'Rejected'},status:400,text:'Requests can only be updated after medical record payment is recorded'});
  for(const [key,status,message]of [['editUnpaid',400,'Medical record must be fully paid before updating requests'],['editPartial',400,'Medical record must be fully paid before updating requests'],['editMissing',404,'Medical record payment record not found for id: {{sMR_editMissing}}'],['editLocked',400,'Requests can only be updated after medical record payment is recorded']])add(185,key,{id:`{{sResult_${key}_0}}`,token:'tokenTECHNICIAN',body:{resultData:'Rejected'},status,text:message});
  add(181,'auto-complete',{id:'{{sReq_auto_0}}',token:'tokenTECHNICIAN',body:{resultData:'Auto completed result'},tests:[wrapper,resultShape,eq('resultData','Auto completed result')],save:{alias:'sAutoResult',path:'data.medServiceResultId',pk:'med_service_result_id'},volatile:['data.createdAt']});
  add(185,'edit-after-auto',{id:'{{sAutoResult}}',token:'tokenTECHNICIAN',body:{resultData:'Rejected'},status:400,text:'Requests can only be updated after medical record payment is recorded'});
  add(181,'replay-after-auto-state-before-duplicate',{id:'{{sReq_auto_0}}',token:'tokenTECHNICIAN',body:{resultData:'Rejected'},status:400,text:'Requests can only be updated after medical record payment is recorded'});
  add(182,'read-after-auto',{id:'{{sReq_auto_0}}',token:'tokenPATIENT',tests:[wrapper,resultShape,eq('resultData','Auto completed result')],volatile:['data.createdAt']});
  const up=(suffix,id,file,o={})=>add(183,suffix,{id,file,token:'tokenTECHNICIAN',tests:[wrapper,test('exact upload payload',"pm.expect(pm.response.json().data).to.eql('Upload PDF thành công');")],...o});
  const down=(suffix,id,file)=>add(184,suffix,{id,type:'pdf',pdf:file,token:'tokenPATIENT'});
  add(184,'missing-file-empty-404',{id:'{{sPdfMissing}}',type:'empty',status:404});
  up('existing-request','{{sReq_page_0}}','original.pdf');down('download-existing','{{sReq_page_0}}','original.pdf');
  up('denied-overwrite','{{sReq_page_0}}','replacement.pdf',{token:'tokenPATIENT',status:403,text:denied,tests:[]});down('denied-upload-preserves-bytes','{{sReq_page_0}}','original.pdf');
  up('unknown-request','{{sPdfUnknown}}','original.pdf');down('download-unknown','{{sPdfUnknown}}','original.pdf');
  up('overwrite','{{sPdfUnknown}}','replacement.pdf');down('download-overwritten','{{sPdfUnknown}}','replacement.pdf');
  up('non-pdf-bytes-and-extension','{{sPdfBinary}}','not-pdf.bin');down('download-non-pdf-as-pdf','{{sPdfBinary}}','not-pdf.bin');
  up('empty-file','{{sPdfEmpty}}','empty.pdf');down('download-empty-file','{{sPdfEmpty}}','empty.pdf');
  add(183,'missing-multipart-file',{id:'{{sPdfUnknown}}',missingPart:true,token:'tokenTECHNICIAN',status:500,prefix:true});
  for(const [name,items]of Object.entries(suites))writeJson(path.join(root,'collections',`${name}.postman_collection.json`),{info:{name:`Issue 19 ${name}`,schema:'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',description:`MedicalService #41 contracts against Java ${baseline.commit}; #18 framework unchanged.`},event:[{listen:'prerequest',script:{type:'text/javascript',exec:["if(!/^http:\\/\\/(127\\.0\\.0\\.1|localhost):1801[89]$/.test(pm.environment.get('baseUrl')||''))throw new Error('Dedicated loopback required');",`if(pm.environment.get('sv19FixtureVersion')!=='${serviceFixtureVersion}'||pm.environment.get('fixtureReady')!=='true')throw new Error('Seed Service19 fixture first');`]}}],item:items});
  const manifest={baselineCommit:baseline.commit,fixtureExtension:serviceFixtureVersion,primaryEndpoints:serviceEndpoints.map(([n,method,p])=>({id:`EP-${n}`,method,path:p,issue:41})),primaryEndpointCount:9,cases,pdfFixtures:Object.fromEntries(Object.entries(binaries).map(([n,b])=>[n,{bytes:b.length,sha256:hash(b)}])),pdfIDs:servicePdfIDs};
  writeJson(path.join(root,'service-cases19.json'),manifest);
  fs.writeFileSync(path.join(root,'SERVICE_MATRIX19.md'),['# Issue #19 — MedicalServiceRequest/Result + PDF matrix','',`Pinned Java ${baseline.commit}; 9 primary endpoints EP-177..EP-185.`,'','| Endpoint | Method/path | Issue | Case IDs |','|---|---|---|---|',...serviceEndpoints.map(([n,m,p])=>`| EP-${n} | ${m} \`${p}\` | #41 | ${cases.filter(c=>c.endpoint===`EP-${n}`).map(c=>c.id).join(', ')} |`),'','See service-cases19.json for expected status/text, category, bindings, time whitelist and exact PDF hashes.',''].join('\n'));
  return {suites,manifest};
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','build-service19.mjs')){const x=buildService19();console.log(Object.entries(x.suites).map(([k,v])=>`${k}: ${v.length} cases`).join('; '));}

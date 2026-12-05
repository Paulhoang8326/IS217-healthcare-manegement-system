import fs from 'node:fs';
import path from 'node:path';
import {root,baseline,writeJson,hash} from './common.mjs';
import {roles,scenario} from '../fixtures/scenario.mjs';
import {scenarioMedical19} from '../fixtures/medical-record19.mjs';
import {scenarioLab19,labFixtureVersion,labPdfIDs} from '../fixtures/lab19.mjs';
export const labEndpoints=[
  [167,'POST','/api/lab-test-requests'],[168,'GET','/api/lab-test-requests'],[169,'GET','/api/lab-test-requests/{id}'],
  [170,'PUT','/api/lab-test-requests/{id}/status'],[171,'GET','/api/lab-test-requests/medical-record/{medRecordId}'],
  [172,'POST','/api/lab-test-requests/{requestId}/results'],[173,'GET','/api/lab-test-requests/{requestId}/results'],
  [174,'POST','/api/lab-test-requests/{requestId}/upload-pdf'],[175,'GET','/api/lab-test-requests/{requestId}/download-pdf'],[176,'PUT','/api/lab-test-results/{id}'],
];
const badBody='Invalid request body. Please check JSON syntax and date format yyyy-MM-dd',denied='You do not have permission to perform this action';
const reqKeys='labTestRequestId medRecordId requestCode status paymentStatus totalPrice note createdAt updatedAt paidAt patientName items'.split(' ');
const test=(name,code)=>`pm.test(${JSON.stringify(name)},function(){${code}});`;
const wrapper=test('exact Success wrapper',"const b=pm.response.json();pm.expect(b).to.have.all.keys('success','message','data');pm.expect(b.success).to.eql(true);pm.expect(b.message).to.eql('Success');");
const eq=(k,v)=>test(k,`pm.expect(pm.response.json().data[${JSON.stringify(k)}]).to.eql(${JSON.stringify(v)});`);
const requestShape=test('exact request/items/null/numeric DTO',String.raw`const b=pm.response.json().data;pm.expect(b).to.have.all.keys(${JSON.stringify(reqKeys)});for(const k of ['labTestRequestId','medRecordId','totalPrice'])pm.expect(b[k],k).to.be.a('number');pm.expect(b.createdAt).to.match(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?$/);pm.expect(b.items).to.be.an('array');for(const i of b.items){pm.expect(i).to.have.all.keys('labTestId','labTestName','snapshotPrice');pm.expect(i.labTestId).to.be.a('number');pm.expect(i.snapshotPrice).to.be.a('number');}`);
const resultShape=test('exact result DTO',String.raw`const b=pm.response.json().data;pm.expect(b).to.have.all.keys('labTestResultId','labTestRequestId','resultData','resultDate');pm.expect(b.labTestResultId).to.be.a('number');pm.expect(b.labTestRequestId).to.be.a('number');pm.expect(b.resultDate).to.match(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?$/);`);
const pageShape=test('exact Page/Pageable metadata',"const p=pm.response.json().data;pm.expect(p).to.have.all.keys('content','empty','first','last','number','numberOfElements','pageable','size','sort','totalElements','totalPages');pm.expect(p.pageable).to.have.all.keys('offset','pageNumber','pageSize','paged','sort','unpaged');pm.expect(p.sort).to.have.all.keys('empty','sorted','unsorted');for(const k of ['number','numberOfElements','size','totalElements','totalPages'])pm.expect(p[k],k).to.be.a('number');pm.expect(p.numberOfElements).to.eql(p.content.length);for(const r of p.content)pm.expect(r).to.have.all.keys("+JSON.stringify(reqKeys)+");");
const raw=b=>typeof b==='string'?b:JSON.stringify(b).replace(/"@(\w+)"/g,'{{$1}}');
export function buildLab19(){
  const dir=path.join(root,'fixtures','lab19');fs.mkdirSync(dir,{recursive:true});
  const original=fs.readFileSync(path.join(root,'fixtures','probe.pdf'));
  const binaries={'original.pdf':original,'replacement.pdf':Buffer.from(original.toString('ascii').replace('%PDF-1.4','%PDF-1.5'),'ascii'),'not-pdf.bin':Buffer.from([0,255,1,128,13,10,76,65,66,49,57]),'empty.pdf':Buffer.alloc(0)};
  for(const [name,b]of Object.entries(binaries))fs.writeFileSync(path.join(dir,name),b);
  const suites={'lab-request-result':[],'lab-pdf':[]},cases=[];
  function add(ep,suffix,o={}){
    const def=labEndpoints.find(d=>d[0]===ep),id=`LAB19-${ep}-${suffix}`,suite=o.suite??([174,175].includes(ep)?'lab-pdf':'lab-request-result'),status=o.status??200,type=o.type??(status<300?'json':'text');
    const endpoint=def[2].replace(/{\w+}/,o.id??'2140000002'),url=o.url??endpoint;
    const checks=[test('HTTP status',`pm.expect(pm.response.code).to.eql(${status});`)];
    if(type==='empty')checks.push(test('empty missing PDF response',"pm.expect(pm.response.size().body).to.eql(0);pm.expect(pm.response.headers.get('Content-Type')).to.eql(undefined);"));
    else checks.push(test('Content-Type',`pm.expect(pm.response.headers.get('Content-Type')).to.match(${type==='json'?'/^application\\/json(?:;|$)/i':type==='pdf'?'/^application\\/pdf(?:;|$)/i':'/^text\\/plain(?:;|$)/i'});`));
    if(o.text)checks.push(test('exact Java message',`pm.expect(pm.response.text()).to.eql(pm.variables.replaceIn(${JSON.stringify(o.text)}));`));
    if(o.fields)checks.push(test('exact constraint map',`pm.expect(pm.response.json()).to.eql(${JSON.stringify(o.fields)});`));
    if(o.prefix)checks.push(test('Java conversion/multipart exception',"pm.expect(pm.response.text()).to.match(/^An unexpected error occurred: /);"));
    if(o.pdf){checks.push(test('exact filename and binary byte length',`pm.expect(pm.response.headers.get('Content-Disposition')).to.eql('attachment; filename="lab_'+pm.variables.replaceIn(${JSON.stringify(o.id)})+'.pdf"');pm.expect(pm.response.size().body).to.eql(${binaries[o.pdf].length});pm.expect(pm.response.headers.get('Content-Length')).to.eql(String(${binaries[o.pdf].length}));`));}
    checks.push(...o.tests??[]);
    if(o.save)checks.push(test('bind generated identifier',`const b=pm.response.json();const v=b.${o.save.path};pm.expect(v).to.be.a('number').above(0);pm.environment.set('${o.save.alias}',String(v));`));
    const request={method:def[1],url:`{{baseUrl}}${url}`,header:[...(o.token===false?[]:[{key:'Authorization',value:`Bearer {{${o.token??'tokenADMIN'}}}`}]),...(o.body!==undefined?[{key:'Content-Type',value:'application/json'}]:[])],
      ...(o.body!==undefined?{body:{mode:'raw',raw:raw(o.body)}}:{}),...(o.file?{body:{mode:'formdata',formdata:[{key:'file',type:'file',src:`fixtures/lab19/${o.file}`,contentType:o.file.endsWith('.bin')?'application/octet-stream':'application/pdf'}]}}:{}),...(o.missingPart?{body:{mode:'formdata',formdata:[{key:'wrongPart',type:'text',value:'no file'}]}}:{})};
    suites[suite].push({id,name:`${id} ${suffix}`,description:`Issue #19 / implementation #40 / EP-${ep}. ${o.note??''}`,request,event:[{listen:'test',script:{type:'text/javascript',exec:checks}}]});
    cases.push({id,suite,endpoint:`EP-${ep}`,issue:40,expectedStatus:status,expectedText:o.text??null,category:o.category??'business',save:o.save??null,volatile:o.volatile??[],pdf:o.pdf?{fixture:o.pdf,bytes:binaries[o.pdf].length,sha256:hash(binaries[o.pdf]),requestAlias:o.id?.replace(/[{}]/g,'')}:null,note:o.note??''});
  }
  const guardBodies={167:{medRecordId:2140000002,labTestIds:['@lab']},170:{status:'SAMPLE_COLLECTED'},172:{resultData:'Synthetic guard'},176:{resultData:'Synthetic guard'}};
  for(const [ep]of labEndpoints){
    const allowed=role=>ep===167?['ADMIN','DOCTOR'].includes(role):[168].includes(ep)?['ADMIN','DOCTOR','TECHNICIAN'].includes(role):[170,174].includes(ep)?['ADMIN','TECHNICIAN'].includes(role):[172,176].includes(ep)?role==='TECHNICIAN':['ADMIN','DOCTOR','TECHNICIAN','PATIENT'].includes(role);
    for(const role of roles){
      const ok=allowed(role),list=[168,171].includes(ep),status=!ok?403:list||ep===174?200:404;
      add(ep,`role-${role}`,{token:`token${role}`,body:guardBodies[ep],...(ep===168?{url:'/api/lab-test-requests?size=1000&sort=labTestRequestId,asc'}:{}),...(ep===174?{id:'{{lPdfRole}}',file:'original.pdf'}:{}),...(ep===175?{id:'{{lPdfMissing}}'}:{}),status,type:ok&&ep===175?'empty':status<300?'json':'text',text:!ok?denied:status===404?(ep===167?'Medical Record not found with id: 2140000002':ep===176?'Lab Test Result not found with id: 2140000002':ep===173?'Lab Test Result not found for request id: 2140000002':ep===175?undefined:'Lab Test Request not found with id: 2140000002'):undefined,
        tests:ok&&list?[wrapper,...(ep===168?[pageShape]:[test('missing MR returns list',"pm.expect(pm.response.json().data).to.eql([]);")])]:ok&&ep===174?[wrapper,test('upload success',"pm.expect(pm.response.json().data).to.eql('Upload PDF thành công');")]:[],category:'role'});
    }
    add(ep,'anonymous',{token:false,body:guardBodies[ep],...(ep===174?{id:'{{lPdfRole}}',file:'original.pdf'}:{}),...(ep===175?{id:'{{lPdfMissing}}'}:{}),status:401,text:'Missing Authorization Bearer token',category:'role'});
  }
  const bodies={167:{medRecordId:'@lMR_create',labTestIds:['@lab']},170:{status:'SAMPLE_COLLECTED'},172:{resultData:'Synthetic result'},176:{resultData:'Synthetic result'}};
  for(const ep of [167,170,172,176]){
    const id=ep===170||ep===172?'{{lReq_flow_0}}':ep===176?'{{lResult_duplicate_0}}':undefined,token=ep===167?'tokenDOCTOR':'tokenTECHNICIAN';
    add(ep,'required',{id,token,body:{},status:400,type:'json',fields:ep===167?{medRecordId:'Medical Record ID is required',labTestIds:'At least one Lab Test must be selected'}:ep===170?{status:'Status is required'}:{resultData:'Result data is required'},category:'validation'});
    for(const [suffix,body]of [['malformed','{'],['wrong-type',ep===167?{...bodies[ep],medRecordId:'wrong'}:ep===170?{status:[]}:{resultData:[]}],['array-body',[]]])add(ep,suffix,{id,token,body,status:400,text:badBody,category:'parsing'});
    if([172,176].includes(ep))add(ep,'blank',{id,token,body:{resultData:'   '},status:400,type:'json',fields:{resultData:'Result data is required'},category:'validation'});
  }
  add(167,'empty-items',{token:'tokenDOCTOR',body:{medRecordId:'@lMR_create',labTestIds:[]},status:400,type:'json',fields:{labTestIds:'At least one Lab Test must be selected'}});
  add(167,'invalid-item-type',{token:'tokenDOCTOR',body:{medRecordId:'@lMR_create',labTestIds:['bad-id']},status:400,text:badBody});
  add(170,'invalid-enum',{id:'{{lReq_flow_0}}',token:'tokenTECHNICIAN',body:{status:'cancelled'},status:400,text:badBody});
  for(const [ep,url]of [[168,'/api/lab-test-requests?status=wrong'],[168,'/api/lab-test-requests?medRecordId=no-id'],[169,'/api/lab-test-requests/no-id'],[171,'/api/lab-test-requests/medical-record/no-id'],[175,'/api/lab-test-requests/no-id/download-pdf']])add(ep,'parse-'+url.replace(/\W/g,'-'),{url,status:500,prefix:true});
  for(const state of ['IN_PROGRESS','COMPLETED','LOCKED'])add(167,`state-${state}`,{token:'tokenDOCTOR',body:{medRecordId:`@mMR_request${state}`,labTestIds:['@lab']},status:400,text:'Requests can only be created while medical record is DRAFT'});
  add(169,'snapshot',{id:'{{lReq_snapshot_0}}',token:'tokenPATIENT',tests:[wrapper,requestShape,eq('totalPrice',11005.25),eq('note',null),eq('updatedAt',null),eq('paidAt',null),test('snapshot is not current catalog price',"const b=pm.response.json().data;pm.expect(b.items.map(i=>i.snapshotPrice)).to.eql([11000,5.25]);")]});
  const allRows=[...scenario('<bcrypt>'),...scenarioMedical19(),...scenarioLab19()];
  for(const [suffix,query,eligible]of [
    ['global','',allRows.filter(r=>r.table==='lab_test_request'&&r.values.payment_status==='PAID')],
    ['global-status','status=SAMPLE_COLLECTED',allRows.filter(r=>r.table==='lab_test_request'&&r.values.payment_status==='PAID'&&r.values.status==='SAMPLE_COLLECTED')],
    ['mr','medRecordId={{lMR_page}}',allRows.filter(r=>r.table==='lab_test_request'&&r.values.med_record_id?.ref==='lMR_page')],
    ['mr-status','medRecordId={{lMR_page}}&status=NOT_COLLECTED',allRows.filter(r=>r.table==='lab_test_request'&&r.values.med_record_id?.ref==='lMR_page'&&r.values.status==='NOT_COLLECTED')],
  ])add(168,`filter-${suffix}`,{url:`/api/lab-test-requests?${query}${query?'&':''}size=1000&sort=labTestRequestId,asc`,tests:[wrapper,pageShape,test('exact filtered IDs/count/order',`const p=pm.response.json().data;const ids=${JSON.stringify(eligible.map(r=>r.alias))}.map(x=>Number(pm.environment.get(x))).sort((a,b)=>a-b);pm.expect(p.content.map(r=>r.labTestRequestId)).to.eql(ids);pm.expect(p.totalElements).to.eql(ids.length);`)]});
  for(const [suffix,query,number,size,aliases]of [
    ['first','page=0&size=2&sort=labTestRequestId,asc',0,2,['lReq_page_0','lReq_page_1']],
    ['second','page=1&size=2&sort=labTestRequestId,asc',1,2,['lReq_page_2','lReq_page_3']],
    ['last','page=2&size=2&sort=labTestRequestId,asc',2,2,['lReq_page_4','lReq_page_5']],
    ['beyond','page=3&size=2&sort=labTestRequestId,asc',3,2,[]],
    ['negative-page','page=-1&size=2&sort=labTestRequestId,asc',0,2,['lReq_page_0','lReq_page_1']],
    ['descending','page=0&size=2&sort=labTestRequestId,desc',0,2,['lReq_page_5','lReq_page_4']],
  ])add(168,`page-${suffix}`,{url:`/api/lab-test-requests?medRecordId={{lMR_page}}&${query}`,tests:[wrapper,pageShape,test('page number/size/offset/total and deterministic content',`const p=pm.response.json().data;pm.expect(p.number).to.eql(${number});pm.expect(p.size).to.eql(${size});pm.expect(p.pageable.offset).to.eql(${number*size});pm.expect(p.totalElements).to.eql(6);pm.expect(p.totalPages).to.eql(3);pm.expect(p.content.map(r=>r.labTestRequestId)).to.eql(${JSON.stringify(aliases)}.map(x=>Number(pm.environment.get(x))));`)]});
  add(168,'repeated-sort',{url:'/api/lab-test-requests?medRecordId={{lMR_page}}&sort=createdAt,desc&sort=labTestRequestId,asc',tests:[wrapper,pageShape,test('repeated sort parameters retained',"pm.expect(pm.response.json().data.content.map(r=>r.labTestRequestId)).to.eql(['lReq_page_5','lReq_page_4','lReq_page_3','lReq_page_2','lReq_page_1','lReq_page_0'].map(x=>Number(pm.environment.get(x))));")]});
  add(168,'empty-page',{url:'/api/lab-test-requests?medRecordId=2140000002',tests:[wrapper,pageShape,test('empty Page',"const p=pm.response.json().data;pm.expect(p.content).to.eql([]);pm.expect(p.totalElements).to.eql(0);pm.expect(p.empty).to.eql(true);")]});
  add(168,'default-page',{url:'/api/lab-test-requests?medRecordId={{lMR_page}}',tests:[wrapper,pageShape,test('Spring default page and unsorted metadata',"const p=pm.response.json().data;pm.expect(p.number).to.eql(0);pm.expect(p.size).to.eql(20);pm.expect(p.sort).to.eql({empty:true,sorted:false,unsorted:true});pm.expect(p.totalElements).to.eql(6);")]});
  add(171,'mr-list-unpaid',{id:'{{lMR_page}}',token:'tokenPATIENT',tests:[wrapper,test('plain list includes unpaid and paid',"const b=pm.response.json().data;pm.expect(b).to.be.an('array').with.length(6);pm.expect(b.filter(r=>r.paymentStatus==='UNPAID')).to.have.length(3);pm.expect(b.filter(r=>r.paymentStatus==='PAID')).to.have.length(3);")]});
  for(const [suffix,body,text]of [['missing-item',{labTestIds:['@lab',2140000002]},'Lab Test not found with id: 2140000002'],['duplicate-items',{labTestIds:['@lab','@lab']},'Request violates database constraints. Please check unique fields, enum values and data types']])add(167,suffix,{token:'tokenDOCTOR',body:{medRecordId:'@lMR_rollback',...body},status:suffix==='missing-item'?404:400,text,note:'Rollback is checked in DB.'});
  // QUIRK-NEW LabTestRequestServiceImpl#createRequest / Oracle ORA-12899: generic 500, not Bean Validation or handleDataIntegrity 400.
  add(167,'note-db-limit',{token:'tokenDOCTOR',body:{medRecordId:'@lMR_rollback',note:'x'.repeat(501),labTestIds:['@lab']},status:500,prefix:true,note:'Live Java classifies the oversized unvalidated note via generic exception handler; preserve this observed quirk.'});
  add(167,'null-list-item',{token:'tokenDOCTOR',body:{medRecordId:'@lMR_rollback',labTestIds:[null]},status:500,prefix:true,note:'DTO list has no per-element @NotNull; repository rejects null ID through generic handler.'});
  add(167,'create-inactive-zero-decimal',{token:'tokenDOCTOR',body:{medRecordId:'@lMR_create',labTestIds:['@lLabInactive','@lLabZero','@lLabSecond'],note:null,ignored:'discard'},tests:[wrapper,requestShape,eq('totalPrice',1263),eq('status','NOT_COLLECTED'),eq('paymentStatus','UNPAID'),eq('note',null),eq('updatedAt',null),eq('paidAt',null),test('inactive is accepted and exact decimal/zero snapshots',"const b=pm.response.json().data;pm.expect(b.requestCode).to.match(/^LTR-[0-9A-F]{8}$/);pm.expect(b.items.map(i=>i.snapshotPrice)).to.eql([12.5,0,1250.5]);")],save:{alias:'lCreatedRequest',path:'data.labTestRequestId',pk:'lab_test_request_id'},volatile:['data.createdAt']});
  add(169,'created-read',{id:'{{lCreatedRequest}}',tests:[wrapper,requestShape,eq('totalPrice',1263)],volatile:['data.createdAt']});
  for(const ep of [170,172,176]){
    for(const [name,message,status]of [['Draft','Requests can only be updated after medical record payment is recorded',400],['Unpaid','Medical record must be fully paid before updating requests',400],['Partial','Medical record must be fully paid before updating requests',400],['Missing','Medical record payment record not found for id: {{mMR_statusMissing}}',404],['Completed','Requests can only be updated after medical record payment is recorded',400],['Locked','Requests can only be updated after medical record payment is recorded',400]]){
      const id=ep===176?`{{mResult_${name==='Draft'?'completeMixed':name==='Completed'?'completeCompleted':'billingMixed'}_lab}}`:`{{mReq_status${name}_lab}}`;
      // Result update needs actual existing results; focused state cases below use guaranteed fixtures.
      if(ep===176)continue;
      add(ep,`workflow-${name}`,{id,token:'tokenTECHNICIAN',body:ep===170?{status:'SAMPLE_COLLECTED'}:{resultData:'Rejected'},status,text:message});
    }
  }
  add(172,'sample-not-collected',{id:'{{lReq_flow_0}}',token:'tokenTECHNICIAN',body:{resultData:'Rejected'},status:400,text:'Sample must be collected before adding lab test result'});
  for(const status of ['NOT_COLLECTED','RESULT_AVAILABLE'])add(170,`manual-${status}`,{id:'{{lReq_flow_0}}',token:'tokenTECHNICIAN',body:{status},status:400,text:'Lab test request status can only be updated to SAMPLE_COLLECTED manually'});
  for(const suffix of ['collect','collect-noop'])add(170,suffix,{id:'{{lReq_flow_0}}',token:'tokenTECHNICIAN',body:{status:'SAMPLE_COLLECTED'},tests:[wrapper,requestShape,eq('status','SAMPLE_COLLECTED')],volatile:suffix==='collect-noop'?['data.updatedAt']:[]});
  add(172,'duplicate-409',{id:'{{lReq_duplicate_0}}',token:'tokenTECHNICIAN',body:{resultData:'Duplicate rejected'},status:409,text:'Result already exists for this request'});
  add(172,'result-with-service-pending',{id:'{{lReq_flow_0}}',token:'tokenTECHNICIAN',body:{resultData:'  Synthetic new result  ',ignored:'discard'},tests:[wrapper,resultShape,eq('resultData','  Synthetic new result  ')],save:{alias:'lCreatedResult',path:'data.labTestResultId',pk:'lab_test_result_id'},volatile:['data.resultDate']});
  add(173,'read-result',{id:'{{lReq_flow_0}}',token:'tokenPATIENT',tests:[wrapper,resultShape,eq('resultData','  Synthetic new result  '),test('remember persisted resultDate',"pm.environment.set('lPersistedDate',pm.response.json().data.resultDate);")],volatile:['data.resultDate']});
  add(172,'duplicate-after-result',{id:'{{lReq_flow_0}}',token:'tokenTECHNICIAN',body:{resultData:'Duplicate rejected'},status:409,text:'Result already exists for this request'});
  add(170,'cannot-change-result-available',{id:'{{lReq_flow_0}}',token:'tokenTECHNICIAN',body:{status:'SAMPLE_COLLECTED'},status:400,text:'Cannot update status of a RESULT_AVAILABLE request'});
  add(176,'edit-result',{id:'{{lCreatedResult}}',token:'tokenTECHNICIAN',body:{resultData:'R'.repeat(1100)},tests:[wrapper,resultShape,eq('resultData','R'.repeat(1100)),test('resultDate unchanged',"pm.expect(pm.response.json().data.resultDate).to.eql(pm.environment.get('lPersistedDate'));")],volatile:['data.resultDate']});
  add(173,'read-edited-result',{id:'{{lReq_flow_0}}',token:'tokenDOCTOR',tests:[wrapper,resultShape,eq('resultData','R'.repeat(1100)),test('resultDate remains unchanged',"pm.expect(pm.response.json().data.resultDate).to.eql(pm.environment.get('lPersistedDate'));")],volatile:['data.resultDate']});
  add(173,'request-exists-result-missing',{id:'{{lReq_missingResult_0}}',status:404,text:'Lab Test Result not found for request id: {{lReq_missingResult_0}}'});
  add(176,'existing-draft-result-blocked',{id:'{{mResult_completeMixed_lab}}',token:'tokenTECHNICIAN',body:{resultData:'Rejected'},status:400,text:'Requests can only be updated after medical record payment is recorded'});
  for(const [key,status,message]of [['editUnpaid',400,'Medical record must be fully paid before updating requests'],['editPartial',400,'Medical record must be fully paid before updating requests'],['editMissing',404,'Medical record payment record not found for id: {{lMR_editMissing}}'],['editLocked',400,'Requests can only be updated after medical record payment is recorded']])add(176,key,{id:`{{lResult_${key}_0}}`,token:'tokenTECHNICIAN',body:{resultData:'Rejected'},status,text:message});
  add(172,'auto-complete',{id:'{{lReq_auto_0}}',token:'tokenTECHNICIAN',body:{resultData:'Auto completed result'},tests:[wrapper,resultShape,eq('resultData','Auto completed result')],save:{alias:'lAutoResult',path:'data.labTestResultId',pk:'lab_test_result_id'},volatile:['data.resultDate']});
  add(176,'edit-after-auto',{id:'{{lAutoResult}}',token:'tokenTECHNICIAN',body:{resultData:'Rejected'},status:400,text:'Requests can only be updated after medical record payment is recorded'});
  add(172,'replay-after-auto-state-before-duplicate',{id:'{{lReq_auto_0}}',token:'tokenTECHNICIAN',body:{resultData:'Rejected'},status:400,text:'Requests can only be updated after medical record payment is recorded'});
  add(173,'read-after-auto',{id:'{{lReq_auto_0}}',token:'tokenPATIENT',tests:[wrapper,resultShape,eq('resultData','Auto completed result')],volatile:['data.resultDate']});
  const up=(suffix,id,file,o={})=>add(174,suffix,{id,file,token:'tokenTECHNICIAN',tests:[wrapper,test('exact upload payload',"pm.expect(pm.response.json().data).to.eql('Upload PDF thành công');")],...o});
  const down=(suffix,id,file)=>add(175,suffix,{id,type:'pdf',pdf:file,token:'tokenPATIENT'});
  add(175,'missing-file-empty-404',{id:'{{lPdfMissing}}',type:'empty',status:404});
  up('existing-request','{{lReq_page_0}}','original.pdf');down('download-existing','{{lReq_page_0}}','original.pdf');
  up('denied-overwrite','{{lReq_page_0}}','replacement.pdf',{token:'tokenPATIENT',status:403,text:denied,tests:[]});down('denied-upload-preserves-bytes','{{lReq_page_0}}','original.pdf');
  up('unknown-request','{{lPdfUnknown}}','original.pdf');down('download-unknown','{{lPdfUnknown}}','original.pdf');
  up('overwrite','{{lPdfUnknown}}','replacement.pdf');down('download-overwritten','{{lPdfUnknown}}','replacement.pdf');
  up('non-pdf-bytes-and-extension','{{lPdfBinary}}','not-pdf.bin');down('download-non-pdf-as-pdf','{{lPdfBinary}}','not-pdf.bin');
  up('empty-file','{{lPdfEmpty}}','empty.pdf');down('download-empty-file','{{lPdfEmpty}}','empty.pdf');
  add(174,'missing-multipart-file',{id:'{{lPdfUnknown}}',missingPart:true,token:'tokenTECHNICIAN',status:500,prefix:true});
  for(const [name,items]of Object.entries(suites))writeJson(path.join(root,'collections',`${name}.postman_collection.json`),{info:{name:`Issue 19 ${name}`,schema:'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',description:`Lab #40 contracts against Java ${baseline.commit}; #18 framework unchanged.`},event:[{listen:'prerequest',script:{type:'text/javascript',exec:["if(!/^http:\\/\\/(127\\.0\\.0\\.1|localhost):1801[89]$/.test(pm.environment.get('baseUrl')||''))throw new Error('Dedicated loopback required');",`if(pm.environment.get('l19FixtureVersion')!=='${labFixtureVersion}'||pm.environment.get('fixtureReady')!=='true')throw new Error('Seed Lab19 fixture first');`]}}],item:items});
  const manifest={baselineCommit:baseline.commit,fixtureExtension:labFixtureVersion,primaryEndpoints:labEndpoints.map(([n,method,p])=>({id:`EP-${n}`,method,path:p,issue:40})),primaryEndpointCount:10,cases,pdfFixtures:Object.fromEntries(Object.entries(binaries).map(([n,b])=>[n,{bytes:b.length,sha256:hash(b)}])),pdfIDs:labPdfIDs};
  writeJson(path.join(root,'lab-cases19.json'),manifest);
  fs.writeFileSync(path.join(root,'LAB_MATRIX19.md'),['# Issue #19 — LabTestRequest/Result + PDF matrix','',`Pinned Java ${baseline.commit}; 10 primary endpoints EP-167..EP-176.`,'','| Endpoint | Method/path | Issue | Case IDs |','|---|---|---|---|',...labEndpoints.map(([n,m,p])=>`| EP-${n} | ${m} \`${p}\` | #40 | ${cases.filter(c=>c.endpoint===`EP-${n}`).map(c=>c.id).join(', ')} |`),'','See lab-cases19.json for expected status/text, category, bindings, time whitelist and exact PDF hashes.',''].join('\n'));
  return {suites,manifest};
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','build-lab19.mjs')){const x=buildLab19();console.log(Object.entries(x.suites).map(([k,v])=>`${k}: ${v.length} cases`).join('; '));}

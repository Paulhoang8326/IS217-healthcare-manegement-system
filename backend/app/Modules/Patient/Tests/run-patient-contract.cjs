const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {createRequire} = require('node:module');
const deps = createRequire(path.resolve(__dirname, '../../../../../contract-tests/package.json'));
const newman = deps('newman');
const BASELINE = 'b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8';

function origin(value) {
    const url = new URL(value);
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.protocol !== 'http:' || url.pathname !== '/' || url.search || url.hash || url.username || url.password) throw Error('Only loopback test origins are allowed');
    return url.origin;
}
function jwt(role, secret, email, claims = {}) {
    const now = Math.floor(Date.now() / 1000);
    const input = Buffer.from(JSON.stringify({alg:'HS256'})).toString('base64url') + '.' + Buffer.from(JSON.stringify({sub:email,accountId:993737,roleName:role,iat:now,exp:now+3600,...claims})).toString('base64url');
    return input+'.'+crypto.createHmac('sha256',crypto.createHash('sha256').update(secret).digest()).update(input).digest('base64url');
}
function buildCases(f) {
    const cases = [];
    const a = f.aliases;
    const p = f.patient[0];
    const inactive = f.patient[1];
    const valid = {fullName:'Updated Patient'};
    const add = (name,method,url,role,status,body,expected,driverCategory) => cases.push({name,method,url,role,status,body,expected,driverCategory});
    const state = name => add('state '+name,'GET','?size=2000&sort=patientId,asc','ADMIN',200);
    state('initial');
    for (const suffix of ['', '?size=1&page=0&sort=patientId,asc', '?size=2&page=1&sort=patientId,asc', '?size=20&page=1&sort=patientId,asc', '?page=100&size=2', '?page=-1&size=0', '?size=2001', '?page=2147483648&size=x']) add('page '+(suffix||'default'),'GET',suffix,'ADMIN',200);
    for (const sort of ['fullName,asc','fullName,desc','fullName,asc,ignorecase','phone,asc','phone,desc','account.email,asc','accountEmail,desc','account_email,asc','AccountEmail,asc','account.role.roleName,desc','accountRoleRoleName,asc','dateOfBirth,asc','gender,desc','isActive,desc']) add('sort '+sort,'GET','?sort='+sort+'&sort=patientId,asc','ADMIN',200);
    for (const sort of ['medicalHistory,asc','medicalHistory,desc','medicalHistory,asc,ignorecase','MedicalHistory,desc','medicalHistory,desc,ignorecase']) add('CLOB sort '+sort,'GET','?sort='+sort,'ADMIN',500,undefined,undefined,'clob-sort');
    for (const sort of ['missing,asc','accountId,asc','full_name,asc','patientId,wat','account.email.missing,asc','%25xx']) add('invalid sort '+sort,'GET','?sort='+sort,'ADMIN',500);
    add('offset overflow','GET','?page=2147483647&size=2000','ADMIN',500);
    add('detail full DTO','GET','/'+p.patient_id,'ADMIN',200,undefined,{medicalHistory:'Tiền sử',dateOfBirth:'1980-02-03',isActive:1});
    add('detail walk in','GET','/'+f.patient[2].patient_id,'ADMIN',200,undefined,{accountId:null,email:null});
    for (const query of [' ID37-A ','ID37-A','090037001',' 090037001 ']) add('search exact '+JSON.stringify(query),'GET','/search?query='+encodeURIComponent(query),'ADMIN',200,undefined,{patientId:p.patient_id});
    for (const query of ['id37-a','ID37','Alpha','ID37-OFF','090037OFF','', '   ','\tID37-A\t']) add('search missing '+JSON.stringify(query),'GET','/search?query='+encodeURIComponent(query),'ADMIN',404);
    add('search multiple phone','GET','/search?query=090037DUP','ADMIN',500);
    add('search required missing','GET','/search','ADMIN',500);
    add('search query alias','GET','/search?query%5B%5D=ID37-A','ADMIN',200);
    add('search repeated comma binding','GET','/search?query=ID37-A&query=090037001','ADMIN',404);
    add('search scalar beats alias','GET','/search?query=ID37-A&query%5B%5D=missing','ADMIN',200);
    add('me active email not accountId','GET','/me','PATIENT',200,undefined,{patientId:p.patient_id});
    add('me inactive account and patient','GET','/me','inactiveMe',200,undefined,{patientId:inactive.patient_id,isActive:0});
    add('me missing','GET','/me','missingMe',404);
    add('me null email multiple optional joins','GET','/me','nullEmail',500);

    const operations = [
        ['list','GET','?sort=patientId,asc',undefined,['ADMIN','RECEPTIONIST'],200],
        ['detail','GET','/'+p.patient_id,undefined,['ADMIN','RECEPTIONIST','DOCTOR','PHARMACIST','TECHNICIAN'],200],
        ['me','GET','/me',undefined,['PATIENT'],200],
        ['updateMe','PUT','/me',valid,['PATIENT'],200],
        ['create','POST','',valid,['ADMIN','RECEPTIONIST'],201],
        ['update','PUT','/'+p.patient_id,valid,['ADMIN','RECEPTIONIST'],200],
        ['search','GET','/search?query=ID37-A',undefined,['ADMIN','RECEPTIONIST'],200],
        ['delete','DELETE','/{delete}',undefined,['ADMIN','RECEPTIONIST'],204],
    ];
    for (const [op,method,url,body,allowed,success] of operations) {
        for (const [index,role] of ['ADMIN','RECEPTIONIST','DOCTOR','PATIENT','TECHNICIAN','PHARMACIST','ACCOUNTANT','NURSE','none','invalid'].entries()) {
            const status = ['none','invalid'].includes(role)?401:role==='ADMIN'&&['me','updateMe'].includes(op)?404:allowed.includes(role)?success:403;
            add('role '+op+' '+role,method,url.replace('{delete}',f.patient[8+index].patient_id),role,status,body);
        }
    }
    state('after role matrix');
    for (const [method,url,role] of [['POST','','ADMIN'],['PUT','/'+p.patient_id,'ADMIN'],['PUT','/me','PATIENT']]) {
        for (const raw of ['{','','null','[]','true','{"fullName":{}}','{"fullName":"Valid","accountId":[]}','{"fullName":"Valid","dateOfBirth":"2026-02-30"}']) add('parse '+method+' '+url+' '+JSON.stringify(raw),method,url,role,400,raw);
        for (const patch of [{fullName:null},{fullName:'   '},{gender:'INVALID'},{gender:' male '},{dateOfBirth:'2099-01-01'}]) add('validation '+method+' '+url+' '+JSON.stringify(patch),method,url,role,400,{...valid,...patch});
        add('body before method security '+method+' '+url,method,url,'NURSE',400,'{');
    }
    for (const method of ['GET','PUT','DELETE']) {
        add('invalid path '+method,method,'/not-a-long','PATIENT',500,method==='PUT'?'{':undefined);
        for (const id of [999999,inactive.patient_id]) add('not found '+method+' '+id,method,'/'+id,'ADMIN',404,method==='PUT'?valid:undefined);
    }
    for (const [name,body,status] of [
        ['missing account',{accountId:999999},404],
        ['inactive account before identity',{accountId:a.unlinkedInactive,identityNum:'ID37-OFF'},404],
        ['linked inactive patient',{accountId:a.inactiveMe},404],
        ['already linked',{accountId:a.me,identityNum:'ID37-OFF'},409],
        ['duplicate inactive identity',{identityNum:'ID37-OFF'},409],
        ['blank duplicate identity',{identityNum:'   '},409],
    ]) add('create '+name,'POST','','ADMIN',status,{...valid,...body});
    state('after rejected creates');
    add('create walk in full DTO','POST','','RECEPTIONIST',201,{fullName:' Walk-in New ',gender:'female',dateOfBirth:'1980-03-04',phone:'007',address:' Địa chỉ ',identityNum:'ID37-NEW-WALK',medicalHistory:'Mới',allergy:'Dị ứng',isActive:0},{accountId:null,email:null,isActive:1,gender:'FEMALE',fullName:' Walk-in New '});
    add('create linked full DTO','POST','','ADMIN',201,{...valid,accountId:a.free0,identityNum:'ID37-NEW-LINKED'},{accountId:a.free0,isActive:1});
    add('create same linked account again','POST','','ADMIN',409,{...valid,accountId:a.free0,identityNum:'ID37-UNUSED'});
    add('create empty identity','POST','','ADMIN',201,{...valid,identityNum:''},{identityNum:''});
    for (const [url,role,message] of [['/'+p.patient_id,'ADMIN','Số CCCD đã tồn tại: ID37-OFF'],['/me','PATIENT','Identity number already exists: ID37-OFF']]) add('duplicate update '+url,'PUT',url,role,409,{fullName:'Rejected',identityNum:'ID37-OFF'},message);
    state('after duplicate rollback');
    add('update partial null and ignored account','PUT','/'+p.patient_id,'ADMIN',200,{...valid,phone:null,medicalHistory:null,accountId:999999,isActive:0},{phone:' 090037001 ',medicalHistory:'Tiền sử',accountId:a.me,isActive:1});
    add('update inactive me','PUT','/me','inactiveMe',200,{fullName:'Inactive edited',accountId:a.free1,phone:'inactive phone',isActive:1},{accountId:a.inactiveMe,isActive:0});
    add('me blank duplicate goes DB constraint','PUT','/me','PATIENT',400,{...valid,identityNum:'   '});
    add('update blank duplicate goes business conflict','PUT','/'+p.patient_id,'ADMIN',409,{...valid,identityNum:'   '});
    add('update clears empty fields in response','PUT','/'+p.patient_id,'ADMIN',200,{...valid,identityNum:'',phone:'',address:''},{identityNum:'',phone:'',address:''});
    add('detail sees persisted empty as null','GET','/'+p.patient_id,'ADMIN',200,undefined,{identityNum:null,phone:null,address:null});
    for (const [method,url,role] of [['POST','','ADMIN'],['PUT','/'+p.patient_id,'ADMIN'],['PUT','/me','PATIENT']]) add('data too long '+method+' '+url,method,url,role,500,{fullName:'X'.repeat(201)},undefined,'data-too-long');
    state('after length rollback');
    add('delete active','DELETE','/'+p.patient_id,'RECEPTIONIST',204);
    add('repeat delete inactive','DELETE','/'+p.patient_id,'ADMIN',404);
    add('detail deleted','GET','/'+p.patient_id,'ADMIN',404);
    add('me reads deleted patient','GET','/me','PATIENT',200,undefined,{isActive:0,accountId:a.me});
    state('final');
    return cases;
}
function collection(cases) {
    return {info:{name:'Issue 37 - all 8 Patient endpoints',schema:'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'},item:cases.map(c=>{
        const headers=c.role==='none'?[]:[{key:'Authorization',value:c.role==='invalid'?'Bearer invalid':'Bearer {{token_'+c.role+'}}'}];
        const request={method:c.method,url:'{{baseUrl}}/api/patients'+c.url,header:headers};
        if(c.body!==undefined){headers.push({key:'Content-Type',value:'application/json'});request.body={mode:'raw',raw:typeof c.body==='string'?c.body:JSON.stringify(c.body)};}
        const tests=[`pm.test('HTTP ${c.status}',()=>pm.response.to.have.status(${c.status}));`];
        if(c.expected!==undefined){if(typeof c.expected==='string')tests.push(`pm.test('exact message',()=>pm.expect(pm.response.text()).to.eql(${JSON.stringify(c.expected)}));`);else for(const [key,value]of Object.entries(c.expected))tests.push(`pm.test(${JSON.stringify(key)},()=>pm.expect(pm.response.json()[${JSON.stringify(key)}]).to.eql(${JSON.stringify(value)}));`);}
        tests.push('if(pm.response.code===204)pm.test("empty 204",()=>pm.expect(pm.response.text()).to.eql(""));');
        tests.push('if([200,201].includes(pm.response.code)){const b=pm.response.json();const rows=Array.isArray(b.content)?b.content:[b];pm.test("complete PatientResponse",()=>{for(const p of rows){pm.expect(p).to.have.all.keys("patientId","accountId","email","fullName","gender","dateOfBirth","phone","address","identityNum","medicalHistory","allergy","isActive");pm.expect(p.patientId).to.be.a("number");pm.expect(p.isActive).to.be.a("number");if(p.dateOfBirth!==null)pm.expect(p.dateOfBirth).to.match(/^\\d{4}-\\d{2}-\\d{2}$/);}});}');
        return {name:c.name,request,event:[{listen:'test',script:{type:'text/javascript',exec:tests}}]};
    })};
}
function compare(c,j,p) {
    if(!j||!p)return {match:'missing'};
    try{
        assert.deepStrictEqual({status:p.status,contentType:p.contentType,body:p.body},{status:j.status,contentType:j.contentType,body:j.body});
        if(typeof j.body==='string')assert.equal(p.bodyBase64,j.bodyBase64);
        return {match:'strict'};
    }catch{}
    // Native diagnostics may differ only for the explicitly declared, observed DB error categories.
    if(j.status!==500||p.status!==500||j.contentType!=='text/plain;charset=UTF-8'||p.contentType!==j.contentType||typeof j.body!=='string'||typeof p.body!=='string')return {match:'mismatch'};
    if(c.driverCategory==='data-too-long'&&j.body.startsWith('An unexpected error occurred: ')&&j.body.includes('ORA-12899:')&&p.body.startsWith('An unexpected error occurred: ')&&/Data too long for column/.test(p.body)&&/22001|1406/.test(p.body))return {match:'driver-diagnostic',category:c.driverCategory};
    if(c.driverCategory==='clob-sort'&&j.body.startsWith('An unexpected error occurred: ')&&(/ORA-00932:/.test(j.body)||(/FunctionArgumentException: Parameter 1 of function 'upper\(\)' has type 'STRING'/.test(j.body)&&/mapped to 'CLOB'/.test(j.body)))&&p.body==='An unexpected error occurred: Cannot sort Patient.medicalHistory: ORDER BY on CLOB is not supported by the Java Oracle baseline')return {match:'driver-diagnostic',category:c.driverCategory};
    return {match:'mismatch'};
}
async function run(cases,url,secret,f,directory,label) {
    const values=[{key:'baseUrl',value:origin(url)}];
    for(const role of ['ADMIN','RECEPTIONIST','DOCTOR','PATIENT','TECHNICIAN','PHARMACIST','ACCOUNTANT','NURSE','inactiveMe','missingMe','nullEmail']){
        const email=role==='PATIENT'?'me@ct37.test':role==='inactiveMe'?'inactiveMe@ct37.test':role==='nullEmail'?null:'actor-'+role+'@ct37.test';
        values.push({key:'token_'+role,value:jwt(['inactiveMe','missingMe','nullEmail'].includes(role)?'PATIENT':role,secret,email)});
    }
    const responses={};const events=path.join(directory,label+'.events.jsonl');fs.writeFileSync(events,'');
    const summary=await new Promise((resolve,reject)=>newman.run({collection:collection(cases),environment:{values},reporters:[],timeoutRequest:20000},(e,s)=>e?reject(e):resolve(s)).on('request',(error,args)=>{
        if(error)return;const raw=args.response.stream;let body=raw.toString();try{body=JSON.parse(body);}catch{}
        const r={status:args.response.code,contentType:args.response.headers.get('Content-Type'),body,bodyBase64:raw.toString('base64')};responses[args.item.name]=r;fs.appendFileSync(events,JSON.stringify({case:args.item.name,...r})+'\n');
    }));
    return {responses,requests:summary.run.stats.requests.total,assertions:summary.run.stats.assertions.total,failures:summary.run.failures.map(f=>({case:f.source?.name,message:f.error.message}))};
}
async function main(){
    const fixturePath=process.env.PATIENT_CONTRACT_FIXTURE,secret=process.env.PATIENT_CONTRACT_JWT_SECRET,directory=process.env.PATIENT_CONTRACT_REPORT_DIR;
    if(!fixturePath||!secret||!directory)throw Error('Set PATIENT_CONTRACT_FIXTURE, PATIENT_CONTRACT_JWT_SECRET and PATIENT_CONTRACT_REPORT_DIR');
    const f=JSON.parse(fs.readFileSync(fixturePath));const cases=buildCases(f);fs.mkdirSync(directory,{recursive:true});
    fs.writeFileSync(path.join(directory,'patient.postman_collection.json'),JSON.stringify(collection(cases),null,2));
    const j=await run(cases,process.env.PATIENT_CONTRACT_JAVA_URL||'http://127.0.0.1:18038',secret,f,directory,'java');
    const p=await run(cases,process.env.PATIENT_CONTRACT_PHP_URL||'http://127.0.0.1:18039',secret,f,directory,'php');
    const differences=[],equivalences=[];let strict=0;
    for(const c of cases){const result=compare(c,j.responses[c.name],p.responses[c.name]);if(result.match==='strict')strict++;else if(result.match==='driver-diagnostic')equivalences.push({case:c.name,...result,java:j.responses[c.name],php:p.responses[c.name]});else differences.push({case:c.name,java:j.responses[c.name],php:p.responses[c.name]});}
    const report={baseline:BASELINE,total:cases.length,strictMatched:strict,driverEquivalences:equivalences,unresolvedDifferences:differences,java:{requests:j.requests,assertions:j.assertions,failures:j.failures},php:{requests:p.requests,assertions:p.assertions,failures:p.failures}};
    for(const [name,value]of Object.entries({java:j.responses,php:p.responses,report}))fs.writeFileSync(path.join(directory,name+'.json'),JSON.stringify(value,null,2));
    console.log(JSON.stringify({...report,driverEquivalences:equivalences.map(x=>x.case),unresolvedDifferences:differences.map(x=>({case:x.case,javaStatus:x.java?.status,phpStatus:x.php?.status}))},null,2));
    if(differences.length||j.failures.length||p.failures.length)process.exitCode=1;
}
module.exports={buildCases,compare};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});

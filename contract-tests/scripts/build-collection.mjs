import path from 'node:path';
import fs from 'node:fs';
import { root, writeJson, baseline, readJson } from './common.mjs';
import { roles, scenario } from '../fixtures/scenario.mjs';

export function collection(probes = false) {
  const smoke = probes === 'smoke';
  const google=readJson(path.join(root,'fixtures/google-cases.json'));
  const items = [];
  function add(id, name, method, url, options = {}) {
    const checks = [
      `pm.test('status', function () { pm.expect(pm.response.code).to.eql(${options.status ?? 200}); });`,
    ];
    if (options.type) checks.push(`pm.test('Content-Type', function () { pm.expect(pm.response.headers.get('Content-Type')).to.match(${options.type === 'json' ? '/^application\\/json(?:;|$)/i' : options.type === 'html' ? '/^text\\/html(?:;|$)/i' : options.type === 'pdf' ? '/^application\\/pdf(?:;|$)/i' : '/^text\\/plain(?:;|$)/i'}); });`);
    if (options.text) checks.push(`pm.test('exact error message', function () { pm.expect(pm.response.text()).to.eql(${JSON.stringify(options.text)}); });`);
    checks.push(...(options.tests ?? []));
    items.push({ name: `${id} ${name}`, id,
      description: options.description ?? 'Issue #18 bootstrap probe; not full endpoint acceptance.',
      request: { method, url: `{{baseUrl}}${url}`, header: [
        ...(options.token ? [{ key: 'Authorization', value: `Bearer {{${options.token}}}` }] : []),
        ...(options.header ?? []),
        ...(options.body !== undefined ? [{ key: 'Content-Type', value: 'application/json' }] : []),
      ], ...(options.body !== undefined ? { body: { mode: 'raw', raw: options.body } } : {}), ...(options.file ? {body:{mode:'formdata',formdata:[{key:'file',type:'file',src:'fixtures/probe.pdf'}]}} : {}) },
      event: [{ listen: 'test', script: { type: 'text/javascript', exec: checks } }],
    });
  }
  add('BOOT-01', 'fixture identity', 'GET', '/api/doctor-schedules/{{schedule}}', { token: 'tokenADMIN', type: 'json', tests: [
    "pm.test('seeded fixture identity', function () { const b=pm.response.json(); pm.expect(b.note).to.eql('contract18-v2'); pm.expect(b.doctorId).to.eql(Number(pm.environment.get('doctor'))); pm.expect(b.scheduleDate).to.eql(pm.environment.get('fixtureDate')); });",
    "pm.test('null keys and numeric types', function () { const b=pm.response.json(); pm.expect(b).to.have.property('updatedAt', null); pm.expect(b.currentBookingCount).to.be.a('number'); pm.expect(b.doctorScheduleId).to.be.a('number'); pm.expect(b.createdAt).to.match(/^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,9})?$/); });",
  ] });
  add('AUTH-01', 'missing token', 'GET', '/api/doctor-schedules', { status: 401, type: 'text', text: 'Missing Authorization Bearer token' });
  add('AUTH-02', 'wrong authorization scheme', 'GET', '/api/doctor-schedules', { header: [{ key: 'Authorization', value: 'Basic contract18' }], status: 401, type: 'text', text: 'Authorization header must start with Bearer' });
  add('AUTH-03', 'expired token', 'GET', '/api/doctor-schedules', { token: 'tokenExpired', status: 401, type: 'text', text: 'Invalid or expired token' });
  add('AUTH-04', 'missing accountId claim', 'GET', '/api/doctor-schedules', { token: 'tokenMissingAccountId', status: 401, type: 'text', tests: ["pm.test('claim failure', function () { pm.expect(pm.response.text()).to.include('Cannot read authentication data from token: '); });"] });
  for (const role of roles) add(`ROLE-${role}`, `seven-role matrix: ${role}`, 'GET', '/api/doctor-schedules?doctorId={{doctor}}', {
    token: `token${role}`, status: ['ADMIN', 'DOCTOR', 'PATIENT', 'RECEPTIONIST'].includes(role) ? 200 : 403,
    type: ['ADMIN', 'DOCTOR', 'PATIENT', 'RECEPTIONIST'].includes(role) ? 'json' : 'text',
    ...(!['ADMIN', 'DOCTOR', 'PATIENT', 'RECEPTIONIST'].includes(role) ? { text: 'You do not have permission to perform this action' } : {}),
  });
  // Valid DTO is essential: Spring validates the body before invoking method authorization.
  const validSchedule = '{"doctorId":{{doctor}},"roomId":{{room}},"scheduleDate":"{{fixtureDate}}","shift":"MORNING","maxCapacity":20}';
  for (const token of ['tokenNoRoleDB', 'tokenDBOverridesRole', 'tokenClaimFallback']) add(`CLAIM-${token}`, 'DB role / claim fallback', 'POST', '/api/doctor-schedules', { token, body: validSchedule, status: 403, type: 'text', text: 'You do not have permission to perform this action' });
  for (const token of ['tokenNoRoleDB', 'tokenDBOverridesRole', 'tokenClaimFallback']) add(`READ-${token}`, 'DB role / claim fallback can read', 'GET', '/api/doctor-schedules?doctorId={{doctor}}', { token, type: 'json' });
  add('CLAIM-no-role-no-db', 'no role fallback', 'GET', '/api/doctor-schedules', { token: 'tokenNoRoleNoDB', status: 403, type: 'text', text: 'You do not have permission to perform this action' });
  add('BODY-01', 'malformed body precedes validation', 'POST', '/api/doctor-schedules', { token: 'tokenADMIN', body: '{"doctorId":', status: 400, type: 'text', text: 'Invalid request body. Please check JSON syntax and date format yyyy-MM-dd' });
  add('BODY-02', 'wrong numeric body type', 'POST', '/api/doctor-schedules', { token: 'tokenADMIN', body: '{"doctorId":"wrong"}', status: 400, type: 'text', text: 'Invalid request body. Please check JSON syntax and date format yyyy-MM-dd' });
  add('BODY-03', 'Bean Validation field map', 'POST', '/api/doctor-schedules', { token: 'tokenADMIN', body: '{}', status: 400, type: 'json', tests: [
    "pm.test('validation fields and messages', function () { pm.expect(pm.response.json()).to.eql({ doctorId:'Bác sĩ không được để trống', roomId:'Phòng không được để trống', scheduleDate:'Ngày làm việc không được để trống', shift:'Ca làm việc không được để trống', maxCapacity:'Sức chứa tối đa không được để trống' }); });",
  ] });
  // Valid DTO reaches the role guard, then deliberately fails on a nonexistent patient.
  const walkInGuard='{"patientId":2140000002,"doctorScheduleId":{{schedule}},"receivedAmount":150000,"initialSymptoms":"Synthetic","visitReason":"Guard probe"}';
  add('ADMIN-receptionist', 'ADMIN inherits RECEPTIONIST after valid DTO', 'POST', '/api/appointments/walk-in', { token: 'tokenADMIN', body: walkInGuard, status: 404, type: 'text',text:'Patient not found with id: 2140000002' });
  add('ADMIN-doctor','ADMIN inherits DOCTOR','GET','/api/doctors/me',{token:'tokenADMIN',status:404,type:'text',tests:["pm.test('business lookup reached',()=>pm.expect(pm.response.text()).to.include('admin@contract18.test'));" ]});
  add('ADMIN-accountant','ADMIN inherits ACCOUNTANT','GET','/api/accountants/me',{token:'tokenADMIN',status:500,type:'text',text:'An unexpected error occurred: Accountant not found with email: admin@contract18.test'});
  add('ADMIN-patient','ADMIN inherits PATIENT','GET','/api/patients/me',{token:'tokenADMIN',status:404,type:'text',tests:["pm.test('business lookup reached',()=>pm.expect(pm.response.text()).to.include('admin@contract18.test'));" ]});
  for(const [role,url]of [['DOCTOR','/api/doctors/me'],['ACCOUNTANT','/api/accountants/me'],['PATIENT','/api/patients/me']])add(`DENY-${role}`,'unrelated role cannot cross guard','GET',url,{token:'tokenPHARMACIST',status:403,type:'text'});
  add('PUBLIC-webhook', 'public webhook reaches secret validation', 'POST', '/api/appointments/sepay/webhook', { body: '{}', status: 400, type: 'text', text: 'Invalid SePay webhook secret' });
  add('PUBLIC-options', 'CORS preflight', 'OPTIONS', '/api/doctor-schedules', { status: 200, header: [{ key: 'Origin', value: 'http://localhost:3000' }, { key: 'Access-Control-Request-Method', value: 'GET' }] });
  if (probes && !smoke) {
    items.length = 0;
    add('PROBE-doctor-boolean', 'Jackson boolean key', 'GET', '/api/doctors/{{doctor}}', { token: 'tokenADMIN', type: 'json', tests: [
      "pm.test('Jackson key pinned from live Java baseline', function () { const b=pm.response.json(); pm.expect(b).to.have.property('active',true); pm.expect(b).not.to.have.property('isActive'); });",
    ] });
    add('PROBE-doctor-reactivation', 'readOnly getById with inactive doctor', 'GET', '/api/doctors/{{doctorInactive}}', { token: 'tokenADMIN', type: 'json' });
    add('PROBE-fraction', 'LocalDateTime fraction from fixed fixture', 'GET', '/api/doctor-schedules/{{schedule}}', { token: 'tokenADMIN', type: 'json' });
    add('PROBE-nested','nested request, items, nulls and JSON numbers','GET','/api/lab-test-requests/{{labRequest2}}',{token:'tokenTECHNICIAN',type:'json',tests:[
      "pm.test('exact nested keys',()=>{const b=pm.response.json();pm.expect(b).to.have.all.keys('success','message','data');pm.expect(b.data).to.have.all.keys('labTestRequestId','medRecordId','requestCode','status','paymentStatus','totalPrice','note','createdAt','updatedAt','paidAt','patientName','items');pm.expect(b.data.note).to.eql(null);pm.expect(b.data.updatedAt).to.eql(null);pm.expect(b.data.totalPrice).to.be.a('number');pm.expect(b.data.items).to.have.length(1);pm.expect(b.data.items[0]).to.have.all.keys('labTestId','labTestName','snapshotPrice');pm.expect(b.data.items[0].snapshotPrice).to.eql(30000);});"
    ]});
    add('GOOGLE-empty','controlled Google DTO rejection','POST','/api/auth/google',{body:JSON.stringify({idToken:google.empty.idToken}),status:google.empty.expectedStatus,type:'json',tests:["pm.test('Google field validation',()=>pm.expect(pm.response.json()).to.have.property('idToken'));" ]});
    add('GOOGLE-malformed','controlled malformed token, no external OAuth','POST','/api/auth/google',{body:JSON.stringify({idToken:google.malformed.idToken}),status:google.malformed.expectedStatus,type:'text',tests:["pm.test('Google verification rejected',()=>pm.expect(pm.response.text()).to.include('Google token'));" ]});
    add('PROBE-change-password', 'anonymous method guard with valid DTO', 'POST', '/api/auth/change-password', { body: '{"oldPassword":"Oldpass123!","newPassword":"Newpass123!","confirmNewPassword":"Newpass123!"}', status: 403, type: 'text' });
    add('PROBE-change-password-empty', 'validation precedes anonymous method guard', 'POST', '/api/auth/change-password', { body: '{}', status: 400, type: 'json' });
    add('PROBE-query-conversion', 'query conversion exception', 'GET', '/api/doctor-schedules?date=not-a-date', { token: 'tokenADMIN', status: 500, type: 'text' });
    add('PROBE-path-conversion', 'path conversion exception', 'GET', '/api/doctor-schedules/not-a-number', { token: 'tokenADMIN', status: 500, type: 'text' });
    add('PROBE-missing-query', 'missing required query parameter', 'GET', '/api/auth/register/verification-email', { status: 500, type: 'text' });
    for (const [id, url] of [['mr', '/api/medical-records'], ['pr', '/api/prescriptions'], ['payment', '/api/payment-records']])
      add(`PROBE-admin-${id}`, 'ADMIN without patient profile', 'GET', url, { token: 'tokenADMIN', status: 404, type: 'text', text: 'Patient profile not found for account: admin@contract18.test' });
    for (const [id, url] of [['technician', '/api/technicians/me'], ['pharmacist', '/api/pharmacists/me']])
      add(`PROBE-admin-no-${id}`, 'ADMIN authority excludes role', 'GET', url, { token: 'tokenADMIN', status: 403, type: 'text', text: 'You do not have permission to perform this action' });
    for (const owner of ['medical-records', 'prescriptions']) add(`PROBE-public-${owner}`, 'public Payment webhook', 'POST', `/api/payment-records/${owner}/sepay/webhook`, { body: '{}', status: 400, type: 'text' });
  }
  if(smoke) {
    items.length=0;
    add('SMOKE-login','BCrypt and JWT semantic fixture smoke','POST','/api/auth/login',{body:'{"email":"doctor@contract18.test","password":"{{fixturePassword}}"}',type:'json',tests:["pm.test('Auth response shape',()=>{pm.expect(pm.response.json()).to.have.all.keys('accessToken','role');pm.expect(pm.response.json().role).to.eql('DOCTOR');});"]});
    add('SMOKE-html','synthetic email verification HTML','GET','/api/auth/register/verification-email?token={{tokenVerification}}',{status:200,type:'html',header:[{key:'Accept',value:'text/html'}],tests:["pm.test('HTML document',()=>pm.expect(pm.response.text()).to.include('<!DOCTYPE html>'));" ]});
    add('SMOKE-pdf-upload','synthetic PDF upload','POST','/api/lab-test-requests/{{labRequest2}}/upload-pdf',{token:'tokenTECHNICIAN',file:true,type:'json'});
    add('SMOKE-pdf-download','PDF bytes and headers','GET','/api/lab-test-requests/{{labRequest2}}/download-pdf',{token:'tokenTECHNICIAN',type:'pdf',tests:["pm.test('PDF signature',()=>pm.expect(pm.response.text().slice(0,5)).to.eql('%PDF-'));" ]});
    const webhook='{ "id":180018,"gateway":"SEPAY","content":"APT-CT180001","transferType":"in","accountNumber":"001800180018","transferAmount":150000,"transactionDate":"2026-12-01T10:20:30+07:00" }';
    for(const id of ['SMOKE-sepay','SMOKE-sepay-duplicate']) add(id,'synthetic SePay callback (no bank transfer)','POST','/api/appointments/sepay/webhook',{body:webhook,header:[{key:'X-Secret-Key',value:'{{webhookSecret}}'}],type:'json',tests:["pm.test('fixture appointment',()=>pm.expect(pm.response.json().appointmentId).to.eql(Number(pm.environment.get('appointmentonline'))));"]});
  }
  return { info: { name: smoke ? 'Issue 18 controlled smoke' : probes ? 'Issue 18 runtime probes' : 'Issue 18 bootstrap', description: `Baseline ${baseline.commit}; synthetic fixture ${baseline.fixtureVersion}. Full collections: #19/#20.`, schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
    event: [{ listen: 'prerequest', script: { type: 'text/javascript', exec: [
      "if (!/^https?:\\/\\/(127\\.0\\.0\\.1|localhost|\\[::1\\])(?::\\d+)?$/.test(pm.environment.get('baseUrl') || '')) throw new Error('Loopback test origin required');",
      `if (pm.environment.get('fixtureVersion') !== '${baseline.fixtureVersion}' || pm.environment.get('fixtureReady') !== 'true') throw new Error('Seed fixture first');`,
    ] } }], item: items };
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.join(root, 'scripts', 'build-collection.mjs')) {
  let pdf='%PDF-1.4\n'; const offsets=[0];
  for(const [i,obj] of ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>'].entries()) {offsets.push(Buffer.byteLength(pdf));pdf+=`${i+1} 0 obj\n${obj}\nendobj\n`;}
  const xref=Buffer.byteLength(pdf);pdf+='xref\n0 4\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  fs.writeFileSync(path.join(root,'fixtures','probe.pdf'),pdf);
  writeJson(path.join(root, 'collections', 'bootstrap.postman_collection.json'), collection());
  writeJson(path.join(root, 'collections', 'runtime-probes.postman_collection.json'), collection(true));
  writeJson(path.join(root, 'collections', 'controlled-smoke.postman_collection.json'), collection('smoke'));
  const idRules = prefix => Object.entries({ doctorScheduleId: ['schedule', 'scheduleLastSlot'], doctorId: ['doctor'], specialtyId: ['specialtyActive'], roomId: ['room'], branchId: ['branch'] })
    .map(([key, aliases]) => ({ path: `${prefix}/${key}`, kind: 'fixtureId', aliases }));
  const cases = { 'BOOT-01': idRules('/body'), 'PROBE-fraction': idRules('/body') };
  cases['SMOKE-login']=[{path:'/body/accessToken',kind:'jwt',ttlSeconds:3600,clockSkewSeconds:30,claims:{sub:'doctor@contract18.test',roleName:'DOCTOR'},accountAlias:'accountDOCTOR'}];
  cases['PROBE-nested']=[{path:'/body/data/labTestRequestId',kind:'fixtureId',aliases:['labRequest2']},{path:'/body/data/medRecordId',kind:'fixtureId',aliases:['recordcompleted']},{path:'/body/data/items/*/labTestId',kind:'fixtureId',aliases:['lab']}];
  for(const id of ['SMOKE-sepay','SMOKE-sepay-duplicate'])cases[id]=[{path:'/body/appointmentId',kind:'fixtureId',aliases:['appointmentonline']}];
  cases['SMOKE-pdf-download']=[{path:'/headers/content-disposition',kind:'fixtureFilename',aliases:['labRequest2']}];
  for(const [id,doctorAlias,accountAlias] of [['PROBE-doctor-boolean','doctor','accountDOCTOR'],['PROBE-doctor-reactivation','doctorInactive','inactiveAccount']]) cases[id]=[
    {path:'/body/doctorId',kind:'fixtureId',aliases:[doctorAlias]}, {path:'/body/accountId',kind:'fixtureId',aliases:[accountAlias]}, {path:'/body/specialtyId',kind:'fixtureId',aliases:['specialtyActive']},
  ];
  for (const id of ['ROLE-ADMIN', 'ROLE-DOCTOR', 'ROLE-PATIENT', 'ROLE-RECEPTIONIST', 'READ-tokenNoRoleDB', 'READ-tokenDBOverridesRole', 'READ-tokenClaimFallback']) cases[id] = idRules('/body/*');
  writeJson(path.join(root, 'normalization.json'), { baselineCommit: baseline.commit, description: 'Only enumerated numeric fixture IDs are replaced by aliases. Status, headers, nulls, keys, array order, business numbers and timestamp precision remain exact.', cases });
  const aliases = scenario('<bcrypt>').filter(x => x.pk).map(x => x.alias);
  for (const target of ['java', 'local']) {
    const values = { baseUrl: `http://127.0.0.1:${target === 'java' ? 18019 : 18018}`, target, baselineCommit: baseline.commit, fixtureVersion: baseline.fixtureVersion, fixtureReady: 'false', fixtureDate: '2032-01-15',
      ...Object.fromEntries(aliases.map(alias => [alias, ''])), ...Object.fromEntries([...roles.map(role => `token${role}`), 'tokenNoRoleDB', 'tokenDBOverridesRole', 'tokenClaimFallback', 'tokenNoRoleNoDB', 'tokenMissingAccountId', 'tokenExpired', 'tokenVerification', 'fixturePassword', 'webhookSecret'].map(key => [key, ''])) };
    writeJson(path.join(root, 'env', `${target}.example.json`), { name: `Contract18 ${target} TEMPLATE (seed before running)`, _postman_variable_scope: 'environment', values: Object.entries(values).map(([key, value]) => ({ key, value, enabled: true, type: /token|secret|password/i.test(key) ? 'secret' : 'default' })) });
  }
  console.log('Built bootstrap, runtime probes, explicit normalization policy and empty env templates.');
}

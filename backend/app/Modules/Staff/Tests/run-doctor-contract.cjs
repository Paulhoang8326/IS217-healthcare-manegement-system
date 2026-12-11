const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {createRequire} = require('node:module');
const deps = createRequire(path.resolve(__dirname, '../../../../../contract-tests/package.json'));
const newman = deps('newman');
const {compareDoctorResponse} = require('./compare-doctor-contract.cjs');

function origin(value) {
    const u = new URL(value);
    if (!['http:', 'https:'].includes(u.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)
        || u.username || u.password || u.pathname !== '/' || u.search || u.hash) throw Error('Use loopback test origins only');
    return u.origin;
}
function jwt(role, secret, email, claims = {}) {
    const now = Math.floor(Date.now() / 1000);
    const input = Buffer.from(JSON.stringify({alg: 'HS256'})).toString('base64url') + '.'
        + Buffer.from(JSON.stringify({sub: email, accountId: 993131, roleName: role, iat: now, exp: now + 3600, ...claims})).toString('base64url');
    return input + '.' + crypto.createHmac('sha256', crypto.createHash('sha256').update(secret).digest()).update(input).digest('base64url');
}
function collectionFor(f) {
    const a = f.aliases;
    const d = f.doctor[0];
    const sp = f.specialty.find(s => s.is_active === 1).specialty_id;
    const off = f.specialty.find(s => s.is_active === 0).specialty_id;
    const valid = {fullName: 'Bravo', licenseNum: d.license_num, specialtyId: sp};
    const create = {fullName: 'New Doctor', licenseNum: 'CT31-NEW', specialtyId: sp, accountId: a.free2};
    const items = [];
    const listCases = JSON.parse(fs.readFileSync(path.join(__dirname, 'doctor-list.postman_collection.json')));
    for (const item of listCases.item) items.push({...item, name: 'list baseline ' + item.name});
    const add = (name, method, url, role, status, body, expected = {}) => {
        const tests = [`pm.test('HTTP ${status}', () => pm.response.to.have.status(${status}));`];
        for (const [key, value] of Object.entries(expected)) tests.push(`pm.test(${JSON.stringify(key)}, () => pm.expect(pm.response.json()[${JSON.stringify(key)}]).to.eql(${JSON.stringify(value)}));`);
        const headers = role === 'none' ? [] : [{key: 'Authorization', value: role === 'invalid' ? 'Bearer invalid' : 'Bearer {{token_' + role + '}}'}];
        const request = {method, url: '{{baseUrl}}/api/doctors' + url, header: headers};
        if (body !== undefined) {
            headers.push({key: 'Content-Type', value: 'application/json'});
            request.body = {mode: 'raw', raw: typeof body === 'string' ? body : JSON.stringify(body)};
        }
        items.push({name, request, event: [{listen: 'test', script: {type: 'text/javascript', exec: tests}}]});
    };
    const state = name => add(name, 'GET', '?size=2000&sort=doctorId,asc', 'ADMIN', 200);
    add('JWT servlet charset and non-Latin characters', 'GET', '', 'badAccountId', 401);
    const ops = [
        ['list', 'GET', '', undefined, ['ADMIN', 'RECEPTIONIST'], 200],
        ['detail', 'GET', '/' + d.doctor_id, undefined, ['ADMIN', 'RECEPTIONIST'], 200],
        ['me', 'GET', '/me', undefined, ['ADMIN', 'DOCTOR'], 200],
        ['updateMe', 'PUT', '/me', valid, ['ADMIN', 'DOCTOR'], 200],
        ['create', 'POST', '', {...create, accountId: a.free1, licenseNum: 'CT31-MATRIX'}, ['ADMIN'], 201],
        ['update', 'PUT', '/' + d.doctor_id, valid, ['ADMIN'], 200],
        ['delete', 'DELETE', '/' + d.doctor_id, undefined, ['ADMIN'], 204],
    ];
    for (const [op, method, url, body, allowed, success] of ops) {
        for (const role of ['ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PATIENT', 'TECHNICIAN', 'PHARMACIST', 'ACCOUNTANT', 'NURSE']) {
            const status = allowed.includes(role) ? (role === 'ADMIN' && ['me', 'updateMe'].includes(op) ? 404 : success) : 403;
            add(`roles ${op} ${role}`, method, url, role, status, body);
        }
        for (const role of ['none', 'invalid']) add(`JWT ${op} ${role}`, method, url, role, 401, body === undefined ? undefined : '{');
    }
    state('state after role matrix');
    add('detail by account alias read-only activation', 'GET', '/' + d.account_id, 'ADMIN', 200, undefined, {doctorId: d.doctor_id, active: true});
    add('me resolves email despite different accountId claim', 'GET', '/me', 'DOCTOR', 200, undefined, {doctorId: d.doctor_id, active: false});
    for (const method of ['GET', 'PUT', 'DELETE']) {
        add(`missing doctor ${method}`, method, '/99999999', 'ADMIN', 404, method === 'PUT' ? valid : undefined);
        add(`invalid path ${method}`, method, '/not-a-long', 'PATIENT', 500, method === 'PUT' ? '{' : undefined);
    }
    for (const [method, url] of [['POST', ''], ['PUT', '/me'], ['PUT', '/' + d.doctor_id]]) {
        const role = url === '/me' ? 'DOCTOR' : 'ADMIN';
        const body = method === 'POST' ? create : valid;
        for (const raw of ['{', '', 'null', '[]', 'true']) add(`body ${method} ${url} ${raw || 'empty'}`, method, url, role, 400, raw);
        for (const patch of [{fullName: null}, {fullName: '  '}, {licenseNum: null}, {licenseNum: ''}, {gender: 'X'},
            {dateOfBirth: '2099-01-01'}, {hireDate: '2099-01-01'}, {dateOfBirth: '2026-02-30'},
            {accountId: []}, {specialtyId: {}}, {experience: []}, {fullName: {}}]) {
            add(`validation ${method} ${url} ${JSON.stringify(patch)}`, method, url, role, 400, {...body, ...patch});
        }
        add(`body before method security ${method} ${url}`, method, url, 'PATIENT', 400, '{');
    }
    for (const [name, patch, code] of [
        ['null account', {accountId: null}, 500], ['missing account', {accountId: 99999999}, 404],
        ['inactive account', {accountId: a.inactiveAccount}, 404], ['linked account', {accountId: d.account_id}, 409],
        ['duplicate license', {licenseNum: d.license_num}, 409], ['duplicate identity', {identityNum: '000031003'}, 409],
        ['inactive specialty', {specialtyId: off}, 404], ['missing specialty', {specialtyId: 99999999}, 404],
        ['null specialty', {specialtyId: null}, 500],
    ]) add('create ' + name, 'POST', '', 'ADMIN', code, {...create, ...patch});
    state('state after rejected creates');
    add('create happy full DTO', 'POST', '', 'ADMIN', 201, {...create, gender: 'female', dateOfBirth: '1980-02-03', hireDate: '2010-04-05', experience: 'Mười hai năm', specialization: 'Ignored', active: false}, {active: true, gender: 'FEMALE', specialization: 'Zéd', accountId: a.free2});
    add('create same account again', 'POST', '', 'ADMIN', 409, {...create, licenseNum: 'CT31-NEW-2'});
    add('create accountId colliding with existing doctorId', 'POST', '', 'ADMIN', 201, {...create, accountId: a.collisionAccount, licenseNum: 'CT31-COLLISION'});
    add('doctorId lookup precedes accountId lookup', 'GET', '/' + a.collisionAccount, 'ADMIN', 200, undefined, {doctorId: f.doctor[1].doctor_id});
    for (const [method, url, role] of [['PUT', '/me', 'DOCTOR'], ['PUT', '/' + d.doctor_id, 'ADMIN']]) {
        for (const [name, patch, code] of [
            ['duplicate license', {licenseNum: 'CT31-003'}, 409], ['duplicate identity', {identityNum: '000031003'}, 409],
            ['inactive specialty first', {specialtyId: off, licenseNum: 'CT31-003'}, 404], ['missing specialty', {specialtyId: 99999999}, 404],
        ]) add(`${url} ${name}`, method, url, role, code, {...valid, ...patch});
        state('rollback probe ' + url);
    }
    add('updateMe does not relink or reactivate', 'PUT', '/me', 'DOCTOR', 200, {...valid, accountId: a.free10, specialtyId: null, phone: '001', gender: 'female', experience: 'Free form', active: true}, {accountId: d.account_id, active: false, gender: 'FEMALE', phone: '001'});
    add('updateMe preserves null fields and specialty', 'PUT', '/me', 'DOCTOR', 200, {...valid, specialtyId: null, phone: null, experience: null}, {phone: '001', experience: 'Free form', specialtyId: sp});
    add('updateMe clears empty identity and phone', 'PUT', '/me', 'DOCTOR', 200, {...valid, identityNum: '', phone: '', specialization: 'Override'}, {identityNum: '', phone: '', specialization: 'Zéd'});
    add('me reads Oracle empty strings as null', 'GET', '/me', 'DOCTOR', 200, undefined, {identityNum: null, phone: null, active: false});
    add('updateMe whitespace identity is not trimmed', 'PUT', '/me', 'DOCTOR', 200, {...valid, identityNum: '   '}, {identityNum: '   '});
    add('updateMe cannot assign inactive specialty', 'PUT', '/me', 'DOCTOR', 404, {...valid, specialtyId: off});
    add('update null specialty rolls back activation', 'PUT', '/' + d.doctor_id, 'ADMIN', 500, {...valid, specialtyId: null});
    add('me still inactive after rollback', 'GET', '/me', 'DOCTOR', 200, undefined, {active: false});
    add('update alias duplicate exclusion uses path ID', 'PUT', '/' + d.account_id, 'ADMIN', 409, valid);
    add('update happy reactivates and ignores accountId', 'PUT', '/' + d.doctor_id, 'ADMIN', 200, {...valid, accountId: a.free11, specialization: 'Ignored again'}, {active: true, accountId: d.account_id, specialization: 'Zéd'});
    add('update alias with new unique license', 'PUT', '/' + d.account_id, 'ADMIN', 200, {...valid, licenseNum: 'CT31-ALIAS'}, {doctorId: d.doctor_id, active: true});
    add('delete by account alias', 'DELETE', '/' + d.account_id, 'ADMIN', 204);
    add('delete already inactive', 'DELETE', '/' + d.doctor_id, 'ADMIN', 204);
    add('me remains inactive after deletes', 'GET', '/me', 'DOCTOR', 200, undefined, {active: false});
    add('delete inactive account doctor leaves account alone', 'DELETE', '/' + f.doctor[1].doctor_id, 'ADMIN', 204);
    add('create blank identity is allowed', 'POST', '', 'ADMIN', 201, {...create, accountId: a.free3, licenseNum: 'CT31-BLANK-ID', identityNum: ''}, {identityNum: '', active: true});
    // Confirmed against the pinned live Java baseline: ORA-12899 is a generic 500.
    add('create database length constraint', 'POST', '', 'ADMIN', 500, {...create, accountId: a.free4, licenseNum: 'CT31-TOO-LONG', fullName: 'X'.repeat(201)});
    add('update database length constraint', 'PUT', '/' + d.doctor_id, 'ADMIN', 500, {...valid, fullName: 'X'.repeat(201)});
    add('updateMe database length constraint', 'PUT', '/me', 'DOCTOR', 500, {...valid, fullName: 'X'.repeat(201)});
    state('final persisted profiles');
    return {info: {name: 'Issue 31 - all 7 Doctor endpoints', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'}, item: items,
        event: [{listen: 'test', script: {type: 'text/javascript', exec: [
            'if ([200,201].includes(pm.response.code)) { const b=pm.response.json(); const rows=Array.isArray(b.content)?b.content:[b]; pm.test("DoctorResponse contract",()=>{ for(const d of rows){pm.expect(d).to.have.all.keys("doctorId","accountId","email","fullName","qualification","specialization","specialtyId","specialtyCode","specialtyName","licenseNum","identityNum","gender","phone","address","dateOfBirth","hireDate","experience","active");pm.expect(d.active).to.be.a("boolean");if(d.experience!==null)pm.expect(d.experience).to.be.a("string");for(const k of ["dateOfBirth","hireDate"])if(d[k]!==null)pm.expect(d[k]).to.match(/^\\d{4}-\\d{2}-\\d{2}$/);}});}',
            'if(pm.response.code===204)pm.test("No content",()=>pm.expect(pm.response.text()).to.eql(""));',
        ]}}]};
}
async function run(collection, baseUrl, secret, email, capturePath) {
    const environment = {values: [{key: 'baseUrl', value: baseUrl}, ...['ADMIN','ROLE_ADMIN','RECEPTIONIST','ROLE_RECEPTIONIST','DOCTOR','PATIENT','TECHNICIAN','PHARMACIST','ACCOUNTANT','NURSE'].map(role=>({key:'token_'+role,value:jwt(role,secret,role==='DOCTOR'?email:'actor-'+role+'@ct31.test')}))]};
    environment.values.push({key: 'token_badAccountId', value: jwt('DOCTOR', secret, 'actor@ct31.test', {accountId: 'é€😀'})});
    const responses = {};
    fs.writeFileSync(capturePath, '');
    const summary = await new Promise((resolve,reject)=>newman.run({collection,environment,reporters:[],timeoutRequest:20000},(error,result)=>error?reject(error):resolve(result))
        .on('request',(error,args)=>{if(error)return;let body=args.response.stream.toString();try{body=JSON.parse(body);}catch{}responses[args.item.name]={status:args.response.code,contentType:args.response.headers.get('Content-Type'),body,bodyBase64:args.response.stream.toString('base64')};fs.appendFileSync(capturePath,JSON.stringify({case:args.item.name,...responses[args.item.name]})+'\n');}));
    return {responses,requests:summary.run.stats.requests.total,assertions:summary.run.stats.assertions.total,failures:summary.run.failures.map(f=>({case:f.source?.name,error:f.error.message}))};
}
(async()=>{
    if (!process.env.DOCTOR_CONTRACT_FIXTURE || !process.env.DOCTOR_CONTRACT_JWT_SECRET) throw Error('Set DOCTOR_CONTRACT_FIXTURE and DOCTOR_CONTRACT_JWT_SECRET');
    const policy=process.env.DOCTOR_CONTRACT_DB_ERROR_POLICY||'strict';
    if(!['strict','doctor-data-too-long-v1'].includes(policy))throw Error('Unknown DB error comparison policy');
    const fixture=JSON.parse(fs.readFileSync(process.env.DOCTOR_CONTRACT_FIXTURE));
    const collection=collectionFor(fixture);
    const directory=process.env.DOCTOR_CONTRACT_REPORT_DIR||fs.mkdtempSync(path.join(os.tmpdir(),'doctor-contract-'));
    fs.mkdirSync(directory,{recursive:true});
    fs.writeFileSync(path.join(directory,'doctor.postman_collection.json'),JSON.stringify(collection,null,2)+'\n');
    const java=await run(collection,origin(process.env.DOCTOR_CONTRACT_JAVA_URL||'http://127.0.0.1:18032'),process.env.DOCTOR_CONTRACT_JWT_SECRET,fixture.account.find(a=>a.account_id===fixture.doctor[0].account_id).email,path.join(directory,'java.events.jsonl'));
    const php=await run(collection,origin(process.env.DOCTOR_CONTRACT_PHP_URL||'http://127.0.0.1:18033'),process.env.DOCTOR_CONTRACT_JWT_SECRET,fixture.account.find(a=>a.account_id===fixture.doctor[0].account_id).email,path.join(directory,'php.events.jsonl'));
    const differences=[],equivalences=[],unresolvedDifferences=[];let bodiesMatched=0,statusesMatched=0,rawBytesMatched=0;
    for(const item of collection.item){
        const j=java.responses[item.name],p=php.responses[item.name];
        if(j&&p&&j.status===p.status)statusesMatched++;
        if(j&&p&&j.bodyBase64===p.bodyBase64)rawBytesMatched++;
        try{assert.ok(j&&p);assert.deepStrictEqual({status:p.status,body:p.body},{status:j.status,body:j.body});bodiesMatched++;}catch{}
        const comparison=compareDoctorResponse(item.request,j,p);
        if(comparison.match==='strict')continue;
        const difference={case:item.name,java:j,php:p};
        differences.push(difference);
        if(policy==='doctor-data-too-long-v1'&&comparison.match==='equivalent')equivalences.push({case:item.name,...comparison.evidence});
        else unresolvedDifferences.push(difference);
    }
    const report={baseline:'b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8',comparisonPolicy:policy,java:{requests:java.requests,assertions:java.assertions,failures:java.failures},php:{requests:php.requests,assertions:php.assertions,failures:php.failures},total:collection.item.length,statusesMatched,bodiesMatched,rawBytesMatched,strictMatched:collection.item.length-differences.length,acceptedMatched:collection.item.length-unresolvedDifferences.length,equivalences,unresolvedDifferences,differences};
    for(const [name,value] of Object.entries({java:java.responses,php:php.responses,report}))fs.writeFileSync(path.join(directory,name+'.json'),JSON.stringify(value,null,2)+'\n');
    console.log(JSON.stringify({...report,differences:differences.map(d=>d.case),unresolvedDifferences:unresolvedDifferences.map(d=>d.case)},null,2));
    if(unresolvedDifferences.length||java.failures.length||php.failures.length)process.exitCode=1;
})().catch(e=>{console.error(e.message);process.exitCode=1;});

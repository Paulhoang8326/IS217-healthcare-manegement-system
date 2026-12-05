import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {captureResponse,normalize,sanitizedReport} from '../scripts/snapshot.mjs';
import {projectValue,projectResponse} from '../scripts/volatile.mjs';
import {signToken,root,readJson,baseline,hash} from '../scripts/common.mjs';
import {verifyArtifact} from '../scripts/verify-jar.mjs';
import {scenario} from '../fixtures/scenario.mjs';
import {expectedRows,databaseNumber} from '../scripts/read-fixtures.mjs';
const text=byte=>captureResponse({code:200,headers:{all:()=>[{key:'Content-Type',value:'text/plain;charset=ISO-8859-1'}]},stream:Buffer.from([byte])});
test('ISO-8859-1 bytes decode distinctly and are preserved',()=>{assert.equal(text(0xe9).body,'é');assert.equal(text(0xf1).body,'ñ');assert.notDeepEqual(text(0xe9),text(0xf1));assert.equal(text(0xe9).rawTextBase64,Buffer.from([0xe9]).toString('base64'));});
test('invalid UTF-8 fails closed rather than replacing bytes',()=>assert.throws(()=>captureResponse({code:200,headers:{all:()=>[{key:'Content-Type',value:'text/plain;charset=UTF-8'}]},stream:Buffer.from([0xff])})));
test('fixture MR prices, invoices and paid requests are coherent',()=>{const rows=scenario('hash');for(const mr of rows.filter(r=>r.table==='medical_record')){const requests=rows.filter(r=>['lab_test_request','medical_service_request'].includes(r.table)&&r.values.med_record_id?.ref===mr.alias);const sum=requests.reduce((sum,r)=>sum+r.values.total_price,0);assert.equal(mr.values.total_price,sum,mr.alias);const invoice=rows.find(r=>r.table==='payment_record'&&r.values.med_record_id?.ref===mr.alias);assert.ok(invoice,mr.alias);assert.equal(invoice.values.total_price,sum);assert.equal(invoice.values.received_amount,requests.filter(r=>r.values.payment_status==='PAID').reduce((sum,r)=>sum+r.values.total_price,0));}});
test('readback canonical model keeps every row/field and symbolic FKs',()=>{const rows=expectedRows();assert.equal(rows.length,scenario('hash').length);assert.deepEqual(rows.find(r=>r.alias==='doctor').values.account_id,{$ref:'accountDOCTOR'});assert.equal(rows.find(r=>r.alias==='labResult').values.result_date,'2026-12-01T10:20:30.000000');});
const now=1800000000,secret='unit-only',ctx=()=>({nowSeconds:now,jwtSecret:secret,aliases:{accountDOCTOR:27},bindings:new Map()});
const rule={kind:'jwt',ttlSeconds:3600,claims:{sub:'doctor@contract18.test',roleName:'DOCTOR'},accountAlias:'accountDOCTOR'};
const claims={sub:'doctor@contract18.test',roleName:'DOCTOR',accountId:27,iat:now,exp:now+3600};
test('JWT projection verifies signature, claims, TTL and account relation',()=>{const result=projectValue(signToken(secret,claims),rule,ctx());assert.deepEqual(result.$verifiedJwt.claims.accountId,{$fixture:'accountDOCTOR',type:'number'});for(const changes of [{roleName:'ADMIN'},{accountId:28},{exp:now+1},{iat:now-500,exp:now+3100}])assert.throws(()=>projectValue(signToken(secret,{...claims,...changes}),rule,ctx()));assert.throws(()=>projectValue(signToken('wrong',claims),rule,ctx()));});
test('JWT unknown claims remain compared; unprojected values cannot normalize',()=>{const a=projectValue(signToken(secret,{...claims,extra:'one'}),rule,ctx()),b=projectValue(signToken(secret,{...claims,extra:'two'}),rule,ctx());assert.notDeepEqual(a,b);assert.throws(()=>normalize({body:{token:'raw'}},[{...rule,path:'/body/token'}],{}));});
test('now timestamps check format/window/calendar and preserve fractional precision',()=>{const date=new Date(now*1000).toISOString().slice(0,19);assert.notDeepEqual(projectValue(date+'.1',{kind:'timestampNow'},ctx()),projectValue(date+'.100',{kind:'timestampNow'},ctx()));assert.throws(()=>projectValue('2030-02-30T00:00:00',{kind:'timestampNow'},ctx()));assert.throws(()=>projectValue('2000-01-01T00:00:00',{kind:'timestampNow'},ctx()));});
test('UUID and request codes enforce formats and repeated-value relationships',()=>{const context=ctx();projectValue('a29e5579-d257-48b7-abed-d20b655b2d83',{kind:'uuid',binding:'request'},context);assert.throws(()=>projectValue('a29e5579-d257-48b7-abed-d20b655b2d84',{kind:'uuid',binding:'request'},context));assert.throws(()=>projectValue('not-a-uuid',{kind:'uuid',binding:'x'},ctx()));assert.deepEqual(projectValue('MR-27',{kind:'requestCode',prefix:'MR',alias:'accountDOCTOR'},ctx()),{$requestCode:{prefix:'MR',alias:'accountDOCTOR'}});assert.throws(()=>projectValue('MR-28',{kind:'requestCode',prefix:'MR',alias:'accountDOCTOR'},ctx()));projectValue('APT-ABCD1234',{kind:'requestCode',prefix:'APT',length:8,binding:'apt'},ctx());});
test('volatile policies do not blanket-normalize unlisted fields',()=>{const response={body:{token:signToken(secret,claims),business:'must remain'}};const result=projectResponse(response,[{...rule,path:'/body/token'}],ctx());assert.equal(result.body.business,'must remain');assert.ok(!JSON.stringify(result).includes(response.body.token));});
test('Google positive fixture is explicitly blocked, not passed',()=>{const fixture=readJson(path.join(root,'fixtures/google-cases.json'));assert.equal(fixture.validGoogleToken.status,'blocked');assert.ok(fixture.validGoogleToken.requires.length>=4);});
test('JAR binding rejects stale source/archive/artifact',()=>{const archive={commit:baseline.commit,archiveSha256:'archive'};const build={commit:baseline.commit,archiveSha256:'archive',jarSha256:hash(Buffer.from('built jar'))};verifyArtifact(archive,build,Buffer.from('built jar'));assert.throws(()=>verifyArtifact(archive,build,Buffer.from('stale jar')));assert.throws(()=>verifyArtifact({...archive,archiveSha256:'other'},build,Buffer.from('built jar')));});
test('redaction also removes encoded copies of text secrets',()=>{const secret='synthetic-text-secret';const response=captureResponse({code:200,headers:{all:()=>[{key:'Content-Type',value:'text/plain'}]},stream:Buffer.from(secret)});const safe=sanitizedReport({metadata:{},cases:[{response}]},[secret]);assert.equal(safe.metadata.redactions,1);assert.ok(!Object.hasOwn(safe.cases[0].response,'rawTextBase64'));assert.ok(!JSON.stringify(safe).includes(secret));});
test('volatile timestamps enforce declared ordering; future nbf is rejected',()=>{const c=ctx(),date=new Date(now*1000).toISOString().slice(0,19);projectValue(date,{kind:'timestampNow',binding:'created'},c);assert.throws(()=>projectValue(new Date((now-1)*1000).toISOString().slice(0,19),{kind:'timestampNow',binding:'updated',notBefore:'created'},c));assert.throws(()=>projectValue(signToken(secret,{...claims,nbf:now+1}),rule,ctx()));});
test('timestamp ordering rejects backwards microseconds and nanoseconds within one millisecond',()=>{
  const date=new Date(now*1000).toISOString().slice(0,19);
  for(const [created,updated]of [['000900','000100'],['000000009','000000001']]){
    const c=ctx();projectValue(date+'.'+created,{kind:'timestampNow',binding:'created'},c);
    assert.throws(()=>projectValue(date+'.'+updated,{kind:'timestampNow',binding:'updated',notBefore:'created'},c),/order violated/);
  }
});
test('timestamp ordering accepts equal instants with different widths and forward nanoseconds',()=>{
  const date=new Date(now*1000).toISOString().slice(0,19),c=ctx();
  projectValue(date+'.0001',{kind:'timestampNow',binding:'created'},c);
  projectValue(date+'.000100000',{kind:'timestampNow',binding:'equal',notBefore:'created'},c);
  projectValue(date+'.000100001',{kind:'timestampNow',binding:'updated',notBefore:'equal'},c);
  assert.throws(()=>projectValue(date+'.000000001',{kind:'timestampNow',clockSkewSeconds:0},ctx()),/outside capture window/);
});
test('unported endpoint errors are captured without JWT projection failure',()=>{const response={status:404,body:{message:'route not found'}};assert.deepEqual(projectResponse(response,[{...rule,path:'/body/token'}],ctx()),response);});
test('Oracle decimal text without leading zero remains exact',()=>{assert.deepEqual(databaseNumber('.25'),{$number:'25e-2'});assert.deepEqual(databaseNumber('-.25'),{$number:'-25e-2'});});

const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const newman = require('newman');
const createFixtureClient = require('./fixture-client.cjs');

const root = process.env.AUTH_CONTRACT_ROOT;
const projectRoot = path.resolve(__dirname, '../..');
const pathCase = value => process.platform === 'win32' ? value.toLowerCase() : value;
if (!root || pathCase(path.resolve(root)) === pathCase(projectRoot)
    || pathCase(path.resolve(root)).startsWith(pathCase(projectRoot + path.sep)))
  throw new Error('Set AUTH_CONTRACT_ROOT outside the project');

const baseline = JSON.parse(fs.readFileSync(path.join(root, 'java-baseline.json')));
assert.equal(baseline.baselineCommit, 'b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8');
const expected = id => baseline.results.find(result => result.id === id).response;
const classpath = fs.readFileSync(path.join(root, 'runtime-classpath.txt'), 'utf8').trim();
const clients = {
  java: createFixtureClient(process.env.AUTH_CONTRACT_JAVA, ['-cp',classpath,'authcontract.OracleFixture','serve',path.join(root,'accounts.json')], {name:'Java BCrypt'}),
  php: createFixtureClient('docker', ['exec','-i','healthcare-auth-contract-php','php','/contract/php-fixture.php','serve','/contract-output/accounts.json'], {name:'PHP BCrypt'}),
};
const sockets = new Set();
let mailCount = 0;
const smtp = net.createServer(socket => {
  sockets.add(socket); socket.on('close',()=>sockets.delete(socket)); socket.on('error',()=>socket.destroy());
  socket.setEncoding('utf8'); socket.write('220 auth-bcrypt SMTP\r\n');
  let buffer = '', data = false;
  socket.on('data', chunk => {
    buffer += chunk;
    while (buffer.includes('\r\n')) {
      const end = buffer.indexOf('\r\n'), line = buffer.slice(0,end); buffer = buffer.slice(end+2);
      if (data) {
        if (line === '.') { mailCount++; data = false; socket.write('250 queued\r\n'); }
      } else if (/^(EHLO|HELO)/i.test(line)) socket.write('250-auth-contract\r\n250 8BITMIME\r\n');
      else if (/^DATA/i.test(line)) { data = true; socket.write('354 end with dot\r\n'); }
      else if (/^QUIT/i.test(line)) socket.end('221 bye\r\n');
      else socket.write('250 OK\r\n');
    }
  });
});
const collection = {info:{name:'Issue 29 BCrypt HTTP login both directions',schema:'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'},item:[]};
const assertionCounts = {total:0,failed:0};
const normalize = raw => {
  try { const body = JSON.parse(raw); if (body.accessToken) body.accessToken = '<JWT>'; return body; }
  catch { return raw; }
};
const request = (runtime, id, endpoint, body, expectation) => new Promise((resolve,reject) => {
  const item = {name:id,request:{method:'POST',url:'http://127.0.0.1:'+(runtime==='java'?18090:18091)+'/api/auth/'+endpoint,
    header:[{key:'Content-Type',value:'application/json'},{key:'Accept',value:'application/json'},{key:'Host',value:'localhost:18090'}],
    body:{mode:'raw',raw:JSON.stringify(body)}},event:[{listen:'test',script:{type:'text/javascript',exec:[
      "pm.test('status matches Java',()=>pm.expect(pm.response.code).to.eql("+expectation.status+"));",
      "pm.test('Content-Type matches Java',()=>pm.expect(pm.response.headers.get('Content-Type')).to.eql("+JSON.stringify(expectation.contentType)+"));",
      "let actual=pm.response.text();try{actual=JSON.parse(actual);if(actual.accessToken)actual.accessToken='<JWT>';}catch{}",
      "pm.test('body matches Java',()=>pm.expect(actual).to.eql("+JSON.stringify(expectation.body)+"));",
    ]}}]};
  collection.item.push(item);
  newman.run({collection:{...collection,item:[item]},reporters:[],timeoutRequest:15000}, (error,summary) => {
    if (error) return reject(error);
    const execution = summary.run.executions[0];
    if (!execution.response) return reject(new Error('HTTP request failed: '+id));
    assertionCounts.total += summary.run.stats.assertions.total;
    assertionCounts.failed += summary.run.stats.assertions.failed;
    if (summary.run.failures.length) return reject(new Error(id+': '+JSON.stringify(summary.run.failures)));
    const raw = execution.response.stream.toString('utf8');
    resolve({status:execution.response.code,contentType:execution.response.headers.get('Content-Type'),body:normalize(raw),raw});
  });
});
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const jwtClaims = (token, account) => {
  const [header,payload,signature] = token.split('.');
  const secret = crypto.createHash('sha256').update('auth-contract-secret').digest();
  assert.equal(signature,crypto.createHmac('sha256',secret).update(header+'.'+payload).digest('base64url'),'JWT HMAC');
  assert.equal(JSON.parse(Buffer.from(header,'base64url')).alg,'HS256');
  const claims = JSON.parse(Buffer.from(payload,'base64url'));
  assert.equal(Number(claims.accountId),Number(account.id),'JWT owns imported fixture account');
  assert.equal(claims.sub,account.email);
  assert.equal(claims.roleName,'PATIENT');
  assert.equal(claims.exp-claims.iat,600);
  assert.ok(Math.abs(Math.floor(Date.now()/1000)-claims.iat)<=30,'Fresh login JWT');
  return {subject:claims.sub,accountId:claims.accountId,role:claims.roleName,ttl:claims.exp-claims.iat,signatureVerified:true};
};

(async () => {
  const started = Date.now(), results = [];
  try {
    await new Promise((resolve,reject)=>{smtp.once('error',reject);smtp.listen(12529,'0.0.0.0',resolve);});
    await clients.java.request('seed');
    await clients.php.request('seed');
    for (const [source,destination] of [['java','php'],['php','java']]) {
      for (const [vector,password] of [['ascii','JavaPass123'],['utf8','MậtKhẩu123'],['nul','Abc123\0tail']]) {
        const id = source+'-to-'+destination+'-'+vector;
        const email = 'bcrypt-'+source+'-'+vector+'@auth29.test';
        const registrationExpectation = {...expected('register-post'),body:{email}};
        const registration = await request(source,id+'-register','register',{email,password},registrationExpectation);
        const rows = await clients[source].request('snapshot');
        const origin = rows.find(row=>row.email===email);
        assert.ok(origin,'Source registration persisted account');
        assert.equal(Number(origin.active),0,'Source registration stays inactive');
        assert.equal(origin.patientName,'Chưa cập nhật');
        assert.match(origin.passwordHash,/^\$2a\$10\$[./0-9A-Za-z]{53}$/);
        fs.writeFileSync(path.join(root,'bcrypt-transfer.json'),JSON.stringify({email:'active@auth29.test',passwordHash:origin.passwordHash}));
        const imported = (await clients[destination].request('bcrypt-import')).find(row=>row.email==='active@auth29.test');
        assert.equal(imported.passwordHash,origin.passwordHash,'Transfer raw BCrypt bytes unchanged, without rehashing');
        const login = await request(destination,id+'-login','login',{email:imported.email,password},expected('login-active'));
        const claims = jwtClaims(JSON.parse(login.raw).accessToken,imported);
        const wrong = await request(destination,id+'-wrong-password','login',{email:imported.email,password:'wrong-'+password},expected('login-wrong'));
        const after = (await clients[destination].request('snapshot')).find(row=>row.email===imported.email);
        assert.equal(after.passwordHash,origin.passwordHash,'Login does not upgrade or replace transferred hash');
        results.push({id,source,destination,vector,sourceRegistration:{status:registration.status,email,active:origin.active},
          hash:{prefix:origin.passwordHash.slice(0,7),sha256:digest(origin.passwordHash),transferredByteForByte:true,unchangedAfterLogin:true},
          login:{status:login.status,contentType:login.contentType,body:login.body,claims},wrongPassword:{status:wrong.status,body:wrong.body}});
        console.log(id+': source register '+registration.status+', destination login '+login.status+', wrong password '+wrong.status);
      }
    }
    assert.equal(results.length,6);
    assert.equal(mailCount,6,'All registration mails delivered only to the local SMTP sink');
    const report = {baselineCommit:baseline.baselineCommit,cases:results.length,httpRequests:collection.item.length,newmanAssertions:assertionCounts,
      sourceHash:'Created by the real register API, read from Oracle/MySQL, copied byte-for-byte into the other runtime fixture',
      databases:{java:'Oracle XE 21.3',php:'MySQL 8'},mail:{localOnly:true,accepted:mailCount},durationMs:Date.now()-started,results};
    fs.writeFileSync(path.join(root,'bcrypt-roundtrip.json'),JSON.stringify(report,null,2));
    fs.writeFileSync(path.join(root,'auth.bcrypt.collection.json'),JSON.stringify(collection,null,2));
    console.log(JSON.stringify({cases:results.length,httpRequests:collection.item.length,newmanAssertions:assertionCounts}));
  } finally {
    smtp.close(); for (const socket of sockets) socket.destroy();
    for (const client of Object.values(clients)) client.close();
  }
})().catch(error=>{console.error(error);for(const client of Object.values(clients)) client.abort(error);process.exitCode=1;});

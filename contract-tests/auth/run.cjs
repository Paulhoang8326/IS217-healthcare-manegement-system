const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const createFixtureClient = require('./fixture-client.cjs');
const assert = require('node:assert/strict');
const newman = require('newman');
const bcrypt = require('bcryptjs');
const {simpleParser} = require('mailparser');
const root = process.env.AUTH_CONTRACT_ROOT;
const projectRoot = path.resolve(__dirname, '../..');
const pathCase = value => process.platform === 'win32' ? value.toLowerCase() : value;
if (!root || pathCase(path.resolve(root)) === pathCase(projectRoot)
    || pathCase(path.resolve(root)).startsWith(pathCase(projectRoot + path.sep)))
  throw new Error('Set AUTH_CONTRACT_ROOT to a report/fixture directory outside the project');
const target = process.argv[2];
if (!['java', 'php'].includes(target)) throw new Error('Usage: node run.cjs java|php');
const java = process.env.AUTH_CONTRACT_JAVA;
const classpath = fs.readFileSync(path.join(root, 'runtime-classpath.txt'), 'utf8').trim();
const key = crypto.createHash('sha256').update('auth-contract-secret').digest();
const privateKey = fs.readFileSync(path.join(root, 'google-private.pem'));
const publicKey = crypto.createPublicKey(privateKey);
fs.writeFileSync(path.join(root, 'google-jwks.json'), JSON.stringify({keys: [{...publicKey.export({format: 'jwk'}), kid: 'auth-contract-key', alg: 'RS256', use: 'sig'}]}));
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = claims => {
  const input = encode({alg: 'HS256'}) + '.' + encode({iat: Math.floor(Date.now()/1000), exp: Math.floor(Date.now()/1000)+86400, ...claims});
  return input + '.' + crypto.createHmac('sha256', key).update(input).digest('base64url');
};
const google = (claims, corrupt = false, header = {}) => {
  const input = encode({alg: 'RS256', typ: 'JWT', kid: 'auth-contract-key', ...header}) + '.' + encode({iss: 'https://accounts.google.com', aud: 'auth-contract-client', sub: 'google-fixture', email: 'google@auth29.test', iat: Math.floor(Date.now()/1000), exp: Math.floor(Date.now()/1000)+3600, ...claims});
  const signature = crypto.sign('RSA-SHA256', Buffer.from(input), privateKey);
  if (corrupt) signature[0] ^= 1;
  return input + '.' + signature.toString('base64url');
};
const fixturePath = path.join(root, 'accounts.json');
if (!fs.existsSync(fixturePath)) {
  const hash = '$2a$10$ZOoIghLJIhJmqHJvtiAeFe3urlVBOdKrZNNVxVFdrAf15VndYtzjK';
  const rows = [
    ['active', 'PATIENT', 1, null], ['inactive', 'PATIENT', 0, null], ['existing-google', 'DOCTOR', 1, 'google-existing'],
    ['link', 'PATIENT', 1, null], ['nullhash', 'PATIENT', 1, 'google-null'],
    ...['ADMIN', 'PATIENT', 'DOCTOR', 'RECEPTIONIST', 'TECHNICIAN', 'PHARMACIST', 'ACCOUNTANT'].map(role => [role.toLowerCase(), role, 1, null])
  ];
  fs.writeFileSync(fixturePath, JSON.stringify({accounts: rows.map(([name, role, active, googleId], i) => ({id: 9001+i, email: name+'@auth29.test', role, active, googleId, passwordHash: name === 'nullhash' ? null : hash}))}, null, 2));
}
const {accounts} = JSON.parse(fs.readFileSync(fixturePath));
if (!accounts.some(account => account.email === 'bad-hash@auth29.test')) {
  accounts.push({id:99001,email:'bad-hash@auth29.test',role:'PATIENT',active:1,googleId:null,
    passwordHash:'$2a$03$ZOoIghLJIhJmqHJvtiAeFe3urlVBOdKrZNNVxVFdrAf15VndYtzjK'});
  fs.writeFileSync(fixturePath,JSON.stringify({accounts},null,2));
}
const casesPath = path.join(root, 'cases.json');
const fixtureClient = target === 'java'
  ? createFixtureClient(java, ['-cp', classpath, 'authcontract.OracleFixture', 'serve', fixturePath], {name:target})
  : createFixtureClient('docker', ['exec','-i','healthcare-auth-contract-php','php','/contract/php-fixture.php','serve','/contract-output/accounts.json'], {name:target});
const fixture = action => fixtureClient.request(action);
let cases, collection;
const hashCache = new Map();
const passwords = ['JavaPass123', 'NewPass123', 'AgainPass123', 'short', 'Abc123\0tail'];
const state = rows => rows.map(({id, passwordHash, ...row}) => {
  if (passwordHash && !hashCache.has(passwordHash)) {
    hashCache.set(passwordHash, /^\$2[aby]\$(0[4-9]|[12]\d|3[01])\$/.test(passwordHash) ? {prefix: passwordHash.slice(0,7), matches: passwords.filter(password => bcrypt.compareSync(password, passwordHash))} : {literal: passwordHash});
  }
  return {...row, password: passwordHash === null ? null : hashCache.get(passwordHash)};
}).sort((a,b) => Buffer.compare(Buffer.from(a.email), Buffer.from(b.email)));
const claims = (token, rows) => {
  const [header, payload, signature] = token.split('.');
  assert.equal(crypto.createHmac('sha256', key).update(header+'.'+payload).digest('base64url'), signature, 'JWT HMAC signature');
  const decoded = JSON.parse(Buffer.from(payload, 'base64url'));
  const {iat, exp, accountId, ...rest} = decoded;
  assert.equal(typeof iat, 'number'); assert.equal(typeof exp, 'number');
  assert.ok(Math.abs(Math.floor(Date.now()/1000)-iat) <= 30, 'Returned JWT must be freshly issued');
  const out = {header: JSON.parse(Buffer.from(header, 'base64url')), ...rest, ttl: exp-iat};
  if (accountId !== undefined) {
    const account = rows.find(row => Number(row.id) === Number(accountId));
    assert.ok(account, 'JWT accountId exists in the database'); assert.equal(account.email, decoded.sub, 'JWT accountId belongs to subject');
    out.account = account.email;
  }
  return out;
};
let smtpFail = false;
let pendingMail = [];
const smtp = net.createServer(socket => {
  socket.setEncoding('utf8'); socket.write('220 auth-contract SMTP\r\n');
  let buffer = '', data = false, message = '';
  socket.on('data', chunk => {
    buffer += chunk;
    while (buffer.includes('\r\n')) {
      const end = buffer.indexOf('\r\n'); const line = buffer.slice(0,end); buffer = buffer.slice(end+2);
      if (data) {
        if (line === '.') { pendingMail.push(simpleParser(message)); data = false; message = ''; socket.write('250 queued\r\n'); }
        else message += line.replace(/^\.\./,'.') + '\r\n';
      } else if (/^(EHLO|HELO)/i.test(line)) socket.write('250-auth-contract\r\n250 8BITMIME\r\n');
      else if (/^MAIL FROM/i.test(line) && smtpFail) socket.write('550 fixture SMTP unavailable\r\n');
      else if (/^DATA/i.test(line)) { data = true; socket.write('354 end with dot\r\n'); }
      else if (/^QUIT/i.test(line)) socket.end('221 bye\r\n');
      else socket.write('250 OK\r\n');
    }
  });
});
const normalizeBody = body => { try { const json = JSON.parse(body); if (json && typeof json === 'object' && json.accessToken) json.accessToken = '<JWT>'; return json; } catch { return body; } };
const buildCollection = cases => ({info: {name: 'Issue 29 Auth Java/PHP', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'}, item: cases.map(c => ({
  name: c.id, request: {method: c.method, url: '{{baseUrl}}'+c.path, header: Object.entries({...(c.multipart?{}:{'Content-Type':'application/json'}), Accept: c.accept || 'application/json', Host: 'localhost:18090', ...c.headers}).map(([key,value]) => ({key,value})),
    ...(c.multipart ? {body:{mode:'formdata',formdata:c.multipart.map(([key,value])=>({key,value,type:'text'}))}} :
      c.raw !== undefined || c.body !== undefined ? {body: {mode: 'raw', raw: c.raw !== undefined ? c.raw : JSON.stringify(c.body)}} : {})}
}))});
const assertions = expected => expected ? [
    "pm.test('status matches Java',()=>pm.expect(pm.response.code).to.eql("+expected.status+"));",
    "pm.test('Content-Type matches Java',()=>pm.expect(pm.response.headers.get('Content-Type')||null).to.eql("+JSON.stringify(expected.contentType)+"));",
    "let actual=pm.response.text();try{actual=JSON.parse(actual);if(actual&&typeof actual==='object'&&actual.accessToken)actual.accessToken='<JWT>';}catch{}",
    "pm.test('body matches Java',()=>pm.expect(actual).to.eql("+JSON.stringify(expected.body)+"));"
  ] : ["pm.test('Java response captured',()=>pm.expect(pm.response.code).to.be.within(100,599));"];
const assertedItem = (item, expected) => ({...item, event: [{listen:'test', script:{type:'text/javascript', exec:assertions(expected)}}]});
const execute = (item, expected) => new Promise((resolve, reject) => {
  const single = {...collection, item: [assertedItem(item,expected)]};
  newman.run({collection: single, environment: {values: [{key: 'baseUrl', value: target === 'java' ? 'http://127.0.0.1:18090' : 'http://127.0.0.1:18091'}]}, reporters: [], timeoutRequest: 15000, insecure: false}, (err, summary) => {
    if (err) return reject(err);
    const execution = summary.run.executions[0];
    if (!execution.response) return reject(new Error(JSON.stringify(execution.requestError)));
    resolve({status: execution.response.code, contentType: execution.response.headers.get('Content-Type') || null,
      raw: execution.response.stream.toString('utf8'), assertions: summary.run.stats.assertions, failures: summary.run.failures.map(f => ({test: f.error.test, message: f.error.message}))});
  });
});
(async () => {
  const started = Date.now();
  const initialRows = await fixture('seed');
  if (target === 'java') {
    // Oracle GENERATED ALWAYS allocates IDs; seed those exact IDs into MySQL for replay.
    for (const account of accounts) account.id = Number(initialRows.find(row => row.email === account.email).id);
    fs.writeFileSync(fixturePath, JSON.stringify({accounts}, null, 2));
    fs.writeFileSync(casesPath, JSON.stringify(require('./cases.cjs')({jwt, google, accounts}), null, 2));
  }
  for (const account of accounts) {
    assert.equal(Number(initialRows.find(row => row.email === account.email)?.id), Number(account.id), 'Fixture account ID must match JWT owner: '+account.email);
  }
  // Requests, including signed fixtures, are frozen once by Java and replayed unchanged by PHP.
  cases = JSON.parse(fs.readFileSync(casesPath));
  collection = buildCollection(cases);
  fs.writeFileSync(path.join(root, 'auth.collection.json'), JSON.stringify(collection, null, 2));
  await new Promise(resolve => smtp.listen(12529, '0.0.0.0', resolve));
  const baseline = target === 'php' ? JSON.parse(fs.readFileSync(path.join(root, 'java-baseline.json'))) : null;
  const fixtureFingerprint = crypto.createHash('sha256').update(JSON.stringify({cases,accounts})).digest('hex');
  if (baseline && baseline.fixtureFingerprint !== fixtureFingerprint)
    throw new Error('Signed cases or account fixtures differ from Java capture; recapture Java first');
  if (baseline && (baseline.results.length !== cases.length || baseline.results.some((r,i)=>r.id!==cases[i].id)))
    throw new Error('Case list differs from Java capture; recapture Java first');
  fs.writeFileSync(path.join(root,`auth.${target}.collection.json`), JSON.stringify({...collection,
    item:collection.item.map((item,i)=>assertedItem(item,baseline?.results[i]?.response))},null,2));
  const results = [], mismatches = [];
  let assertionTotal = 0, assertionFailed = 0;
  try {
    for (let i=0;i<cases.length;i++) {
      const c = cases[i]; smtpFail = !!c.smtpFail; pendingMail = [];
      if (c.before) await fixture(c.before);
      const response = await execute(collection.item[i], baseline?.results[i]?.response);
      assertionTotal += response.assertions.total; assertionFailed += response.assertions.failed;
      const rows = await fixture('snapshot');
      const body = normalizeBody(response.raw);
      const criticalSuccess = ['login-active','register-post','verify-post','verify-get-html','reset-success','login-after-reset',
        'change-role-PATIENT','forgot-media-application/json','google-create'];
      if (target === 'java' && criticalSuccess.includes(c.id))
        assert.equal(response.status,c.id.startsWith('change-')?204:200,'Java happy-path baseline must succeed: '+c.id);
      let tokenClaims = null;
      try { const json = JSON.parse(response.raw); if (json.accessToken) tokenClaims = claims(json.accessToken, rows); } catch (error) { if (response.raw.includes('accessToken')) throw error; }
      const mail = [];
      for (const message of await Promise.all(pendingMail)) {
        const html = String(message.html || '').replace(/\r\n/g,'\n');
        const match = html.match(/\?token=([^"'<>\s]+)/);
        mail.push({subject: message.subject, from: message.from.value.map(v=>v.address), to: message.to.value.map(v=>v.address), html: match ? html.replace(match[1],'<JWT>') : html, token: match ? claims(match[1],rows) : null});
      }
      const result = {id: c.id, response: {status: response.status, contentType: response.contentType, body}, tokenClaims, state: state(rows), mail};
      if (target === 'java' && ['register-post','forgot-media-application/json'].includes(c.id))
        assert.equal(mail.length,1,'Java happy-path mail must be captured: '+c.id);
      results.push(result);
      const differences = [];
      if (baseline) for (const part of ['response','tokenClaims','state','mail']) {
        try { assert.deepEqual(result[part], baseline.results[i][part]); } catch { differences.push(part); }
      }
      if (!baseline && response.failures.length) throw new Error('Java capture assertions failed: '+JSON.stringify(response.failures));
      if (differences.length || response.failures.length) mismatches.push({id:c.id, differences, java: baseline?.results[i], php:result, assertions:response.failures});
      fs.writeFileSync(path.join(root,target+'-progress.json'),JSON.stringify({results,mismatches},null,2));
      console.log(`${i+1}/${cases.length} ${c.id}: HTTP ${response.status}${differences.length ? ' MISMATCH '+differences.join(',') : ''}`);
      if (c.after) await fixture(c.after);
    }
  } finally { smtp.close(); fixtureClient.close(); }
  const report = {baselineCommit:'b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8', target, fixtureFingerprint, cases:cases.length, durationMs:Date.now()-started, newmanAssertions:{total:assertionTotal,failed:assertionFailed}, mismatches, results,
    boundaries: {database:target==='java'?'Oracle XE 21.3':'MySQL 8', google:target==='java'?'Google SDK verifier; fixture certificate HTTP transport':'google/apiclient Verify::verifyIdToken with Java JWT/cache adapters; fixture Google JWKS HTTP transport', smtp:'local SMTP fixture, no external mail'}, normalized:['JSON key order','generated DB IDs mapped through account email','JWT iat/exp replaced by validated TTL; freshness, HMAC and account ownership checked','BCrypt random salt replaced by cost/prefix and password match vector','SMTP HTML CRLF to LF']};
  fs.writeFileSync(path.join(root,target==='java'?'java-baseline.json':'php-comparison.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({target,cases:cases.length,mismatches:mismatches.length}));
  if (mismatches.length) process.exitCode=1;
})().catch(error=>{console.error(error);smtp.close();fixtureClient.abort(error);process.exitCode=2;});

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {createRequire} = require('node:module');

// Reuse the existing contract-test dependencies without changing the shared harness.
const dependencies = createRequire(path.resolve(__dirname, '../../../../../contract-tests/package.json'));
const newman = dependencies('newman');
const collection = JSON.parse(fs.readFileSync(path.join(__dirname, 'doctor-list.postman_collection.json'), 'utf8'));

function loopbackOrigin(value) {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)
        || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
        || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
        throw new Error('Contract targets must be loopback origins');
    }
    return url.origin;
}

function token(role, secret) {
    const now = Math.floor(Date.now() / 1000);
    const input = Buffer.from(JSON.stringify({alg: 'HS256'})).toString('base64url') + '.'
        + Buffer.from(JSON.stringify({sub: 'actor-' + role + '@ct31.test', accountId: 9931,
            roleName: role, iat: now, exp: now + 3600})).toString('base64url');
    return input + '.' + crypto.createHmac('sha256', crypto.createHash('sha256').update(secret).digest())
        .update(input).digest('base64url');
}

async function run(baseUrl, secret) {
    const environment = {values: [{key: 'baseUrl', value: baseUrl},
        ...['ADMIN', 'ROLE_ADMIN', 'RECEPTIONIST', 'ROLE_RECEPTIONIST', 'DOCTOR', 'PATIENT',
            'TECHNICIAN', 'PHARMACIST', 'ACCOUNTANT', 'NURSE'].map(role => ({key: 'token_' + role, value: token(role, secret)}))]};
    const responses = {};
    const summary = await new Promise((resolve, reject) => {
        newman.run({collection, environment, reporters: [], timeoutRequest: 15000},
            (error, result) => error ? reject(error) : resolve(result))
            .on('request', (error, args) => {
                if (error) return;
                let body = args.response.stream.toString();
                try { body = JSON.parse(body); } catch { /* Keep shared plain-text errors. */ }
                responses[args.item.name] = {status: args.response.code,
                    contentType: args.response.headers.get('Content-Type'), body};
            });
    });
    return {responses, requests: summary.run.stats.requests.total, assertions: summary.run.stats.assertions.total,
        failures: summary.run.failures.map(f => ({case: f.source?.name, error: f.error.message}))};
}

(async () => {
    const secret = process.env.DOCTOR_LIST_JWT_SECRET;
    if (!secret) throw new Error('Set DOCTOR_LIST_JWT_SECRET to the secret configured on both test servers');
    const javaUrl = loopbackOrigin(process.env.DOCTOR_LIST_JAVA_URL || 'http://127.0.0.1:18032');
    const phpUrl = loopbackOrigin(process.env.DOCTOR_LIST_PHP_URL || 'http://127.0.0.1:18033');
    const directory = process.env.DOCTOR_LIST_REPORT_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'doctor-list-contract-'));
    fs.mkdirSync(directory, {recursive: true});
    const java = await run(javaUrl, secret);
    const php = await run(phpUrl, secret);
    const differences = [];
    for (const item of collection.item) {
        try {
            assert.ok(java.responses[item.name], 'Missing Java response');
            assert.ok(php.responses[item.name], 'Missing PHP response');
            assert.deepStrictEqual(php.responses[item.name], java.responses[item.name]);
        } catch {
            differences.push({case: item.name, java: java.responses[item.name], php: php.responses[item.name]});
        }
    }
    const report = {baselineCommit: 'b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8',
        java: {url: javaUrl, requests: java.requests, assertions: java.assertions, failures: java.failures},
        php: {url: phpUrl, requests: php.requests, assertions: php.assertions, failures: php.failures},
        matched: collection.item.length - differences.length, total: collection.item.length, differences};
    // Only synthetic response data is saved; tokens and request headers are excluded.
    for (const [name, value] of Object.entries({java: java.responses, php: php.responses, report})) {
        fs.writeFileSync(path.join(directory, name + '.json'), JSON.stringify(value, null, 2) + '\n');
    }
    console.log(JSON.stringify({...report, differences: differences.map(d => d.case), reportDirectory: directory}, null, 2));
    if (differences.length || java.failures.length || php.failures.length) process.exitCode = 1;
})().catch(error => { console.error(error.message); process.exitCode = 1; });

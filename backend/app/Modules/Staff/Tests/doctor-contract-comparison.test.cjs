const test = require('node:test');
const assert = require('node:assert/strict');
const {compareDoctorResponse} = require('./compare-doctor-contract.cjs');
const {records} = require('./doctor-db-errors.fixture.json');

for (const record of records) {
    test('accept captured equivalent: ' + record.case, () => {
        const result = compareDoctorResponse(record.request, record.java, record.php);
        assert.equal(result.match, 'equivalent');
        assert.deepEqual(result.evidence, {rule: 'doctor-full-name-data-too-long-v1', status: 500,
            table: 'doctor', column: 'full_name', category: 'DATA_TOO_LONG', actual: 201, maximum: 200,
            operation: record.request.method});
    });
}
test('strict responses remain strict, with no rewriting', () => {
    const record = structuredClone(records[0]);
    const before = structuredClone(record);
    assert.equal(compareDoctorResponse(record.request, record.java, record.java).match, 'strict');
    compareDoctorResponse(record.request, record.java, record.php);
    assert.deepEqual(record, before);
});

const reject = {
    'wrong HTTP status': r => { r.php.status = 400; },
    'wrong column': r => { r.php.body = r.php.body.replace('full_name', 'license_num'); },
    'wrong Oracle table': r => { r.java.body = r.java.body.replace('"DOCTOR"', '"PATIENT"'); },
    'wrong Oracle code': r => { r.java.body = r.java.body.replace('ORA-12899', 'ORA-00001'); },
    'wrong limit': r => { r.java.body = r.java.body.replace('maximum: 200', 'maximum: 199'); },
    'wrong actual size': r => { r.java.body = r.java.body.replace('actual: 201', 'actual: 202'); },
    'payload does not explain error': r => { r.request.body.raw = JSON.stringify({fullName: 'short'}); },
    'malformed body': r => { r.request.body.raw = '{'; },
    'wrong route': r => { r.request.url = '{{baseUrl}}/api/patients'; },
    'wrong method': r => { r.request.method = 'DELETE'; },
    'wrong SQL operation': r => { r.java.body = r.java.body.replace('insert into doctor', 'delete from doctor'); },
    'wrong MySQL row': r => { r.php.body = r.php.body.replace('row 1', 'row 2'); },
    'extra diagnostic suffix': r => { r.php.body += ' unexpected detail'; },
    'Content-Type mismatch': r => { r.php.contentType = 'application/json'; },
    'unrecognized response metadata': r => { r.php.extra = true; },
    'tampered raw bytes': r => { r.php.bodyBase64 = Buffer.from('different bytes').toString('base64'); },
    '401 charset differences must be fixed in application': r => {
        r.java = {status: 401, contentType: 'text/plain;charset=ISO-8859-1', body: 'Invalid or expired token'};
        r.php = {...r.java, contentType: 'text/plain;charset=UTF-8'};
    },
};
for (const [name, mutate] of Object.entries(reject)) {
    test('reject ' + name, () => {
        const record = structuredClone(records[0]);
        mutate(record);
        assert.equal(compareDoctorResponse(record.request, record.java, record.php).match, 'different');
    });
}
test('missing transports do not compare equal', () => {
    assert.equal(compareDoctorResponse(records[0].request, undefined, undefined).match, 'different');
});

test('JSON member order and escaping preserve structured equality and raw evidence', () => {
    const java = {status: 200, contentType: 'application/json', body: {name: 'é', active: true},
        bodyBase64: Buffer.from('{"name":"é","active":true}').toString('base64')};
    const php = {...java, bodyBase64: Buffer.from('{"active":true,"name":"\\u00e9"}').toString('base64')};
    const before = structuredClone({java, php});
    assert.equal(compareDoctorResponse({}, java, php).match, 'strict');
    assert.deepEqual({java, php}, before);
});

test('JSON raw bytes must represent the captured structured body', () => {
    const java = {status: 200, contentType: 'application/json', body: {active: true},
        bodyBase64: Buffer.from('{"active":true}').toString('base64')};
    const php = {...java, bodyBase64: Buffer.from('{"active":false}').toString('base64')};
    assert.equal(compareDoctorResponse({}, java, php).match, 'different');
});

test('plain text byte mismatches are never treated as JSON serialization differences', () => {
    const java = {status: 401, contentType: 'text/plain;charset=ISO-8859-1', body: 'é',
        bodyBase64: Buffer.from([0xe9]).toString('base64')};
    const php = {...java, bodyBase64: Buffer.from('é').toString('base64')};
    assert.equal(compareDoctorResponse({}, java, php).match, 'different');
});
test('schema names may differ without changing the bounded error category', () => {
    const record = structuredClone(records[0]);
    record.java.body = record.java.body.replace('STAFF31_LIST_20261210', 'ANOTHER_TEST_SCHEMA');
    assert.equal(compareDoctorResponse(record.request, record.java, record.php).match, 'equivalent');
});

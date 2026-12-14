const test = require('node:test');
const assert = require('node:assert/strict');
const {compare} = require('./run-patient-contract.cjs');
const response = (status, body, contentType = 'text/plain;charset=UTF-8') => ({status,body,contentType,bodyBase64:Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)).toString('base64')});

test('JSON property order is immaterial; values, status and content type are strict', () => {
    assert.equal(compare({}, response(200,{a:1,b:null},'application/json'),response(200,{b:null,a:1},'application/json')).match,'strict');
    for(const bad of [response(200,{a:1,b:''},'application/json'),response(201,{a:1,b:null},'application/json'),response(200,{a:1,b:null},'text/plain')]) {
        assert.equal(compare({},response(200,{a:1,b:null},'application/json'),bad).match,'mismatch');
    }
});

test('native data-too-long policy requires both known diagnostics and explicit category', () => {
    const j=response(500,'An unexpected error occurred: could not execute statement [ORA-12899: value too large]');
    const p=response(500,"An unexpected error occurred: SQLSTATE[22001]: String data, right truncated: 1406 Data too long for column 'full_name'");
    assert.equal(compare({driverCategory:'data-too-long'},j,p).match,'driver-diagnostic');
    assert.equal(compare({},j,p).match,'mismatch');
    for(const bad of [response(400,p.body),response(500,'An unexpected error occurred: unrelated'),response(500,p.body,'application/json')]) {
        assert.equal(compare({driverCategory:'data-too-long'},j,bad).match,'mismatch');
    }
});

test('CLOB policy does not accept unrelated 500s, modified messages, or missing captures', () => {
    const j=response(500,'An unexpected error occurred: ORA-00932: inconsistent datatypes: expected - got CLOB');
    const p=response(500,'An unexpected error occurred: Cannot sort Patient.medicalHistory: ORDER BY on CLOB is not supported by the Java Oracle baseline');
    assert.equal(compare({driverCategory:'clob-sort'},j,p).match,'driver-diagnostic');
    const upper=response(500,"An unexpected error occurred: org.hibernate.query.sqm.produce.function.FunctionArgumentException: Parameter 1 of function 'upper()' has type 'STRING', but argument is of type 'java.lang.String' mapped to 'CLOB'; Bad SELECT p FROM Patient p WHERE p.isActive = :isActive ORDER BY UPPER(p.medicalHistory) asc grammar [JPQL]");
    assert.equal(compare({driverCategory:'clob-sort'},upper,p).match,'driver-diagnostic');
    assert.equal(compare({driverCategory:'clob-sort'},response(500,upper.body.replace("mapped to 'CLOB'", "mapped to 'INTEGER'")),p).match,'mismatch');
    assert.equal(compare({},j,p).match,'mismatch');
    assert.equal(compare({driverCategory:'clob-sort'},j,response(500,p.body+' changed')).match,'mismatch');
    assert.equal(compare({driverCategory:'clob-sort'},response(500,'An unexpected error occurred: DB offline'),p).match,'mismatch');
    assert.equal(compare({},null,p).match,'missing');
});

test('string responses compare original bytes including 401 encoding', () => {
    const a=response(401,'Missing Authorization Bearer token','text/plain;charset=ISO-8859-1');
    assert.equal(compare({},a,{...a}).match,'strict');
    assert.equal(compare({},a,{...a,bodyBase64:a.bodyBase64+'AA=='}).match,'mismatch');
});

import path from 'node:path';
import { connect, prepare, seed } from './fixtures.mjs';
import { scenario } from '../fixtures/scenario.mjs';
import { root, readJson, writeJson, runtime } from './common.mjs';
import {readFixtures} from './read-fixtures.mjs';
import assert from 'node:assert/strict';
const target=process.argv[2]; if(!['java','local'].includes(target))throw new Error('Usage: check-reset.mjs java|local');
const expected={};for(const row of scenario('<hash>'))expected[row.table]=(expected[row.table]??0)+1;
const checks=[];
for(let i=0;i<2;i++) {
  await seed(target);
  const db=await connect(target,prepare());const counts={};
  const state=readJson(path.join(runtime,`${target}.fixture-state.json`));let values;
  try {for(const table of Object.keys(expected)) {const result=await db.query(`SELECT COUNT(*) FROM ${table}`);const count=target==='java'?result.rows[0][0]:Object.values(result[0])[0];if(count!==expected[table])throw new Error(`Unexpected fixture count: ${table}`);counts[table]=count;} values=await readFixtures(db,target,state.aliases,prepare().loginPassword);}
  finally {await db.close();}
  checks.push({seededAt:state.seededAt,counts,manifestHash:state.manifestHash,aliases:state.aliases,values});
}
if(JSON.stringify(checks[0].counts)!==JSON.stringify(checks[1].counts)||checks[0].manifestHash!==checks[1].manifestHash)throw new Error('Reset did not reproduce fixture');
assert.deepStrictEqual(checks[0].values,checks[1].values,'Reset must reproduce all actual DB values, including defaults');
// Deliberately change a business value without changing row counts, prove the readback rejects it, then roll back.
const probe=await connect(target,prepare());let mutationRejected=false;
try{
  await probe.begin();await probe.query(`UPDATE consultation_fee SET price = price + 1 WHERE fee_id = ${target==='java'?':1':'?'}`,[checks[1].aliases.fee]);
  try{await readFixtures(probe,target,checks[1].aliases,prepare().loginPassword);}catch(error){if(error.code==='ERR_ASSERTION')mutationRejected=true;else throw error;}
  assert.ok(mutationRejected,'Readback must reject a changed price even with identical row counts');
}finally{await probe.rollback();await probe.close();}
const otherFile=path.join(root,'reports',`${target==='java'?'local':'java'}-reset.json`);
const fs=await import('node:fs');let crossDatabase='pending';
if(fs.existsSync(otherFile)){const other=readJson(otherFile);if(other.checks[1].manifestHash===checks[1].manifestHash){assert.deepStrictEqual(other.checks[1].values,checks[1].values,'Oracle/MySQL values differ');crossDatabase='passed';}}
writeJson(path.join(root,'reports',`${target}-reset.json`),{target,source:'live-database',checks,pass:true,crossDatabase,mutationRejected,scope:'All declared fields and DB defaults read back; dates/prices/states/BCrypt/FK aliases compared; IDs independent. Deliberate price mutation rejected and rolled back.'});
console.log(`${target}: two complete readback resets PASS; cross database=${crossDatabase}.`);

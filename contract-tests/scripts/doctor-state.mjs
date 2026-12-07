import path from 'node:path';
import {connect,prepare} from './fixtures.mjs';
import {readJson,writeJson,root,runtime} from './common.mjs';
const target=process.argv[2];if(!['java','local'].includes(target))throw new Error('Expected java or local');
const aliases=readJson(path.join(runtime,`${target}.aliases.json`));const db=await connect(target,prepare());
try {
  const result=await db.query(`SELECT is_active FROM doctor WHERE doctor_id = ${target==='java'?':1':'?'}`,[aliases.doctorInactive]);
  const active=target==='java'?result.rows[0][0]:Object.values(result[0])[0];
  writeJson(path.join(root,'reports',`${target}-doctor-state.json`),{source:'live-database',target,observedAt:new Date().toISOString(),fixtureAlias:'doctorInactive',initialFixtureActive:0,afterGetByIdActive:active,note:'Run after runtime-probes and before another seed; observes persistence, not just response.'});
  console.log(`${target}: inactive fixture doctor after GET persisted is_active=${active}`);
}finally{await db.close();}

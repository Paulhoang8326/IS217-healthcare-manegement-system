import path from 'node:path';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import {seed,connect,prepare} from './fixtures.mjs';
import {root,runtime,readJson,writeJson,hash,safeError} from './common.mjs';
import {scenario19,fixture19Version,futureDate} from '../fixtures/scheduling-appointment.mjs';

export async function seed19(target) {
  if(!['java','local'].includes(target)) throw new Error('Target must be java or local');
  const manifest=readJson(path.join(root,'scheduling-appointment-cases.json'));
  assert.equal(manifest.schedulingToday,new Date().toISOString().slice(0,10),'Rebuild Scheduling collection after UTC date change');
  await seed(target);
  const secrets=prepare(),db=await connect(target,secrets);
  const state=readJson(path.join(runtime,`${target}.fixture-state.json`));
  const aliases={...state.aliases};
  const rows=scenario19(bcrypt.hashSync(secrets.loginPassword,10));
  try {
    await db.begin();
    for(const row of rows) {
      const binds=[];
      const expressions=Object.values(row.values).map(value=>{
        binds.push(value?.ref?(value.requestCode?`${value.requestCode}-${aliases[value.ref]}`:aliases[value.ref]):value?.date??value?.timestamp??value);
        if(value?.ref) assert.ok(Number.isSafeInteger(aliases[value.ref]),`Unknown alias ${value.ref}`);
        const bind=target==='java'?`:${binds.length}`:'?';
        if(value?.date)return target==='java'?`TO_DATE(${bind},'YYYY-MM-DD')`:bind;
        if(value?.timestamp)return target==='java'?`TO_TIMESTAMP(${bind},'YYYY-MM-DD"T"HH24:MI:SS')`:`CAST(REPLACE(${bind},'T',' ') AS DATETIME(6))`;
        return bind;
      });
      let sql=`INSERT INTO ${row.table} (${Object.keys(row.values).join(',')}) VALUES (${expressions.join(',')})`;
      if(target==='java') {
        const {default:oracle}=await import('oracledb');
        const r=await db.query(`${sql} RETURNING ${row.pk} INTO :${binds.length+1}`,[...binds,{dir:oracle.BIND_OUT,type:oracle.NUMBER}]);
        aliases[row.alias]=r.outBinds[0][0];
      } else aliases[row.alias]=(await db.query(sql,binds)).insertId;
    }
    await db.commit();
    const collision=await db.query(`SELECT COUNT(*) AS n FROM doctor WHERE doctor_id = ${target==='java'?':1':'?'}`,[aliases.s19AccountFallback]);
    assert.equal(Number(target==='java'?collision.rows[0][0]:collision[0].n),0,'Account fallback fixture must not collide with a doctor ID');
    // Read back every declared value, including dates, prices, states and references.
    let checked=0;
    for(const row of rows) {
      const columns=Object.entries(row.values);
      const expressions=columns.map(([key,v],i)=>{
        let expr=key;
        if(v?.date)expr=target==='java'?`TO_CHAR(${key},'YYYY-MM-DD')`:`DATE_FORMAT(${key},'%Y-%m-%d')`;
        if(v?.timestamp)expr=target==='java'?`TO_CHAR(${key},'YYYY-MM-DD"T"HH24:MI:SS')`:`DATE_FORMAT(${key},'%Y-%m-%dT%H:%i:%s')`;
        return `${expr} AS c${i}`;
      });
      const r=await db.query(`SELECT ${expressions.join(',')} FROM ${row.table} WHERE ${row.pk} = ${target==='java'?':1':'?'}`,[aliases[row.alias]]);
      const records=target==='java'?r.rows:r;
      assert.equal(records.length,1,row.alias);
      for(const [[,v],i] of columns.map((v,i)=>[v,i])) {
        let actual=target==='java'?records[0][i]:records[0][`c${i}`];
        if(actual&&typeof actual.getData==='function')actual=await actual.getData();
        const expected=v?.ref?(v.requestCode?`${v.requestCode}-${aliases[v.ref]}`:aliases[v.ref]):v?.date??v?.timestamp??v;
        assert.equal(String(actual),String(expected),`${row.alias}.${columns[i][0]}`);checked++;
      }
    }
    const env=readJson(path.join(root,'env',`${target}.json`));
    for(const [key,value] of Object.entries({...aliases,s19Date:futureDate,s19FixtureVersion:fixture19Version})) {
      const entry=env.values.find(x=>x.key===key);
      if(entry)entry.value=String(value);else env.values.push({key,value:String(value),enabled:true});
    }
    writeJson(path.join(root,'env',`${target}.json`),env);
    writeJson(path.join(runtime,`${target}.fixture-state.json`),{...state,aliases,extensionVersion:fixture19Version,manifestHash:hash(state.manifestHash+JSON.stringify(scenario19())+manifest.schedulingToday)});
    writeJson(path.join(runtime,`${target}.aliases.json`),aliases);
    writeJson(path.join(root,'reports',`${target}-scheduling-appointment-fixture-verification.json`),{target,extensionVersion:fixture19Version,rows:scenario19().length,declaredValuesChecked:checked,pass:true});
    console.log(`#19 ${target}: ${scenario19().length} additive fixture rows verified (${checked} values).`);
  } catch(error) {await db.rollback();throw error;} finally {await db.close();}
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','fixtures19.mjs')) {
  try {await seed19(process.argv[2]);} catch(error) {console.error(`Fixture19 failed: ${safeError(error)} ${error.message?.replace(/'[^']*'/g,"'<redacted>'")}`);process.exitCode=1;}
}

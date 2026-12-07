import path from 'node:path';
import assert from 'node:assert/strict';
import {seedMedical19} from './fixtures-medical-record19.mjs';
import {connect,prepare} from './fixtures.mjs';
import {root,runtime,readJson,writeJson,hash,safeError} from './common.mjs';
import {scenarioService19,serviceFixtureVersion,servicePdfIDs} from '../fixtures/service19.mjs';
export async function seedService19(target){
  await seedMedical19(target);
  const db=await connect(target,prepare()),state=readJson(path.join(runtime,`${target}.fixture-state.json`)),a={...state.aliases},rows=scenarioService19();
  const value=v=>v?.ref?(v.requestCode?`${v.requestCode}-${a[v.ref]}`:a[v.ref]):v?.date??v?.timestamp??v;
  try{
    await db.begin();
    for(const r of rows){const b=[],expressions=Object.values(r.values).map(v=>{if(v?.ref)assert.ok(Number.isSafeInteger(a[v.ref]),'Unknown fixture FK');b.push(value(v));const p=target==='java'?`:${b.length}`:'?';return v?.timestamp?(target==='java'?`TO_TIMESTAMP(${p},'YYYY-MM-DD"T"HH24:MI:SS')`:`CAST(REPLACE(${p},'T',' ') AS DATETIME(6))`):p;});
      const sql=`INSERT INTO ${r.table} (${Object.keys(r.values).join(',')}) VALUES (${expressions.join(',')})`;
      if(target==='java'&&r.pk){const {default:oracle}=await import('oracledb');const x=await db.query(`${sql} RETURNING ${r.pk} INTO :${b.length+1}`,[...b,{dir:oracle.BIND_OUT,type:oracle.NUMBER}]);a[r.alias]=x.outBinds[0][0];}else{const x=await db.query(sql,b);if(r.pk)a[r.alias]=x.insertId;}}
    await db.commit();let checked=0;
    for(const r of rows){const cols=Object.entries(r.values),where=r.pk?[[r.pk,a[r.alias]]]:cols.filter(([,v])=>v?.ref).map(([k,v])=>[k,value(v)]);
      const expr=cols.map(([k,v],i)=>`${v?.timestamp?(target==='java'?`TO_CHAR(${k},'YYYY-MM-DD"T"HH24:MI:SS')`:`DATE_FORMAT(${k},'%Y-%m-%dT%H:%i:%s')`):k} AS c${i}`);
      const x=await db.query(`SELECT ${expr.join(',')} FROM ${r.table} WHERE ${where.map(([k],i)=>`${k} = ${target==='java'?':'+(i+1):'?'}`).join(' AND ')}`,where.map(([,v])=>v)),records=target==='java'?x.rows:x;assert.equal(records.length,1,r.alias);
      for(let i=0;i<cols.length;i++){let v=target==='java'?records[0][i]:records[0][`c${i}`];if(v&&typeof v.getData==='function')v=await v.getData();assert.equal(String(v),String(value(cols[i][1])),`${r.alias}.${cols[i][0]}`);checked++;}}
    const env=readJson(path.join(root,'env',`${target}.json`));
    for(const [key,v]of Object.entries({...a,...servicePdfIDs,sv19FixtureVersion:serviceFixtureVersion})){const e=env.values.find(x=>x.key===key);if(e)e.value=String(v);else env.values.push({key,value:String(v),enabled:true});}
    writeJson(path.join(root,'env',`${target}.json`),env);
    writeJson(path.join(runtime,`${target}.fixture-state.json`),{...state,aliases:{...a,...servicePdfIDs},extensionVersion:serviceFixtureVersion,manifestHash:hash(state.manifestHash+JSON.stringify(rows)+JSON.stringify(servicePdfIDs))});
    writeJson(path.join(root,'reports',`${target}-service-fixture-verification.json`),{target,source:'live-database-readback',rows:rows.length,declaredValuesChecked:checked,extensionVersion:serviceFixtureVersion,pass:true});
    console.log(`#19 MedicalService ${target}: ${rows.length} additive rows, ${checked} values verified.`);
  }catch(e){await db.rollback();throw e;}finally{await db.close();}
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','fixtures-service19.mjs')){try{await seedService19(process.argv[2]);}catch(e){console.error(`Service seed: ${safeError(e)} ${e.message?.replace(/'[^']*'/g,"'<redacted>'")}`);process.exitCode=1;}}

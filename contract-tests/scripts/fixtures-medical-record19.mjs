import path from 'node:path';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import {seed,connect,prepare} from './fixtures.mjs';
import {root,runtime,readJson,writeJson,hash,signToken,safeError} from './common.mjs';
import {scenarioMedical19,mrFixtureVersion} from '../fixtures/medical-record19.mjs';
export async function seedMedical19(target) {
  if(!['java','local'].includes(target))throw new Error('Invalid target');
  await seed(target);
  const secrets=prepare(),db=await connect(target,secrets),state=readJson(path.join(runtime,`${target}.fixture-state.json`));
  const aliases={...state.aliases},rows=scenarioMedical19(bcrypt.hashSync(secrets.loginPassword,10));
  const resolve=v=>v?.ref?(v.requestCode?`${v.requestCode}-${aliases[v.ref]}`:aliases[v.ref]):v?.date??v?.timestamp??v;
  try {
    await db.begin();
    for(const row of rows) {
      const binds=[],expr=Object.values(row.values).map(v=>{
        if(v?.ref)assert.ok(Number.isSafeInteger(aliases[v.ref]),`Unknown FK ${v.ref}`);
        binds.push(resolve(v));const b=target==='java'?`:${binds.length}`:'?';
        if(v?.date)return target==='java'?`TO_DATE(${b},'YYYY-MM-DD')`:b;
        if(v?.timestamp)return target==='java'?`TO_TIMESTAMP(${b},'YYYY-MM-DD"T"HH24:MI:SS')`:`CAST(REPLACE(${b},'T',' ') AS DATETIME(6))`;
        return b;
      });
      const sql=`INSERT INTO ${row.table} (${Object.keys(row.values).join(',')}) VALUES (${expr.join(',')})`;
      if(target==='java'&&row.pk) {
        const {default:oracle}=await import('oracledb');const r=await db.query(`${sql} RETURNING ${row.pk} INTO :${binds.length+1}`,[...binds,{dir:oracle.BIND_OUT,type:oracle.NUMBER}]);aliases[row.alias]=r.outBinds[0][0];
      }else {const r=await db.query(sql,binds);if(row.pk)aliases[row.alias]=r.insertId;}
    }
    await db.commit();
    let checked=0;
    for(const row of rows) {
      const cols=Object.entries(row.values),where=row.pk?[[row.pk,aliases[row.alias]]]:cols.filter(([,v])=>v?.ref).map(([k,v])=>[k,resolve(v)]);
      assert.ok(where.length,'Fixture needs keyed readback');
      const expr=cols.map(([key,v],i)=>`${v?.date?(target==='java'?`TO_CHAR(${key},'YYYY-MM-DD')`:`DATE_FORMAT(${key},'%Y-%m-%d')`):v?.timestamp?(target==='java'?`TO_CHAR(${key},'YYYY-MM-DD"T"HH24:MI:SS')`:`DATE_FORMAT(${key},'%Y-%m-%dT%H:%i:%s')`):key} AS c${i}`);
      const r=await db.query(`SELECT ${expr.join(',')} FROM ${row.table} WHERE ${where.map(([k],i)=>`${k} = ${target==='java'?':'+(i+1):'?'}`).join(' AND ')}`,where.map(([,v])=>v));
      const records=target==='java'?r.rows:r;assert.equal(records.length,1,row.alias);
      for(let i=0;i<cols.length;i++) {
        let actual=target==='java'?records[0][i]:records[0][`c${i}`];if(actual&&typeof actual.getData==='function')actual=await actual.getData();
        assert.equal(String(actual),String(resolve(cols[i][1])),`${row.alias}.${cols[i][0]}`);checked++;
      }
    }
    const now=Math.floor(Date.now()/1000),env=readJson(path.join(root,'env',`${target}.json`));
    const extra={...aliases,m19FixtureVersion:mrFixtureVersion,
      tokenMDoctor2:signToken(secrets.jwt,{sub:'mdoctor2@contract18.test',accountId:aliases.mAccountDoctor2,roleName:'DOCTOR',iat:now,exp:now+3600}),
      tokenMPatient2:signToken(secrets.jwt,{sub:'mpatient2@contract18.test',accountId:aliases.mAccountPatient2,roleName:'PATIENT',iat:now,exp:now+3600})};
    for(const [key,v]of Object.entries(extra)){const e=env.values.find(x=>x.key===key);if(e)e.value=String(v);else env.values.push({key,value:String(v),enabled:true,type:/token/i.test(key)?'secret':'default'});}
    writeJson(path.join(root,'env',`${target}.json`),env);
    writeJson(path.join(runtime,`${target}.fixture-state.json`),{...state,aliases,extensionVersion:mrFixtureVersion,manifestHash:hash(state.manifestHash+JSON.stringify(scenarioMedical19()))});
    writeJson(path.join(runtime,`${target}.aliases.json`),aliases);
    writeJson(path.join(root,'reports',`${target}-medical-record-fixture-verification.json`),{target,extensionVersion:mrFixtureVersion,rows:rows.length,declaredValuesChecked:checked,pass:true});
    console.log(`#19 MedicalRecord ${target}: ${rows.length} extension rows, ${checked} values verified.`);
  }catch(error){await db.rollback();throw error;}finally{await db.close();}
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','fixtures-medical-record19.mjs')) {
  try{await seedMedical19(process.argv[2]);}catch(error){console.error(`MR fixture failed: ${safeError(error)} ${error.message?.replace(/'[^']*'/g,"'<redacted>'")}`);process.exitCode=1;}
}

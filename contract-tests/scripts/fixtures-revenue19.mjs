import path from 'node:path';
import assert from 'node:assert/strict';
import {seed,connect,prepare} from './fixtures.mjs';
import {root,runtime,readJson,writeJson,hash,safeError} from './common.mjs';
import {scenarioRevenue19,revenueFixtureVersion} from '../fixtures/revenue19.mjs';
export async function seedRevenue19(target) {
  if(!['java','local'].includes(target))throw new Error('Invalid target');
  const manifest=readJson(path.join(root,'revenue-cases19.json'));if(manifest.today!==new Date().toISOString().slice(0,10))throw new Error('Rebuild Revenue collection after UTC date changed');
  await seed(target);
  const secrets=prepare(),db=await connect(target,secrets),state=readJson(path.join(runtime,`${target}.fixture-state.json`));
  const aliases={...state.aliases},rows=scenarioRevenue19();
  const resolve=v=>v?.ref?(v.requestCode?`${v.requestCode}-${aliases[v.ref]}`:aliases[v.ref]):v?.date??v?.timestamp??v;
  try {
    await db.begin();
    for(const row of rows) {
      const binds=[],expr=Object.values(row.values).map(v=>{
        if(v?.ref)assert.ok(Number.isSafeInteger(aliases[v.ref]),`Unknown FK ${v.ref}`);
        binds.push(resolve(v));const b=target==='java'?`:${binds.length}`:'?';
        if(v?.date)return target==='java'?`TO_DATE(${b},'YYYY-MM-DD')`:b;
        if(v?.timestamp)return target==='java'?`TO_TIMESTAMP(${b},'YYYY-MM-DD"T"HH24:MI:SS${v.timestamp.includes('.')?'.FF':''}')`:`CAST(REPLACE(${b},'T',' ') AS DATETIME(6))`;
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
      const expr=cols.map(([key,v],i)=>`${v?.date?(target==='java'?`TO_CHAR(${key},'YYYY-MM-DD')`:`DATE_FORMAT(${key},'%Y-%m-%d')`):v?.timestamp?(target==='java'?`TO_CHAR(${key},'YYYY-MM-DD"T"HH24:MI:SS${v.timestamp.includes('.')?'.FF6':''}')`:`DATE_FORMAT(${key},'%Y-%m-%dT%H:%i:%s${v.timestamp.includes('.')?'.%f':''}')`):key} AS c${i}`);
      const r=await db.query(`SELECT ${expr.join(',')} FROM ${row.table} WHERE ${where.map(([k],i)=>`${k} = ${target==='java'?':'+(i+1):'?'}`).join(' AND ')}`,where.map(([,v])=>v));
      const records=target==='java'?r.rows:r;assert.equal(records.length,1,row.alias);
      for(let i=0;i<cols.length;i++) {
        let actual=target==='java'?records[0][i]:records[0][`c${i}`];if(actual&&typeof actual.getData==='function')actual=await actual.getData();
        assert.equal(String(actual),String(resolve(cols[i][1])),`${row.alias}.${cols[i][0]}`);checked++;
      }
    }
    const env=readJson(path.join(root,'env',`${target}.json`));
    const extra={...aliases,r19FixtureVersion:revenueFixtureVersion,r19Today:manifest.today};
    for(const [key,v]of Object.entries(extra)){const e=env.values.find(x=>x.key===key);if(e)e.value=String(v);else env.values.push({key,value:String(v),enabled:true,type:/token/i.test(key)?'secret':'default'});}
    writeJson(path.join(root,'env',`${target}.json`),env);
    writeJson(path.join(runtime,`${target}.fixture-state.json`),{...state,aliases,extensionVersion:revenueFixtureVersion,manifestHash:hash(state.manifestHash+JSON.stringify(scenarioRevenue19())+manifest.today)});
    writeJson(path.join(runtime,`${target}.aliases.json`),aliases);
    writeJson(path.join(root,'reports',`${target}-revenue-fixture-verification.json`),{target,extensionVersion:revenueFixtureVersion,rows:rows.length,declaredValuesChecked:checked,pass:true});
    console.log(`#19 Revenue ${target}: ${rows.length} extension rows, ${checked} values verified.`);
  }catch(error){await db.rollback();throw error;}finally{await db.close();}
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','fixtures-revenue19.mjs')) {
  try{await seedRevenue19(process.argv[2]);}catch(error){console.error(`Revenue fixture failed: ${safeError(error)} ${error.message?.replace(/'[^']*'/g,"'<redacted>'")}`);process.exitCode=1;}
}

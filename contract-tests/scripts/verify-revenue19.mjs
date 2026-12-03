import path from 'node:path';
import assert from 'node:assert/strict';
import {root,runtime,readJson,writeJson,hash,safeError} from './common.mjs';
import {connect,prepare} from './fixtures.mjs';
import {scenarioRevenue19} from '../fixtures/revenue19.mjs';
import {exactJson} from './snapshot.mjs';
const tables={payment_transaction:'transaction_id',payment_record:'payment_record_id',medicine_lot:'medicine_lot_id'};
async function data(value){if(value&&typeof value.getData==='function')return await value.getData();return value instanceof Date?value.toISOString():value;}
export function verifyRevenueBodies19(report,manifest){
  const checks=[];
  for(const spec of manifest.cases.filter(c=>c.expectedReport)){
    const response=report.cases.find(c=>c.id===spec.id)?.response;
    try{assert.equal(response?.status,200);assert.equal(response.format,'json');assert.equal(response.headers['content-type'],'application/json');assert.deepStrictEqual(response.body,exactJson(JSON.stringify(spec.expectedReport)));checks.push({id:spec.id,pass:true});}
    catch{checks.push({id:spec.id,pass:false,reason:'Expected exact numeric JSON report/reference, including field sets, null/types, dates and array order'});}
  }
  return {source:'independent-integer-cent-fixture-reference-vs-lossless-HTTP-JSON',checks,total:checks.length,passed:checks.filter(c=>c.pass).length,pass:checks.every(c=>c.pass)};
}
export async function snapshotRevenue19(target){
  const db=await connect(target,prepare()),state=readJson(path.join(runtime,`${target}.fixture-state.json`)),snapshot={target,manifestHash:state.manifestHash,tables:{}};
  try{for(const [table,pk]of Object.entries(tables)){
    // Format temporal columns in SQL so snapshot hashes retain sub-millisecond DB precision.
    const schema=target==='java'?(await db.query("SELECT COLUMN_NAME,DATA_TYPE FROM USER_TAB_COLUMNS WHERE TABLE_NAME = :1 ORDER BY COLUMN_ID",[table.toUpperCase()])).rows:(await db.query('SELECT COLUMN_NAME,DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION',[table])).map(c=>[c.COLUMN_NAME,c.DATA_TYPE]);
    const expressions=schema.map(([name,type])=>{assert.match(name,/^[a-zA-Z0-9_]+$/);if(target==='java'){if(type==='DATE')return "TO_CHAR("+name+",'YYYY-MM-DD\"T\"HH24:MI:SS') AS "+name;if(type.startsWith('TIMESTAMP'))return "TO_CHAR("+name+",'YYYY-MM-DD\"T\"HH24:MI:SS.FF9') AS "+name;}else{if(type==='date')return "DATE_FORMAT("+name+",'%Y-%m-%d') AS "+name;if(type==='datetime'||type==='timestamp')return "DATE_FORMAT("+name+",'%Y-%m-%dT%H:%i:%s.%f') AS "+name;}return name;});
    const result=await db.query(`SELECT ${expressions.join(',')} FROM ${table} ORDER BY ${pk}`),rows=[];
    for(const row of target==='java'?result.rows:result){const out={};if(target==='java'){for(let i=0;i<result.metaData.length;i++)out[result.metaData[i].name.toLowerCase()]=await data(row[i]);}else for(const [k,v]of Object.entries(row))out[k.toLowerCase()]=await data(v);rows.push(Object.fromEntries(Object.entries(out).sort(([a],[b])=>a.localeCompare(b))));}
    const normalized=structuredClone(rows);if(table==='medicine_lot'){const lot=normalized.find(row=>row[pk]===state.aliases.rLot_reduced);assert.ok(lot);snapshot.quantity=lot.quantity;lot.quantity=10;}
    snapshot.tables[table]={rows:rows.length,sha256:hash(JSON.stringify(rows)),exceptPlannedQuantitySha256:hash(JSON.stringify(normalized))};
  }}finally{await db.close();}return snapshot;
}
export async function verifyRevenue19(target){
  const http=readJson(path.join(root,'reports',`${target}-revenue.json`)),manifest=readJson(path.join(root,'revenue-cases19.json')),state=readJson(path.join(runtime,`${target}.fixture-state.json`)),before=readJson(path.join(runtime,`${target}.revenue-before19.json`)),after=await snapshotRevenue19(target),a=state.aliases,checks=[];
  assert.deepStrictEqual(http.aliases,a);assert.equal(http.metadata.manifestHash,before.manifestHash);assert.equal(after.manifestHash,before.manifestHash);
  for(const table of Object.keys(tables))checks.push({name:`${table}: all rows/columns unchanged except explicit supporting lot quantity`,rows:after.tables[table].rows,before:before.tables[table].exceptPlannedQuantitySha256,after:after.tables[table].exceptPlannedQuantitySha256,pass:before.tables[table].exceptPlannedQuantitySha256===after.tables[table].exceptPlannedQuantitySha256});
  checks.push({name:'supporting real API reduced quantity 10 -> 3',before:before.quantity,after:after.quantity,pass:before.quantity===10&&after.quantity===3});
  const db=await connect(target,prepare());
  async function check(name,sql,binds,expected){try{let n=0;const r=await db.query(sql.replaceAll('?',()=>target==='java'?`:${++n}`:'?'),binds),records=target==='java'?r.rows:r.map(row=>Object.values(row)),actual=await Promise.all(records.map(row=>Promise.all(row.map(data))));assert.deepStrictEqual(actual,expected);checks.push({name,expected,actual,pass:true});}catch(e){checks.push({name,expected,error:safeError(e),details:e.code==='ERR_ASSERTION'?e.message:'DB readback query failed',pass:false});}}
  try{
    for(const row of scenarioRevenue19()){
      const columns=Object.entries(row.values),expected=columns.map(([key,v])=>row.alias==='rLot_reduced'&&key==='quantity'?3:v?.ref?a[v.ref]:v?.date??v?.timestamp??v);
      const expressions=columns.map(([key,v])=>v?.date?(target==='java'?`TO_CHAR(${key},'YYYY-MM-DD')`:`DATE_FORMAT(${key},'%Y-%m-%d')`):v?.timestamp?(target==='java'?`TO_CHAR(${key},'YYYY-MM-DD"T"HH24:MI:SS.FF6')`:`DATE_FORMAT(${key},'%Y-%m-%dT%H:%i:%s.%f')`):key);
      await check(`${row.alias}: every declared fixture value after HTTP`, `SELECT ${expressions.join(',')} FROM ${row.table} WHERE ${row.pk} = ?`,[a[row.alias]],[expected]);
    }
    const date=col=>target==='java'?`TO_CHAR(${col},'YYYY-MM-DD')`:`DATE_FORMAT(${col},'%Y-%m-%d')`;
    await check('SUCCESS-only month fixture: eight transactions and exact sum',`SELECT COUNT(*),SUM(transfer_amount) FROM payment_transaction WHERE process_status = 'SUCCESS' AND ${date('transaction_date')} >= ? AND ${date('transaction_date')} <= ?`,['2030-05-01','2030-05-31'],[[8,112.73]]);
    await check('FAILED/PENDING controls remain excluded, not rewritten',`SELECT process_status,COUNT(*) FROM payment_transaction WHERE ${date('transaction_date')} >= ? AND ${date('transaction_date')} <= ? GROUP BY process_status ORDER BY process_status`,['2030-05-01','2030-05-31'],[['FAILED',1],['PENDING',1],['SUCCESS',8]]);
    await check('current quantity expense includes inactive/expired and ignores null price',`SELECT SUM(quantity * import_price) FROM medicine_lot WHERE ${date('import_date')} >= ? AND ${date('import_date')} <= ?`,['2030-05-01','2030-05-31'],[[119.83]]);
    if(target==='java'){
      await check('Oracle amount positive check retained',"SELECT SEARCH_CONDITION FROM USER_CONSTRAINTS WHERE CONSTRAINT_NAME = 'CHK_PAYTXN_AMOUNT'",[],[['transfer_amount > 0']]);
      await check('null quantity/amount/gateway impossible; null import price allowed',"SELECT TABLE_NAME,COLUMN_NAME,NULLABLE FROM USER_TAB_COLUMNS WHERE (TABLE_NAME = 'PAYMENT_TRANSACTION' AND COLUMN_NAME IN ('TRANSFER_AMOUNT','GATEWAY')) OR (TABLE_NAME = 'MEDICINE_LOT' AND COLUMN_NAME IN ('QUANTITY','IMPORT_PRICE')) ORDER BY TABLE_NAME,COLUMN_NAME",[],[['MEDICINE_LOT','IMPORT_PRICE','Y'],['MEDICINE_LOT','QUANTITY','N'],['PAYMENT_TRANSACTION','GATEWAY','N'],['PAYMENT_TRANSACTION','TRANSFER_AMOUNT','N']]);
    }
  }finally{await db.close();}
  const reference=verifyRevenueBodies19(http,manifest),result={target,suite:'revenue',source:'live-database-full-snapshot-and-exact-JSON-reference',checkedAt:new Date().toISOString(),collectionHash:http.metadata.collectionHash,manifestHash:http.metadata.manifestHash,checks,total:checks.length,passed:checks.filter(c=>c.pass).length,databasePassed:checks.every(c=>c.pass),reference,pass:checks.every(c=>c.pass)&&reference.pass};
  writeJson(path.join(root,'reports',`${target}-revenue-state19.json`),result);console.log(`${target}/revenue: ${result.passed}/${result.total} DB checks, ${reference.passed}/${reference.total} exact reference checks pass.`);return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','verify-revenue19.mjs')){try{if(!(await verifyRevenue19(process.argv[2])).pass)process.exitCode=1;}catch(e){console.error(`Revenue verify: ${safeError(e)}`);process.exitCode=1;}}

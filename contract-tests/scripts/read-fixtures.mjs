import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import {scenario} from '../fixtures/scenario.mjs';
import {exactJson} from './snapshot.mjs';
export const canonicalTime = value => value.includes('.') ? value.padEnd(value.indexOf('.')+7,'0') : `${value}.000000`;
export const databaseNumber = value => exactJson(String(value).replace(/^(-?)\./,(_,sign)=>`${sign}0.`).replace(/\.$/,''));
export function expectedRows() {
  return scenario('<bcrypt>').map(row=>({alias:row.alias,table:row.table,values:Object.fromEntries(Object.entries(row.values).map(([key,value])=>[key,
    value?.ref ? value.requestCode ? `${value.requestCode}-@${value.ref}` : {$ref:value.ref}
      : value?.timestamp ? canonicalTime(value.timestamp) : value?.date ? value.date
      : key==='password_hash' ? '<bcrypt-verified>' : typeof value==='number' ? exactJson(String(value)) : value]))}));
}
export async function readFixtures(db,target,aliases,password) {
  const rows=scenario('<bcrypt>');const actual=[];const allColumns=[];
  const schema=new Map();
  for(const row of rows) {
    const keys=Object.keys(row.values);
    const declaredColumns=keys.map(key=>{
      const value=row.values[key];let expression=key;
      if(value?.date)expression=target==='java'?`TO_CHAR(${key},'YYYY-MM-DD')`:`DATE_FORMAT(${key},'%Y-%m-%d')`;
      else if(value?.timestamp)expression=target==='java'?`TO_CHAR(CAST(${key} AS TIMESTAMP),'YYYY-MM-DD"T"HH24:MI:SS.FF6')`:`DATE_FORMAT(${key},'%Y-%m-%dT%H:%i:%s.%f')`;
      else if(typeof value==='number')expression=target==='java'?`TO_CHAR(${key},'TM9','NLS_NUMERIC_CHARACTERS=''.,''')`:`CAST(${key} AS CHAR)`;
      return `${expression} AS c${keys.indexOf(key)}`;
    });
    const where=row.pk?[[row.pk,aliases[row.alias]]]:Object.entries(row.values).filter(([,v])=>v?.ref).map(([k,v])=>[k,aliases[v.ref]]);
    assert.ok(where.length,'Fixture row must have a key');
    const result=await db.query(`SELECT ${declaredColumns.join(',')} FROM ${row.table} WHERE ${where.map(([key],i)=>`${key} = ${target==='java'?':'+(i+1):'?'}`).join(' AND ')}`,where.map(([,v])=>v));
    const records=target==='java'?result.rows:result;assert.equal(records.length,1,`Fixture key ${row.alias}`);
    const values={};
    for(let i=0;i<keys.length;i++) {
      const key=keys[i], expected=row.values[key];let value=target==='java'?records[0][i]:records[0][`c${i}`];
      if(value && typeof value.getData==='function')value=await value.getData();
      if(key==='password_hash'){assert.ok(await bcrypt.compare(password,value),`BCrypt ${row.alias}`);value='<bcrypt-verified>';}
      else if(expected?.ref){assert.equal(String(value),expected.requestCode?`${expected.requestCode}-${aliases[expected.ref]}`:String(aliases[expected.ref]),`Foreign key/code ${row.alias}.${key}`);value=expected.requestCode?`${expected.requestCode}-@${expected.ref}`:{$ref:expected.ref};}
      else if(typeof expected==='number')value=databaseNumber(value);
      values[key]=value;
    }
    actual.push({alias:row.alias,table:row.table,values});
    if(!schema.has(row.table)){
      const result=await db.query(target==='java'?'SELECT COLUMN_NAME, DATA_TYPE FROM USER_TAB_COLUMNS WHERE TABLE_NAME = :1 ORDER BY COLUMN_NAME':'SELECT COLUMN_NAME, DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY COLUMN_NAME',[target==='java'?row.table.toUpperCase():row.table]);
      schema.set(row.table,target==='java'?result.rows.map(([name,type])=>[name.toLowerCase(),type]):result.map(r=>[r.COLUMN_NAME,r.DATA_TYPE]));
    }
    const columns=schema.get(row.table).filter(([name])=>name!==row.pk);const expressions=columns.map(([key,type],index)=>{
      if(Object.hasOwn(row.values,key))return 'NULL AS a'+index; // already checked and normalized above
      if(/NUMBER|INT|DECIMAL|NUMERIC|FLOAT|DOUBLE/i.test(type))return `${target==='java'?`TO_CHAR(${key},'TM9','NLS_NUMERIC_CHARACTERS=''.,''')`:`CAST(${key} AS CHAR)`} AS a${index}`;
      if(/DATE|TIME/i.test(type))return `${target==='java'?`TO_CHAR(CAST(${key} AS TIMESTAMP),'YYYY-MM-DD"T"HH24:MI:SS.FF6')`:`DATE_FORMAT(${key},'%Y-%m-%dT%H:%i:%s.%f')`} AS a${index}`;
      return `${key} AS a${index}`;
    });
    const defaultsResult=await db.query(`SELECT ${expressions.join(',')} FROM ${row.table} WHERE ${where.map(([key],i)=>`${key} = ${target==='java'?':'+(i+1):'?'}`).join(' AND ')}`,where.map(([,v])=>v));
    const defaults=target==='java'?defaultsResult.rows[0]:columns.map((_,i)=>defaultsResult[0][`a${i}`]);const complete={...values};
    for(let i=0;i<columns.length;i++){
      const [key,type]=columns[i];if(Object.hasOwn(values,key))continue;let value=defaults[i];if(value&&typeof value.getData==='function')value=await value.getData();
      complete[key]=value===null?null:/NUMBER|INT|DECIMAL|NUMERIC|FLOAT|DOUBLE/i.test(type)?databaseNumber(value):value;
    }
    allColumns.push({alias:row.alias,table:row.table,values:complete});
  }
  assert.deepStrictEqual(actual,expectedRows(),'Database values, dates, prices, states and FK aliases must match the canonical fixture');
  return {declared:actual,complete:allColumns};
}

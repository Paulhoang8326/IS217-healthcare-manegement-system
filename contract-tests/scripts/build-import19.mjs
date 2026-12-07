// Minimal deterministic OOXML test workbooks; no spreadsheet application/dependency required.
import fs from 'node:fs';
import path from 'node:path';
import {root} from './common.mjs';
function crc32(bytes) {let crc=0xffffffff;for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
export function zip(entries) {
  const local=[],central=[];let offset=0;
  for(const [name,text] of Object.entries(entries)) {
    const data=Buffer.from(text),file=Buffer.from(name),crc=crc32(data);
    const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt32LE(crc,14);h.writeUInt32LE(data.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(file.length,26);
    local.push(h,file,data);
    const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc,16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(file.length,28);c.writeUInt32LE(offset,42);central.push(c,file);offset+=h.length+file.length+data.length;
  }
  const size=central.reduce((n,b)=>n+b.length,0),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(entries).length,8);end.writeUInt16LE(Object.keys(entries).length,10);end.writeUInt32LE(size,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,...central,end]);
}
const escape=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function workbook(rows) {
  const xml=rows.map((row,r)=>`<row r="${r+1}">${row.map((v,c)=>typeof v==='number'?`<c r="${'ABCD'[c]}${r+1}" s="1"><v>${v}</v></c>`:`<c r="${'ABCD'[c]}${r+1}" t="inlineStr"><is><t xml:space="preserve">${escape(v)}</t></is></c>`).join('')}</row>`).join('');
  return zip({
    '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml':'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Schedules" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml':'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    'xl/worksheets/sheet1.xml':`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${xml}</sheetData></worksheet>`,
  });
}
export function buildImports() {
  const dir=path.join(root,'fixtures','import19');fs.mkdirSync(dir,{recursive:true});
  const header=['Doctor','Room','Date','Shift'],valid=['Contract Doctor','CT18-ROOM','2032-02-23','MORNING'];
  const data={
    'header-only':[header],'blank-rows':[header,['','','','']],
    'unknown-doctor':[header,['Missing Doctor','CT18-ROOM','2032-02-23','MORNING']],
    'unknown-room':[header,['Contract Doctor','MISSING','2032-02-23','MORNING']],
    'bad-date':[header,['Contract Doctor','CT18-ROOM','not-date','MORNING']],
    evening:[header,['Contract Doctor','CT18-ROOM','2032-02-23','EVENING']],
    'duplicate-doctor':[header,['Contract Doctor','CT18-ROOM','2032-02-20','MORNING']],
    'duplicate-room':[header,['Contract Second Doctor','CT18-ROOM','2032-02-20','AFTERNOON']],
    iso:[header,valid],dmy:[header,['Contract Doctor','CT18-ROOM','23/02/2032','morning']],
    'excel-date':[header,['Contract Doctor','CT18-ROOM',Math.round((Date.UTC(2032,1,23)-Date.UTC(1899,11,30))/86400000),'MORNING']],
    'smart-date':[header,['Contract Doctor','CT18-ROOM','31/02/2032','MORNING']],
    'duplicate-name':[header,[' ambiguous doctor ',' ct18-room ','2032-02-23','MORNING']],
    rollback:[header,valid,['Missing Doctor','CT18-ROOM','2032-02-24','MORNING']],
  };
  for(const [name,rows] of Object.entries(data))fs.writeFileSync(path.join(dir,`${name}.xlsx`),workbook(rows));
  fs.writeFileSync(path.join(dir,'empty.xlsx'),Buffer.alloc(0));fs.writeFileSync(path.join(dir,'corrupt.xlsx'),'not an Excel file');
  console.log('Built 16 deterministic import fixtures.');
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','build-import19.mjs'))buildImports();

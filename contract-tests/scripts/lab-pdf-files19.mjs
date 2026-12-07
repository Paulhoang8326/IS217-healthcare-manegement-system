import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {root,runtime,hash,writeJson} from './common.mjs';
export function managedLabFiles19(aliases){
  const dir=path.resolve(root,'uploads','lab');
  return [['lPdfRole','original.pdf'],['lPdfUnknown','replacement.pdf'],['lPdfEmpty','empty.pdf'],['lPdfBinary','not-pdf.bin'],['lReq_page_0','original.pdf'],['lPdfMissing',null]].map(([alias,fixture])=>{
    const id=Number(aliases[alias]);assert.ok(Number.isSafeInteger(id)&&id>0,'Invalid controlled PDF ID');
    const file=path.resolve(dir,`lab_${id}.pdf`);assert.ok(file.startsWith(dir+path.sep),'PDF path escaped controlled directory');
    return {alias,fixture,file};
  });
}
export function isolateLabFiles19(target,aliases){
  if(target!=='java')return ()=>{}; // PHP uses its own storage; HTTP byte checks remain authoritative.
  const files=managedLabFiles19(aliases);
  fs.mkdirSync(path.join(root,'uploads','lab'),{recursive:true});
  const backups=files.map(x=>({...x,original:fs.existsSync(x.file)?fs.readFileSync(x.file).toString('base64'):null}));
  writeJson(path.join(runtime,'lab19-file-backups.json'),{scope:'six fixed synthetic paths under draft uploads/lab only',files:backups});
  const restore=()=>{for(const x of backups){if(x.original!==null)fs.writeFileSync(x.file,Buffer.from(x.original,'base64'));else if(fs.existsSync(x.file))fs.unlinkSync(x.file);}};
  try{for(const x of backups)if(x.original!==null)fs.unlinkSync(x.file);}catch(error){restore();throw error;}
  return restore;
}
export function verifyLabFiles19(target,aliases){
  if(target!=='java')return {target,inspected:false,pass:null,reason:'PHP storage not inspected; download bytes asserted from real HTTP captures, routes may be pending.'};
  const checks=managedLabFiles19(aliases).map(x=>{
    const exists=fs.existsSync(x.file),bytes=exists?fs.readFileSync(x.file):null,expected=x.fixture?fs.readFileSync(path.join(root,'fixtures','lab19',x.fixture)):null;
    return {alias:x.alias,fileName:path.basename(x.file),expectedExists:expected!==null,actualExists:exists,expectedSha256:expected===null?null:hash(expected),actualSha256:bytes===null?null:hash(bytes),pass:expected===null?!exists:exists&&bytes.equals(expected)};
  });return {target,inspected:true,checks,pass:checks.every(c=>c.pass)};
}

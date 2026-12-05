import fs from 'node:fs';
import path from 'node:path';
import {root,runtime,readJson} from './common.mjs';
const secrets=Object.values(readJson(path.join(runtime,'secrets.json')));
const googleFile=path.join(runtime,'google-test.json');if(fs.existsSync(googleFile))secrets.push(...Object.values(readJson(googleFile)).filter(value=>typeof value==='string'));
for(const target of ['java','local'])for(const item of readJson(path.join(root,'env',`${target}.json`)).values)if(/token|secret|password/i.test(item.key))secrets.push(item.value);
const files=fs.readdirSync(path.join(root,'reports')).filter(file=>file.endsWith('.json')||file==='framework-tests.tap');
for(const file of files) {
  const content=fs.readFileSync(path.join(root,'reports',file),'utf8');
  if(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(content)||secrets.some(value=>value.length>=8&&content.includes(value)))throw new Error(`Secret detected in report ${file}`);
  const data=file.endsWith('.json')?JSON.parse(content):{};if(data.metadata?.source==='live-http'&&(data.metadata.redactions||data.metadata.transportErrors))throw new Error(`Incomplete/redacted report ${file} is not publishable`);
  fs.mkdirSync(path.join(root,'evidence'),{recursive:true});fs.writeFileSync(path.join(root,'evidence',file),content);
}
console.log(`Exported ${files.length} inspected response-only evidence files; no env/request tokens copied.`);

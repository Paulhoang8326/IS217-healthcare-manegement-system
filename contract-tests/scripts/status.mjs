import fs from 'node:fs';
import path from 'node:path';
import {root,baseline,readJson,writeJson} from './common.mjs';
import {hash} from './common.mjs';
const names=['bootstrap','runtime-probes','controlled-smoke'];
const rows=[];const seen=new Map();
const canonical=url=>url.replace(/^\{\{baseUrl\}\}/,'').split('?')[0].replace(/\{\{[^}]+\}\}|\{[^}]+\}/g,':id');
for(const name of names) {
  const c=readJson(path.join(root,'collections',`${name}.postman_collection.json`));
  for(const target of ['java','local']) {
    const p=path.join(root,'reports',`${target}-${name}.json`);if(!fs.existsSync(p)){rows.push({target,collection:name,status:'not-run'});continue;}
    const report=readJson(p);const currentHash=hash(fs.readFileSync(path.join(root,'collections',`${name}.postman_collection.json`),'utf8'));
    if(report.metadata.collectionHash!==currentHash)throw new Error(`Stale capture for ${target}/${name}; rerun before claiming coverage`);
    rows.push({target,collection:name,status:report.metadata.runtimeFailures||report.metadata.transportErrors||report.metadata.redactions?'failed':'passed',responses:report.cases.length,assertions:report.metadata.assertions,failedAssertions:report.metadata.assertionFailures});
    for(const response of report.cases) {const item=c.item.find(item=>item.id===response.id);if(!item)continue;const key=`${item.request.method} ${canonical(item.request.url)}`;const prior=seen.get(key)??{};prior[target]=[...(prior[target]??[]),{case:response.id,status:response.response.status}];seen.set(key,prior);}
  }
}
const inventory=fs.readFileSync(path.join(root,'ENDPOINTS.md'),'utf8');
const endpoints=[...inventory.matchAll(/^\s*- \*\*`(EP-\d+)`\*\* `(\w+) ([^`]+)`/gm)].map(m=>({id:m[1],method:m[2],path:m[3],executedCases:seen.get(`${m[2]} ${canonical(m[3])}`)??{},note:'Execution of listed cases only; not full endpoint acceptance. Unlisted cases remain #19/#20.'}));
if(endpoints.length!==194)throw new Error(`Inventory parse incomplete: ${endpoints.length}/194`);
writeJson(path.join(root,'reports','coverage.json'),{baseline:baseline.commit,collections:rows,endpoints});
console.log('Wrote explicit execution/pending inventory for all 194 endpoints; no full coverage claim.');

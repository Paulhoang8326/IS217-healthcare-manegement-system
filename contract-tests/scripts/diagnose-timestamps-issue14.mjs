import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {root, hash, readJson, writeJson} from './common.mjs';

const input=path.join(root,'reports','issue14'), before=path.join(root,'evidence','issue14-before-fixes');
const reports=[];
for(const suite of ['scheduling','appointment']) {
  const filename=`java-${suite}.json`;
  const a=readJson(path.join(before,filename)), b=readJson(path.join(input,filename));
  for(const field of ['baselineCommit','collectionHash','javaJarSha256'])assert.equal(a.metadata[field],b.metadata[field],`Different Java ${field}`);
  const changes=[];
  for(const left of a.cases) {
    const right=b.cases.find(c=>c.id===left.id);
    if(left.response.status>=300||!right||right.response.status!==left.response.status)continue;
    for(const field of ['createdAt','updatedAt','paidAt','checkedInAt','cancelledAt']) {
      const x=left.response.body?.[field],y=right.response.body?.[field];
      if(typeof x!=='string'||typeof y!=='string')continue;
      const width=value=>value.split('.')[1]?.length??0;
      if(width(x)!==width(y))changes.push({id:left.id,field,before:x,after:y,beforeFractionDigits:width(x),afterFractionDigits:width(y)});
    }
  }
  reports.push({suite,baselineCommit:a.metadata.baselineCommit,javaJarSha256:a.metadata.javaJarSha256,
    beforeStartedAt:a.metadata.startedAt,afterStartedAt:b.metadata.startedAt,
    beforeCaptureSha256:hash(fs.readFileSync(path.join(before,filename))),afterCaptureSha256:hash(fs.readFileSync(path.join(input,filename))),changes});
}
const report={issue:14,source:'two-independent-live-java-captures',checkedAt:new Date().toISOString(),normalizationChanged:false,
  notes:['Same pinned JVM/collection can serialize different fraction widths at independent instants because trailing zeros are omitted.',
    'PHP/MySQL retain six decimal places; Java DTOs returned before refresh can carry seven digits on this host.',
    'Strict mismatches remain failures; no generated digits or fabricated Oracle diagnostic are emitted to satisfy the comparator.'],reports};
writeJson(path.join(input,'timestamp-width-diagnostic.json'),report);
console.log(`Java-only diagnostic: ${reports.reduce((n,r)=>n+r.changes.length,0)} generated timestamp fields changed fraction width between live captures`);

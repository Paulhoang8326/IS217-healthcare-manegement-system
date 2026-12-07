import path from 'node:path';
import {root,baseline,readJson,writeJson} from './common.mjs';
import {compareRuns,normalize} from './snapshot.mjs';
export function isMissingRevenueRoute19(response){return response.status===404&&response.format==='json'&&typeof response.body?.message==='string'&&/^The route api\/(?:reports\/revenue|medicine-lots\/[^ /]+) could not be found\.$/.test(response.body.message);}
export function revenuePolicy19(manifest){return {baselineCommit:baseline.commit,cases:Object.fromEntries(manifest.cases.map(c=>[c.id,c.primary?[]:[{path:'/body/medicineLotId',kind:'fixtureId',aliases:['rLot_reduced']},{path:'/body/medicineId',kind:'fixtureId',aliases:['medicine']}]]))};}
export function compareRevenue19(){
  const manifest=readJson(path.join(root,'revenue-cases19.json')),java=readJson(path.join(root,'reports','java-revenue.json')),local=readJson(path.join(root,'reports','local-revenue.json')),policy=revenuePolicy19(manifest),result=compareRuns(java,local,policy);
  const diff=(a,b,p='')=>{if(JSON.stringify(a)===JSON.stringify(b))return [];if(!a||!b||typeof a!=='object'||typeof b!=='object')return [p||'/'];return [...new Set([...Object.keys(a),...Object.keys(b)])].flatMap(k=>diff(a[k],b[k],`${p}/${k}`));};
  for(const d of result.differences){const a=java.cases.find(c=>c.id===d.id)?.response,b=local.cases.find(c=>c.id===d.id)?.response;if(!a||!b)continue;d.statusDifference=a.status!==b.status;d.headerDifferences=diff(a.headers,b.headers,'/headers');d.pendingImplementation=isMissingRevenueRoute19(b);d.primary=manifest.cases.find(c=>c.id===d.id).primary;
    try{const x=normalize(a,policy.cases[d.id]??[],java.aliases),y=normalize(b,policy.cases[d.id]??[],local.aliases);d.payloadDifferences=diff({body:x.body,numbers:x.numbers,raw:x.rawTextBase64,format:x.format},{body:y.body,numbers:y.numbers,raw:y.rawTextBase64,format:y.format});d.headerOnly=!d.statusDifference&&d.payloadDifferences.length===0;}catch(e){d.payloadDifferences=['/normalization'];d.headerOnly=false;d.normalizationError=e.message;}
  }
  result.headerOnlyMismatches=result.differences.filter(d=>d.headerOnly).length;result.pendingImplementationCases=result.differences.filter(d=>d.pendingImplementation).length;result.pendingPrimary=result.differences.filter(d=>d.pendingImplementation&&d.primary).length;result.pendingSupporting=result.differences.filter(d=>d.pendingImplementation&&!d.primary).length;
  result.statePassed=Object.fromEntries(['java','local'].map(target=>[target,readJson(path.join(root,'reports',`${target}-revenue-state19.json`)).pass]));result.pass&&=result.statePassed.java&&result.statePassed.local;
  writeJson(path.join(root,'reports','comparison19-revenue.json'),result);console.log(`Revenue: ${result.compared} compared, ${result.differences.length} mismatches, ${result.pendingImplementationCases} pending routes. ${result.pass?'PASS':'FAIL'}`);return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','compare-revenue19.mjs')){try{if(!compareRevenue19().pass)process.exitCode=1;}catch(e){console.error(`Revenue compare: ${e.message}`);process.exitCode=1;}}

import path from 'node:path';
import { root, readJson, writeJson } from './common.mjs';
const run = readJson(path.join(root,'reports','java-runtime-probes.json'));
if (run.metadata.source !== 'live-http' || run.metadata.transportErrors || run.metadata.redactions) throw new Error('Only complete unredacted live Java probes are evidence');
const cases = new Map(run.cases.map(x=>[x.id,x.response]));
const doctor = cases.get('PROBE-doctor-boolean');
const keys = ['active','isActive'].filter(key=>Object.hasOwn(doctor?.body??{},key));
const fraction = cases.get('PROBE-fraction');
const result = {
  provenance: run.metadata,
  doctorBoolean: doctor?.status===200 && keys.length===1 ? {status:'observed',key:keys[0],value:doctor.body[keys[0]]} : {status:'unresolved'},
  localDateTime: fraction?.status===200 ? {status:'observed',value:fraction.body.createdAt,fractionDigits:(fraction.body.createdAt.split('.')[1]??'').length} : {status:'unresolved'},
  statuses: Object.fromEntries([...cases].map(([id,response])=>[id,response.status])),
  doctorReadOnlyPersistence: readJson(path.join(root,'reports','java-doctor-state.json')),
  note:'Observed Java output only. Whole-second contract differences must remain visible in comparison.'
};
writeJson(path.join(root,'reports','runtime-findings.json'),result);
console.log('Wrote runtime observations from actual Java HTTP responses.');

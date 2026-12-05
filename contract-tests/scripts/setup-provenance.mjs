import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {baseline,root,runtime,readJson,writeJson} from './common.mjs';

export const volumeKeys=['mysql18','oracle18','phpvendor18'];
export function validateProject(project){
  assert.match(project??'',/^healthcare-contract18(?:-clean-[a-z0-9]+)?$/,'Not a dedicated contract18 project');
}
function validateVolumes(project,volumes){
  assert.equal(volumes.length,volumeKeys.length,'Missing or duplicated Compose volumes');
  for(const key of volumeKeys){
    const volume=volumes.find(v=>v.name===`${project}_${key}`);
    assert.ok(volume,`Missing volume ${key}`);
    assert.equal(volume.project,project,'Volume project label differs');
    assert.equal(volume.key,key,'Volume key label differs');
    assert.ok(Number.isFinite(Date.parse(volume.createdAt)),'Missing volume creation time');
  }
}
export function volumeFreshness(setup){
  validateProject(setup.project);
  const evidence=setup.volumeCheck;
  // Older captures are retained as historical evidence; a project name never proves freshness.
  if(!evidence)return {status:'not-recorded',reason:'No before/after Docker volume inspection'};
  assert.equal(evidence.source,'docker-volume-inspect');
  assert.ok(Array.isArray(evidence.existingBefore));
  assert.ok(Array.isArray(evidence.after));
  const start=Date.parse(setup.startedAt),end=Date.parse(setup.completedAt);
  assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<=end,'Invalid setup interval');
  assert.match(setup.runId??'',/^[0-9a-f-]{36}$/);
  validateVolumes(setup.project,evidence.after);
  const expected=volumeKeys.map(key=>`${setup.project}_${key}`);
  assert.ok(evidence.existingBefore.every(name=>expected.includes(name)),'Unexpected preexisting volume');
  if(evidence.existingBefore.length)return {status:'reused',reason:'One or more volumes existed before setup'};
  for(const volume of evidence.after){
    const created=Date.parse(volume.createdAt);
    assert.ok(created>=start&&created<=end,'Volume was not created during this setup');
  }
  return {status:'verified-new',volumes:evidence.after.map(v=>v.name),runId:setup.runId};
}
export function verifySetupEvidence(report,captures){
  assert.equal(report.pass,true);
  assert.equal(report.source,'live-setup-and-database-query');
  assert.equal(report.setup.source,'live-setup');
  validateProject(report.setup.project);
  assert.ok(Number.isFinite(Date.parse(report.setup.completedAt)),'Setup completion time missing');
  assert.equal(report.oracle.version,'32');assert.equal(report.oracle.migrations,31);
  assert.equal(report.mysql.isolation,'READ-COMMITTED');
  assert.ok(report.mysql.lastMigration.endsWith('use_binary_collation'));
  assert.equal(report.build.commit,baseline.commit);
  assert.equal(report.build.method,'clean Maven package from freshly extracted pinned git archive');
  assert.match(report.build.archiveSha256,/^[a-f0-9]{64}$/);assert.match(report.build.jarSha256,/^[a-f0-9]{64}$/);
  assert.ok(captures.length>0);
  for(const capture of captures){
    assert.equal(capture.metadata.baselineCommit,baseline.commit);
    assert.equal(capture.metadata.javaSourceArchiveSha256,report.build.archiveSha256);
    assert.equal(capture.metadata.javaJarSha256,report.build.jarSha256);
  }
  return volumeFreshness(report.setup);
}
function inspectVolumes(project){
  const expected=volumeKeys.map(key=>`${project}_${key}`);
  const names=execFileSync('docker',['volume','ls','--format','{{.Name}}'],{encoding:'utf8'}).trim().split(/\r?\n/).filter(name=>expected.includes(name));
  if(!names.length)return [];
  const records=JSON.parse(execFileSync('docker',['volume','inspect',...names],{encoding:'utf8'}));
  return records.map(v=>({name:v.Name,createdAt:v.CreatedAt,project:v.Labels?.['com.docker.compose.project'],key:v.Labels?.['com.docker.compose.volume']}));
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','setup-provenance.mjs')){
  const [phase,project]=process.argv.slice(2);validateProject(project);
  const attemptFile=path.join(runtime,'setup-attempt.json');
  if(phase==='begin'){
    const existing=inspectVolumes(project);
    if(process.argv.includes('--require-fresh'))assert.equal(existing.length,0,'Fresh setup requires unused volumes; choose a new project');
    // Docker CreatedAt can be rounded to seconds; begin at the same precision.
    const startedAt=new Date(Math.floor(Date.now()/1000)*1000).toISOString();
    fs.mkdirSync(runtime,{recursive:true});
    fs.rmSync(path.join(runtime,'setup-state.json'),{force:true});
    writeJson(attemptFile,{project,runId:crypto.randomUUID(),startedAt,source:'live-setup',volumeCheck:{source:'docker-volume-inspect',existingBefore:existing.map(v=>v.name)}});
    console.log(`Setup volume preflight: ${existing.length} existing dedicated volumes`);
  }else if(phase==='complete'){
    const setup=readJson(attemptFile);assert.equal(setup.project,project);
    setup.volumeCheck.after=inspectVolumes(project);setup.completedAt=new Date().toISOString();
    setup.scope='Compose databases and vendor volumes, clean pinned Java build, migrations and HTTP readiness';
    const fresh=volumeFreshness(setup);writeJson(path.join(runtime,'setup-state.json'),setup);
    console.log(`Setup volume evidence: ${fresh.status}`);
  }else throw new Error('Expected begin|complete and dedicated project');
}

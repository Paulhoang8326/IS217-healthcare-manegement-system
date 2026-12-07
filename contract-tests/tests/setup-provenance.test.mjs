import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {root,readJson} from '../scripts/common.mjs';
import {verifySetupEvidence,volumeFreshness,volumeKeys} from '../scripts/setup-provenance.mjs';

const captured=readJson(path.join(root,'evidence/java-bootstrap.json'));
function freshFixture(project='healthcare-contract18'){
  const report=readJson(path.join(root,'evidence/fresh-setup.json'));
  // Synthetic Docker records test the validator only; they are never written to evidence.
  report.setup={project,source:'live-setup',runId:'dbbf8036-c0bd-44eb-b7c4-829262d82338',
    startedAt:'2026-12-03T00:00:00.000Z',completedAt:'2026-12-03T00:05:00.000Z',
    volumeCheck:{source:'docker-volume-inspect',existingBefore:[],after:volumeKeys.map(key=>({
      name:`${project}_${key}`,project,key,createdAt:'2026-12-03T00:00:01Z'
    }))}};
  return report;
}
test('setup audit accepts default and new dedicated project names with real-shape provenance',()=>{
  for(const project of ['healthcare-contract18','healthcare-contract18-clean-review']){
    assert.equal(verifySetupEvidence(freshFixture(project),[captured]).status,'verified-new');
  }
});
test('project name and legacy setup evidence alone never prove fresh volumes',()=>{
  const report=freshFixture('healthcare-contract18-clean-dec03b');delete report.setup.volumeCheck;
  assert.equal(verifySetupEvidence(report,[captured]).status,'not-recorded');
});
test('reused volumes remain explicitly reused even when the project name looks clean',()=>{
  const report=freshFixture('healthcare-contract18-clean-review');
  report.setup.volumeCheck.existingBefore=[report.setup.volumeCheck.after[0].name];
  report.setup.volumeCheck.after[0].createdAt='2026-12-02T00:00:00Z';
  assert.equal(verifySetupEvidence(report,[captured]).status,'reused');
});
test('setup evidence rejects missing volumes, foreign ownership and preexisting creation times',()=>{
  const missing=freshFixture();missing.setup.volumeCheck.after.pop();
  assert.throws(()=>volumeFreshness(missing.setup),/Missing or duplicated/);
  const foreign=freshFixture();foreign.setup.volumeCheck.after[0].project='another-project';
  assert.throws(()=>volumeFreshness(foreign.setup),/project label/);
  const old=freshFixture();old.setup.volumeCheck.after[0].createdAt='2026-12-02T00:00:00Z';
  assert.throws(()=>volumeFreshness(old.setup),/not created during/);
});
test('setup audit binds all captures to the pinned source archive and built JAR',()=>{
  const report=freshFixture(),other=structuredClone(captured);
  other.metadata.javaJarSha256='0'.repeat(64);
  assert.throws(()=>verifySetupEvidence(report,[captured,other]));
  const wrongSource=structuredClone(captured);wrongSource.metadata.javaSourceArchiveSha256='0'.repeat(64);
  assert.throws(()=>verifySetupEvidence(report,[wrongSource]));
  report.build.commit='0'.repeat(40);assert.throws(()=>verifySetupEvidence(report,[captured]));
});

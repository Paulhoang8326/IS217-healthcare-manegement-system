import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {root, runtime, baseline, readJson, writeJson, hash, safeError} from './common.mjs';
import {build19} from './build-scheduling-appointment.mjs';
import {buildImports} from './build-import19.mjs';
import {run19} from './run19.mjs';
import {compare19} from './compare19.mjs';

// #14 executes #19's expectations unchanged, with only its UTC-today input rebuilt.
export async function executeIssue14() {
  const startedAt = new Date().toISOString();
  const output = path.join(root, 'reports', 'issue14');
  fs.mkdirSync(output, {recursive:true});
  const git = args => execFileSync('git', args, {cwd:path.dirname(root), encoding:'utf8'}).trim();
  const execution = {issue:14, source:'live-http-and-database', startedAt,
    baselineCommit:baseline.commit, phpCommit:git(['rev-parse','HEAD']),
    backendDiffSha256:hash(git(['diff','HEAD','--','backend'])),
    runs:[], comparisons:[], complete:false, parityPassed:false};
  const save = () => writeJson(path.join(output, 'execution.json'), execution);
  save();
  build19();
  buildImports();
  const manifest = readJson(path.join(root, 'scheduling-appointment-cases.json'));
  writeJson(path.join(output, 'scheduling-appointment-cases.json'), manifest);
  for (const suite of ['scheduling','appointment']) {
    fs.copyFileSync(path.join(root,'collections',`${suite}.postman_collection.json`), path.join(output,`${suite}.postman_collection.json`));
    for (const target of ['java','local']) {
      const runStartedAt = new Date().toISOString();
      try {
        const acceptance = await run19(target, suite);
        const report = readJson(path.join(root,'reports',`${target}-${suite}.json`));
        if (Date.parse(report.metadata.startedAt) < Date.parse(runStartedAt)
          || report.metadata.transportErrors || report.metadata.redactions
          || report.metadata.collectionHash !== hash(fs.readFileSync(path.join(root,'collections',`${suite}.postman_collection.json`),'utf8'))
          || report.cases.length !== report.metadata.expectedCaseIds.length) throw new Error('Incomplete or stale capture');
        execution.runs.push({...acceptance, startedAt:report.metadata.startedAt, finishedAt:report.metadata.finishedAt,
          runtimeFailures:report.metadata.runtimeFailures, exitCode:acceptance.pass?0:1});
        for (const name of [`${target}-${suite}.json`,`${target}-${suite}-state19.json`,`${target}-${suite}-acceptance19.json`,`${target}-scheduling-appointment-fixture-verification.json`]) {
          fs.copyFileSync(path.join(root,'reports',name),path.join(output,name));
        }
        save();
        // A failed baseline cannot authorize changing expectations or PHP execution.
        if (target === 'java' && !acceptance.pass) throw new Error('Java baseline assertions/state failed');
      } catch (error) {
        execution.blocker = {target, suite, code:safeError(error), message:error.message.replace(/'[^']*'/g,"'<redacted>'")};
        save();
        throw error;
      }
    }
    const comparison = compare19(suite);
    execution.comparisons.push({suite, compared:comparison.compared, mismatches:comparison.differences.length,
      headerOnly:comparison.headerOnlyMismatches, payloadOrStatus:comparison.payloadOrStatusMismatches, pass:comparison.pass});
    fs.copyFileSync(path.join(root,'reports',`comparison19-${suite}.json`),path.join(output,`comparison19-${suite}.json`));
    save();
  }
  execution.backendDiffAfterSha256 = hash(git(['diff','HEAD','--','backend']));
  if (execution.backendDiffAfterSha256 !== execution.backendDiffSha256) {
    execution.blocker = {code:'SOURCE_CHANGED',message:'Backend changed during the HTTP execution; recapture required'};
    save();
    throw new Error('Backend changed during capture');
  }
  execution.complete = execution.runs.length === 4;
  execution.parityPassed = execution.complete && execution.comparisons.every(c=>c.pass);
  execution.finishedAt = new Date().toISOString();
  save();
  // Response-only capture; never export private environments, aliases files or raw logs.
  const secrets = Object.values(readJson(path.join(runtime,'secrets.json')));
  const evidence = path.join(root,'evidence','issue14');
  fs.mkdirSync(evidence,{recursive:true});
  const names = fs.readdirSync(output).filter(name=>name.endsWith('.json'));
  for (const name of names) {
    const content = fs.readFileSync(path.join(output,name),'utf8');
    if (/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(content)
      || secrets.some(s=>typeof s==='string' && s.length>=8 && content.includes(s))) throw new Error(`Private data in ${name}`);
  }
  for (const name of names) fs.copyFileSync(path.join(output,name),path.join(evidence,name));
  return execution;
}
if (process.argv[1] && path.resolve(process.argv[1])===path.join(root,'scripts','run-issue14.mjs')) {
  try {if (!(await executeIssue14()).parityPassed) process.exitCode=1;}
  catch(error) {console.error(`Issue14 blocked: ${safeError(error)}; inspect reports/issue14/execution.json`);process.exitCode=1;}
}

import path from 'node:path';
import { readJson, root, writeJson } from './common.mjs';
import { compareAcceptance } from './acceptance48.mjs';
import { prepareMedical19 } from './compare-medical-record19.mjs';
import { prepareLabReport19 } from './compare-lab19.mjs';
import { prepareServiceReport19 } from './compare-service19.mjs';
import { prepareAdmissionReport19 } from './compare-admission19.mjs';
import { evidence48, readPinnedCapture48 } from './pinned48.mjs';

const read = file => readJson(path.join(root, file));
const scope = read('acceptance48-scope.json');
const catalogOnly = process.argv[2] === 'catalog';
const basePolicy = read('normalization.json');
const reports = {};
const modules = {
  'medical-record': ['medical-record', prepareMedical19, 'db19'],
  'medical-record-services': ['medical-record', prepareMedical19, 'db19'],
  'lab-request-result': ['lab', prepareLabReport19, 'state19'],
  'service-request-result': ['service', prepareServiceReport19, 'state19'],
  admission: ['admission', prepareAdmissionReport19, 'db19'],
};

for (const suite of catalogOnly ? ['catalog'] : Object.keys(scope)) {
  const [module, prepare, dbSuffix] = modules[suite] ?? [];
  const directory = evidence48[suite];
  const rawJava = readPinnedCapture48(suite);
  const rawPhp = read('reports/local-' + suite + '.json');
  const manifest = module ? read(module + '-cases19.json') : null;
  const expected = prepare ? prepare(rawJava, manifest) : { report: rawJava, policy: basePolicy };
  const actual = prepare ? prepare(rawPhp, manifest).report : rawPhp;
  const states = dbSuffix ? [
    read('evidence/' + directory + '/java-' + suite + '-' + dbSuffix + '.json'),
    read('reports/local-' + suite + '-' + dbSuffix + '.json'),
  ] : [];
  const result = compareAcceptance({
    suite, java: expected.report, php: actual, policy: expected.policy, rawJava, rawPhp, scope: scope[suite], states,
  });
  reports[suite] = { ...result, pass: result.pass && states.every(state => state.pass === true),
    revision: rawPhp.metadata.phpCommit, compared: result.strict.compared, assertions: rawPhp.metadata.assertions };
  console.log(suite + ' strict ' + result.strict.differences.length + ', approved ' + result.approved.length + ', remaining ' + result.remaining.length);
}
const revisions = new Set(Object.values(reports).map(report => report.revision));
if (revisions.size !== 1) throw new Error('Replay reports must come from a single PHP revision');
const pass = Object.values(reports).every(report => report.pass);
const summary = {};
for (const [suite, report] of Object.entries(reports)) {
  const totals = summary[modules[suite] ? 'issue19' : 'issue20'] ??= {
    compared: 0, assertions: 0, strict: 0, accepted: 0, remaining: 0, groups: {},
  };
  totals.compared += report.compared;
  totals.assertions += report.assertions;
  totals.strict += report.strict.differences.length;
  totals.accepted += report.strict.differences.length - report.remaining.length;
  totals.remaining += report.remaining.length;
  for (const { fields } of report.approved) {
    for (const group of new Set(fields.map(field => field.group))) {
      totals.groups[group] = (totals.groups[group] ?? 0) + 1;
    }
  }
}
const reportFile = catalogOnly ? 'acceptance48-catalog.json' : 'acceptance48.json';
writeJson(path.join(root, 'reports', reportFile), { pass, revision: [...revisions][0], summary, reports });
console.log(JSON.stringify(summary));
if (!pass) process.exitCode = 1;

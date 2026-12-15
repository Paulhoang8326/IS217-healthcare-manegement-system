import path from 'node:path';
import { baseline, readJson, root } from './common.mjs';

export const evidence48 = {
  account: 'issue20',
  auth: 'issue20',
  catalog: 'issue20',
  facility: 'issue20',
  patient: 'issue20',
  payment: 'issue20',
  pharmacy: 'issue20',
  rbac: 'issue20',
  staff: 'issue20',
  'medical-record': 'issue19-medical-record',
  'medical-record-services': 'issue19-medical-record',
  'lab-request-result': 'issue19-lab',
  'service-request-result': 'issue19-service',
  admission: 'issue19-admission',
};

export function readPinnedCapture48(suite) {
  if (!Object.hasOwn(evidence48, suite)) throw new Error('Suite has no #48 pinned capture');
  const capture = readJson(path.join(root, 'evidence', evidence48[suite], 'java-' + suite + '.json'));
  const m = capture.metadata;
  if (m.target !== 'java' || m.source !== 'live-http' || m.baselineCommit !== baseline.commit ||
      m.fixtureVersion !== baseline.fixtureVersion || m.transportErrors || m.redactions ||
      m.assertionFailures || m.runtimeFailures ||
      !/^[a-f\d]{64}$/.test(m.javaJarSha256) || !/^[a-f\d]{64}$/.test(m.javaSourceArchiveSha256)) {
    throw new Error('Invalid pinned Java capture');
  }
  return capture;
}

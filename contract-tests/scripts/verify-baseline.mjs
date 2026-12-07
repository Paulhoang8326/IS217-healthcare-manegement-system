import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { baseline, runtime, hash, writeJson } from './common.mjs';
const archive = fs.readFileSync(path.join(runtime, 'java-baseline.tar'));
// get-tar-commit-id consumes only the first 1024 bytes; a full archive can cause EPIPE on Windows.
const commit = execFileSync('git', ['get-tar-commit-id'], { input: archive.subarray(0, 1024), encoding: 'utf8' }).trim();
if (commit !== baseline.commit) throw new Error('Java archive does not match pinned baseline');
writeJson(path.join(runtime, 'baseline-provenance.json'), { commit, archiveSha256: hash(archive), verifiedAt: new Date().toISOString() });
console.log(`Verified Java source archive ${commit}`);

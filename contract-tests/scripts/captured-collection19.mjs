import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {root,hash} from './common.mjs';

// Historical captures retain their original hashes. Only these two upload path
// renames may differ; HTTP requests, assertions and PDF bytes must stay identical.
export function capturedCollection19(suite,currentText,capturedHash) {
  if(hash(currentText)===capturedHash)return currentText;
  const module={'lab-pdf':'lab','service-pdf':'service'}[suite];
  assert.ok(module,'Stale capture collection');
  const capturedText=fs.readFileSync(path.join(root,'evidence',`issue19-${module}`,`${suite}.capture.postman_collection.json`),'utf8');
  assert.equal(hash(capturedText),capturedHash,'Archived collection must match the actual capture hash');
  let renamed=capturedText;
  for(const [before,after] of [['a.pdf','original.pdf'],['b.pdf','replacement.pdf']]) {
    const oldPath=`"src": "fixtures/${module}19/${before}"`;
    assert.ok(renamed.includes(oldPath),'Archived upload fixture path missing');
    renamed=renamed.replaceAll(oldPath,`"src": "fixtures/${module}19/${after}"`);
  }
  assert.equal(currentText,renamed,'Historical evidence permits only the documented upload fixture path renames');
  return capturedText;
}

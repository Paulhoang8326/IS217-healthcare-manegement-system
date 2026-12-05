import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {root,hash} from '../scripts/common.mjs';
import {capturedCollection19} from '../scripts/captured-collection19.mjs';

test('Current captures require the exact collection hash; unrelated suites have no rename exception',()=>{
  const text='{"item":[]}';
  assert.equal(capturedCollection19('revenue',text,hash(text)),text);
  assert.throws(()=>capturedCollection19('revenue',text,hash(text+' ')));
});

for(const module of ['lab','service'])test(`${module} historical capture accepts only the two PDF path renames`,()=>{
  const suite=`${module}-pdf`;
  const current=fs.readFileSync(path.join(root,'collections',`${suite}.postman_collection.json`),'utf8');
  const archive=fs.readFileSync(path.join(root,'evidence',`issue19-${module}`,`${suite}.capture.postman_collection.json`),'utf8');
  const capture=JSON.parse(fs.readFileSync(path.join(root,'evidence',`issue19-${module}`,`java-${suite}.json`),'utf8'));
  assert.equal(hash(archive),capture.metadata.collectionHash);
  assert.equal(capturedCollection19(suite,current,capture.metadata.collectionHash),archive);
  for(const mutate of [
    text=>text.replace('"method": "POST"','"method": "DELETE"'),
    text=>text.replace('"listen": "test"','"listen": "prerequest"'),
    text=>text.replace('original.pdf','missing.pdf'),
  ]) {
    const changed=mutate(current);assert.notEqual(changed,current);
    assert.throws(()=>capturedCollection19(suite,changed,capture.metadata.collectionHash));
  }
  assert.throws(()=>capturedCollection19(suite,current,'0'.repeat(64)));
});

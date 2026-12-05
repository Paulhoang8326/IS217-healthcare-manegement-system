const {test} = require('node:test');
const assert = require('node:assert/strict');
const createClient = require('./fixture-client.cjs');

test('ordered JSON replies and closed-client rejection', async () => {
  const client = createClient(process.execPath, ['-e', `require('node:readline').createInterface({input:process.stdin}).on('line',line=>console.log(JSON.stringify({action:line})))`]);
  try {
    assert.deepEqual(await Promise.all([client.request('seed'),client.request('snapshot')]), [{action:'seed'},{action:'snapshot'}]);
    client.close();
    await assert.rejects(client.request('late'), /closed/);
  } finally { client.abort(new Error('test cleanup')); }
});

test('missing executable rejects instead of unhandled spawn error', async () => {
  const client = createClient('issue29-nonexistent-fixture-command', []);
  await assert.rejects(client.request('seed'), /failed to start/);
});

test('fixture crash rejects every pending command', async () => {
  const client = createClient(process.execPath, ['-e', 'process.stderr.write("fixture broke");process.exit(7)']);
  const results = await Promise.allSettled([client.request('seed'),client.request('snapshot')]);
  for (const result of results) {
    assert.equal(result.status,'rejected');
    assert.match(result.reason.message,/exited 7: fixture broke/);
  }
});

test('malformed reply cannot desynchronize following requests', async () => {
  const client = createClient(process.execPath, ['-e', `process.stdin.on('data',()=>console.log('not-json'))`]);
  await assert.rejects(client.request('seed'), /invalid JSON/);
  await assert.rejects(client.request('snapshot'), /invalid JSON/);
});

test('hung fixture is terminated with a bounded timeout', async () => {
  const client = createClient(process.execPath, ['-e', 'process.stdin.resume()'], {timeoutMs:300});
  await assert.rejects(client.request('seed'), /timed out/);
  await assert.rejects(client.request('snapshot'), /timed out/);
});

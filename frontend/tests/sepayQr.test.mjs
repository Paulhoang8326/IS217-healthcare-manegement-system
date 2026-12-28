import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSepayQr } from '../src/utils/sepayQr.ts';

const live = { mode: 'live', bank: 'BIDV', account: '96247EXAMPLE' };
const sandbox = { mode: 'sandbox', bank: 'MB', account: '0000000001' };
for (const code of ['APT-AB12CD34', 'DK123', 'MR-456', 'PR-789']) {
  test('correct live destination and code: ' + code, () => {
    const qr = new URL(buildSepayQr(live, 1000, code));
    assert.equal(qr.origin, 'https://vietqr.app');
    assert.equal(qr.searchParams.get('acc'), live.account);
    assert.equal(qr.searchParams.get('bank'), 'BIDV');
    assert.equal(qr.searchParams.get('amount'), '1000');
    assert.equal(qr.searchParams.get('des'), code);
  });
}
test('sandbox uses only synthetic account', () => {
  assert.equal(new URL(buildSepayQr(sandbox, 1000, 'DK123')).searchParams.get('acc'), '0000000001');
  assert.equal(buildSepayQr({ ...sandbox, account: live.account }, 1000, 'DK123'), null);
});
test('malformed or disabled configuration fails closed', () => {
  for (const config of [{ ...live, account: '1234567890' }, { ...live, bank: 'MB' }, { ...live, mode: 'disabled' }]) {
    assert.equal(buildSepayQr(config, 1000, 'DK123'), null);
  }
  for (const amount of [0, -1, NaN, Infinity, 1.5]) assert.equal(buildSepayQr(live, amount, 'DK123'), null);
  for (const code of ['', 'MR-', 'APT-bad', 'DK123&acc=other']) assert.equal(buildSepayQr(live, 1000, code), null);
});

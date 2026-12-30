import assert from 'node:assert/strict';
import test from 'node:test';
import { inventoryRows, selectRows } from '../src/pages/pharmacist/inventory.ts';
import { toLocalDateString } from '../src/utils/date.ts';

const medicines = [
  { medicineId: 1, medicineName: 'A', sellingPrice: 7000 },
  { medicineId: 2, medicineName: 'B', sellingPrice: 5000 },
  { medicineId: 3, medicineName: 'C', active: false },
  { medicineId: 4, medicineName: 'D', isActive: 0 },
];

test('stock includes today and undated lots, excludes expired and inactive lots', () => {
  const { rows, lowCount } = inventoryRows(medicines, [
    { medicineId: 1, quantity: 10, expiryDate: toLocalDateString() },
    { medicineId: 1, quantity: 40, expiryDate: null },
    { medicineId: 1, quantity: 2, expiryDate: '2000-01-01' },
    { medicineId: 1, quantity: 1, active: false },
    { medicineId: 1, quantity: 3, isActive: 0 },
    { medicineId: 2, quantity: 51, expiryDate: '2099-12-31' },
  ]);
  assert.deepEqual(rows.map(row => row.stock), [50, 51]);
  assert.equal(lowCount, 1);
  assert.equal(rows[0].expiry, '2000-01-01');
  assert.equal(rows[0].batches.length, 3);
  assert.deepEqual(selectRows(rows, '', 'low').map(row => row.stock), [50]);
  assert.deepEqual(selectRows(rows, '', 'expired').map(row => row.stock), [50]);
});

test('near-expiry count uses positive lots and the filter lists each medicine once', () => {
  const expiryDate = toLocalDateString(new Date(Date.now() + 7 * 86400000));
  const { rows, nearCount } = inventoryRows(medicines, [
    { medicineId: 1, quantity: 20, expiryDate },
    { medicineId: 1, quantity: 2, expiryDate },
    { medicineId: 2, quantity: 0, expiryDate },
    { medicineId: 2, quantity: 4, expiryDate, active: false },
  ]);
  assert.equal(nearCount, 2);
  assert.deepEqual(selectRows(rows, '', 'near').map(row => row.medicine.medicineId), [1]);
});

test('sorting leaves the source order intact and puts undated rows last', () => {
  const { rows } = inventoryRows(medicines, [{ medicineId: 2, quantity: 100, expiryDate: '2099-12-31' }]);
  for (const [sort, ascending] of [['expiry', false], ['expiry', true], ['price', true], ['name', false]]) {
    assert.deepEqual(selectRows(rows, '', 'all', sort, ascending), [rows[1], rows[0]]);
  }
  assert.deepEqual(rows.map(row => row.medicine.medicineId), [1, 2]);
});

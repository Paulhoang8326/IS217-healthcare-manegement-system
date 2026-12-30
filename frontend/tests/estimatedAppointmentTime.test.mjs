import assert from 'node:assert/strict';
import test from 'node:test';
import { estimateAppointmentTime } from '../src/utils/formatAppointmentDate.ts';

test('the first patient starts with the shift and each following patient adds five minutes', () => {
  assert.equal(estimateAppointmentTime('13:00 - 17:00', 1), '13:00');
  assert.equal(estimateAppointmentTime('13:00 - 17:00', 2), '13:05');
  assert.equal(estimateAppointmentTime('13:00 - 17:00', 3), '13:10');
  assert.equal(estimateAppointmentTime('07:00 - 11:00', 13), '08:00');
  assert.equal(estimateAppointmentTime('08:55:00', 2), '09:00');
});

test('missing or invalid data does not produce a misleading time on the appointment date', () => {
  for (const queue of [null, undefined, 0, -1, 1.5]) {
    assert.equal(estimateAppointmentTime('07:00 - 11:00', queue), null);
  }
  for (const time of [null, undefined, '', '27:00', '07:60', '23:55']) {
    assert.equal(estimateAppointmentTime(time, 2), null);
  }
});

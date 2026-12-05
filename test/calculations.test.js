const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isValidIsoDate,
  calculateRentalDays,
  calculateLateDays,
  calculateLateFee,
  generateCode,
} = require('../src/utils/calculations');

test('isValidIsoDate validates YYYY-MM-DD strictly', () => {
  assert.equal(isValidIsoDate('2026-12-01'), true);
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(isValidIsoDate('01-12-2026'), false);
});

test('calculateRentalDays follows REQ-35 max(1, selisihHari)', () => {
  assert.equal(calculateRentalDays('2026-12-05', '2026-12-05'), 1);
  assert.equal(calculateRentalDays('2026-12-05', '2026-12-08'), 3);
  assert.equal(calculateRentalDays('2026-12-08', '2026-12-05'), 0);
});

test('calculateLateDays & calculateLateFee follow REQ-46 and REQ-47', () => {
  assert.equal(calculateLateDays('2026-12-08', '2026-12-08'), 0);
  assert.equal(calculateLateDays('2026-12-08', '2026-12-06'), 0);
  assert.equal(calculateLateDays('2026-12-08', '2026-12-11'), 3);
  assert.equal(calculateLateFee(3, 150000), 450000);
  assert.equal(calculateLateFee(0, 150000), 0);
});

test('generateCode generates prefixed unique codes', () => {
  const code = generateCode('RNT');
  assert.match(code, /^RNT-\d{8}-[A-F0-9]{4}$/);
});

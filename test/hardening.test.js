const test = require('node:test');
const assert = require('node:assert/strict');
const { validatePositiveIntParam } = require('../src/middleware/validateParamsMiddleware');
const { handleDbError } = require('../src/utils/response');
const categoryController = require('../src/controllers/categoryController');
const rentalController = require('../src/controllers/rentalController');

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('validatePositiveIntParam rejects non-numeric, zero, negative, and decimal IDs with 400', () => {
  const middleware = validatePositiveIntParam('id');
  for (const invalidVal of ['abc', '0', '-5', '1.5', '']) {
    const res = createMockRes();
    let nextCalled = false;
    middleware({}, res, () => {
      nextCalled = true;
    }, invalidVal);
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.success, false);
  }

  for (const validVal of ['1', '42', '9999']) {
    const res = createMockRes();
    let nextCalled = false;
    middleware({}, res, () => {
      nextCalled = true;
    }, validVal);
    assert.equal(nextCalled, true);
  }
});

test('handleDbError maps PostgreSQL constraint error codes cleanly', () => {
  const cases = [
    { code: '22P02', expectedStatus: 400 },
    { code: '23505', expectedStatus: 409 },
    { code: '23503', expectedStatus: 409 },
    { code: '23514', expectedStatus: 400 },
    { code: 'UNKNOWN', expectedStatus: 500 },
  ];

  for (const c of cases) {
    const res = createMockRes();
    handleDbError(res, { code: c.code }, 'Fallback server error.');
    assert.equal(res.statusCode, c.expectedStatus);
    assert.equal(res.body.success, false);
  }
});

test('categoryController rejects blank name, name > 50 chars, and negative denda_per_hari', async () => {
  const resBlank = createMockRes();
  await categoryController.createCategory({ body: { nama_kategori: '   ', denda_per_hari: 50000 } }, resBlank);
  assert.equal(resBlank.statusCode, 400);

  const resLong = createMockRes();
  await categoryController.createCategory(
    { body: { nama_kategori: 'A'.repeat(55), denda_per_hari: 50000 } },
    resLong
  );
  assert.equal(resLong.statusCode, 400);

  const resNeg = createMockRes();
  await categoryController.updateCategory(
    { params: { id: '1' }, body: { nama_kategori: 'SUV', denda_per_hari: -10000 } },
    resNeg
  );
  assert.equal(resNeg.statusCode, 400);
});

test('updateRentalStatus rejects invalid status transition before touching DB pool', async () => {
  const res = createMockRes();
  await rentalController.updateRentalStatus(
    { params: { id: '1' }, user: { id: 1, role: 'Admin' }, body: { status_sewa: 'Selesai' } },
    res
  );
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
});

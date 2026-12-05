const test = require('node:test');
const assert = require('node:assert/strict');
const pool = require('../src/config/db');
const userController = require('../src/controllers/userController');
const categoryController = require('../src/controllers/categoryController');
const vehicleController = require('../src/controllers/vehicleController');
const rentalController = require('../src/controllers/rentalController');
const returnController = require('../src/controllers/returnController');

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

test('REQ-17: deleteUser rejects Admin deleting own active account', async () => {
  const req = { params: { id: '1' }, user: { id: 1, role: 'Admin' } };
  const res = createMockRes();
  await userController.deleteUser(req, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
});

test('REQ-15: verifyUser updates status_verifikasi to Terverifikasi or Ditolak only', async () => {
  const reqBad = { params: { id: '3' }, user: { id: 1, role: 'Admin' }, body: { status_verifikasi: 'Menunggu' } };
  const resBad = createMockRes();
  await userController.verifyUser(reqBad, resBad);
  assert.equal(resBad.statusCode, 400);
});

test('REQ-24: deleteCategory rejects category still used by vehicles', async () => {
  const origQuery = pool.query;
  pool.query = async () => ({ rowCount: 1, rows: [{ id: 10 }] });
  try {
    const req = { params: { id: '2' }, user: { id: 1, role: 'Admin' } };
    const res = createMockRes();
    await categoryController.deleteCategory(req, res);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.success, false);
  } finally {
    pool.query = origQuery;
  }
});

test('REQ-30: createVehicle rejects non-positive tarif_harian', async () => {
  const req = {
    user: { id: 1, role: 'Admin' },
    body: {
      category_id: 1,
      merek: 'Honda',
      model: 'Brio',
      nomor_polisi: 'AB 9999 XX',
      tahun: 2024,
      transmisi: 'Otomatis',
      kapasitas_penumpang: 5,
      tarif_harian: 0,
    },
  };
  const res = createMockRes();
  await vehicleController.createVehicle(req, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
});

test('REQ-33: deleteVehicle rejects vehicle with status Disewa', async () => {
  const origQuery = pool.query;
  pool.query = async () => ({ rowCount: 1, rows: [{ id: 5, status: 'Disewa' }] });
  try {
    const req = { params: { id: '5' }, user: { id: 1, role: 'Admin' } };
    const res = createMockRes();
    await vehicleController.deleteVehicle(req, res);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.success, false);
  } finally {
    pool.query = origQuery;
  }
});

test('REQ-34: createRental rejects Pelanggan whose status_verifikasi is not Terverifikasi', async () => {
  const origConnect = pool.connect;
  const mockClient = {
    async query(sql) {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return {};
      if (sql.includes('FROM users')) {
        return { rowCount: 1, rows: [{ id: 3, role: 'Pelanggan', status_verifikasi: 'Menunggu' }] };
      }
      return { rowCount: 0, rows: [] };
    },
    release() {},
  };
  pool.connect = async () => mockClient;
  try {
    const req = {
      user: { id: 3, role: 'Pelanggan' },
      body: { vehicle_id: 1, tanggal_mulai: '2026-12-10', tanggal_selesai: '2026-12-12' },
    };
    const res = createMockRes();
    await rentalController.createRental(req, res);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.success, false);
    assert.match(res.body.message, /belum terverifikasi/i);
  } finally {
    pool.connect = origConnect;
  }
});

test('REQ-36: createRental rejects overlapping booking dates with 409', async () => {
  const origConnect = pool.connect;
  const mockClient = {
    async query(sql) {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return {};
      if (sql.includes('FROM users')) {
        return { rowCount: 1, rows: [{ id: 2, role: 'Pelanggan', status_verifikasi: 'Terverifikasi' }] };
      }
      if (sql.includes('FROM vehicles v')) {
        return { rowCount: 1, rows: [{ id: 1, status: 'Tersedia', tarif_harian: '400000.00' }] };
      }
      if (sql.includes('FROM rentals')) {
        return {
          rowCount: 1,
          rows: [{ kode_transaksi: 'RNT-20261201-ABCD', tanggal_mulai: '2026-12-05', tanggal_selesai: '2026-12-08' }],
        };
      }
      return { rowCount: 0, rows: [] };
    },
    release() {},
  };
  pool.connect = async () => mockClient;

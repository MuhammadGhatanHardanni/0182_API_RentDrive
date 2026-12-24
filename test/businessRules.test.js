const test = require('node:test');
const assert = require('node:assert/strict');
const pool = require('../src/config/db');
const userController = require('../src/controllers/userController');
const categoryController = require('../src/controllers/categoryController');
const vehicleController = require('../src/controllers/vehicleController');
const rentalController = require('../src/controllers/rentalController');
const returnController = require('../src/controllers/returnController');

function futureIsoDate(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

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
      body: { vehicle_id: 1, tanggal_mulai: futureIsoDate(2), tanggal_selesai: futureIsoDate(4) },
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

  try {
    const req = {
      user: { id: 2, role: 'Pelanggan' },
      body: {
        vehicle_id: 1,
        tanggal_mulai: futureIsoDate(3),
        tanggal_selesai: futureIsoDate(6),
      },
    };
    const res = createMockRes();
    await rentalController.createRental(req, res);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.success, false);
    assert.match(res.body.message, /bentrok/i);
  } finally {
    pool.connect = origConnect;
  }
});

test('REQ-43: deleteRental rejects deletion of Sedang Berjalan rental', async () => {
  const origQuery = pool.query;
  pool.query = async () => ({ rowCount: 1, rows: [{ id: 9, status_sewa: 'Sedang Berjalan' }] });
  try {
    const req = { params: { id: '9' }, user: { id: 1, role: 'Admin' } };
    const res = createMockRes();
    await rentalController.deleteRental(req, res);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.success, false);
  } finally {
    pool.query = origQuery;
  }
});

test('REQ-46 & REQ-48: createReturn calculates late fee + biaya_kerusakan and auto sets vehicle to Perawatan', async () => {
  const origConnect = pool.connect;
  const origQuery = pool.query;
  const executedUpdates = [];

  const mockClient = {
    async query(sql, params) {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return {};
      if (sql.includes('FROM rentals r')) {
        return {
          rowCount: 1,
          rows: [
            {
              id: 7,
              vehicle_id: 3,
              tanggal_mulai: '2026-12-01',
              tanggal_selesai: '2026-12-03',
              status_sewa: 'Sedang Berjalan',
              denda_per_hari: '150000.00',
            },
          ],
        };
      }
      if (sql.includes('INSERT INTO returns')) {
        executedUpdates.push({ type: 'insert_return', params });
        return { rowCount: 1, rows: [{ id: 11 }] };
      }
      if (sql.includes('UPDATE vehicles')) {
        executedUpdates.push({ type: 'update_vehicle', params });
        return { rowCount: 1, rows: [] };
      }
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };

  pool.connect = async () => mockClient;
  pool.query = async () => ({
    rowCount: 1,
    rows: [
      {
        id: 11,
        kode_pengembalian: 'RTN-20261205-AAAA',
        rental_id: 7,
        kode_transaksi: 'RNT-20261201-BBBB',
        nama_pelanggan: 'Siti Rahma',
        merek: 'Toyota',
        model: 'Innova Zenix Hybrid',
        nomor_polisi: 'AB 2048 RD',
        tanggal_mulai: '2026-12-01',
        tanggal_selesai: '2026-12-03',
        total_biaya: '1300000.00',
        tanggal_kembali: '2026-12-05',
        hari_terlambat: 2,
        total_denda: '300000.00',
        kondisi_kendaraan: 'Bemper depan lecet',
        biaya_kerusakan: '250000.00',
      },
    ],
  });

  try {
    const req = {
      user: { id: 1, role: 'Admin' },
      body: {
        rental_id: 7,
        tanggal_kembali: '2026-12-05',
        kondisi_kendaraan: 'Bemper depan lecet',
        biaya_kerusakan: 250000,
      },
    };
    const res = createMockRes();
    await returnController.createReturn(req, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.biaya_kerusakan, 250000);
    assert.equal(res.body.data.total_akhir, 1850000);
    const insertOp = executedUpdates.find((u) => u.type === 'insert_return');
    assert.equal(insertOp.params[3], 2); // hari_terlambat
    assert.equal(insertOp.params[4], 300000); // total_denda
    assert.equal(insertOp.params[6], 250000); // biaya_kerusakan
    const vehOp = executedUpdates.find((u) => u.type === 'update_vehicle');
    assert.equal(vehOp.params[0], 'Perawatan'); // auto Perawatan when biaya_kerusakan > 0
  } finally {
    pool.connect = origConnect;
    pool.query = origQuery;
  }
});

test('REQ-52: deleteReturn blocks deletion if vehicle already has newer rental', async () => {
  const origConnect = pool.connect;
  const mockClient = {
    async query(sql) {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return {};
      if (sql.includes('FROM returns ret')) {
        return {
          rowCount: 1,
          rows: [{ id: 11, rental_id: 7, vehicle_id: 3, rental_created_at: new Date('2026-12-01') }],
        };
      }
      if (sql.includes('FROM rentals')) {
        return { rowCount: 1, rows: [{ id: 15 }] };
      }
      return { rowCount: 0, rows: [] };
    },
    release() {},
  };
  pool.connect = async () => mockClient;

  try {
    const req = { params: { id: '11' }, user: { id: 1, role: 'Admin' } };
    const res = createMockRes();
    await returnController.deleteReturn(req, res);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.success, false);
  } finally {
    pool.connect = origConnect;
  }
});

const test = require('node:test');
const assert = require('node:assert/strict');
const validators = require('../src/utils/validators');
const authController = require('../src/controllers/authController');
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

test('validatePhone accepts Indonesian prefixes and rejects invalid numbers', () => {
  assert.equal(validators.validatePhone('081234567890'), null);
  assert.equal(validators.validatePhone('+62 812-3456-7890'), null);
  assert.equal(validators.validatePhone('6285678901234'), null);
  assert.ok(validators.validatePhone('1234567890'));
  assert.ok(validators.validatePhone('08123'));
  assert.ok(validators.validatePhone('0812ABCD5678'));
});

test('validateLicensePlate & normalizeLicensePlate handle Indonesian plates', () => {
  assert.equal(validators.normalizeLicensePlate('  ab   1024  rd '), 'AB 1024 RD');
  assert.equal(validators.validateLicensePlate('AB 1024 RD'), null);
  assert.equal(validators.validateLicensePlate('b 9999 xyz'), null);
  assert.ok(validators.validateLicensePlate(''));
  assert.ok(validators.validateLicensePlate('1234 ABCD'));
  assert.ok(validators.validateLicensePlate('ABC 12345 XY'));
});

test('validateSim & validateOptionalImageUrl reject malformed inputs', () => {
  assert.equal(validators.validateSim('SIM-A-0123456789', { required: true }), null);
  assert.ok(validators.validateSim('1234', { required: true }));
  assert.ok(validators.validateSim('SIM@INVALID#123', { required: true }));

  assert.equal(validators.validateOptionalImageUrl(''), null);
  assert.equal(validators.validateOptionalImageUrl('https://cdn.rentdrive.id/brio.jpg'), null);
  assert.ok(validators.validateOptionalImageUrl('ftp://invalid.url/car.jpg'));
  assert.ok(validators.validateOptionalImageUrl('https://cdn.rentdrive.id/brio rs.jpg'));
});

test('validateRentalDateRange rejects past start date and duration above 60 days', () => {
  const todayIso = '2026-12-24';
  assert.equal(validators.validateRentalDateRange('2026-12-24', '2026-12-27', { todayIso }), null);
  assert.ok(validators.validateRentalDateRange('2026-12-23', '2026-12-25', { todayIso }));
  assert.ok(validators.validateRentalDateRange('2026-12-25', '2026-12-24', { todayIso }));
  assert.ok(validators.validateRentalDateRange('2026-12-24', '2027-03-10', { todayIso }));
});

test('validateDamageCondition requires detailed description when damage cost > 0', () => {
  assert.equal(validators.validateDamageCondition(0, 'Baik'), null);
  assert.ok(validators.validateDamageCondition(250000, 'Baik'));
  assert.ok(validators.validateDamageCondition(250000, 'Baik, tidak ada kerusakan'));
  assert.ok(validators.validateDamageCondition(250000, 'lec'));
  assert.equal(validators.validateDamageCondition(250000, 'Bemper depan kiri tergores'), null);
});

test('Controller negative tests return 400 on invalid phone, plate, past rental date, and generic damage note', async () => {
  // 1. Register with invalid Indonesian phone
  const resAuth = createMockRes();
  await authController.register(
    {
      body: {
        nama_lengkap: 'Andi Pratama',
        email: 'andi@rentdrive.id',
        no_telepon: '1234567890',
        password: 'password123',
      },
    },
    resAuth
  );
  assert.equal(resAuth.statusCode, 400);
  assert.equal(resAuth.body.success, false);

  // 2. Create vehicle with invalid license plate
  const resVeh = createMockRes();
  await vehicleController.createVehicle(
    {
      user: { id: 1, role: 'Admin' },
      body: {
        category_id: 1,
        merek: 'Honda',
        model: 'Brio',
        nomor_polisi: '9999 ABCD',
        tahun: 2024,
        transmisi: 'Otomatis',
        kapasitas_penumpang: 5,
        tarif_harian: 350000,
      },
    },
    resVeh
  );
  assert.equal(resVeh.statusCode, 400);
  assert.match(resVeh.body.message, /nomor polisi/i);

  // 3. Create rental with past start date
  const resRent = createMockRes();
  await rentalController.createRental(
    {
      user: { id: 2, role: 'Pelanggan' },
      body: {
        vehicle_id: 1,
        tanggal_mulai: '2020-01-01',
        tanggal_selesai: '2020-01-03',
      },
    },
    resRent
  );
  assert.equal(resRent.statusCode, 400);
  assert.match(resRent.body.message, /hari ini/i);

  // 4. Create return with biaya_kerusakan > 0 but generic condition note
  const resRet = createMockRes();
  await returnController.createReturn(
    {
      user: { id: 1, role: 'Admin' },
      body: {
        rental_id: 1,
        tanggal_kembali: '2026-12-24',
        kondisi_kendaraan: 'Baik, tidak ada kerusakan',
        biaya_kerusakan: 150000,
      },
    },
    resRet
  );
  assert.equal(resRet.statusCode, 400);
  assert.match(resRet.body.message, /kerusakan/i);
});

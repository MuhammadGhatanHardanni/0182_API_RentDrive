const pool = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');
const {
  validateRequired,
  validateMaxLength,
  normalizeLicensePlate,
  validateLicensePlate,
  validateOptionalImageUrl,
} = require('../utils/validators');

const VEHICLE_SELECT = `
  SELECT
    v.id, v.category_id, v.merek, v.model, v.nomor_polisi,
    v.tahun, v.transmisi, v.kapasitas_penumpang, v.tarif_harian,
    v.foto_kendaraan, v.status, v.created_at, v.updated_at,
    c.nama_kategori, c.deskripsi AS deskripsi_kategori, c.denda_per_hari
  FROM vehicles v
  JOIN categories c ON c.id = v.category_id
`;

function mapVehicle(row) {
  return {
    id: row.id,
    category_id: row.category_id,
    nama_kategori: row.nama_kategori,
    deskripsi_kategori: row.deskripsi_kategori,
    tarif_harian: Number(row.tarif_harian),
    denda_per_hari: Number(row.denda_per_hari),
    merek: row.merek,
    model: row.model,
    nomor_polisi: row.nomor_polisi,
    tahun: Number(row.tahun),
    transmisi: row.transmisi,
    kapasitas_penumpang: Number(row.kapasitas_penumpang),
    foto_kendaraan: row.foto_kendaraan,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function getVehicles(req, res) {
  try {
    const search = (req.query.search || '').trim();
    const categoryId = req.query.category_id ? Number(req.query.category_id) : null;
    const status = (req.query.status || '').trim();

    const conditions = [];
    const params = [];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(
        `(v.merek ILIKE $${params.length} OR v.model ILIKE $${params.length} OR v.nomor_polisi ILIKE $${params.length} OR c.nama_kategori ILIKE $${params.length})`
      );
    }
    if (categoryId) {
      params.push(categoryId);
      conditions.push(`v.category_id = $${params.length}`);
    }
    if (status && status !== 'Semua') {
      params.push(status);
      conditions.push(`v.status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(`${VEHICLE_SELECT} ${whereClause} ORDER BY v.id DESC`, params);

    return sendSuccess(res, result.rows.map(mapVehicle), 'Daftar armada kendaraan berhasil dimuat.');
  } catch (err) {
    console.error('getVehicles error:', err);
    return sendError(res, 'Gagal memuat daftar armada kendaraan.', 500);
  }
}

async function getVehicleById(req, res) {
  try {
    const id = Number(req.params.id);
    const result = await pool.query(`${VEHICLE_SELECT} WHERE v.id = $1`, [id]);
    if (result.rowCount === 0) {
      return sendError(res, 'Unit kendaraan tidak ditemukan.', 404);
    }
    return sendSuccess(res, mapVehicle(result.rows[0]), 'Detail kendaraan berhasil dimuat.');
  } catch (err) {
    console.error('getVehicleById error:', err);
    return sendError(res, 'Gagal memuat detail kendaraan.', 500);
  }
}

async function createVehicle(req, res) {
  try {
    const {
      category_id,
      merek,
      model,
      nomor_polisi,
      tahun,
      transmisi,
      kapasitas_penumpang,
      tarif_harian,
      foto_kendaraan,
      status,
    } = req.body || {};

    if (!category_id) {
      return sendError(res, 'Kategori kendaraan wajib dipilih.', 400);
    }
    const textErr =
      validateRequired(merek, 'Merek kendaraan') ||
      validateMaxLength(merek, 'Merek kendaraan', 50) ||
      validateRequired(model, 'Model kendaraan') ||
      validateMaxLength(model, 'Model kendaraan', 80) ||
      validateLicensePlate(nomor_polisi) ||
      validateOptionalImageUrl(foto_kendaraan);
    if (textErr) {
      return sendError(res, textErr, 400);
    }
    const yearNum = Number(tahun);
    const capNum = Number(kapasitas_penumpang);
    const rateNum = Number(tarif_harian);

    if (Number.isNaN(yearNum) || yearNum < 1980 || yearNum > 2100) {
      return sendError(res, 'Tahun produksi tidak valid (1980-2100).', 400);
    }
    if (Number.isNaN(capNum) || capNum < 1 || capNum > 60) {
      return sendError(res, 'Kapasitas penumpang tidak valid.', 400);
    }
    if (Number.isNaN(rateNum) || rateNum <= 0) {
      return sendError(res, 'Tarif sewa harian unit harus berupa angka lebih dari 0.', 400);
    }
    if (!['Manual', 'Otomatis'].includes(transmisi)) {
      return sendError(res, 'Transmisi harus Manual atau Otomatis.', 400);
    }
    const vehicleStatus = status || 'Tersedia';
    if (!['Tersedia', 'Disewa', 'Perawatan'].includes(vehicleStatus)) {
      return sendError(res, 'Status kendaraan tidak valid.', 400);
    }

    const plate = normalizeLicensePlate(nomor_polisi);
    const dup = await pool.query('SELECT id FROM vehicles WHERE UPPER(nomor_polisi) = $1', [plate]);
    if (dup.rowCount > 0) {
      return sendError(res, 'Nomor polisi sudah terdaftar pada unit lain.', 409);
    }

    const inserted = await pool.query(
      `INSERT INTO vehicles (
         category_id, merek, model, nomor_polisi, tahun,
         transmisi, kapasitas_penumpang, tarif_harian, foto_kendaraan, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        Number(category_id),
        merek.trim(),
        model.trim(),
        plate,
        yearNum,
        transmisi,
        capNum,
        rateNum,
        foto_kendaraan?.trim() || null,
        vehicleStatus,
      ]
    );

    const detail = await pool.query(`${VEHICLE_SELECT} WHERE v.id = $1`, [inserted.rows[0].id]);
    return sendSuccess(res, mapVehicle(detail.rows[0]), 'Unit kendaraan berhasil ditambahkan.', 201);
  } catch (err) {
    console.error('createVehicle error:', err);
    return sendError(res, 'Gagal menambahkan unit kendaraan.', 500);
  }
}

async function updateVehicle(req, res) {
  try {
    const id = Number(req.params.id);
    const {
      category_id,
      merek,
      model,
      nomor_polisi,
      tahun,
      transmisi,
      kapasitas_penumpang,
      tarif_harian,
      foto_kendaraan,
      status,
    } = req.body || {};

    if (!category_id) {
      return sendError(res, 'Kategori kendaraan wajib dipilih.', 400);
    }
    const textErr =
      validateRequired(merek, 'Merek kendaraan') ||
      validateMaxLength(merek, 'Merek kendaraan', 50) ||
      validateRequired(model, 'Model kendaraan') ||
      validateMaxLength(model, 'Model kendaraan', 80) ||
      validateLicensePlate(nomor_polisi) ||
      validateOptionalImageUrl(foto_kendaraan);
    if (textErr) {
      return sendError(res, textErr, 400);
    }
    const yearNum = Number(tahun);
    const capNum = Number(kapasitas_penumpang);
    const rateNum = Number(tarif_harian);

    if (Number.isNaN(yearNum) || yearNum < 1980 || yearNum > 2100) {
      return sendError(res, 'Tahun produksi tidak valid (1980-2100).', 400);
    }
    if (Number.isNaN(capNum) || capNum < 1 || capNum > 60) {
      return sendError(res, 'Kapasitas penumpang tidak valid.', 400);
    }
    if (Number.isNaN(rateNum) || rateNum <= 0) {
      return sendError(res, 'Tarif sewa harian unit harus berupa angka lebih dari 0.', 400);
    }
    if (!['Manual', 'Otomatis'].includes(transmisi)) {
      return sendError(res, 'Transmisi harus Manual atau Otomatis.', 400);
    }
    if (!['Tersedia', 'Disewa', 'Perawatan'].includes(status)) {
      return sendError(res, 'Status kendaraan tidak valid.', 400);
    }

    const plate = normalizeLicensePlate(nomor_polisi);
    const dup = await pool.query(
      'SELECT id FROM vehicles WHERE UPPER(nomor_polisi) = $1 AND id <> $2',
      [plate, id]
    );
    if (dup.rowCount > 0) {
      return sendError(res, 'Nomor polisi sudah digunakan oleh unit lain.', 409);
    }

    const updated = await pool.query(
      `UPDATE vehicles
       SET category_id = $1, merek = $2, model = $3, nomor_polisi = $4,
           tahun = $5, transmisi = $6, kapasitas_penumpang = $7,
           tarif_harian = $8, foto_kendaraan = $9, status = $10
       WHERE id = $11
       RETURNING id`,
      [
        Number(category_id),
        merek.trim(),
        model.trim(),
        plate,
        yearNum,
        transmisi,
        capNum,
        rateNum,
        foto_kendaraan?.trim() || null,
        status,
        id,
      ]
    );

    if (updated.rowCount === 0) {
      return sendError(res, 'Unit kendaraan tidak ditemukan.', 404);
    }

    const detail = await pool.query(`${VEHICLE_SELECT} WHERE v.id = $1`, [id]);
    return sendSuccess(res, mapVehicle(detail.rows[0]), 'Data unit kendaraan berhasil diperbarui.');
  } catch (err) {
    console.error('updateVehicle error:', err);
    return sendError(res, 'Gagal memperbarui data unit kendaraan.', 500);
  }
}

async function deleteVehicle(req, res) {
  try {
    const id = Number(req.params.id);
    const vehicleRes = await pool.query('SELECT id, status FROM vehicles WHERE id = $1', [id]);
    if (vehicleRes.rowCount === 0) {
      return sendError(res, 'Unit kendaraan tidak ditemukan.', 404);
    }
    // REQ-33: Tolak penghapusan unit yang berstatus Disewa atau memiliki riwayat transaksi
    if (vehicleRes.rows[0].status === 'Disewa') {
      return sendError(res, 'Unit kendaraan yang sedang disewa tidak dapat dihapus.', 409);
    }

    const rentalCheck = await pool.query('SELECT id FROM rentals WHERE vehicle_id = $1 LIMIT 1', [id]);
    if (rentalCheck.rowCount > 0) {
      return sendError(
        res,
        'Unit kendaraan tidak dapat dihapus karena masih memiliki transaksi atau riwayat penyewaan.',
        409
      );
    }

    await pool.query('DELETE FROM vehicles WHERE id = $1', [id]);
    return sendSuccess(res, { id }, 'Unit kendaraan berhasil dihapus.');
  } catch (err) {
    console.error('deleteVehicle error:', err);
    return sendError(res, 'Gagal menghapus unit kendaraan.', 500);
  }
}

module.exports = {
  getVehicles,
  getVehicleById,
  createVehicle,
  updateVehicle,
  deleteVehicle,
};

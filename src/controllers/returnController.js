const pool = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');
const {
  isValidIsoDate,
  diffDays,
  calculateLateDays,
  calculateLateFee,
  generateCode,
  formatDateColumn,
} = require('../utils/calculations');
const { validateRequired, validateDamageCondition } = require('../utils/validators');

const RETURN_SELECT = `
  SELECT
    ret.id, ret.kode_pengembalian, ret.rental_id, ret.tanggal_kembali,
    ret.hari_terlambat, ret.total_denda, ret.kondisi_kendaraan, ret.biaya_kerusakan,
    ret.created_at, ret.updated_at,
    r.kode_transaksi, r.tanggal_mulai, r.tanggal_selesai, r.total_biaya,
    u.nama_lengkap AS nama_pelanggan,
    v.merek, v.model, v.nomor_polisi
  FROM returns ret
  JOIN rentals r ON r.id = ret.rental_id
  JOIN users u ON u.id = r.user_id
  JOIN vehicles v ON v.id = r.vehicle_id
`;

function mapReturn(row) {
  const totalBiaya = Number(row.total_biaya);
  const totalDenda = Number(row.total_denda);
  const biayaKerusakan = Number(row.biaya_kerusakan || 0);
  return {
    id: row.id,
    kode_pengembalian: row.kode_pengembalian,
    rental_id: row.rental_id,
    kode_transaksi: row.kode_transaksi,
    nama_pelanggan: row.nama_pelanggan,
    merek: row.merek,
    model: row.model,
    nomor_polisi: row.nomor_polisi,
    tanggal_mulai: formatDateColumn(row.tanggal_mulai),
    tanggal_selesai: formatDateColumn(row.tanggal_selesai),
    total_biaya: totalBiaya,
    tanggal_kembali: formatDateColumn(row.tanggal_kembali),
    hari_terlambat: Number(row.hari_terlambat),
    total_denda: totalDenda,
    kondisi_kendaraan: row.kondisi_kendaraan,
    biaya_kerusakan: biayaKerusakan,
    total_akhir: totalBiaya + totalDenda + biayaKerusakan,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function getReturns(req, res) {
  try {
    const search = (req.query.search || '').trim();
    const result = search
      ? await pool.query(
          `${RETURN_SELECT}
           WHERE ret.kode_pengembalian ILIKE $1
              OR r.kode_transaksi ILIKE $1
              OR u.nama_lengkap ILIKE $1
              OR v.merek ILIKE $1
              OR v.model ILIKE $1
              OR v.nomor_polisi ILIKE $1
           ORDER BY ret.id DESC`,
          [`%${search}%`]
        )
      : await pool.query(`${RETURN_SELECT} ORDER BY ret.id DESC`);

    return sendSuccess(res, result.rows.map(mapReturn), 'Daftar riwayat pengembalian berhasil dimuat.');
  } catch (err) {
    console.error('getReturns error:', err);
    return sendError(res, 'Gagal memuat riwayat pengembalian.', 500);
  }
}

async function createReturn(req, res) {
  const {
    rental_id,
    tanggal_kembali,
    kondisi_kendaraan,
    biaya_kerusakan,
    status_kendaraan_baru,
  } = req.body || {};

  if (!rental_id) {
    return sendError(res, 'Transaksi penyewaan wajib dipilih.', 400);
  }
  if (!isValidIsoDate(tanggal_kembali)) {
    return sendError(res, 'Format tanggal pengembalian harus YYYY-MM-DD.', 400);
  }
  const conditionRequiredErr = validateRequired(kondisi_kendaraan, 'Catatan kondisi kendaraan');
  if (conditionRequiredErr) {
    return sendError(res, conditionRequiredErr, 400);
  }

  const damageCost =
    biaya_kerusakan === undefined || biaya_kerusakan === null || biaya_kerusakan === ''
      ? 0
      : Number(biaya_kerusakan);
  if (Number.isNaN(damageCost) || damageCost < 0) {
    return sendError(res, 'Biaya kerusakan harus berupa angka >= 0.', 400);
  }

  const damageConditionErr = validateDamageCondition(damageCost, kondisi_kendaraan);
  if (damageConditionErr) {
    return sendError(res, damageConditionErr, 400);
  }

  // REQ-48: Status otomatis menjadi Perawatan jika dilaporkan rusak dan/atau biaya_kerusakan > 0
  const nextVehicleStatus =
    status_kendaraan_baru === 'Perawatan' || damageCost > 0 ? 'Perawatan' : 'Tersedia';

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const rentalRes = await client.query(
      `SELECT r.id, r.vehicle_id, r.tanggal_mulai, r.tanggal_selesai, r.status_sewa, c.denda_per_hari
       FROM rentals r
       JOIN vehicles v ON v.id = r.vehicle_id
       JOIN categories c ON c.id = v.category_id
       WHERE r.id = $1
       FOR UPDATE OF r`,
      [Number(rental_id)]
    );

    if (rentalRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return sendError(res, 'Transaksi penyewaan tidak ditemukan.', 404);
    }

    const rental = rentalRes.rows[0];
    if (rental.status_sewa !== 'Sedang Berjalan') {
      await client.query('ROLLBACK');
      return sendError(
        res,
        'Pengembalian hanya dapat dicatat untuk transaksi berstatus Sedang Berjalan.',
        400
      );
    }

    const rentalStartIso = formatDateColumn(rental.tanggal_mulai);
    const rentalEndIso = formatDateColumn(rental.tanggal_selesai);

    // REQ-45: Tanggal pengembalian tidak boleh lebih awal dari tanggal mulai sewa
    if (diffDays(rentalStartIso, tanggal_kembali) < 0) {
      await client.query('ROLLBACK');
      return sendError(
        res,
        'Tanggal pengembalian aktual tidak boleh lebih awal dari tanggal mulai sewa.',
        400
      );
    }

    // REQ-46 & REQ-47: Hitung hari terlambat dan denda otomatis
    const hariTerlambat = calculateLateDays(rentalEndIso, tanggal_kembali);
    const totalDenda = calculateLateFee(hariTerlambat, rental.denda_per_hari);
    const kodePengembalian = generateCode('RTN');

    const inserted = await client.query(
      `INSERT INTO returns (
         kode_pengembalian, rental_id, tanggal_kembali,
         hari_terlambat, total_denda, kondisi_kendaraan, biaya_kerusakan
       )
       VALUES ($1, $2, $3::date, $4, $5, $6, $7)
       RETURNING id`,
      [
        kodePengembalian,
        rental.id,
        tanggal_kembali,
        hariTerlambat,
        totalDenda,
        kondisi_kendaraan.trim(),
        damageCost,
      ]
    );

    // REQ-48: Perbarui status transaksi -> Selesai & unit -> Tersedia / Perawatan
    await client.query("UPDATE rentals SET status_sewa = 'Selesai' WHERE id = $1", [rental.id]);
    await client.query('UPDATE vehicles SET status = $1 WHERE id = $2', [
      nextVehicleStatus,
      rental.vehicle_id,
    ]);

    await client.query('COMMIT');

    const detail = await pool.query(`${RETURN_SELECT} WHERE ret.id = $1`, [inserted.rows[0].id]);
    return sendSuccess(res, mapReturn(detail.rows[0]), 'Pengembalian kendaraan berhasil dicatat.', 201);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('createReturn error:', err);
    return sendError(res, 'Gagal mencatat pengembalian kendaraan.', 500);
  } finally {
    client.release();
  }
}

/**
 * REQ-51: Admin memperbarui kondisi_kendaraan serta biaya_kerusakan pada data pengembalian.
 */
async function updateReturn(req, res) {
  try {
    const id = Number(req.params.id);
    const { kondisi_kendaraan, biaya_kerusakan } = req.body || {};

    const conditionRequiredErr = validateRequired(kondisi_kendaraan, 'Catatan kondisi kendaraan');
    if (conditionRequiredErr) {
      return sendError(res, conditionRequiredErr, 400);
    }

    const currentRes = await pool.query('SELECT biaya_kerusakan FROM returns WHERE id = $1', [id]);
    if (currentRes.rowCount === 0) {
      return sendError(res, 'Data pengembalian tidak ditemukan.', 404);
    }

    const nextDamageCost =
      biaya_kerusakan === undefined || biaya_kerusakan === null || biaya_kerusakan === ''
        ? Number(currentRes.rows[0].biaya_kerusakan || 0)
        : Number(biaya_kerusakan);

    if (Number.isNaN(nextDamageCost) || nextDamageCost < 0) {
      return sendError(res, 'Biaya kerusakan harus berupa angka >= 0.', 400);
    }

    const damageConditionErr = validateDamageCondition(nextDamageCost, kondisi_kendaraan);
    if (damageConditionErr) {
      return sendError(res, damageConditionErr, 400);
    }

    await pool.query(
      'UPDATE returns SET kondisi_kendaraan = $1, biaya_kerusakan = $2 WHERE id = $3',
      [kondisi_kendaraan.trim(), nextDamageCost, id]
    );

    const detail = await pool.query(`${RETURN_SELECT} WHERE ret.id = $1`, [id]);
    return sendSuccess(res, mapReturn(detail.rows[0]), 'Catatan pengembalian berhasil diperbarui.');
  } catch (err) {
    console.error('updateReturn error:', err);
    return sendError(res, 'Gagal memperbarui catatan pengembalian.', 500);
  }
}

async function deleteReturn(req, res) {
  const client = await pool.connect();
  try {
    const id = Number(req.params.id);
    await client.query('BEGIN');

    const retRes = await client.query(
      `SELECT ret.id, ret.rental_id, r.vehicle_id, r.created_at AS rental_created_at
       FROM returns ret
       JOIN rentals r ON r.id = ret.rental_id
       WHERE ret.id = $1
       FOR UPDATE OF ret`,
      [id]
    );

    if (retRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return sendError(res, 'Data pengembalian tidak ditemukan.', 404);
    }

    const record = retRes.rows[0];

    // REQ-52: Tolak penghapusan jika unit sudah memiliki transaksi penyewaan baru sesudahnya
    const newerRental = await client.query(
      `SELECT id FROM rentals
       WHERE vehicle_id = $1
         AND id <> $2
         AND created_at > $3
         AND status_sewa NOT IN ('Dibatalkan', 'Ditolak')
       LIMIT 1`,
      [record.vehicle_id, record.rental_id, record.rental_created_at]
    );

    if (newerRental.rowCount > 0) {
      await client.query('ROLLBACK');
      return sendError(
        res,
        'Data pengembalian tidak dapat dihapus karena unit kendaraan sudah memiliki transaksi penyewaan baru sesudahnya.',
        409
      );
    }

    await client.query('DELETE FROM returns WHERE id = $1', [id]);
    await client.query("UPDATE rentals SET status_sewa = 'Sedang Berjalan' WHERE id = $1", [
      record.rental_id,
    ]);
    await client.query("UPDATE vehicles SET status = 'Disewa' WHERE id = $1", [record.vehicle_id]);

    await client.query('COMMIT');
    return sendSuccess(
      res,
      { id },
      'Data pengembalian dihapus. Transaksi dikembalikan menjadi Sedang Berjalan dan unit menjadi Disewa.'
    );
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('deleteReturn error:', err);
    return sendError(res, 'Gagal menghapus data pengembalian.', 500);
  } finally {
    client.release();
  }
}

module.exports = {
  getReturns,
  createReturn,
  updateReturn,
  deleteReturn,
};

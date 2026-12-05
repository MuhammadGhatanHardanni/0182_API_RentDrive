const pool = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');
const {
  isValidIsoDate,
  calculateRentalDays,
  generateCode,
  formatDateColumn,
} = require('../utils/calculations');

const RENTAL_SELECT = `
  SELECT
    r.id, r.kode_transaksi, r.user_id, r.vehicle_id,
    r.tanggal_mulai, r.tanggal_selesai, r.total_biaya, r.catatan,
    r.status_sewa, r.created_at, r.updated_at,
    u.nama_lengkap AS nama_pelanggan, u.email AS email_pelanggan, u.no_telepon AS no_telepon_pelanggan,
    u.alamat AS alamat_pelanggan, u.no_ktp AS no_ktp_pelanggan, u.no_sim AS no_sim_pelanggan,
    u.status_verifikasi AS status_verifikasi_pelanggan,
    v.merek, v.model, v.nomor_polisi, v.tarif_harian,
    c.nama_kategori, c.denda_per_hari,
    ret.id AS return_id, ret.kode_pengembalian, ret.tanggal_kembali,
    ret.hari_terlambat, ret.total_denda, ret.kondisi_kendaraan, ret.biaya_kerusakan,
    ret.created_at AS return_created_at, ret.updated_at AS return_updated_at
  FROM rentals r
  JOIN users u ON u.id = r.user_id
  JOIN vehicles v ON v.id = r.vehicle_id
  JOIN categories c ON c.id = v.category_id
  LEFT JOIN returns ret ON ret.rental_id = r.id
`;

function mapRental(row) {
  const totalBiaya = Number(row.total_biaya);
  const totalDenda = row.return_id ? Number(row.total_denda || 0) : 0;
  const biayaKerusakan = row.return_id ? Number(row.biaya_kerusakan || 0) : 0;

  const returnDetail = row.return_id
    ? {
        id: row.return_id,
        kode_pengembalian: row.kode_pengembalian,
        rental_id: row.id,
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
        created_at: row.return_created_at,
        updated_at: row.return_updated_at,
      }
    : null;

  return {
    id: row.id,
    kode_transaksi: row.kode_transaksi,
    user_id: row.user_id,
    nama_pelanggan: row.nama_pelanggan,
    email_pelanggan: row.email_pelanggan,
    no_telepon_pelanggan: row.no_telepon_pelanggan,
    alamat_pelanggan: row.alamat_pelanggan || null,
    no_ktp_pelanggan: row.no_ktp_pelanggan || null,
    no_sim_pelanggan: row.no_sim_pelanggan || null,
    status_verifikasi_pelanggan: row.status_verifikasi_pelanggan || 'Belum Verifikasi',
    vehicle_id: row.vehicle_id,
    merek: row.merek,
    model: row.model,
    nomor_polisi: row.nomor_polisi,
    nama_kategori: row.nama_kategori,
    tarif_harian: Number(row.tarif_harian),
    denda_per_hari: Number(row.denda_per_hari),
    tanggal_mulai: formatDateColumn(row.tanggal_mulai),
    tanggal_selesai: formatDateColumn(row.tanggal_selesai),
    total_biaya: totalBiaya,
    catatan: row.catatan,
    status_sewa: row.status_sewa,
    return_detail: returnDetail,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function getRentals(req, res) {
  try {
    const search = (req.query.search || '').trim();
    const status = (req.query.status || '').trim();

    const conditions = [];
    const params = [];

    // REQ-38: Pelanggan hanya melihat riwayat miliknya sendiri; Admin melihat semua
    if (req.user.role !== 'Admin') {
      params.push(req.user.id);
      conditions.push(`r.user_id = $${params.length}`);
    }

    if (search) {
      params.push(`%${search}%`);
      conditions.push(
        `(r.kode_transaksi ILIKE $${params.length} OR u.nama_lengkap ILIKE $${params.length} OR v.merek ILIKE $${params.length} OR v.model ILIKE $${params.length} OR v.nomor_polisi ILIKE $${params.length})`
      );
    }

    if (status && status !== 'Semua') {
      params.push(status);
      conditions.push(`r.status_sewa = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(`${RENTAL_SELECT} ${whereClause} ORDER BY r.id DESC`, params);

    return sendSuccess(res, result.rows.map(mapRental), 'Daftar transaksi penyewaan berhasil dimuat.');
  } catch (err) {
    console.error('getRentals error:', err);
    return sendError(res, 'Gagal memuat daftar transaksi penyewaan.', 500);
  }
}

async function getRentalById(req, res) {
  try {
    const id = Number(req.params.id);
    const result = await pool.query(`${RENTAL_SELECT} WHERE r.id = $1`, [id]);
    if (result.rowCount === 0) {
      return sendError(res, 'Transaksi penyewaan tidak ditemukan.', 404);
    }
    const row = result.rows[0];
    if (req.user.role !== 'Admin' && row.user_id !== req.user.id) {
      return sendError(res, 'Anda tidak memiliki izin melihat transaksi ini.', 403);
    }
    return sendSuccess(res, mapRental(row), 'Rincian transaksi berhasil dimuat.');
  } catch (err) {
    console.error('getRentalById error:', err);
    return sendError(res, 'Gagal memuat rincian transaksi.', 500);
  }
}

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

async function createRental(req, res) {
  const client = await pool.connect();
  try {
    const { vehicle_id, tanggal_mulai, tanggal_selesai, catatan } = req.body || {};

    if (!vehicle_id) {
      return sendError(res, 'Unit kendaraan wajib dipilih.', 400);
    }
    if (!isValidIsoDate(tanggal_mulai) || !isValidIsoDate(tanggal_selesai)) {
      return sendError(res, 'Format tanggal mulai dan selesai harus YYYY-MM-DD.', 400);
    }

    const durationDays = calculateRentalDays(tanggal_mulai, tanggal_selesai);
    if (durationDays <= 0) {
      return sendError(res, 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.', 400);
    }

    await client.query('BEGIN');

    // REQ-34: Pelanggan wajib berstatus Terverifikasi sebelum dapat mengajukan pemesanan sewa
    const userRes = await client.query(
      'SELECT id, role, status_verifikasi FROM users WHERE id = $1',
      [req.user.id]
    );
    if (userRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return sendError(res, 'Akun pengguna tidak ditemukan.', 404);
    }
    if (userRes.rows[0].status_verifikasi !== 'Terverifikasi') {
      await client.query('ROLLBACK');
      return sendError(
        res,
        'Akun Anda belum terverifikasi. Lengkapi data serta foto KTP dan SIM pada menu Profil terlebih dahulu.',
        403
      );
    }

    // Lock baris unit kendaraan untuk mencegah race condition double-booking
    const vehicleRes = await client.query(
      `SELECT v.id, v.status, v.tarif_harian
       FROM vehicles v
       WHERE v.id = $1
       FOR UPDATE`,
      [Number(vehicle_id)]
    );

    if (vehicleRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return sendError(res, 'Unit kendaraan tidak ditemukan.', 404);
    }

    const vehicle = vehicleRes.rows[0];
    // REQ-34 & SRS 5.2: Melarang pemesanan jika unit Disewa atau Perawatan
    if (vehicle.status !== 'Tersedia') {
      await client.query('ROLLBACK');
      return sendError(
        res,
        `Unit kendaraan saat ini berstatus '${vehicle.status}' dan tidak dapat dipesan.`,
        409
      );
    }

    // REQ-36: Validasi bentrok jadwal terhadap semua transaksi aktif
    const overlapRes = await client.query(
      `SELECT kode_transaksi, tanggal_mulai, tanggal_selesai
       FROM rentals
       WHERE vehicle_id = $1
         AND status_sewa IN ('Menunggu Konfirmasi', 'Disetujui', 'Sedang Berjalan')
         AND tanggal_mulai <= $3::date
         AND tanggal_selesai >= $2::date
       LIMIT 1`,
      [vehicle.id, tanggal_mulai, tanggal_selesai]
    );

    if (overlapRes.rowCount > 0) {
      await client.query('ROLLBACK');
      const conflict = overlapRes.rows[0];
      return sendError(
        res,
        `Jadwal bentrok dengan transaksi ${conflict.kode_transaksi} (${formatDateColumn(conflict.tanggal_mulai)} s.d. ${formatDateColumn(conflict.tanggal_selesai)}).`,
        409
      );
    }

    // REQ-35: total_biaya = durasi x vehicles.tarif_harian
    const totalBiaya = durationDays * Number(vehicle.tarif_harian);
    const kodeTransaksi = generateCode('RNT');

    const inserted = await client.query(
      `INSERT INTO rentals (
         kode_transaksi, user_id, vehicle_id, tanggal_mulai, tanggal_selesai,
         total_biaya, catatan, status_sewa
       )
       VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, 'Menunggu Konfirmasi')
       RETURNING id`,
      [
        kodeTransaksi,
        req.user.id,
        vehicle.id,
        tanggal_mulai,
        tanggal_selesai,
        totalBiaya,
        catatan ? catatan.trim() : null,
      ]
    );

    await client.query('COMMIT');

    const detail = await pool.query(`${RENTAL_SELECT} WHERE r.id = $1`, [inserted.rows[0].id]);
    return sendSuccess(res, mapRental(detail.rows[0]), 'Pemesanan sewa berhasil diajukan.', 201);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('createRental error:', err);
    return sendError(res, 'Gagal mengajukan pemesanan sewa.', 500);
  } finally {
    client.release();
  }
}

async function updateRentalStatus(req, res) {
  const client = await pool.connect();
  try {
    const id = Number(req.params.id);
    const { status_sewa } = req.body || {};
    const allowedTargets = ['Disetujui', 'Ditolak', 'Sedang Berjalan'];

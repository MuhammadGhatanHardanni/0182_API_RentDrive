const pool = require('../config/db');
const { sendSuccess, sendError, handleDbError } = require('../utils/response');
const { validateRequired, validateMaxLength } = require('../utils/validators');

function mapCategory(row) {
  return {
    id: row.id,
    nama_kategori: row.nama_kategori,
    deskripsi: row.deskripsi,
    denda_per_hari: Number(row.denda_per_hari),
    jumlah_unit: row.jumlah_unit !== undefined ? Number(row.jumlah_unit) : undefined,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function getCategories(req, res) {
  try {
    const search = (req.query.search || '').trim();
    const baseQuery = `
      SELECT c.id, c.nama_kategori, c.deskripsi, c.denda_per_hari, c.created_at, c.updated_at,
             COUNT(v.id)::int AS jumlah_unit
      FROM categories c
      LEFT JOIN vehicles v ON v.category_id = c.id
    `;
    const result = search
      ? await pool.query(
          `${baseQuery}
           WHERE c.nama_kategori ILIKE $1 OR COALESCE(c.deskripsi, '') ILIKE $1
           GROUP BY c.id
           ORDER BY c.nama_kategori ASC`,
          [`%${search}%`]
        )
      : await pool.query(`${baseQuery} GROUP BY c.id ORDER BY c.nama_kategori ASC`);

    return sendSuccess(res, result.rows.map(mapCategory), 'Daftar kategori berhasil dimuat.');
  } catch (err) {
    console.error('getCategories error:', err);
    return handleDbError(res, err, 'Gagal memuat daftar kategori.');
  }
}

async function createCategory(req, res) {
  try {
    const { nama_kategori, deskripsi, denda_per_hari } = req.body || {};
    const nameErr =
      validateRequired(nama_kategori, 'Nama kategori') ||
      validateMaxLength(nama_kategori, 'Nama kategori', 50);
    if (nameErr) {
      return sendError(res, nameErr, 400);
    }
    const denda = Number(denda_per_hari);
    if (denda_per_hari === undefined || denda_per_hari === '' || Number.isNaN(denda) || denda < 0) {
      return sendError(res, 'Nominal denda keterlambatan per hari harus berupa angka >= 0.', 400);
    }

    const duplicate = await pool.query(
      'SELECT id FROM categories WHERE LOWER(nama_kategori) = LOWER($1)',
      [nama_kategori.trim()]
    );
    if (duplicate.rowCount > 0) {
      return sendError(res, 'Nama kategori sudah terdaftar.', 409);
    }

    const inserted = await pool.query(
      `INSERT INTO categories (nama_kategori, deskripsi, denda_per_hari)
       VALUES ($1, $2, $3)
       RETURNING id, nama_kategori, deskripsi, denda_per_hari, created_at, updated_at`,
      [nama_kategori.trim(), deskripsi ? deskripsi.trim() : null, denda]
    );

    return sendSuccess(res, mapCategory(inserted.rows[0]), 'Kategori berhasil ditambahkan.', 201);
  } catch (err) {
    console.error('createCategory error:', err);
    return handleDbError(res, err, 'Gagal menambahkan kategori.');
  }
}

async function updateCategory(req, res) {
  try {
    const id = Number(req.params.id);
    const { nama_kategori, deskripsi, denda_per_hari } = req.body || {};

    const nameErr =
      validateRequired(nama_kategori, 'Nama kategori') ||
      validateMaxLength(nama_kategori, 'Nama kategori', 50);
    if (nameErr) {
      return sendError(res, nameErr, 400);
    }
    const denda = Number(denda_per_hari);
    if (denda_per_hari === undefined || denda_per_hari === '' || Number.isNaN(denda) || denda < 0) {
      return sendError(res, 'Nominal denda keterlambatan per hari harus berupa angka >= 0.', 400);
    }

    const duplicate = await pool.query(
      'SELECT id FROM categories WHERE LOWER(nama_kategori) = LOWER($1) AND id <> $2',
      [nama_kategori.trim(), id]
    );
    if (duplicate.rowCount > 0) {
      return sendError(res, 'Nama kategori sudah digunakan oleh kategori lain.', 409);
    }

    const updated = await pool.query(
      `UPDATE categories
       SET nama_kategori = $1, deskripsi = $2, denda_per_hari = $3
       WHERE id = $4
       RETURNING id, nama_kategori, deskripsi, denda_per_hari, created_at, updated_at`,
      [nama_kategori.trim(), deskripsi ? deskripsi.trim() : null, denda, id]
    );

    if (updated.rowCount === 0) {
      return sendError(res, 'Kategori tidak ditemukan.', 404);
    }

    return sendSuccess(res, mapCategory(updated.rows[0]), 'Kategori berhasil diperbarui.');
  } catch (err) {
    console.error('updateCategory error:', err);
    return handleDbError(res, err, 'Gagal memperbarui kategori.');
  }
}

async function deleteCategory(req, res) {
  try {
    const id = Number(req.params.id);
    // REQ-24: Tolak penghapusan kategori yang masih terhubung dengan unit armada
    const used = await pool.query('SELECT id FROM vehicles WHERE category_id = $1 LIMIT 1', [id]);
    if (used.rowCount > 0) {
      return sendError(
        res,
        'Kategori tidak dapat dihapus karena masih digunakan oleh unit armada kendaraan.',
        409
      );
    }

    const deleted = await pool.query('DELETE FROM categories WHERE id = $1 RETURNING id', [id]);
    if (deleted.rowCount === 0) {
      return sendError(res, 'Kategori tidak ditemukan.', 404);
    }

    return sendSuccess(res, { id }, 'Kategori berhasil dihapus.');
  } catch (err) {
    console.error('deleteCategory error:', err);
    return handleDbError(res, err, 'Gagal menghapus kategori.');
  }
}

module.exports = {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
};

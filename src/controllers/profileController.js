const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');
const { UPLOAD_DIR } = require('../middleware/uploadMiddleware');

const USER_PUBLIC_COLS =
  'id, nama_lengkap, email, no_telepon, alamat, no_ktp, no_sim, foto_ktp, foto_sim, status_verifikasi, role, created_at, updated_at';

function normalizeOptional(value) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

function mapUser(row) {
  return {
    id: row.id,
    nama_lengkap: row.nama_lengkap,
    email: row.email,
    no_telepon: row.no_telepon,
    alamat: row.alamat || null,
    no_ktp: row.no_ktp || null,
    no_sim: row.no_sim || null,
    foto_ktp: row.foto_ktp || null,
    foto_sim: row.foto_sim || null,
    status_verifikasi: row.status_verifikasi || 'Belum Verifikasi',
    role: row.role,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function cleanupUploadedFiles(files) {
  if (!files) return;
  for (const field of ['foto_ktp', 'foto_sim']) {
    const arr = files[field];
    if (Array.isArray(arr)) {
      for (const f of arr) {
        if (f?.path) fs.unlink(f.path, () => {});
      }
    }
  }
}

async function getProfile(req, res) {
  try {
    const result = await pool.query(
      `SELECT ${USER_PUBLIC_COLS} FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (result.rowCount === 0) {
      return sendError(res, 'Profil pengguna tidak ditemukan.', 404);
    }
    return sendSuccess(res, mapUser(result.rows[0]), 'Profil berhasil dimuat.');
  } catch (err) {
    console.error('getProfile error:', err);
    return sendError(res, 'Gagal memuat profil pengguna.', 500);
  }
}

async function updateProfile(req, res) {
  try {
    const { nama_lengkap, no_telepon, alamat, password } = req.body || {};
    if (!nama_lengkap || !nama_lengkap.trim()) {
      return sendError(res, 'Nama lengkap wajib diisi.', 400);
    }
    if (!no_telepon || no_telepon.trim().length < 9) {
      return sendError(res, 'Nomor telepon tidak valid.', 400);
    }
    if (password && password.length < 6) {
      return sendError(res, 'Kata sandi baru minimal 6 karakter.', 400);
    }

    const currentRes = await pool.query('SELECT alamat FROM users WHERE id = $1', [req.user.id]);
    if (currentRes.rowCount === 0) {
      return sendError(res, 'Profil pengguna tidak ditemukan.', 404);
    }
    const nextAlamat = alamat !== undefined ? normalizeOptional(alamat) : currentRes.rows[0].alamat;

    let result;
    if (password && password.trim().length >= 6) {
      const hash = await bcrypt.hash(password, 10);
      result = await pool.query(
        `UPDATE users
         SET nama_lengkap = $1, no_telepon = $2, alamat = $3, password_hash = $4
         WHERE id = $5
         RETURNING ${USER_PUBLIC_COLS}`,
        [nama_lengkap.trim(), no_telepon.trim(), nextAlamat, hash, req.user.id]
      );
    } else {
      result = await pool.query(
        `UPDATE users
         SET nama_lengkap = $1, no_telepon = $2, alamat = $3
         WHERE id = $4
         RETURNING ${USER_PUBLIC_COLS}`,
        [nama_lengkap.trim(), no_telepon.trim(), nextAlamat, req.user.id]
      );
    }

    return sendSuccess(res, mapUser(result.rows[0]), 'Profil berhasil diperbarui.');
  } catch (err) {
    console.error('updateProfile error:', err);
    return sendError(res, 'Gagal memperbarui profil.', 500);
  }
}

/**
 * REQ-11: Pelanggan mengisi alamat, no_ktp (16 digit unik), no_sim, serta mengunggah foto_ktp & foto_sim (JPG/PNG <= 2 MB)
 * Status otomatis berubah dari 'Belum Verifikasi' atau 'Ditolak' menjadi 'Menunggu'.
 */
async function submitVerification(req, res) {
  try {
    const { alamat, no_ktp, no_sim } = req.body || {};
    const ktpFile = req.files?.foto_ktp?.[0] || null;
    const simFile = req.files?.foto_sim?.[0] || null;

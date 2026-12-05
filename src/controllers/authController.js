const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');
const {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashToken,
  getRefreshExpiryDate,
} = require('../utils/jwt');

const EMAIL_REGEX = /^[A-Za-z0-9+_.-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const USER_PUBLIC_COLS =
  'id, nama_lengkap, email, no_telepon, alamat, no_ktp, no_sim, foto_ktp, foto_sim, status_verifikasi, role, created_at, updated_at';

function mapUserPublic(row) {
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

async function register(req, res) {
  try {
    const { nama_lengkap, email, no_telepon, password, alamat, no_ktp, no_sim } = req.body || {};

    if (!nama_lengkap || !nama_lengkap.trim()) {
      return sendError(res, 'Nama lengkap wajib diisi.', 400);
    }
    if (!email || !EMAIL_REGEX.test(email.trim())) {
      return sendError(res, 'Format alamat email tidak valid.', 400);
    }
    if (!no_telepon || no_telepon.trim().length < 9) {
      return sendError(res, 'Nomor telepon tidak valid.', 400);
    }
    if (!password || password.length < 6) {
      return sendError(res, 'Kata sandi minimal 6 karakter.', 400);
    }

    const cleanAlamat = alamat && alamat.trim() ? alamat.trim() : null;
    const cleanKtp = no_ktp && no_ktp.trim() ? no_ktp.trim() : null;
    const cleanSim = no_sim && no_sim.trim() ? no_sim.trim() : null;

    if (cleanKtp && !/^\d{16}$/.test(cleanKtp)) {
      return sendError(res, 'Nomor KTP harus terdiri dari 16 digit angka.', 400);
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1', [normalizedEmail]);
    if (existing.rowCount > 0) {
      return sendError(res, 'Alamat email sudah terdaftar di dalam sistem.', 409);
    }

    if (cleanKtp) {
      const dupKtp = await pool.query('SELECT id FROM users WHERE no_ktp = $1', [cleanKtp]);
      if (dupKtp.rowCount > 0) {
        return sendError(res, 'Nomor KTP sudah terdaftar pada akun lain.', 409);
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);
    // REQ-1: Registrasi mandiri selalu menetapkan peran sebagai Pelanggan & status Belum Verifikasi
    const inserted = await pool.query(
      `INSERT INTO users (
         nama_lengkap, email, password_hash, no_telepon,
         alamat, no_ktp, no_sim, status_verifikasi, role
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'Belum Verifikasi', 'Pelanggan')
       RETURNING ${USER_PUBLIC_COLS}`,
      [
        nama_lengkap.trim(),
        normalizedEmail,
        passwordHash,
        no_telepon.trim(),
        cleanAlamat,
        cleanKtp,
        cleanSim,
      ]
    );

    return sendSuccess(res, mapUserPublic(inserted.rows[0]), 'Registrasi akun pelanggan berhasil.', 201);
  } catch (err) {
    console.error('Register error:', err);
    return sendError(res, 'Gagal memproses registrasi akun.', 500);
  }
}

async function login(req, res) {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return sendError(res, 'Email dan kata sandi wajib diisi.', 400);
    }

    const normalizedEmail = email.trim().toLowerCase();
    const result = await pool.query(
      `SELECT ${USER_PUBLIC_COLS}, password_hash
       FROM users
       WHERE LOWER(email) = $1`,
      [normalizedEmail]
    );

    if (result.rowCount === 0) {
      return sendError(res, 'Email atau kata sandi tidak sesuai.', 401);
    }

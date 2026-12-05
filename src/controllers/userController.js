const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');
const { UPLOAD_DIR } = require('../middleware/uploadMiddleware');
const { USER_PUBLIC_COLS, normalizeOptional, mapUser } = require('./profileController');

const EMAIL_REGEX = /^[A-Za-z0-9+_.-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const VALID_VERIFICATION = ['Belum Verifikasi', 'Menunggu', 'Terverifikasi', 'Ditolak'];

async function getUsers(req, res) {
  try {
    const search = (req.query.search || '').trim();
    const statusVerifikasi = (req.query.status_verifikasi || '').trim();

    const conditions = [];
    const params = [];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(
        `(nama_lengkap ILIKE $${params.length} OR email ILIKE $${params.length} OR role ILIKE $${params.length} OR COALESCE(no_ktp, '') ILIKE $${params.length} OR status_verifikasi ILIKE $${params.length})`
      );
    }
    if (statusVerifikasi && statusVerifikasi !== 'Semua') {
      params.push(statusVerifikasi);
      conditions.push(`status_verifikasi = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT ${USER_PUBLIC_COLS}
       FROM users ${whereClause}
       ORDER BY CASE WHEN status_verifikasi = 'Menunggu' THEN 0 ELSE 1 END, id DESC`,
      params
    );

    return sendSuccess(res, result.rows.map(mapUser), 'Daftar pengguna berhasil dimuat.');
  } catch (err) {
    console.error('getUsers error:', err);
    return sendError(res, 'Gagal memuat daftar pengguna.', 500);
  }
}

async function createUser(req, res) {
  try {
    const {
      nama_lengkap, email, no_telepon, password, role,
      alamat, no_ktp, no_sim, status_verifikasi,
    } = req.body || {};

    if (!nama_lengkap || !nama_lengkap.trim()) {
      return sendError(res, 'Nama lengkap wajib diisi.', 400);
    }
    if (!email || !EMAIL_REGEX.test(email.trim())) {
      return sendError(res, 'Format email tidak valid.', 400);
    }
    if (!no_telepon || no_telepon.trim().length < 9) {
      return sendError(res, 'Nomor telepon tidak valid.', 400);
    }
    if (!password || password.length < 6) {
      return sendError(res, 'Kata sandi minimal 6 karakter.', 400);
    }
    if (!['Admin', 'Pelanggan'].includes(role)) {
      return sendError(res, 'Peran harus bernilai Admin atau Pelanggan.', 400);
    }

    const cleanAlamat = normalizeOptional(alamat) ?? null;
    const cleanKtp = normalizeOptional(no_ktp) ?? null;
    const cleanSim = normalizeOptional(no_sim) ?? null;

    if (cleanKtp && !/^\d{16}$/.test(cleanKtp)) {
      return sendError(res, 'Nomor KTP harus terdiri dari 16 digit angka.', 400);
    }

    const resolvedStatus =
      status_verifikasi && VALID_VERIFICATION.includes(status_verifikasi)
        ? status_verifikasi
        : role === 'Admin'
          ? 'Terverifikasi'
          : 'Belum Verifikasi';

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1', [normalizedEmail]);
    if (existing.rowCount > 0) {
      return sendError(res, 'Alamat email sudah terdaftar.', 409);
    }

    if (cleanKtp) {
      const dupKtp = await pool.query('SELECT id FROM users WHERE no_ktp = $1', [cleanKtp]);
      if (dupKtp.rowCount > 0) {
        return sendError(res, 'Nomor KTP sudah terdaftar pada akun lain.', 409);
      }
    }

    const hash = await bcrypt.hash(password, 10);
    const inserted = await pool.query(
      `INSERT INTO users (
         nama_lengkap, email, password_hash, no_telepon,
         alamat, no_ktp, no_sim, status_verifikasi, role
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING ${USER_PUBLIC_COLS}`,
      [
        nama_lengkap.trim(), normalizedEmail, hash, no_telepon.trim(),
        cleanAlamat, cleanKtp, cleanSim, resolvedStatus, role,
      ]
    );

    return sendSuccess(res, mapUser(inserted.rows[0]), 'Akun pengguna berhasil ditambahkan.', 201);
  } catch (err) {
    console.error('createUser error:', err);
    return sendError(res, 'Gagal menambahkan akun pengguna.', 500);
  }
}

async function updateUser(req, res) {
  try {
    const targetId = Number(req.params.id);
    const {
      nama_lengkap, no_telepon, role, password,
      alamat, no_ktp, no_sim, status_verifikasi,
    } = req.body || {};

    if (!nama_lengkap || !nama_lengkap.trim()) {
      return sendError(res, 'Nama lengkap wajib diisi.', 400);
    }
    if (!no_telepon || no_telepon.trim().length < 9) {
      return sendError(res, 'Nomor telepon tidak valid.', 400);
    }
    if (!['Admin', 'Pelanggan'].includes(role)) {
      return sendError(res, 'Peran harus Admin atau Pelanggan.', 400);
    }
    if (password && password.length < 6) {
      return sendError(res, 'Kata sandi baru minimal 6 karakter.', 400);
    }

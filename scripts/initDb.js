const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const pool = require('../src/config/db');

async function ensureDatabaseExists() {
  if (process.env.DATABASE_URL) {
    return;
  }
  const dbName = process.env.DB_NAME || 'rentdrive';
  if (!/^[a-zA-Z0-9_]+$/.test(dbName)) {
    throw new Error(`Nama database tidak valid: ${dbName}`);
  }

  const adminClient = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: 'postgres',
  });

  await adminClient.connect();
  try {
    const check = await adminClient.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (check.rowCount === 0) {
      await adminClient.query(`CREATE DATABASE "${dbName}"`);
      console.log(`[OK] Database '${dbName}' berhasil dibuat.`);
    } else {
      console.log(`[OK] Database '${dbName}' sudah tersedia.`);
    }
  } finally {
    await adminClient.end();
  }
}

async function initDatabase() {
  try {
    await ensureDatabaseExists();

    const schemaPath = path.join(__dirname, '..', 'sql', 'schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    await pool.query(schemaSql);
    console.log('[OK] Schema PostgreSQL berhasil diterapkan.');

    // Seed akun Admin default (SRS Subbab 2.7)
    const adminHash = await bcrypt.hash('admin123', 10);
    await pool.query(
      `INSERT INTO users (nama_lengkap, email, password_hash, no_telepon, alamat, no_ktp, no_sim, status_verifikasi, role)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'Terverifikasi', 'Admin')
       ON CONFLICT (email) DO UPDATE
       SET status_verifikasi = 'Terverifikasi',
           alamat = COALESCE(users.alamat, EXCLUDED.alamat)`,
      [
        'Admin RentDrive',
        'admin@rentdrive.id',
        adminHash,
        '081234567890',
        'Jl. Brawijaya, Kasihan, Bantul, DI Yogyakarta',
        '3404010101900001',
        '900112345678',
      ]
    );

    // Seed akun Pelanggan Terverifikasi (siap demo transaksi)
    const customerHash = await bcrypt.hash('pelanggan123', 10);
    await pool.query(
      `INSERT INTO users (nama_lengkap, email, password_hash, no_telepon, alamat, no_ktp, no_sim, status_verifikasi, role)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'Terverifikasi', 'Pelanggan')
       ON CONFLICT (email) DO UPDATE
       SET alamat = COALESCE(users.alamat, EXCLUDED.alamat),
           no_ktp = COALESCE(users.no_ktp, EXCLUDED.no_ktp),
           no_sim = COALESCE(users.no_sim, EXCLUDED.no_sim),
           status_verifikasi = CASE
             WHEN users.status_verifikasi = 'Belum Verifikasi' THEN 'Terverifikasi'
             ELSE users.status_verifikasi
           END`,
      [
        'Siti Rahma',
        'pelanggan@rentdrive.id',
        customerHash,
        '085678901234',
        'Jl. Kaliurang KM 7, Sleman, DI Yogyakarta',
        '3471081505980002',
        '980587654321',
      ]
    );

    // Seed akun Pelanggan Menunggu Verifikasi (untuk demo verifikasi Admin)
    await pool.query(
      `INSERT INTO users (nama_lengkap, email, password_hash, no_telepon, alamat, no_ktp, no_sim, status_verifikasi, role)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'Menunggu', 'Pelanggan')
       ON CONFLICT (email) DO NOTHING`,
      [
        'Budi Santoso',
        'budi@rentdrive.id',
        customerHash,
        '081299887766',
        'Jl. Gejayan No. 45, Depok, Sleman, DI Yogyakarta',
        '3404120901980003',
        '980134041122',
      ]
    );

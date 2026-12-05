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

    // Seed contoh armada kendaraan dengan tarif_harian per unit
    const catRes = await pool.query('SELECT id, nama_kategori FROM categories');
    const catMap = Object.fromEntries(catRes.rows.map((r) => [r.nama_kategori, r.id]));

    const sampleVehicles = [
      {
        category_id: catMap['City Car'],
        merek: 'Honda',
        model: 'Brio RS',
        nomor_polisi: 'AB 1024 RD',
        tahun: 2024,
        transmisi: 'Otomatis',
        kapasitas_penumpang: 5,
        tarif_harian: 320000.0,
        status: 'Tersedia',
      },
      {
        category_id: catMap['MPV'],
        merek: 'Toyota',
        model: 'Innova Zenix Hybrid',
        nomor_polisi: 'AB 2048 RD',
        tahun: 2024,
        transmisi: 'Otomatis',
        kapasitas_penumpang: 7,
        tarif_harian: 650000.0,
        status: 'Tersedia',
      },
      {
        category_id: catMap['SUV'],
        merek: 'Mitsubishi',
        model: 'Pajero Sport Dakar',
        nomor_polisi: 'AB 3096 RD',
        tahun: 2024,
        transmisi: 'Otomatis',
        kapasitas_penumpang: 7,
        tarif_harian: 680000.0,
        status: 'Tersedia',
      },
      {
        category_id: catMap['Minibus'],
        merek: 'Toyota',
        model: 'HiAce Commuter',
        nomor_polisi: 'AB 4012 RD',
        tahun: 2023,
        transmisi: 'Manual',
        kapasitas_penumpang: 15,
        tarif_harian: 1150000.0,
        status: 'Tersedia',
      },
    ];

    for (const v of sampleVehicles) {
      if (!v.category_id) continue;
      await pool.query(
        `INSERT INTO vehicles (
           category_id, merek, model, nomor_polisi, tahun,
           transmisi, kapasitas_penumpang, tarif_harian, status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (nomor_polisi) DO UPDATE
         SET tarif_harian = EXCLUDED.tarif_harian`,
        [
          v.category_id,
          v.merek,
          v.model,
          v.nomor_polisi,
          v.tahun,
          v.transmisi,
          v.kapasitas_penumpang,
          v.tarif_harian,
          v.status,
        ]
      );
    }

    console.log('[OK] Seeding selesai.');
    console.log('     Admin      : admin@rentdrive.id / admin123');
    console.log('     Pelanggan  : pelanggan@rentdrive.id / pelanggan123 (Terverifikasi)');
    console.log('     Pelanggan2 : budi@rentdrive.id / pelanggan123 (Menunggu Verifikasi)');
  } catch (err) {
    console.error('[ERROR] Gagal inisialisasi database:', err.message || err.code || err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

initDatabase();

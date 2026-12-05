-- RentDrive PostgreSQL Database Schema (Final SRS v1.0)
-- Aligned 100% with SRS Appendix A.2.13 (ERD), A.2.14 (Kamus Data), & A.2.15 (Physical Data Model)

CREATE TABLE IF NOT EXISTS users (
    id                 SERIAL       PRIMARY KEY,
    nama_lengkap       VARCHAR(100) NOT NULL,
    email              VARCHAR(100) NOT NULL UNIQUE,
    password_hash      VARCHAR(255) NOT NULL,
    no_telepon         VARCHAR(20)  NOT NULL,
    alamat             TEXT         NULL,
    no_ktp             VARCHAR(20)  NULL UNIQUE,
    no_sim             VARCHAR(20)  NULL,
    foto_ktp           VARCHAR(255) NULL,
    foto_sim           VARCHAR(255) NULL,
    status_verifikasi  VARCHAR(20)  NOT NULL DEFAULT 'Belum Verifikasi'
                       CHECK (status_verifikasi IN ('Belum Verifikasi', 'Menunggu', 'Terverifikasi', 'Ditolak')),
    role               VARCHAR(20)  NOT NULL DEFAULT 'Pelanggan'
                       CHECK (role IN ('Admin', 'Pelanggan')),
    created_at         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Safe idempotent migration for existing installations
ALTER TABLE users ADD COLUMN IF NOT EXISTS alamat TEXT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS no_ktp VARCHAR(20) NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS no_sim VARCHAR(20) NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS foto_ktp VARCHAR(255) NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS foto_sim VARCHAR(255) NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS status_verifikasi VARCHAR(20) NOT NULL DEFAULT 'Belum Verifikasi';

DO $$
BEGIN
    -- Normalize legacy status values before updating CHECK constraint
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_status_verifikasi_check;
    UPDATE users SET status_verifikasi = 'Belum Verifikasi' WHERE status_verifikasi = 'Belum Lengkap';
    UPDATE users SET status_verifikasi = 'Menunggu' WHERE status_verifikasi = 'Menunggu Verifikasi';
    ALTER TABLE users ALTER COLUMN status_verifikasi SET DEFAULT 'Belum Verifikasi';
    ALTER TABLE users ADD CONSTRAINT users_status_verifikasi_check
        CHECK (status_verifikasi IN ('Belum Verifikasi', 'Menunggu', 'Terverifikasi', 'Ditolak'));

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'users_no_ktp_key'
    ) THEN
        ALTER TABLE users ADD CONSTRAINT users_no_ktp_key UNIQUE (no_ktp);
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS categories (
    id              SERIAL         PRIMARY KEY,
    nama_kategori   VARCHAR(50)    NOT NULL UNIQUE,
    deskripsi       TEXT           NULL,
    denda_per_hari  NUMERIC(12, 2) NOT NULL CHECK (denda_per_hari >= 0),
    created_at      TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS vehicles (
    id                  SERIAL         PRIMARY KEY,
    category_id         INT            NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    merek               VARCHAR(50)    NOT NULL,
    model               VARCHAR(50)    NOT NULL,
    nomor_polisi        VARCHAR(15)    NOT NULL UNIQUE,
    tahun               INT            NOT NULL CHECK (tahun >= 1980 AND tahun <= 2100),
    transmisi           VARCHAR(20)    NOT NULL CHECK (transmisi IN ('Manual', 'Otomatis')),
    kapasitas_penumpang INT            NOT NULL CHECK (kapasitas_penumpang > 0),
    tarif_harian        NUMERIC(12, 2) NOT NULL CHECK (tarif_harian > 0),
    foto_kendaraan      VARCHAR(255)   NULL,
    status              VARCHAR(20)    NOT NULL DEFAULT 'Tersedia'
                        CHECK (status IN ('Tersedia', 'Disewa', 'Perawatan')),
    created_at          TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Migrate tarif_harian from categories -> vehicles safely if upgrading an older DB
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'vehicles' AND column_name = 'tarif_harian'
    ) THEN
        ALTER TABLE vehicles ADD COLUMN tarif_harian NUMERIC(12, 2) NOT NULL DEFAULT 350000.00;
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'categories' AND column_name = 'tarif_harian'
        ) THEN
            UPDATE vehicles v
            SET tarif_harian = GREATEST(c.tarif_harian, 100000.00)
            FROM categories c
            WHERE c.id = v.category_id;
        END IF;
        ALTER TABLE vehicles ALTER COLUMN tarif_harian DROP DEFAULT;
        ALTER TABLE vehicles ADD CONSTRAINT vehicles_tarif_harian_check CHECK (tarif_harian > 0);
    END IF;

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

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'categories' AND column_name = 'tarif_harian'
    ) THEN
        ALTER TABLE categories DROP COLUMN tarif_harian;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS rentals (
    id              SERIAL         PRIMARY KEY,
    kode_transaksi  VARCHAR(30)    NOT NULL UNIQUE,
    user_id         INT            NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    vehicle_id      INT            NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
    tanggal_mulai   DATE           NOT NULL,
    tanggal_selesai DATE           NOT NULL,
    total_biaya     NUMERIC(12, 2) NOT NULL CHECK (total_biaya >= 0),
    catatan         TEXT           NULL,
    status_sewa     VARCHAR(30)    NOT NULL DEFAULT 'Menunggu Konfirmasi'
                    CHECK (status_sewa IN (
                        'Menunggu Konfirmasi',
                        'Disetujui',
                        'Ditolak',
                        'Sedang Berjalan',
                        'Selesai',
                        'Dibatalkan'
                    )),
    created_at      TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_rental_dates CHECK (tanggal_selesai >= tanggal_mulai)
);

CREATE TABLE IF NOT EXISTS returns (
    id                SERIAL         PRIMARY KEY,
    kode_pengembalian VARCHAR(30)    NOT NULL UNIQUE,
    rental_id         INT            NOT NULL UNIQUE REFERENCES rentals(id) ON DELETE RESTRICT,
    tanggal_kembali   DATE           NOT NULL,
    hari_terlambat    INT            NOT NULL DEFAULT 0 CHECK (hari_terlambat >= 0),
    total_denda       NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (total_denda >= 0),
    kondisi_kendaraan TEXT           NOT NULL,
    biaya_kerusakan   NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (biaya_kerusakan >= 0),
    created_at        TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE returns ADD COLUMN IF NOT EXISTS biaya_kerusakan NUMERIC(12, 2) NOT NULL DEFAULT 0.00;
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'returns_biaya_kerusakan_check'
    ) THEN
        ALTER TABLE returns ADD CONSTRAINT returns_biaya_kerusakan_check CHECK (biaya_kerusakan >= 0);
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id          SERIAL       PRIMARY KEY,
    user_id     INT          NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash  VARCHAR(255) NOT NULL UNIQUE,
    expires_at  TIMESTAMP    NOT NULL,
    revoked     BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE OR REPLACE TRIGGER trg_categories_updated_at BEFORE UPDATE ON categories FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE OR REPLACE TRIGGER trg_vehicles_updated_at BEFORE UPDATE ON vehicles FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE OR REPLACE TRIGGER trg_rentals_updated_at BEFORE UPDATE ON rentals FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE OR REPLACE TRIGGER trg_returns_updated_at BEFORE UPDATE ON returns FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_users_status_verifikasi ON users(status_verifikasi);
CREATE INDEX IF NOT EXISTS idx_vehicles_category ON vehicles(category_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_status ON vehicles(status);
CREATE INDEX IF NOT EXISTS idx_rentals_user ON rentals(user_id);
CREATE INDEX IF NOT EXISTS idx_rentals_vehicle_dates ON rentals(vehicle_id, tanggal_mulai, tanggal_selesai);
CREATE INDEX IF NOT EXISTS idx_rentals_status ON rentals(status_sewa);

INSERT INTO categories (nama_kategori, deskripsi, denda_per_hari)
VALUES
    ('City Car', 'Mobil kompak hemat bahan bakar untuk mobilitas dalam kota.', 75000.00),
    ('MPV', 'Kabin luas dan nyaman untuk perjalanan keluarga maupun bisnis.', 100000.00),
    ('SUV', 'Ground clearance tinggi dan tangguh untuk berbagai medan perjalanan.', 150000.00),
    ('Minibus', 'Kapasitas penumpang besar untuk rombongan wisata atau dinas.', 200000.00)
ON CONFLICT (nama_kategori) DO UPDATE
SET deskripsi = EXCLUDED.deskripsi,
    denda_per_hari = EXCLUDED.denda_per_hari;

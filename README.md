# 0182_API_RentDrive — Backend REST API RentDrive

Layanan Backend REST API untuk aplikasi mobile **RentDrive — Sistem Manajemen Rental Kendaraan** (Proyek Akhir Mata Kuliah Pengembangan Aplikasi Mobile 2026, Program Studi Teknologi Informasi, Universitas Muhammadiyah Yogyakarta).

- **Mahasiswa:** Muhammad Ghatan Hardanni (`20240140182`)
- **Repositori API:** `0182_API_RentDrive`
- **Repositori Mobile:** `0182_RentDrive`
- **Stack Teknologi:** Node.js, Express, PostgreSQL (`pg`), JWT (`Access Token` & `Refresh Token`), `multer`, `bcryptjs`, `helmet`, `cors`

---

## 1. Progress Mingguan (Weekly Progress)

Berikut adalah linimasa perkembangan pengerjaan layanan backend **`0182_API_RentDrive`** yang direkonstruksi secara riil berdasarkan riwayat git commit:

### 📅 Minggu 10 (17 – 20 November 2026)
- **Inisialisasi Struktur Clean Architecture & Konfigurasi** ( `16d8f86`, `a77f81f`, `48518c5` ): Penyiapan `.gitignore`, `.env.example`, proyek Node.js Express beserta dependensi PostgreSQL, JWT, dan Multer, serta konfigurasi koneksi pool basis data (`src/config/db.js`).
- **Perancangan Basis Data PostgreSQL & Seeding Awal** ( `eb3fed7`, `3f77301`, `eacf28f`, `70a8ff7` ): Penyusunan skema 5 entitas utama (`users`, `categories`, `vehicles`, `rentals`, `returns`), tabel `refresh_tokens`, trigger `updated_at`, indeks, serta skrip inisialisasi dan seeding otomatis (`scripts/initDb.js`).

### 📅 Minggu 11 (23 – 27 November 2026)
- **Utilitas, Autentikasi JWT, RBAC & Unggah Berkas Privat** ( `d668419`, `b1beca2`, `44966c1`, `e6f3a4a`, `3344b3d` ): Helper respons JSON standar, kalkulasi durasi/denda, utilitas Access & Refresh Token JWT, middleware Bearer JWT + RBAC Admin (`authMiddleware.js`), serta middleware unggah berkas privat Multer JPG/PNG maks. 2 MB (`uploadMiddleware.js`).
- **Modul Autentikasi, Profil, Verifikasi KTP-SIM & Data Master** ( `67e155f`, `f6f8915`, `043cf78`, `1b595bc`, `3bb6ad6`, `cd89cf1`, `990df61`, `d2ead25` ): Implementasi `authController` (register, login, rotasi refresh token, logout), `profileController` (profil, unggah KTP/SIM, akses foto terproteksi JWT), `userController` (CRUDS & verifikasi akun), serta `categoryController` (CRUDS kategori & tarif denda).

### 📅 Minggu 12 (1 – 5 Desember 2026)
- **Modul Armada, Transaksi Penyewaan & Pengembalian** ( `2993125`, `8334f46`, `a49b926`, `364f6bc`, `3e6a50f`, `ab58837`, `e4b5b1c` ): Implementasi `vehicleController` (tarif harian per unit), `rentalController` (validasi akun `Terverifikasi`, transaksi SQL `FOR UPDATE` anti bentrok jadwal, sinkronisasi status `Disewa`), dan `returnController` (kalkulasi denda, biaya kerusakan, status `Perawatan`, serta rollback atomik).
- **Routing Express, Koleksi Postman & Pengujian Otomatis** ( `e21f92c`, `6729e9f`, `d27e800`, `0e3076e`, `dd203e0`, `77aa286`, `3f22ed5`, `e184b5a`, `91ece3d`, `441a680`, `d38821f` ): Pemasangan seluruh rute `/api/v1`, konfigurasi `app.js` dan `server.js`, koleksi Postman lengkap, 17 unit test (`npm test`), serta skrip pengujian terintegrasi langsung ke PostgreSQL (`smokeTestLive.js`).

### 📅 Minggu 13 (21 – 24 Desember 2026)
- **Validasi Terpusat, Efisiensi Pool PostgreSQL & Pengujian Kasus Negatif** ( `b3396d5`, `e64bab6`, `6227a1d`, `bf1aeb7` ): Ekstraksi modul validasi terpusat `src/utils/validators.js` yang sinkron dengan klien Android (format & normalisasi nomor polisi Indonesia, telepon Indonesia, KTP/SIM, tolak tanggal mulai masa lalu & batas 60 hari, detail kondisi kerusakan, URL foto opsional), integrasi ke 6 controller sekaligus memindahkan validasi sebelum `pool.connect()`, serta penambahan 6 suite pengujian kasus negatif (total 23/23 lulus pada `npm test`).

### 📅 Minggu 14 (27 – 28 Desember 2026)
- **Hardening Parameter Rute, Error Handler PostgreSQL & Uji Otomatis** ( `00db7d6`, `95ae8d4`, `803c794` ): Penambahan middleware global `router.param('id')` (`validateParamsMiddleware.js`) untuk menolak parameter ID non-angka dengan HTTP `400`, pemetaan terpusat kode error PostgreSQL (`22P02`, `23505`, `23503`, `23514`) via `handleDbError`, penanganan body JSON rusak di `app.js`, penyeragaman validasi `categoryController` memakai `validators.js`, serta penambahan `test/hardening.test.js` (total **26/26 lulus** pada `npm test`).

### 📅 Minggu 15 (29 Desember 2026)
- **Skrip Pengujian Otomatis Koleksi Postman & Verifikasi Live Smoke Test** ( `07af53a` ): Peningkatan `docs/RentDrive_API_Collection.json` dengan endpoint *health check*, skrip `pm.test` otomatis beserta penyimpanan otomatis `access_token` dan `refresh_token` pada koleksi, serta folder skenario validasi negatif (`400`); terverifikasi bersama `npm test` (26/26 lulus) dan `smokeTestLive.js` langsung ke PostgreSQL.

### 📅 Minggu 16 (30 Desember 2026 — Finalisasi)
- **Audit Akhir Transaksi `FOR UPDATE` & Verifikasi Penuh Backend** ( `9398665` ): Penguatan `updateRentalStatus` dengan validasi target status sebelum `pool.connect()` serta penguncian baris kendaraan (`FOR UPDATE`) untuk memastikan unit benar-benar berstatus `Tersedia` sebelum transaksi dimulai (`Sedang Berjalan`), penambahan uji otomatis pada `test/hardening.test.js`, serta verifikasi final **27/27 lulus** pada `npm test` dan seluruh skenario `smokeTestLive.js` terhadap PostgreSQL.

---

## 2. Struktur Basis Data PostgreSQL

Skema pada [`sql/schema.sql`](sql/schema.sql) mencakup:
1. `users` — Akun Admin dan Pelanggan (`email` & `no_ktp` unik, kata sandi ter-hash `bcrypt`, data verifikasi `alamat`, `no_ktp`, `no_sim`, `foto_ktp`, `foto_sim`, `status_verifikasi`).
2. `categories` — Kategori kendaraan beserta `deskripsi` dan `denda_per_hari`.
3. `vehicles` — Inventaris armada kendaraan (`nomor_polisi` unik, `tarif_harian > 0` per unit, relasi FK `category_id`, status `Tersedia` / `Disewa` / `Perawatan`).
4. `rentals` — Transaksi penyewaan (`kode_transaksi` unik, FK `user_id` & `vehicle_id`, validasi status verifikasi pelanggan, rentang tanggal & bentrok jadwal).
5. `returns` — Pencatatan pengembalian, denda keterlambatan & `biaya_kerusakan` (`kode_pengembalian` unik, FK+UK `rental_id`).
6. `refresh_tokens` — Tabel pendukung rotasi dan pencabutan Refresh Token JWT.

---

## 3. Daftar Endpoint REST API (`/api/v1`)

| Modul | Method & Endpoint | Akses | Ringkasan Aturan Bisnis |
| :--- | :--- | :--- | :--- |
| **Health** | `GET /health` | Publik | Pengecekan status server API. |
| **Auth** | `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` | Publik / Auth | Register otomatis `Pelanggan` (`Belum Verifikasi`), rotasi & pencabutan Refresh Token (`REQ-1`–`REQ-9`). |
| **Profile & Users** | `GET/PUT /profile`, `POST /profile/verification`, `GET /users/:id/documents/:docType`, `PATCH /users/:id/verify`, `GET/POST/PUT/DELETE /users` | Auth / Admin | Unggah KTP & SIM (`multipart/form-data`, JPG/PNG ≤ 2 MB), akses foto terproteksi JWT, verifikasi Admin (`Terverifikasi`/`Ditolak`), proteksi hapus akun sendiri & bertransaksi (`REQ-10`–`REQ-17`). |
| **Categories** | `GET/POST/PUT/DELETE /categories` | Auth / Admin | Validasi `denda_per_hari >= 0`, tolak hapus jika masih dipakai armada (`REQ-18`–`REQ-25`). |
| **Vehicles** | `GET/POST/PUT/DELETE /vehicles`, `GET /vehicles/:id` | Auth / Admin | Filter kategori/status, nopol unik, `tarif_harian > 0` per unit, tolak hapus jika `Disewa` atau ada riwayat sewa (`REQ-26`–`REQ-33`). |
| **Rentals** | `GET/POST /rentals`, `GET /rentals/:id`, `PATCH /rentals/:id/status`, `PATCH /rentals/:id/cancel`, `DELETE /rentals/:id` | Auth / Admin | Role-based list, wajib akun `Terverifikasi`, cek bentrok jadwal (`FOR UPDATE`), durasi `max(1, selisihHari) * vehicles.tarif_harian`, sinkronisasi `Disewa`, batas batal & hapus (`REQ-34`–`REQ-43`). |
| **Returns** | `GET/POST/PUT/DELETE /returns` | Admin | Kalkulasi keterlambatan & denda otomatis, input `biaya_kerusakan >= 0`, otomatis `Perawatan` jika rusak/ada kerusakan, rollback status transaksi & unit saat dihapus (`REQ-44`–`REQ-52`). |

---

## 4. Setup, Menjalankan & Pengujian

1. Buat database PostgreSQL bernama `rentdrive`:
   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\createdb.exe" -U postgres rentdrive
   ```
2. Salin `.env.example` menjadi `.env` lalu isi `DB_PASSWORD` (PostgreSQL lokal) atau `DATABASE_URL`.
3. Pasang dependensi, inisialisasi tabel + seed data awal, lalu jalankan server:
   ```powershell
   npm install
   npm run db:init
   npm start
   ```
4. Jalankan pengujian otomatis (27 unit, business-rule, hardening & negative validation tests) dan live smoke test:
   ```powershell
   npm test
   node scripts/smokeTestLive.js
   ```

**Akun Bawaan Hasil Seeding:**
- **Admin:** `admin@rentdrive.id` / `admin123`
- **Pelanggan (Terverifikasi):** `pelanggan@rentdrive.id` / `pelanggan123`
- **Pelanggan (Menunggu Verifikasi):** `budi@rentdrive.id` / `pelanggan123`

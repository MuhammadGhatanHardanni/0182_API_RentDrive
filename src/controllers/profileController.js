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

    const cleanAlamat = normalizeOptional(alamat);
    const cleanKtp = normalizeOptional(no_ktp);
    const cleanSim = normalizeOptional(no_sim);

    if (!cleanAlamat) {
      cleanupUploadedFiles(req.files);
      return sendError(res, 'Alamat domisili wajib diisi.', 400);
    }
    if (!cleanKtp || !/^\d{16}$/.test(cleanKtp)) {
      cleanupUploadedFiles(req.files);
      return sendError(res, 'Nomor KTP wajib terdiri dari 16 digit angka.', 400);
    }
    if (!cleanSim || cleanSim.length < 8) {
      cleanupUploadedFiles(req.files);
      return sendError(res, 'Nomor SIM A wajib diisi dengan benar.', 400);
    }

    const currentRes = await pool.query(
      'SELECT foto_ktp, foto_sim, status_verifikasi FROM users WHERE id = $1',
      [req.user.id]
    );
    if (currentRes.rowCount === 0) {
      cleanupUploadedFiles(req.files);
      return sendError(res, 'Akun pengguna tidak ditemukan.', 404);
    }
    const current = currentRes.rows[0];

    const dupKtp = await pool.query('SELECT id FROM users WHERE no_ktp = $1 AND id <> $2', [
      cleanKtp,
      req.user.id,
    ]);
    if (dupKtp.rowCount > 0) {
      cleanupUploadedFiles(req.files);
      return sendError(res, 'Nomor KTP sudah terdaftar pada akun lain.', 409);
    }

    if (!ktpFile && !current.foto_ktp) {
      cleanupUploadedFiles(req.files);
      return sendError(res, 'Foto KTP (JPG/PNG, maks. 2 MB) wajib diunggah.', 400);
    }
    if (!simFile && !current.foto_sim) {
      cleanupUploadedFiles(req.files);
      return sendError(res, 'Foto SIM A (JPG/PNG, maks. 2 MB) wajib diunggah.', 400);
    }

    const storedKtp = ktpFile ? ktpFile.filename : current.foto_ktp;
    const storedSim = simFile ? simFile.filename : current.foto_sim;

    const updated = await pool.query(
      `UPDATE users
       SET alamat = $1, no_ktp = $2, no_sim = $3,
           foto_ktp = $4, foto_sim = $5, status_verifikasi = 'Menunggu'
       WHERE id = $6
       RETURNING ${USER_PUBLIC_COLS}`,
      [cleanAlamat, cleanKtp, cleanSim, storedKtp, storedSim, req.user.id]
    );

    if (ktpFile && current.foto_ktp && current.foto_ktp !== ktpFile.filename) {
      fs.unlink(path.join(UPLOAD_DIR, path.basename(current.foto_ktp)), () => {});
    }
    if (simFile && current.foto_sim && current.foto_sim !== simFile.filename) {
      fs.unlink(path.join(UPLOAD_DIR, path.basename(current.foto_sim)), () => {});
    }

    return sendSuccess(
      res,
      mapUser(updated.rows[0]),
      'Dokumen identitas berhasil dikirim dan menunggu verifikasi Admin.'
    );
  } catch (err) {
    cleanupUploadedFiles(req.files);
    console.error('submitVerification error:', err);
    return sendError(res, 'Gagal mengirim dokumen verifikasi identitas.', 500);
  }
}

/**
 * SRS Bab 5.3: Akses foto KTP & SIM dibatasi ketat hanya untuk pemilik akun dan Admin yang terautentikasi JWT.
 */
async function getIdentityDocument(req, res) {
  try {
    const targetId = Number(req.params.id);
    const docType = String(req.params.docType || '').toLowerCase();

    if (!['ktp', 'sim'].includes(docType)) {
      return sendError(res, 'Jenis dokumen harus ktp atau sim.', 400);
    }
    if (req.user.role !== 'Admin' && req.user.id !== targetId) {
      return sendError(res, 'Anda tidak memiliki izin mengakses dokumen identitas ini.', 403);
    }

    const col = docType === 'ktp' ? 'foto_ktp' : 'foto_sim';
    const userRes = await pool.query(`SELECT ${col} AS filename FROM users WHERE id = $1`, [targetId]);
    if (userRes.rowCount === 0 || !userRes.rows[0].filename) {
      return sendError(res, 'Berkas foto identitas belum tersedia.', 404);
    }

    const safeName = path.basename(userRes.rows[0].filename);
    const filePath = path.join(UPLOAD_DIR, safeName);
    if (!fs.existsSync(filePath)) {
      return sendError(res, 'Berkas foto identitas tidak ditemukan di penyimpanan peladen.', 404);
    }

    return res.sendFile(filePath);
  } catch (err) {
    console.error('getIdentityDocument error:', err);
    return sendError(res, 'Gagal memuat berkas foto identitas.', 500);
  }
}

module.exports = {
  USER_PUBLIC_COLS,
  normalizeOptional,
  mapUser,
  getProfile,
  updateProfile,
  submitVerification,
  getIdentityDocument,
};

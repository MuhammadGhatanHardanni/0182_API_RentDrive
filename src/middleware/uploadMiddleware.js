const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { sendError } = require('../utils/response');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads', 'identity');
const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB sesuai REQ-11
const ALLOWED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png']);

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const ext = file.mimetype === 'image/png' ? '.png' : '.jpg';
    const prefix = file.fieldname === 'foto_sim' ? 'sim' : 'ktp';
    const rand = crypto.randomBytes(6).toString('hex');
    const userId = req.user?.id || 'usr';
    cb(null, `${prefix}_${userId}_${Date.now()}_${rand}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 2,
  },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      const err = new Error('Format berkas foto identitas harus JPG atau PNG.');
      err.statusCode = 400;
      return cb(err);
    }
    return cb(null, true);
  },
});

const identityFieldsMiddleware = upload.fields([
  { name: 'foto_ktp', maxCount: 1 },
  { name: 'foto_sim', maxCount: 1 },
]);

function handleIdentityUpload(req, res, next) {
  identityFieldsMiddleware(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return sendError(res, 'Ukuran berkas foto KTP/SIM maksimal 2 MB.', 400);
      }
      return sendError(res, `Gagal mengunggah berkas: ${err.message}`, 400);
    }
    return sendError(res, err.message || 'Berkas foto identitas tidak valid.', err.statusCode || 400);
  });
}

module.exports = {
  UPLOAD_DIR,
  MAX_FILE_SIZE_BYTES,
  handleIdentityUpload,
};

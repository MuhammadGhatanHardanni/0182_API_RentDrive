const { isValidIsoDate, diffDays, calculateRentalDays } = require('./calculations');

const EMAIL_REGEX = /^[A-Za-z0-9+_.-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const KTP_REGEX = /^\d{16}$/;
const SIM_REGEX = /^[A-Za-z0-9\-\s]{8,20}$/;
const LICENSE_PLATE_REGEX = /^[A-Z]{1,2}\s?\d{1,4}(\s?[A-Z]{1,3})?$/;
const MAX_RENTAL_DAYS = 60;

const GENERIC_GOOD_CONDITION_NOTES = new Set([
  'baik',
  'bagus',
  'normal',
  'aman',
  'mulus',
  'tanpa kerusakan',
  'baik, tidak ada kerusakan',
  '-',
]);

function getTodayIsoLocal() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function validateRequired(value, fieldName) {
  if (value === undefined || value === null || String(value).trim().length === 0) {
    return `${fieldName} wajib diisi.`;
  }
  return null;
}

function validateMaxLength(value, fieldName, maxLength) {
  if (value === undefined || value === null) return null;
  if (String(value).trim().length > maxLength) {
    return `${fieldName} maksimal ${maxLength} karakter.`;
  }
  return null;
}

function validateEmail(email) {
  const cleaned = String(email ?? '').trim();
  if (!cleaned) return 'Alamat email wajib diisi.';
  if (cleaned.length > 100) return 'Alamat email maksimal 100 karakter.';
  if (!EMAIL_REGEX.test(cleaned)) return 'Format alamat email tidak valid.';
  return null;
}

function validatePassword(password, { required = true } = {}) {
  const raw = password === undefined || password === null ? '' : String(password);
  if (!raw && required) return 'Kata sandi wajib diisi.';
  if (raw && raw.length < 6) return 'Kata sandi minimal 6 karakter.';
  if (raw.length > 72) return 'Kata sandi maksimal 72 karakter.';
  return null;
}

function validatePhone(phone) {
  const cleaned = String(phone ?? '').trim();
  if (!cleaned) return 'Nomor telepon wajib diisi.';
  const normalized = cleaned.replace(/[\s-]/g, '');
  const hasValidPrefix =
    normalized.startsWith('0') || normalized.startsWith('+62') || normalized.startsWith('62');
  const digitsOnly = normalized.startsWith('+') ? normalized.slice(1) : normalized;
  if (!/^\d+$/.test(digitsOnly) || !hasValidPrefix) {
    return 'Format nomor telepon tidak valid (gunakan awalan 08 atau +62).';
  }
  if (digitsOnly.length < 10 || digitsOnly.length > 15) {
    return 'Nomor telepon harus terdiri dari 10 hingga 15 digit.';
  }
  return null;
}

function validateKtp(ktp, { required = false } = {}) {
  const cleaned = String(ktp ?? '').trim();
  if (!cleaned) return required ? 'Nomor KTP wajib diisi.' : null;
  if (!KTP_REGEX.test(cleaned)) {
    return 'Nomor KTP harus terdiri dari 16 digit angka.';
  }
  return null;
}

function validateSim(sim, { required = false } = {}) {
  const cleaned = String(sim ?? '').trim();
  if (!cleaned) return required ? 'Nomor SIM A wajib diisi.' : null;
  if (cleaned.length < 8 || cleaned.length > 20) {
    return 'Nomor SIM A harus terdiri dari 8 hingga 20 karakter.';
  }
  if (!SIM_REGEX.test(cleaned)) {
    return 'Nomor SIM A hanya boleh berisi huruf, angka, spasi, atau tanda hubung.';
  }
  return null;
}

function normalizeLicensePlate(plate) {
  return String(plate ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
}

function validateLicensePlate(plate) {
  const normalized = normalizeLicensePlate(plate);
  if (!normalized) return 'Nomor polisi wajib diisi.';
  if (normalized.length > 15) return 'Nomor polisi maksimal 15 karakter.';
  if (!LICENSE_PLATE_REGEX.test(normalized)) {
    return 'Format nomor polisi tidak valid (contoh: AB 1234 XY).';
  }
  return null;
}

function validateOptionalImageUrl(url) {
  const cleaned = String(url ?? '').trim();
  if (!cleaned) return null;
  if (cleaned.length > 255) return 'URL foto maksimal 255 karakter.';
  if (/\s/.test(cleaned) || (!cleaned.startsWith('http://') && !cleaned.startsWith('https://'))) {
    return 'URL foto harus diawali http:// atau https:// tanpa spasi.';
  }
  return null;
}

function validateRentalDateRange(
  startIso,
  endIso,
  { allowPastDate = false, maxDays = MAX_RENTAL_DAYS, todayIso = getTodayIsoLocal() } = {}
) {
  if (!isValidIsoDate(startIso) || !isValidIsoDate(endIso)) {
    return 'Format tanggal mulai dan selesai harus YYYY-MM-DD.';
  }
  if (!allowPastDate && diffDays(todayIso, startIso) < 0) {
    return 'Tanggal mulai sewa tidak boleh lebih awal dari hari ini.';
  }
  const durationDays = calculateRentalDays(startIso, endIso);
  if (durationDays <= 0) {
    return 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.';
  }
  if (durationDays > maxDays) {
    return `Durasi penyewaan maksimal ${maxDays} hari per transaksi.`;
  }
  return null;
}

function validateDamageCondition(damageCost, conditionNote) {
  const cost = Number(damageCost || 0);
  if (Number.isNaN(cost) || cost <= 0) return null;
  const cleaned = String(conditionNote ?? '')
    .trim()
    .toLowerCase();
  if (cleaned.length < 5 || GENERIC_GOOD_CONDITION_NOTES.has(cleaned)) {
    return 'Jika terdapat biaya kerusakan, jelaskan detail kerusakan pada catatan kondisi kendaraan.';
  }
  return null;
}

module.exports = {
  MAX_RENTAL_DAYS,
  getTodayIsoLocal,
  validateRequired,
  validateMaxLength,
  validateEmail,
  validatePassword,
  validatePhone,
  validateKtp,
  validateSim,
  normalizeLicensePlate,
  validateLicensePlate,
  validateOptionalImageUrl,
  validateRentalDateRange,
  validateDamageCondition,
};

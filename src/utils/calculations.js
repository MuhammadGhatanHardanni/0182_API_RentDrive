const crypto = require('crypto');

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(dateStr) {
  if (typeof dateStr !== 'string' || !ISO_DATE_REGEX.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function toUtcDate(dateStr) {
  const normalized = String(dateStr).slice(0, 10);
  const [y, m, d] = normalized.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function diffDays(startIso, endIso) {
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((toUtcDate(endIso) - toUtcDate(startIso)) / msPerDay);
}

/**
 * Sesuai REQ-35: durasi penyewaan minimal 1 hari jika tanggal_mulai == tanggal_selesai.
 */
function calculateRentalDays(startIso, endIso) {
  const diff = diffDays(startIso, endIso);
  if (diff < 0) return 0;
  return Math.max(1, diff);
}

/**
 * Sesuai REQ-46 & REQ-47: keterlambatan positif, atau 0 jika tepat waktu / lebih awal.
 */
function calculateLateDays(scheduledEndIso, actualReturnIso) {
  const diff = diffDays(scheduledEndIso, actualReturnIso);
  return Math.max(0, diff);
}

function calculateLateFee(lateDays, dendaPerHari) {
  return Math.max(0, lateDays) * Math.max(0, Number(dendaPerHari || 0));
}

function generateCode(prefix) {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${y}${m}${d}-${suffix}`;
}

function formatDateColumn(value) {
  if (!value) return null;
  if (value instanceof Date) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(value).slice(0, 10);
}

module.exports = {
  isValidIsoDate,
  diffDays,
  calculateRentalDays,
  calculateLateDays,
  calculateLateFee,
  generateCode,
  formatDateColumn,
};

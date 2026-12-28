function sendSuccess(res, data = null, message = 'Operasi berhasil.', statusCode = 200) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
  });
}

function sendError(res, message = 'Terjadi kesalahan.', statusCode = 400, errors = null) {
  const payload = {
    success: false,
    message,
  };
  if (errors) {
    payload.errors = errors;
  }
  return res.status(statusCode).json(payload);
}

function handleDbError(res, err, fallbackMessage = 'Terjadi kesalahan pada server.') {
  if (err && typeof err.code === 'string') {
    switch (err.code) {
      case '22P02':
        return sendError(res, 'Format parameter atau data masukan tidak valid.', 400);
      case '23505':
        return sendError(res, 'Data yang dikirim sudah terdaftar di sistem.', 409);
      case '23503':
        return sendError(
          res,
          'Data tidak dapat diproses karena masih berkaitan dengan data lain.',
          409
        );
      case '23514':
        return sendError(res, 'Nilai data melanggar aturan validasi basis data.', 400);
      default:
        break;
    }
  }
  return sendError(res, fallbackMessage, 500);
}

module.exports = {
  sendSuccess,
  sendError,
  handleDbError,
};

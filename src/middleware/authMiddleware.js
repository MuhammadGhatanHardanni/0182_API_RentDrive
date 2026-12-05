const { verifyAccessToken } = require('../utils/jwt');
const { sendError } = require('../utils/response');

function authenticateJWT(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return sendError(res, 'Token autentikasi tidak ditemukan.', 401);
  }

  const token = authHeader.slice(7).trim();
  try {
    const decoded = verifyAccessToken(token);
    req.user = {
      id: decoded.sub,
      email: decoded.email,
      role: decoded.role,
    };
    return next();
  } catch (err) {
    return sendError(res, 'Access token tidak valid atau telah kedaluwarsa.', 401);
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'Admin') {
    return sendError(res, 'Akses ditolak. Fitur ini hanya tersedia untuk Admin.', 403);
  }
  return next();
}

module.exports = {
  authenticateJWT,
  requireAdmin,
};

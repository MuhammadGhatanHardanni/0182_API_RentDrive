const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const apiRoutes = require('./routes');
const { sendSuccess, sendError } = require('./utils/response');

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(morgan('dev'));

app.get('/health', (req, res) => {
  return sendSuccess(res, { service: '0182_API_RentDrive', status: 'ok' }, 'RentDrive API aktif.');
});

app.use('/api/v1', apiRoutes);

app.use((req, res) => {
  return sendError(res, `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan.`, 404);
});

app.use((err, req, res, next) => {
  if (err && (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400))) {
    return sendError(res, 'Format JSON pada body permintaan tidak valid.', 400);
  }
  console.error('Unhandled error:', err);
  return sendError(res, 'Terjadi kesalahan internal pada server.', 500);
});

module.exports = app;

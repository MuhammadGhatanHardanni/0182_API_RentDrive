require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('node:assert/strict');
const app = require('../src/app');
const pool = require('../src/config/db');

async function runLiveSmokeTest() {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;

    // 1. Health check
    const healthRes = await fetch(`${base}/health`);
    const healthJson = await healthRes.json();
    assert.equal(healthRes.status, 200);
    assert.equal(healthJson.success, true);
    console.log('[PASS] GET /health -> 200 OK');

    // 2. Login Admin
    const loginAdminRes = await fetch(`${base}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@rentdrive.id', password: 'admin123' }),
    });
    const loginAdminJson = await loginAdminRes.json();
    assert.equal(loginAdminRes.status, 200);
    assert.equal(loginAdminJson.data.user.role, 'Admin');
    const adminToken = loginAdminJson.data.access_token;
    const adminRefresh = loginAdminJson.data.refresh_token;
    console.log('[PASS] POST /api/v1/auth/login (Admin) -> JWT issued');

    // 3. Get Categories (no tarif_harian) & Vehicles (has tarif_harian)
    const catRes = await fetch(`${base}/api/v1/categories`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const catJson = await catRes.json();
    assert.equal(catRes.status, 200);
    assert.ok(catJson.data.length >= 4);
    assert.equal(catJson.data[0].tarif_harian, undefined);
    assert.ok(catJson.data[0].denda_per_hari >= 0);
    console.log(`[PASS] GET /api/v1/categories -> ${catJson.data.length} kategori (tanpa tarif_harian)`);

    const vehRes = await fetch(`${base}/api/v1/vehicles`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const vehJson = await vehRes.json();
    assert.equal(vehRes.status, 200);
    assert.ok(vehJson.data.length >= 4);
    assert.ok(vehJson.data[0].tarif_harian > 0);
    console.log(`[PASS] GET /api/v1/vehicles -> ${vehJson.data.length} unit armada (tarif_harian per unit OK)`);

    // 4. Refresh Token rotation (REQ-7)
    const refRes = await fetch(`${base}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: adminRefresh }),
    });
    const refJson = await refRes.json();
    assert.equal(refRes.status, 200);
    assert.ok(refJson.data.access_token);
    console.log('[PASS] POST /api/v1/auth/refresh -> Access token renewed');

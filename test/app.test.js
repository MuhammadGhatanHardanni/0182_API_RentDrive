const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const { authenticateJWT, requireAdmin } = require('../src/middleware/authMiddleware');
const { signAccessToken } = require('../src/utils/jwt');

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('Express app loads cleanly with mounted router', () => {
  assert.equal(typeof app, 'function');
  assert.ok(app._router || app.router);
});

test('authenticateJWT rejects missing bearer token with 401', () => {
  const req = { headers: {} };
  const res = createMockRes();
  let nextCalled = false;

  authenticateJWT(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.success, false);
});

test('authenticateJWT accepts valid JWT and requireAdmin enforces role RBAC', () => {
  const customerToken = signAccessToken({ id: 2, email: 'pelanggan@rentdrive.id', role: 'Pelanggan' });
  const reqCustomer = { headers: { authorization: `Bearer ${customerToken}` } };
  const resCustomer = createMockRes();
  let authNext = false;

  authenticateJWT(reqCustomer, resCustomer, () => {
    authNext = true;
  });

  assert.equal(authNext, true);
  assert.equal(reqCustomer.user.id, 2);
  assert.equal(reqCustomer.user.role, 'Pelanggan');

  let adminNext = false;
  requireAdmin(reqCustomer, resCustomer, () => {
    adminNext = true;
  });
  assert.equal(adminNext, false);
  assert.equal(resCustomer.statusCode, 403);

  const adminToken = signAccessToken({ id: 1, email: 'admin@rentdrive.id', role: 'Admin' });
  const reqAdmin = { headers: { authorization: `Bearer ${adminToken}` } };
  const resAdmin = createMockRes();
  authenticateJWT(reqAdmin, resAdmin, () => {});

  let adminAllowed = false;
  requireAdmin(reqAdmin, resAdmin, () => {
    adminAllowed = true;
  });
  assert.equal(adminAllowed, true);
});

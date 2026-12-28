const express = require('express');
const { authenticateJWT, requireAdmin } = require('../middleware/authMiddleware');
const { handleIdentityUpload } = require('../middleware/uploadMiddleware');
const { validatePositiveIntParam } = require('../middleware/validateParamsMiddleware');
const authController = require('../controllers/authController');
const profileController = require('../controllers/profileController');
const userController = require('../controllers/userController');
const categoryController = require('../controllers/categoryController');
const vehicleController = require('../controllers/vehicleController');
const rentalController = require('../controllers/rentalController');
const returnController = require('../controllers/returnController');

const router = express.Router();

// Validasi global untuk semua parameter rute :id agar menolak input non-angka dengan HTTP 400
router.param('id', validatePositiveIntParam('id'));

// 1. Autentikasi & Sesi (REQ-1 s.d. REQ-9)
router.post('/auth/register', authController.register);
router.post('/auth/login', authController.login);
router.post('/auth/refresh', authController.refresh);
router.post('/auth/logout', authenticateJWT, authController.logout);

// 2. Profil, Verifikasi Identitas (KTP/SIM) & Manajemen Pengguna (REQ-10 s.d. REQ-17)
router.get('/profile', authenticateJWT, profileController.getProfile);
router.put('/profile', authenticateJWT, profileController.updateProfile);
router.post(
  '/profile/verification',
  authenticateJWT,
  handleIdentityUpload,
  profileController.submitVerification
);
router.get('/users/:id/documents/:docType', authenticateJWT, profileController.getIdentityDocument);

router.get('/users', authenticateJWT, requireAdmin, userController.getUsers);
router.post('/users', authenticateJWT, requireAdmin, userController.createUser);
router.put('/users/:id', authenticateJWT, requireAdmin, userController.updateUser);
router.patch('/users/:id/verify', authenticateJWT, requireAdmin, userController.verifyUser);
router.delete('/users/:id', authenticateJWT, requireAdmin, userController.deleteUser);

// 3. Manajemen Kategori Kendaraan & Tarif Denda (REQ-18 s.d. REQ-25)
router.get('/categories', authenticateJWT, categoryController.getCategories);
router.post('/categories', authenticateJWT, requireAdmin, categoryController.createCategory);
router.put('/categories/:id', authenticateJWT, requireAdmin, categoryController.updateCategory);
router.delete('/categories/:id', authenticateJWT, requireAdmin, categoryController.deleteCategory);

// 4. Manajemen Armada Kendaraan & Tarif Harian per Unit (REQ-26 s.d. REQ-33)
router.get('/vehicles', authenticateJWT, vehicleController.getVehicles);
router.get('/vehicles/:id', authenticateJWT, vehicleController.getVehicleById);
router.post('/vehicles', authenticateJWT, requireAdmin, vehicleController.createVehicle);
router.put('/vehicles/:id', authenticateJWT, requireAdmin, vehicleController.updateVehicle);
router.delete('/vehicles/:id', authenticateJWT, requireAdmin, vehicleController.deleteVehicle);

// 5. Manajemen Transaksi Penyewaan (REQ-34 s.d. REQ-43)
router.get('/rentals', authenticateJWT, rentalController.getRentals);
router.get('/rentals/:id', authenticateJWT, rentalController.getRentalById);
router.post('/rentals', authenticateJWT, rentalController.createRental);
router.patch('/rentals/:id/status', authenticateJWT, requireAdmin, rentalController.updateRentalStatus);
router.patch('/rentals/:id/cancel', authenticateJWT, rentalController.cancelRental);
router.delete('/rentals/:id', authenticateJWT, requireAdmin, rentalController.deleteRental);

// 6. Manajemen Pengembalian, Denda, & Biaya Kerusakan (REQ-44 s.d. REQ-52)
router.get('/returns', authenticateJWT, requireAdmin, returnController.getReturns);
router.post('/returns', authenticateJWT, requireAdmin, returnController.createReturn);
router.put('/returns/:id', authenticateJWT, requireAdmin, returnController.updateReturn);
router.delete('/returns/:id', authenticateJWT, requireAdmin, returnController.deleteReturn);

module.exports = router;

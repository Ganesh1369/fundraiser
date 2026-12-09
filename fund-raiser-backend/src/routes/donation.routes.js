const express = require('express');
const router = express.Router();
const donationController = require('../controllers/donation.controller');
const { verifyToken } = require('../middleware/auth.middleware');

// Create Razorpay order (requires auth)
router.post('/create-order', verifyToken, donationController.createOrder);

// Cancel a still-pending donation (requires auth, ownership-checked in service)
router.post('/cancel-pending', verifyToken, donationController.cancelPending);

// Verify payment (requires auth)
router.post('/verify', verifyToken, donationController.verifyPayment);

// Guest donation from the open /donate page (no auth; the order's own Razorpay
// signature is what proves the payment in /guest/verify)
router.post('/guest/create-order', donationController.createGuestOrder);
router.post('/guest/verify', donationController.verifyGuestPayment);

// Download Tree Certificate PDF for one of the caller's donations
router.get('/:id/tree-certificate', verifyToken, donationController.downloadTreeCertificate);

module.exports = router;

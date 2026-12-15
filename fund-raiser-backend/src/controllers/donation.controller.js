const donationService = require('../services/donation.service');

// Create Razorpay order
exports.createOrder = async (req, res, next) => {
    try {
        const { amount, request80g, purpose, projectId, numTrees } = req.body;
        const result = await donationService.createOrder(
            req.user.id, req.user.name, amount,
            request80g || false, purpose || 'donation', projectId || null, numTrees || null
        );
        res.json({ success: true, data: result });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

// Clear an unpaid donation before a retry. Returns alreadyPaid when Razorpay shows it
// was in fact paid, in which case the dashboard must not start another payment.
exports.cancelPending = async (req, res, next) => {
    try {
        const { donationId } = req.body;
        if (!donationId) return res.status(400).json({ success: false, message: 'donationId is required' });
        const result = await donationService.cancelPending(req.user.id, donationId);
        res.json({ success: true, data: result });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

// Download the Certificate of Tree Donation for one of the caller's donations.
// Filename is personalised with the caller's name so the download reads as a
// thank-you the moment it lands on disk.
exports.downloadTreeCertificate = async (req, res, next) => {
    try {
        const donationId = req.params.id;
        const filename = donationService.treeCertificateFilename(req.user.name);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        await donationService.streamTreeCertificate(donationId, req.user.id, res);
    } catch (error) {
        if (res.headersSent) return next(error);
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

// Guest donation from the open /donate page: no login, name + amount (+ optional email).
exports.createGuestOrder = async (req, res, next) => {
    try {
        const { name, email, amount } = req.body || {};
        const result = await donationService.createGuestOrder({ name, email, amount });
        res.json({ success: true, data: result });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

exports.verifyGuestPayment = async (req, res, next) => {
    try {
        const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body || {};
        const result = await donationService.verifyGuestPayment(razorpayOrderId, razorpayPaymentId, razorpaySignature);
        res.json({
            success: true,
            message: 'Payment verified successfully',
            data: {
                donationId: result.donationId,
                amount: result.amount,
                name: result.name,
                paymentId: result.paymentId,
                receiptEmail: result.email
            }
        });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

// Verify payment
exports.verifyPayment = async (req, res, next) => {
    try {
        const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;
        const result = await donationService.verifyPayment(
            req.user.id, req.user.name,
            razorpayOrderId, razorpayPaymentId, razorpaySignature
        );
        res.json({ success: true, message: 'Payment verified successfully', data: result });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

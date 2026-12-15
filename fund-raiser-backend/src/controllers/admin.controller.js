const adminService = require('../services/admin.service');
const certificateService = require('../services/certificate.service');
const donationService = require('../services/donation.service');

exports.getDashboardStats = async (req, res, next) => {
    try {
        const data = await adminService.getDashboardStats();
        res.json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

exports.getRegistrations = async (req, res, next) => {
    try {
        const data = await adminService.getRegistrations(req.query);
        res.json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

exports.getReferrals = async (req, res, next) => {
    try {
        const data = await adminService.getReferrals(req.query);
        res.json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

exports.exportReferrals = async (req, res, next) => {
    try {
        const buffer = await adminService.exportReferrals(req.query);
        res.setHeader('Content-Disposition', 'attachment; filename=referrals.xlsx');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.send(buffer);
    } catch (error) {
        next(error);
    }
};

exports.exportRegistrations = async (req, res, next) => {
    try {
        const buffer = await adminService.exportRegistrations(req.query);
        res.setHeader('Content-Disposition', 'attachment; filename=registrations.xlsx');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.send(buffer);
    } catch (error) {
        next(error);
    }
};

exports.getDonations = async (req, res, next) => {
    try {
        const data = await adminService.getDonations(req.query);
        res.json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

exports.exportDonations = async (req, res, next) => {
    try {
        const buffer = await adminService.exportDonations(req.query);
        res.setHeader('Content-Disposition', 'attachment; filename=donations.xlsx');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.send(buffer);
    } catch (error) {
        next(error);
    }
};

exports.exportDonationsCustom = async (req, res, next) => {
    try {
        const buffer = await adminService.exportDonationsCustom(req.query);
        res.setHeader('Content-Disposition', 'attachment; filename=donations-custom.xlsx');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.send(buffer);
    } catch (error) {
        next(error);
    }
};

exports.getDonationExportColumns = (_req, res) => {
    const map = adminService.DONATION_EXPORT_COLUMNS;
    const columns = Object.keys(map).map(key => ({ key, label: map[key].label }));
    res.json({ success: true, data: { columns } });
};

exports.recordOfflineDonation = async (req, res, next) => {
    try {
        const data = await donationService.recordOfflineDonation(req.admin.id, req.body);
        res.json({ success: true, message: 'Offline donation recorded', data });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

exports.reverseDonation = async (req, res, next) => {
    try {
        const data = await donationService.reverseDonation(req.admin.id, req.params.id, req.body?.reason);
        res.json({ success: true, message: 'Donation reversed', data });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

// Find donations that were paid on Razorpay but not recorded here, and record them.
exports.reconcileDonations = async (req, res, next) => {
    try {
        const data = await donationService.reconcileWithRazorpay();
        console.log(`[reconcile] run by admin ${req.admin.id}: checked=${data.checked} corrected=${data.corrected.length} recovered=${data.recovered.length} errors=${data.errors}`);
        res.json({ success: true, data });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

exports.resendDonationReceipt = async (req, res, next) => {
    try {
        const data = await donationService.resendReceipt(req.params.id);
        res.json({ success: true, message: 'Receipt sent', data });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

// Donor lookup for the offline-donation modal — searches by email OR phone.
// Returns a compact donor summary (no password_hash), or null if not found.
exports.lookupDonor = async (req, res, next) => {
    try {
        const data = await adminService.lookupDonorByContact(req.query);
        res.json({ success: true, data });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

exports.getUserAnalytics = async (req, res, next) => {
    try {
        const data = await adminService.getUserAnalytics(req.params.id);
        res.json({ success: true, data });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

exports.getLeaderboard = async (req, res, next) => {
    try {
        const data = await adminService.getLeaderboard(req.query);
        res.json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

exports.exportLeaderboard = async (req, res, next) => {
    try {
        const buffer = await adminService.exportLeaderboard();
        res.setHeader('Content-Disposition', 'attachment; filename=leaderboard.xlsx');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.send(buffer);
    } catch (error) {
        next(error);
    }
};

exports.exportCertificates = async (req, res, next) => {
    try {
        const buffer = await adminService.exportCertificates(req.query);
        res.setHeader('Content-Disposition', 'attachment; filename=80g-certificates.xlsx');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.send(buffer);
    } catch (error) {
        next(error);
    }
};

exports.getCertificateRequests = async (req, res, next) => {
    try {
        const data = await adminService.getCertificateRequests(req.query);
        res.json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

exports.updateCertificateStatus = async (req, res, next) => {
    try {
        const data = await adminService.updateCertificateStatus(req.params.id, req.body);
        res.json({ success: true, message: 'Certificate request updated', data });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

exports.regenerateCertificate = async (req, res, next) => {
    try {
        const data = await certificateService.regenerate(req.params.id);
        res.json({ success: true, message: 'Certificate regenerated', data });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

exports.downloadCertificate = async (req, res, next) => {
    try {
        const { absPath, downloadName } = await certificateService.getDownloadFile(
            req.params.id, { id: req.user?.id, isAdmin: true }
        );
        res.download(absPath, downloadName);
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

exports.getUserBySlug = async (req, res, next) => {
    try {
        const data = await adminService.getUserBySlug(req.params.slug);
        res.json({ success: true, data });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

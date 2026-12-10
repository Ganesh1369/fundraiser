const Razorpay = require('razorpay');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const db = require('../config/db');
const emailService = require('./email.service');
const certificateService = require('./certificate.service');
const treeCertificateService = require('./tree-certificate.service');
const { computePoints } = require('./utils/referral-points');

const razorpay = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET
});

/**
 * Resolve the project_id to attach to a new donation.
 * Falls back to ROOTS so every donation has a project (locked decision §14).
 */
const resolveProjectId = async (projectId) => {
    if (projectId) {
        const row = await db.query('SELECT id FROM projects WHERE id = ? AND is_active = true', [projectId]);
        if (row.rows.length > 0) return row.rows[0].id;
    }
    const roots = await db.query("SELECT id FROM projects WHERE slug = 'roots'");
    return roots.rows[0]?.id || null;
};

/**
 * Warm, personalised filename for the Tree Certificate download / attachment.
 * Sanitises the donor name to filename-safe chars and wraps it in a phrase
 * that reads like a thank-you the moment the file lands in the inbox.
 */
const treeCertificateFilename = (donorName) => {
    const slug = String(donorName || '')
        .trim()
        .replace(/[^\p{L}\p{N}\s'-]/gu, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
    return slug
        ? `Thank-You-${slug}-Your-Tree-Certificate.pdf`
        : 'Thank-You-Your-Tree-Certificate.pdf';
};

/**
 * Build the donation-confirmation email options for a completed donation.
 * For tree donations (num_trees > 0) this generates the Certificate of Tree
 * Donation PDF and returns it as an attachment; otherwise returns empty opts.
 * Best-effort: a certificate failure must never block the confirmation email,
 * so on error we fall back to sending the email without the attachment.
 * @param {object} donation - { amount, num_trees, project_id }
 * @param {string} donorName
 * @param {Date} date
 * @returns {Promise<{ trees: number, attachments: Array }>}
 */
const buildDonationEmailOptions = async (donation, donorName, date) => {
    const trees = Number(donation.num_trees) || 0;
    if (trees <= 0) return { trees: 0, attachments: [] };

    try {
        let projectName = 'ROOTS';
        let projectTagline = null;
        if (donation.project_id) {
            const p = await db.query('SELECT name, tagline FROM projects WHERE id = ?', [donation.project_id]);
            if (p.rows.length > 0) {
                projectName = p.rows[0].name || projectName;
                projectTagline = p.rows[0].tagline || null;
            }
        }
        const pdfBuffer = await treeCertificateService.generateTreeCertificateBuffer({
            donorName,
            trees,
            amount: parseFloat(donation.amount),
            date,
            projectName,
            projectTagline
        });
        return {
            trees,
            attachments: [{
                filename: treeCertificateFilename(donorName),
                content: pdfBuffer,
                contentType: 'application/pdf'
            }]
        };
    } catch (err) {
        console.error('[tree certificate] generation failed, sending email without it:', err.message);
        return { trees, attachments: [] };
    }
};

/**
 * Create Razorpay order
 */
const createOrder = async (userId, userName, amount, request80g = false, purpose = 'donation', projectId = null, numTrees = null) => {
    if (!amount || amount < 1) {
        throw { status: 400, message: 'Please provide a valid amount (minimum ₹1)' };
    }
    // Number of trees this donation funds (tree-planting projects only). Coerce to a
    // positive integer or null so bad input never reaches the num_trees column.
    const treesFunded = Number.isFinite(Number(numTrees)) && Number(numTrees) > 0
        ? Math.floor(Number(numTrees))
        : null;

    const options = {
        amount: Math.round(amount * 100),
        currency: 'INR',
        receipt: `rcpt_${Date.now()}`,
        notes: { userId, userName }
    };

    let order;
    try {
        order = await razorpay.orders.create(options);
    } catch (err) {
        // The Razorpay SDK rejects with { statusCode, error: { code, description } } and no
        // .message, so without this the client only ever sees a bare 500.
        const reason = err?.error?.description || err?.message || 'unknown error';
        console.error('Razorpay order creation failed:', err?.statusCode, err?.error?.code, reason);
        throw { status: 502, message: `Payment gateway error: ${reason}` };
    }

    const donationId = uuidv4();
    const referrerResult = await db.query('SELECT referred_by FROM users WHERE id = ?', [userId]);
    const referrerId = referrerResult.rows[0]?.referred_by || null;
    const resolvedProjectId = await resolveProjectId(projectId);
    await db.query(
        `INSERT INTO donations (id, user_id, amount, currency, razorpay_order_id, status, referrer_id, request_80g, purpose, project_id, num_trees)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [donationId, userId, amount, 'INR', order.id, 'pending', referrerId, request80g, purpose, resolvedProjectId, treesFunded]
    );

    return {
        orderId: order.id,
        donationId: donationId,
        amount: order.amount,
        currency: order.currency,
        keyId: process.env.RAZORPAY_KEY_ID
    };
};

/**
 * Verify payment and send confirmation email
 */
const verifyPayment = async (userId, userName, razorpayOrderId, razorpayPaymentId, razorpaySignature) => {
    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        throw { status: 400, message: 'Missing payment verification data' };
    }

    // Verify signature
    const sign = razorpayOrderId + '|' + razorpayPaymentId;
    const expectedSignature = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
        .update(sign)
        .digest('hex');

    if (expectedSignature !== razorpaySignature) {
        throw { status: 400, message: 'Payment verification failed' };
    }

    const client = await db.getClient();
    try {
        await client.query('BEGIN');

        // Update donation record
        const updateResult = await client.query(
            `UPDATE donations
             SET razorpay_payment_id = ?, razorpay_signature = ?, status = 'completed', payment_method = 'razorpay'
             WHERE razorpay_order_id = ? AND user_id = ?`,
            [razorpayPaymentId, razorpaySignature, razorpayOrderId, userId]
        );

        if (updateResult.rowCount === 0) {
            await client.query('ROLLBACK');
            throw { status: 404, message: 'Donation not found' };
        }

        const donationResult = await client.query(
            'SELECT id, amount, referrer_id, request_80g, purpose, points_formula_version, num_trees, project_id FROM donations WHERE razorpay_order_id = ? AND user_id = ?',
            [razorpayOrderId, userId]
        );
        const donation = donationResult.rows[0];

        // Award referral points (skip for registration fees)
        if (donation.referrer_id && donation.purpose !== 'registration_fee') {
            const pointsToAward = computePoints(donation.amount, donation.points_formula_version);
            await client.query(
                'UPDATE users SET referral_points = referral_points + ? WHERE id = ?',
                [pointsToAward, donation.referrer_id]
            );
            await client.query(
                `INSERT INTO referral_points_history (user_id, donation_id, points_earned, donor_name)
                 VALUES (?, ?, ?, ?)`,
                [donation.referrer_id, donation.id, pointsToAward, userName]
            );
            await client.query('UPDATE donations SET points_awarded = true WHERE id = ?', [donation.id]);
        }

        // Mark registration fee as paid
        if (donation.purpose === 'registration_fee') {
            await client.query('UPDATE users SET registration_fee_paid = true WHERE id = ?', [userId]);
        }

        // Auto-create 80G certificate request if requested (skip duplicates).
        // Hard gate on PAN: a cert is legally invalid without a real PAN, so if
        // the user has none on file we skip creation entirely and clear the
        // request_80g flag — the donation still completes. The user can request
        // the cert manually later via the dashboard once they've added a PAN.
        let createdCertId = null;
        if (donation.request_80g) {
            const userPan = await client.query(
                'SELECT pan_number FROM users WHERE id = ?',
                [userId]
            );
            const panNumber = userPan.rows[0]?.pan_number;
            const panValid = panNumber && /^[A-Z]{5}[0-9]{4}[A-Z]$/i.test(panNumber);

            if (!panValid) {
                await client.query(
                    'UPDATE donations SET request_80g = false WHERE id = ?',
                    [donation.id]
                );
            } else {
                const existingCert = await client.query(
                    'SELECT id FROM certificate_requests WHERE donation_id = ?',
                    [donation.id]
                );
                if (existingCert.rows.length === 0) {
                    createdCertId = uuidv4();
                    await client.query(
                        `INSERT INTO certificate_requests (id, user_id, donation_id, pan_number, auto_generated)
                         VALUES (?, ?, ?, ?, true)`,
                        [createdCertId, userId, donation.id, panNumber.toUpperCase()]
                    );
                } else {
                    createdCertId = existingCert.rows[0].id;
                }
            }
        }

        await client.query('COMMIT');

        // Trigger PDF generation post-commit (best-effort; failure must not affect donation status).
        if (createdCertId) {
            certificateService.generate(createdCertId, { auto: true, silent: true })
                .catch(err => console.error('cert auto-gen failed:', err.message));
        }

        // Send confirmation email (non-blocking). Log success + failure so we
        // can tell from the backend log whether SMTP actually accepted the message.
        const userResult = await db.query('SELECT email FROM users WHERE id = ?', [userId]);
        if (userResult.rows.length > 0) {
            const recipient = userResult.rows[0].email;
            const trees = Number(donation.num_trees) || 0;
            console.log(`[donation email] attempting send to ${recipient} amount=${donation.amount} trees=${trees}`);
            // For tree donations, build the Certificate of Tree Donation PDF and attach it.
            buildDonationEmailOptions(donation, userName, new Date())
                .then(opts => emailService.sendDonationConfirmationEmail(
                    recipient, userName, parseFloat(donation.amount), razorpayPaymentId, new Date(), opts
                ))
                .then(info => console.log(`[donation email] sent to ${recipient}, messageId=${info?.messageId || '?'}`))
                .catch(err => console.error(`[donation email] FAILED to ${recipient}:`, err.message, err.code || ''));
        } else {
            console.warn(`[donation email] no user row found for userId=${userId}, skipping`);
        }

        return {
            donationId: donation.id,
            amount: parseFloat(donation.amount)
        };
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
};

/**
 * Discard a pending or failed donation row. Used when the user clicks Retry —
 * the old row is removed entirely so each donation series shows only its
 * latest attempt on the dashboard. Completed rows are protected (DELETE only
 * fires for status IN ('pending','failed')). Ownership is enforced by user_id.
 */
const cancelPending = async (userId, donationId) => {
    const result = await db.query(
        `DELETE FROM donations
         WHERE id = ? AND user_id = ? AND status IN ('pending', 'failed')`,
        [donationId, userId]
    );
    return { donationId, deleted: result.rowCount > 0 };
};

// ─── Offline donations (cheque / cash / bank transfer / manual UPI) ──────────
// Admin-only. Records a completed donation without going through Razorpay,
// auto-creates a donor account if none exists, awards referrer points on the
// same v2 formula, and (optionally) queues the 80G cert if PAN is on file.

const OFFLINE_METHODS = new Set(['cheque', 'cash', 'bank_transfer', 'upi_manual', 'demand_draft']);

const generateReferralCodeUnique = async (client) => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    while (true) {
        let code = 'FR';
        for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
        const exists = await client.query('SELECT id FROM users WHERE referral_code = ?', [code]);
        if (exists.rows.length === 0) return code;
    }
};

/**
 * Find an existing donor by email or phone. Match by email first (case-insensitive,
 * unique in schema), then fall back to exact phone match. Returns row or null.
 */
const findDonorByContact = async (client, { email, phone }) => {
    if (email) {
        const byEmail = await client.query(
            'SELECT id, name, email, phone, pan_number, user_type FROM users WHERE email = ?',
            [String(email).toLowerCase()]
        );
        if (byEmail.rows.length) return byEmail.rows[0];
    }
    if (phone) {
        const byPhone = await client.query(
            'SELECT id, name, email, phone, pan_number, user_type FROM users WHERE phone = ?',
            [String(phone)]
        );
        if (byPhone.rows.length) return byPhone.rows[0];
    }
    return null;
};

/**
 * Create a stub donor account. Password is a random string the donor never sees —
 * they use the "forgot password" flow to claim the account if they log in.
 */
const createStubDonor = async (client, { name, email, phone, userType, organizationName, panNumber, city, referrerId }) => {
    const userId = uuidv4();
    const randomPassword = crypto.randomBytes(24).toString('hex');
    const passwordHash = await bcrypt.hash(randomPassword, 12);
    const referralCode = await generateReferralCodeUnique(client);
    await client.query(
        `INSERT INTO users (
            id, user_type, name, email, phone, password_hash,
            organization_name, pan_number, city, referral_code, referred_by,
            email_verified, is_active, signup_source
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, false, true, 'admin_offline')`,
        [
            userId, userType || 'individual', name,
            String(email).toLowerCase(), String(phone), passwordHash,
            organizationName || null, panNumber || null, city || null,
            referralCode, referrerId || null
        ]
    );
    return { id: userId, name, email: String(email).toLowerCase(), phone: String(phone), pan_number: panNumber || null };
};

/**
 * Admin records an offline donation.
 *
 * Required: projectId (or defaults to ROOTS), amount, paymentMethod, paymentReference, donor.name + donor.email + donor.phone.
 * Optional: eventId, paymentReceivedAt, request80g, referralCode (donor's referrer), donor.userType/organizationName/panNumber/city.
 *
 * Behavior:
 *   1. Resolve donor: existing user by email → phone, else create stub.
 *   2. Insert donation with status='completed', payment_method, payment_reference,
 *      payment_received_at, recorded_by_admin_id. razorpay_* stays NULL.
 *   3. Award referrer points via v2 formula (₹100 = 1pt).
 *   4. If request_80g and donor has a valid PAN, create cert_request + fire generate() post-commit.
 *   5. Best-effort donation confirmation email to donor.
 */
const recordOfflineDonation = async (adminId, payload) => {
    const {
        projectId, eventId, amount, paymentMethod, paymentReference,
        paymentReceivedAt, request80g, donor, referralCode, numTrees
    } = payload || {};

    if (!amount || Number(amount) < 1) throw { status: 400, message: 'Valid amount (min ₹1) is required' };

    // Trees funded (tree-planting projects only). Same coercion as the online create-order flow.
    const treesFunded = Number.isFinite(Number(numTrees)) && Number(numTrees) > 0
        ? Math.floor(Number(numTrees))
        : null;
    if (!paymentMethod || !OFFLINE_METHODS.has(paymentMethod)) {
        throw { status: 400, message: `paymentMethod must be one of: ${[...OFFLINE_METHODS].join(', ')}` };
    }
    if (!paymentReference || !String(paymentReference).trim()) {
        throw { status: 400, message: 'paymentReference is required (cheque no / UTR / receipt no)' };
    }
    if (!donor || !donor.name || !donor.email || !donor.phone) {
        throw { status: 400, message: 'donor.name, donor.email, donor.phone are required' };
    }

    const resolvedProjectId = await resolveProjectId(projectId);
    if (!resolvedProjectId) throw { status: 500, message: 'ROOTS project fallback missing — cannot record donation' };

    const client = await db.getClient();
    try {
        await client.query('BEGIN');

        // Idempotency: block a duplicate reference on the same project.
        const dup = await client.query(
            `SELECT id FROM donations
             WHERE project_id = ? AND payment_reference = ? AND status IN ('completed', 'pending')`,
            [resolvedProjectId, String(paymentReference).trim()]
        );
        if (dup.rows.length) {
            await client.query('ROLLBACK');
            throw { status: 409, message: 'A donation with this reference already exists on this project' };
        }

        // Resolve referrer (optional): admin passes the donor's referrer code.
        let referrerId = null;
        if (referralCode) {
            const refRow = await client.query(
                'SELECT id FROM users WHERE referral_code = ? AND is_active = true',
                [String(referralCode).toUpperCase()]
            );
            if (refRow.rows.length) referrerId = refRow.rows[0].id;
        }

        // Resolve or create donor.
        let donorRow = await findDonorByContact(client, { email: donor.email, phone: donor.phone });
        let donorCreated = false;
        if (!donorRow) {
            donorRow = await createStubDonor(client, {
                name: donor.name, email: donor.email, phone: donor.phone,
                userType: donor.userType, organizationName: donor.organizationName,
                panNumber: donor.panNumber, city: donor.city, referrerId
            });
            donorCreated = true;
        } else if (referrerId && !donorRow.referred_by) {
            // Attach referrer to existing donor only if they don't already have one.
            await client.query(
                'UPDATE users SET referred_by = ? WHERE id = ? AND referred_by IS NULL',
                [referrerId, donorRow.id]
            );
        }

        // Insert donation.
        const donationId = uuidv4();
        await client.query(
            `INSERT INTO donations (
                id, user_id, project_id, event_id, amount, currency,
                status, payment_method, payment_reference, payment_received_at,
                referrer_id, purpose, request_80g, recorded_by_admin_id, num_trees
            ) VALUES (?, ?, ?, ?, ?, 'INR', 'completed', ?, ?, ?, ?, 'donation', ?, ?, ?)`,
            [
                donationId, donorRow.id, resolvedProjectId, eventId || null,
                Number(amount), paymentMethod, String(paymentReference).trim(),
                paymentReceivedAt || null,
                referrerId, !!request80g, adminId, treesFunded
            ]
        );

        // Award referrer points (v2 formula) — same policy as online donations.
        if (referrerId) {
            const pointsToAward = computePoints(amount, 2);
            if (pointsToAward > 0) {
                await client.query(
                    'UPDATE users SET referral_points = referral_points + ? WHERE id = ?',
                    [pointsToAward, referrerId]
                );
                await client.query(
                    `INSERT INTO referral_points_history (user_id, donation_id, points_earned, donor_name)
                     VALUES (?, ?, ?, ?)`,
                    [referrerId, donationId, pointsToAward, donor.name]
                );
                await client.query('UPDATE donations SET points_awarded = true WHERE id = ?', [donationId]);
            }
        }

        // Queue 80G cert if requested and PAN available.
        let createdCertId = null;
        if (request80g) {
            const effectivePan = donor.panNumber || donorRow.pan_number;
            const panValid = effectivePan && /^[A-Z]{5}[0-9]{4}[A-Z]$/i.test(effectivePan);
            if (panValid) {
                createdCertId = uuidv4();
                await client.query(
                    `INSERT INTO certificate_requests (id, user_id, donation_id, pan_number, auto_generated)
                     VALUES (?, ?, ?, ?, true)`,
                    [createdCertId, donorRow.id, donationId, String(effectivePan).toUpperCase()]
                );
            } else {
                // Downgrade silently — donation still records; admin sees request_80g=false.
                await client.query('UPDATE donations SET request_80g = false WHERE id = ?', [donationId]);
            }
        }

        await client.query('COMMIT');

        // Post-commit best-effort side effects.
        if (createdCertId) {
            certificateService.generate(createdCertId, { auto: true, silent: true })
                .catch(err => console.error('[offline donation] cert auto-gen failed:', err.message));
        }

        // Attach the tree-donation cert when num_trees > 0. Mirrors the online flow.
        const donationForEmail = {
            amount: Number(amount),
            num_trees: treesFunded,
            project_id: resolvedProjectId
        };
        const emailDate = paymentReceivedAt ? new Date(paymentReceivedAt) : new Date();
        const paymentRef = `${paymentMethod.toUpperCase()}/${String(paymentReference).trim()}`;
        buildDonationEmailOptions(donationForEmail, donor.name, emailDate)
            .then(opts => emailService.sendDonationConfirmationEmail(
                donorRow.email, donor.name, Number(amount), paymentRef, emailDate, opts
            ))
            .then(info => console.log(`[offline donation email] sent to ${donorRow.email}, id=${info?.messageId || '?'}`))
            .catch(err => console.error(`[offline donation email] FAILED to ${donorRow.email}:`, err.message));

        return {
            donationId,
            donorId: donorRow.id,
            donorCreated,
            certificateRequestId: createdCertId,
            amount: Number(amount)
        };
    } catch (error) {
        try { await client.query('ROLLBACK'); } catch (_) {}
        throw error;
    } finally {
        client.release();
    }
};

/**
 * Reverse a completed donation (e.g. cheque bounce).
 *
 * - Only completed donations can be reversed; already-reversed rows 409.
 * - status → 'reversed', reversed_at + reversal_reason set.
 * - If referrer points were awarded, subtract them from the referrer's balance
 *   and record a negative row in referral_points_history for audit.
 * - If an 80G cert was issued, mark it 'revoked' with revoked_at + revoked_reason.
 *   The PDF file is left on disk intentionally so audit trails can still reach it.
 */
const reverseDonation = async (adminId, donationId, reason) => {
    if (!donationId) throw { status: 400, message: 'donationId is required' };
    if (!reason || !String(reason).trim()) throw { status: 400, message: 'reversal reason is required' };

    const client = await db.getClient();
    try {
        await client.query('BEGIN');

        const donationRes = await client.query(
            `SELECT id, user_id, amount, status, referrer_id, points_awarded, points_formula_version
             FROM donations WHERE id = ? FOR UPDATE`,
            [donationId]
        );
        if (donationRes.rows.length === 0) {
            await client.query('ROLLBACK');
            throw { status: 404, message: 'Donation not found' };
        }
        const donation = donationRes.rows[0];
        if (donation.status !== 'completed') {
            await client.query('ROLLBACK');
            throw { status: 409, message: `Cannot reverse donation with status '${donation.status}'` };
        }

        await client.query(
            `UPDATE donations
             SET status = 'reversed', reversed_at = NOW(), reversal_reason = ?
             WHERE id = ?`,
            [String(reason).trim(), donationId]
        );

        // Reverse referrer points if any were awarded.
        if (donation.points_awarded && donation.referrer_id) {
            const pointsToRevoke = computePoints(donation.amount, donation.points_formula_version);
            if (pointsToRevoke > 0) {
                await client.query(
                    'UPDATE users SET referral_points = GREATEST(referral_points - ?, 0) WHERE id = ?',
                    [pointsToRevoke, donation.referrer_id]
                );
                await client.query(
                    `INSERT INTO referral_points_history (user_id, donation_id, points_earned, donor_name)
                     VALUES (?, ?, ?, ?)`,
                    [donation.referrer_id, donationId, -pointsToRevoke, `[REVERSED] admin=${adminId}`]
                );
                await client.query('UPDATE donations SET points_awarded = false WHERE id = ?', [donationId]);
            }
        }

        // Revoke any linked 80G certificate.
        const certRes = await client.query(
            `SELECT id, status FROM certificate_requests WHERE donation_id = ?`,
            [donationId]
        );
        let revokedCertId = null;
        if (certRes.rows.length) {
            const cert = certRes.rows[0];
            if (cert.status !== 'revoked') {
                await client.query(
                    `UPDATE certificate_requests
                     SET status = 'revoked', revoked_at = NOW(), revoked_reason = ?
                     WHERE id = ?`,
                    [`Donation reversed: ${String(reason).trim()}`, cert.id]
                );
                revokedCertId = cert.id;
            }
        }

        await client.query('COMMIT');
        return { donationId, revokedCertificateId: revokedCertId };
    } catch (error) {
        try { await client.query('ROLLBACK'); } catch (_) {}
        throw error;
    } finally {
        client.release();
    }
};

/**
 * Stream the tree-donation certificate for a completed donation.
 *
 * Ownership: donation.user_id must match userId, unless allowAdmin is true.
 * Throws { status: 404 } if the donation doesn't exist / isn't owned,
 *        { status: 400 } if the donation isn't a tree donation (num_trees=0)
 *        { status: 409 } if the donation isn't completed.
 *
 * On success: resolves once the PDF has been fully streamed into `stream`.
 * @param {string} donationId
 * @param {string} userId
 * @param {import('stream').Writable} stream
 * @param {{ allowAdmin?: boolean }} opts
 */
const streamTreeCertificate = async (donationId, userId, stream, opts = {}) => {
    const rows = await db.query(
        `SELECT d.id, d.user_id, d.amount, d.num_trees, d.status, d.payment_received_at, d.created_at,
                u.name AS donor_name
         FROM donations d
         JOIN users u ON u.id = d.user_id
         WHERE d.id = ?`,
        [donationId]
    );
    const donation = rows.rows[0];
    if (!donation) throw { status: 404, message: 'Donation not found' };
    if (!opts.allowAdmin && donation.user_id !== userId) {
        throw { status: 404, message: 'Donation not found' };
    }
    if (donation.status !== 'completed') {
        throw { status: 409, message: 'Certificate is only available for completed donations' };
    }
    const trees = Number(donation.num_trees) || 0;
    if (trees <= 0) throw { status: 400, message: 'This donation does not include a tree pledge' };

    const date = donation.payment_received_at || donation.created_at || new Date();
    treeCertificateService.renderTreeCertificate({
        donorName: donation.donor_name,
        trees,
        amount: parseFloat(donation.amount),
        date
    }, stream);
};

// ─── Guest donations (open /donate page) ─────────────────────────────────────
// No login. The donor gives a name, an amount and optionally an email. Nothing
// is written to our database until Razorpay confirms the payment: the name and
// email ride along in the Razorpay order notes, and the donation row (plus a
// donor account to own it) is created by finaliseGuestDonation, which both the
// browser's verify call and the payment.captured webhook can trigger safely.

// Donors who give no email still need a users row (donations.user_id and
// users.email are NOT NULL), so they get a placeholder on a reserved,
// undeliverable domain. Nothing should ever be mailed to these addresses.
const GUEST_EMAIL_DOMAIN = 'guest.invalid';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Letters, digits, spaces and . ' - only: the name is echoed into an HTML email. */
const cleanGuestName = (name) => String(name || '')
    .replace(/[^\p{L}\p{M}\p{N} .'-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);

const createGuestOrder = async ({ name, email, amount }) => {
    const guestName = cleanGuestName(name);
    if (!guestName) throw { status: 400, message: 'Please enter your name' };

    const guestEmail = String(email || '').trim().toLowerCase();
    if (guestEmail && (!EMAIL_RE.test(guestEmail) || guestEmail.length > 255)) {
        throw { status: 400, message: 'Please enter a valid email address, or leave it empty' };
    }

    const rupees = Number(amount);
    if (!Number.isFinite(rupees) || rupees < 1) {
        throw { status: 400, message: 'Please provide a valid amount (minimum ₹1)' };
    }

    let order;
    try {
        order = await razorpay.orders.create({
            amount: Math.round(rupees * 100),
            currency: 'INR',
            receipt: `guest_${Date.now()}`,
            notes: { flow: 'guest', guestName, guestEmail }
        });
    } catch (err) {
        const reason = err?.error?.description || err?.message || 'unknown error';
        console.error('Razorpay guest order creation failed:', err?.statusCode, err?.error?.code, reason);
        throw { status: 502, message: `Payment gateway error: ${reason}` };
    }

    return {
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        keyId: process.env.RAZORPAY_KEY_ID
    };
};

/**
 * Record a paid guest donation. Idempotent per Razorpay order: a second call
 * (verify + webhook racing, or a retry) returns the existing row and does not
 * send the receipt again.
 *
 * Returns null when the order was not created by createGuestOrder.
 */
const finaliseGuestDonation = async (razorpayOrderId, razorpayPaymentId, razorpaySignature = null) => {
    let order;
    let payment;
    try {
        // Both lookups at once: the donor is waiting on the thank-you popup.
        [order, payment] = await Promise.all([
            razorpay.orders.fetch(razorpayOrderId),
            razorpay.payments.fetch(razorpayPaymentId)
        ]);
        if (order?.notes?.flow !== 'guest') return null;
    } catch (err) {
        const reason = err?.error?.description || err?.message || 'unknown error';
        console.error('Razorpay lookup failed for guest donation:', razorpayOrderId, reason);
        throw { status: 502, message: `Payment gateway error: ${reason}` };
    }
    if (payment.order_id !== razorpayOrderId || !['captured', 'authorized'].includes(payment.status)) {
        throw { status: 400, message: 'Payment verification failed' };
    }

    const guestName = cleanGuestName(order.notes.guestName) || 'Friend';
    const guestEmail = EMAIL_RE.test(order.notes.guestEmail || '') ? order.notes.guestEmail.toLowerCase() : null;
    const amount = Number(payment.amount) / 100;
    const summary = { amount, name: guestName, email: guestEmail, paymentId: razorpayPaymentId };

    const resolvedProjectId = await resolveProjectId(null);
    const lockName = `guest_donation_${razorpayOrderId}`;
    const client = await db.getClient();
    let locked = false;
    let inTransaction = false;
    let donationId;
    try {
        const lock = await client.query('SELECT GET_LOCK(?, 10) AS got', [lockName]);
        locked = Number(lock.rows[0]?.got) === 1;
        if (!locked) throw { status: 503, message: 'Payment is still being recorded. Please wait a moment.' };

        const existing = await client.query('SELECT id FROM donations WHERE razorpay_order_id = ?', [razorpayOrderId]);
        if (existing.rows.length > 0) {
            return { ...summary, donationId: existing.rows[0].id, alreadyRecorded: true };
        }

        await client.query('BEGIN');
        inTransaction = true;

        // An email we already know keeps its account (and its name); otherwise
        // create a stub donor, the same shape the passwordless login creates.
        let donor = null;
        if (guestEmail) {
            const found = await client.query('SELECT id, referred_by FROM users WHERE email = ?', [guestEmail]);
            donor = found.rows[0] || null;
        }
        if (!donor) {
            const userId = uuidv4();
            // The password is 24 random bytes nobody ever sees, so a slow hash adds
            // nothing here; a low cost keeps the donor from waiting on it.
            const passwordHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 4);
            const referralCode = await generateReferralCodeUnique(client);
            const storedEmail = guestEmail || `guest-${crypto.randomBytes(8).toString('hex')}@${GUEST_EMAIL_DOMAIN}`;
            await client.query(
                `INSERT INTO users (id, user_type, name, email, phone, password_hash, referral_code, email_verified, signup_source)
                 VALUES (?, 'individual', ?, ?, '', ?, ?, false, 'guest_donate')`,
                [userId, guestName, storedEmail, passwordHash, referralCode]
            );
            donor = { id: userId, referred_by: null };
        }

        donationId = uuidv4();
        await client.query(
            `INSERT INTO donations (id, user_id, amount, currency, razorpay_order_id, razorpay_payment_id, razorpay_signature,
                                    status, payment_method, referrer_id, request_80g, purpose, project_id,
                                    guest_name, guest_email)
             VALUES (?, ?, ?, 'INR', ?, ?, ?, 'completed', 'razorpay', ?, false, 'donation', ?, ?, ?)`,
            [donationId, donor.id, amount, razorpayOrderId, razorpayPaymentId, razorpaySignature, donor.referred_by || null, resolvedProjectId,
                guestName, guestEmail]
        );

        // Same referral policy as a signed-in donation.
        if (donor.referred_by) {
            const pointsToAward = computePoints(amount, 2);
            if (pointsToAward > 0) {
                await client.query('UPDATE users SET referral_points = referral_points + ? WHERE id = ?', [pointsToAward, donor.referred_by]);
                await client.query(
                    `INSERT INTO referral_points_history (user_id, donation_id, points_earned, donor_name)
                     VALUES (?, ?, ?, ?)`,
                    [donor.referred_by, donationId, pointsToAward, guestName]
                );
                await client.query('UPDATE donations SET points_awarded = true WHERE id = ?', [donationId]);
            }
        }

        await client.query('COMMIT');
        inTransaction = false;
    } catch (error) {
        if (inTransaction) { try { await client.query('ROLLBACK'); } catch (_) {} }
        throw error;
    } finally {
        if (locked) { try { await client.query('SELECT RELEASE_LOCK(?)', [lockName]); } catch (_) {} }
        client.release();
    }

    // Receipt only when the donor chose to give an email (non-blocking).
    if (guestEmail) {
        emailService.sendDonationConfirmationEmail(guestEmail, guestName, amount, razorpayPaymentId, new Date())
            .then(info => console.log(`[guest donation email] sent to ${guestEmail}, messageId=${info?.messageId || '?'}`))
            .catch(err => console.error(`[guest donation email] FAILED to ${guestEmail}:`, err.message, err.code || ''));
    }

    return { ...summary, donationId, alreadyRecorded: false };
};

/** Browser-side confirmation for a guest donation: check Razorpay's signature, then record it. */
const verifyGuestPayment = async (razorpayOrderId, razorpayPaymentId, razorpaySignature) => {
    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        throw { status: 400, message: 'Missing payment verification data' };
    }
    const expectedSignature = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
        .update(razorpayOrderId + '|' + razorpayPaymentId)
        .digest('hex');
    if (expectedSignature !== razorpaySignature) {
        throw { status: 400, message: 'Payment verification failed' };
    }

    const result = await finaliseGuestDonation(razorpayOrderId, razorpayPaymentId, razorpaySignature);
    if (!result) throw { status: 400, message: 'Payment verification failed' };
    return result;
};

module.exports = {
    createOrder, verifyPayment, cancelPending,
    createGuestOrder, verifyGuestPayment, finaliseGuestDonation,
    recordOfflineDonation, reverseDonation,
    buildDonationEmailOptions, streamTreeCertificate,
    treeCertificateFilename
};

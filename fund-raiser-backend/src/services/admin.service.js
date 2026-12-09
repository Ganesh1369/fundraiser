const xlsx = require('xlsx');
const db = require('../config/db');
const emailService = require('./email.service');

// In-memory cache for expensive queries (stats, leaderboard)
const cache = new Map();
const cached = (key, ttlMs, fn) => async (...args) => {
    const cacheKey = `${key}:${JSON.stringify(args)}`;
    const entry = cache.get(cacheKey);
    if (entry && Date.now() - entry.ts < ttlMs) return entry.data;
    const data = await fn(...args);
    cache.set(cacheKey, { data, ts: Date.now() });
    return data;
};

/**
 * Get dashboard statistics (cached 30s)
 */
const _getDashboardStats = async () => {
    const userStats = await db.query(
        `SELECT user_type, COUNT(*) as count FROM users WHERE is_active = true GROUP BY user_type`
    );
    const donationStats = await db.query(
        `SELECT
            COUNT(*) as total_count,
            COALESCE(SUM(CASE WHEN status = 'completed' THEN amount ELSE 0 END), 0) as total_amount,
            COALESCE(SUM(CASE WHEN status = 'completed' AND created_at >= NOW() - INTERVAL 1 MONTH THEN amount ELSE 0 END), 0) as this_month,
            COALESCE(SUM(CASE WHEN status = 'completed' AND created_at >= NOW() - INTERVAL 7 DAY THEN amount ELSE 0 END), 0) as this_week
         FROM donations WHERE purpose = 'donation'`
    );
    const certStats = await db.query(
        `SELECT status, COUNT(*) as count FROM certificate_requests GROUP BY status`
    );
    const recentUsers = await db.query(
        `SELECT COUNT(*) as count FROM users WHERE created_at >= NOW() - INTERVAL 7 DAY`
    );
    // CSR enquiries: how many have come in, how many are still at intake, and the money
    // partners have committed so far. Mirrors the CSR module's own summary numbers.
    const csrStats = await db.query(
        `SELECT
            COUNT(*) as total,
            COALESCE(SUM(CASE WHEN status = 'new_enquiry' THEN 1 ELSE 0 END), 0) as new_count,
            COALESCE(SUM(CASE WHEN created_at >= NOW() - INTERVAL 1 MONTH THEN 1 ELSE 0 END), 0) as this_month,
            COALESCE(SUM(committed_amount), 0) as committed
         FROM csr_enquiries`
    );

    const usersByType = {};
    userStats.rows.forEach(row => { usersByType[row.user_type] = parseInt(row.count); });
    const certsByStatus = {};
    certStats.rows.forEach(row => { certsByStatus[row.status] = parseInt(row.count); });

    return {
        users: {
            total: Object.values(usersByType).reduce((a, b) => a + b, 0),
            byType: usersByType,
            newThisWeek: parseInt(recentUsers.rows[0].count)
        },
        donations: {
            totalAmount: parseFloat(donationStats.rows[0].total_amount),
            totalCount: parseInt(donationStats.rows[0].total_count),
            thisMonth: parseFloat(donationStats.rows[0].this_month),
            thisWeek: parseFloat(donationStats.rows[0].this_week)
        },
        certificates: certsByStatus,
        csr: {
            total: parseInt(csrStats.rows[0].total) || 0,
            newEnquiries: parseInt(csrStats.rows[0].new_count) || 0,
            thisMonth: parseInt(csrStats.rows[0].this_month) || 0,
            committedValue: parseFloat(csrStats.rows[0].committed) || 0
        }
    };
};
const getDashboardStats = cached('stats', 30000, _getDashboardStats);

/**
 * Get registrations with filters
 */
const getRegistrations = async ({ userType, fromDate, toDate, page = 1, limit = 20, search, eventId, projectId, signupSource }) => {
    page = parseInt(page); limit = parseInt(limit);
    const offset = (page - 1) * limit;
    const params = [];
    let whereConditions = ['u.is_active = true'];

    if (userType) { whereConditions.push(`u.user_type = ?`); params.push(userType); }
    if (fromDate) { whereConditions.push(`u.created_at >= ?`); params.push(fromDate); }
    if (toDate) { whereConditions.push(`u.created_at <= ?`); params.push(toDate); }
    if (search) {
        whereConditions.push(`(u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)`);
        params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (eventId) { whereConditions.push(`u.enrolled_via_event_id = ?`); params.push(eventId); }
    if (signupSource) { whereConditions.push(`u.signup_source = ?`); params.push(signupSource); }
    if (projectId) {
        // Donor whose first completed donation went to <projectId>, OR whose enrolled event belongs to <projectId>.
        whereConditions.push(`(EXISTS (SELECT 1 FROM donations d WHERE d.user_id = u.id AND d.status = 'completed' AND d.project_id = ?)
                              OR EXISTS (SELECT 1 FROM events e WHERE e.id = u.enrolled_via_event_id AND e.project_id = ?))`);
        params.push(projectId, projectId);
    }

    const whereClause = 'WHERE ' + whereConditions.join(' AND ');
    const countResult = await db.query(`SELECT COUNT(*) as count FROM users u ${whereClause}`, params);

    const result = await db.query(
        `SELECT u.id, u.user_type, u.name, u.age, u.email, u.phone, u.class_grade, u.school_name,
                u.city, u.organization_name, u.referral_code, u.referral_points, u.registration_fee_paid, u.created_at,
                u.enrolled_via_event_id, ev.event_name AS enrolled_event_name,
                fp.project_id AS first_project_id, fp.project_name AS first_project_name,
                u.signup_source
         FROM users u
         LEFT JOIN events ev ON ev.id = u.enrolled_via_event_id
         LEFT JOIN (
             SELECT d.user_id, d.project_id, p.name AS project_name
             FROM donations d
             JOIN projects p ON p.id = d.project_id
             WHERE d.status = 'completed' AND d.purpose = 'donation'
             AND d.created_at = (
                 SELECT MIN(d2.created_at) FROM donations d2
                 WHERE d2.user_id = d.user_id AND d2.status = 'completed' AND d2.purpose = 'donation' AND d2.project_id IS NOT NULL
             )
         ) fp ON fp.user_id = u.id
         ${whereClause}
         ORDER BY u.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
        params
    );

    return {
        registrations: result.rows,
        pagination: {
            total: parseInt(countResult.rows[0].count),
            page: parseInt(page), limit: parseInt(limit),
            totalPages: Math.ceil(countResult.rows[0].count / limit)
        }
    };
};

/**
 * Referral overview — one row per member with any referral activity, i.e. they
 * either referred somebody or were themselves referred. Members with no
 * involvement either way are left out, otherwise this is just the user list.
 *
 * `referral_count` counts people who signed up on that member's code.
 * `total_raised` uses donations.referrer_id (set from users.referred_by at
 * order time), and excludes registration fees so it lines up with the points
 * shown to the member on their own dashboard.
 */
const buildReferralFilter = ({ search, activity }) => {
    const params = [];
    const whereConditions = ['u.is_active = true'];

    if (activity === 'referrers') {
        whereConditions.push(`EXISTS (SELECT 1 FROM users r WHERE r.referred_by = u.id)`);
    } else if (activity === 'referred') {
        whereConditions.push(`u.referred_by IS NOT NULL`);
    } else {
        whereConditions.push(`(u.referred_by IS NOT NULL
                               OR EXISTS (SELECT 1 FROM users r WHERE r.referred_by = u.id))`);
    }

    if (search) {
        whereConditions.push(`(u.name LIKE ? OR u.email LIKE ? OR u.referral_code LIKE ?)`);
        params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    return { whereClause: 'WHERE ' + whereConditions.join(' AND '), params };
};

const getReferrals = async ({ page = 1, limit = 20, search, activity }) => {
    page = parseInt(page); limit = parseInt(limit);
    const offset = (page - 1) * limit;
    const { whereClause, params } = buildReferralFilter({ search, activity });

    const countResult = await db.query(
        `SELECT COUNT(*) as count FROM users u ${whereClause}`,
        params
    );

    const result = await db.query(
        `SELECT u.id, u.name, u.email, u.referral_code, u.referral_points, u.created_at,
                ref.name AS referrer_name,
                ref.referral_code AS referrer_code,
                (SELECT COUNT(*) FROM users r WHERE r.referred_by = u.id) AS referral_count,
                (SELECT COALESCE(SUM(d.amount), 0) FROM donations d
                  WHERE d.referrer_id = u.id
                    AND d.status = 'completed'
                    AND d.purpose = 'donation') AS total_raised
         FROM users u
         LEFT JOIN users ref ON ref.id = u.referred_by
         ${whereClause}
         ORDER BY referral_count DESC, total_raised DESC, u.created_at DESC
         LIMIT ${limit} OFFSET ${offset}`,
        params
    );

    return {
        referrals: result.rows.map(r => ({
            id: r.id,
            name: r.name,
            email: r.email,
            referralCode: r.referral_code,
            referrerName: r.referrer_name,
            referrerCode: r.referrer_code,
            referralCount: parseInt(r.referral_count) || 0,
            totalRaised: parseFloat(r.total_raised) || 0,
            referralPoints: parseInt(r.referral_points) || 0,
            createdAt: r.created_at
        })),
        pagination: {
            total: parseInt(countResult.rows[0].count),
            page, limit,
            totalPages: Math.ceil(countResult.rows[0].count / limit)
        }
    };
};

/**
 * Export the referral overview to an Excel buffer. Same filters as the table,
 * so what an admin sees on screen is what lands in the file.
 */
const exportReferrals = async ({ search, activity }) => {
    const { whereClause, params } = buildReferralFilter({ search, activity });

    const result = await db.query(
        `SELECT u.name as "Name", u.email as "Email",
                u.referral_code as "Referral Code",
                ref.name as "Referred By",
                ref.referral_code as "Referrer's Code",
                (SELECT COUNT(*) FROM users r WHERE r.referred_by = u.id) as "People Referred",
                (SELECT COALESCE(SUM(d.amount), 0) FROM donations d
                  WHERE d.referrer_id = u.id AND d.status = 'completed'
                    AND d.purpose = 'donation') as "Raised via Code (INR)",
                u.referral_points as "Referral Points",
                u.created_at as "Joined At"
         FROM users u
         LEFT JOIN users ref ON ref.id = u.referred_by
         ${whereClause}
         ORDER BY (SELECT COUNT(*) FROM users r WHERE r.referred_by = u.id) DESC,
                  u.created_at DESC`,
        params
    );

    const workbook = xlsx.utils.book_new();
    const worksheet = xlsx.utils.json_to_sheet(result.rows);
    xlsx.utils.book_append_sheet(workbook, worksheet, 'Referrals');
    return xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
};

/**
 * Export registrations to Excel buffer
 */
const exportRegistrations = async ({ userType, fromDate, toDate, eventId, projectId, signupSource }) => {
    const params = [];
    let whereConditions = ['u.is_active = true'];

    if (userType) { whereConditions.push(`u.user_type = ?`); params.push(userType); }
    if (fromDate) { whereConditions.push(`u.created_at >= ?`); params.push(fromDate); }
    if (toDate) { whereConditions.push(`u.created_at <= ?`); params.push(toDate); }
    if (eventId) { whereConditions.push(`u.enrolled_via_event_id = ?`); params.push(eventId); }
    if (signupSource) { whereConditions.push(`u.signup_source = ?`); params.push(signupSource); }
    if (projectId) {
        whereConditions.push(`(EXISTS (SELECT 1 FROM donations d WHERE d.user_id = u.id AND d.status = 'completed' AND d.project_id = ?)
                              OR EXISTS (SELECT 1 FROM events e2 WHERE e2.id = u.enrolled_via_event_id AND e2.project_id = ?))`);
        params.push(projectId, projectId);
    }
    const whereClause = 'WHERE ' + whereConditions.join(' AND ');

    const result = await db.query(
        `SELECT u.user_type as "User Type", u.name as "Name", u.age as "Age",
                u.email as "Email", u.phone as "Phone",
                u.class_grade as "Class / Grade", u.school_name as "School Name",
                u.address_line_1 as "Address Line 1", u.address_line_2 as "Address Line 2",
                u.area as "Area", u.city as "City", u.state as "State",
                u.pincode as "Pincode", u.country as "Country",
                u.organization_name as "Organization Name", u.pan_number as "PAN Number",
                u.referral_code as "Referral Code",
                r.name as "Referred By",
                (SELECT COUNT(*) FROM users r2 WHERE r2.referred_by = u.id) as "People Referred",
                (SELECT COALESCE(SUM(d3.amount), 0) FROM donations d3
                  WHERE d3.referrer_id = u.id AND d3.status = 'completed'
                    AND d3.purpose = 'donation') as "Raised via Referral Code",
                u.referral_points as "Referral Points",
                ev.event_name as "Enrolled via Event",
                fp.project_name as "First Donated Project",
                CASE u.signup_source
                    WHEN 'email_login'    THEN 'Quick Donate'
                    WHEN 'admin_offline'  THEN 'Admin (Offline)'
                    WHEN 'event_register' THEN 'Event Register'
                    WHEN 'guest_donate'   THEN 'Open Donate'
                    ELSE 'Register'
                END as "Signup Source",
                u.email_verified as "Email Verified",
                u.registration_fee_paid as "Fee Paid",
                u.created_at as "Registered At"
         FROM users u
         LEFT JOIN users r ON r.id = u.referred_by
         LEFT JOIN events ev ON ev.id = u.enrolled_via_event_id
         LEFT JOIN (
             SELECT d.user_id, p.name AS project_name
             FROM donations d
             JOIN projects p ON p.id = d.project_id
             WHERE d.status = 'completed' AND d.purpose = 'donation'
             AND d.created_at = (
                 SELECT MIN(d2.created_at) FROM donations d2
                 WHERE d2.user_id = d.user_id AND d2.status = 'completed' AND d2.purpose = 'donation' AND d2.project_id IS NOT NULL
             )
         ) fp ON fp.user_id = u.id
         ${whereClause} ORDER BY u.created_at DESC`,
        params
    );

    const workbook = xlsx.utils.book_new();
    const worksheet = xlsx.utils.json_to_sheet(result.rows);
    xlsx.utils.book_append_sheet(workbook, worksheet, 'Registrations');
    return xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
};

// ─── Donations from the open /donate page ("Give any amount") ────────────────
// They carry donations.guest_name (what the donor typed). In the admin list and
// exports they are shown under the project "Anonymous donation", with the typed
// name / email in place of the stub donor account's, and can be filtered with
// projectId=anonymous. A real project filter leaves them out, so every row under
// a project filter shows that project's name.
const GUEST_PROJECT_FILTER = 'anonymous';
const SQL_DONATION_PROJECT = `CASE WHEN d.guest_name IS NOT NULL THEN 'Anonymous donation' ELSE p.name END`;
const SQL_DONATION_DONOR_NAME = `COALESCE(d.guest_name, u.name)`;
const SQL_DONATION_DONOR_EMAIL = `CASE WHEN d.guest_name IS NOT NULL THEN d.guest_email ELSE u.email END`;

const pushDonationProjectFilter = (whereConditions, params, projectId) => {
    if (!projectId) return;
    if (projectId === GUEST_PROJECT_FILTER) {
        whereConditions.push(`d.guest_name IS NOT NULL`);
        return;
    }
    whereConditions.push(`d.project_id = ? AND d.guest_name IS NULL`);
    params.push(projectId);
};

/**
 * Get donations with filters
 */
const getDonations = async ({ status, fromDate, toDate, projectId, eventId, page = 1, limit = 20 }) => {
    page = parseInt(page); limit = parseInt(limit);
    const offset = (page - 1) * limit;
    const params = [];
    let whereConditions = [`d.purpose = 'donation'`];

    if (status) { whereConditions.push(`d.status = ?`); params.push(status); }
    if (fromDate) { whereConditions.push(`d.created_at >= ?`); params.push(fromDate); }
    if (toDate) { whereConditions.push(`d.created_at <= ?`); params.push(toDate); }
    pushDonationProjectFilter(whereConditions, params, projectId);
    if (eventId) { whereConditions.push(`d.event_id = ?`); params.push(eventId); }
    const whereClause = 'WHERE ' + whereConditions.join(' AND ');

    const countResult = await db.query(`SELECT COUNT(*) as count FROM donations d ${whereClause}`, params);

    const result = await db.query(
        `SELECT d.id, d.user_id, d.amount, d.currency, d.status, d.payment_method,
                d.razorpay_order_id, d.razorpay_payment_id, d.payment_reference, d.payment_received_at,
                d.reversed_at, d.reversal_reason, d.request_80g,
                d.created_at, d.project_id, d.event_id, d.num_trees,
                ${SQL_DONATION_DONOR_NAME} as user_name, ${SQL_DONATION_DONOR_EMAIL} as user_email, u.phone as user_phone,
                u.user_type, u.city as user_city, u.pan_number as user_pan,
                ${SQL_DONATION_PROJECT} as project_name, p.slug as project_slug,
                (d.guest_name IS NOT NULL) as is_guest,
                e.event_name as event_name,
                ref.name as referrer_name
         FROM donations d
         JOIN users u ON u.id = d.user_id
         LEFT JOIN projects p ON p.id = d.project_id
         LEFT JOIN events e ON e.id = d.event_id
         LEFT JOIN users ref ON ref.id = d.referrer_id
         ${whereClause} ORDER BY d.created_at DESC
         LIMIT ${limit} OFFSET ${offset}`,
        params
    );

    return {
        donations: result.rows.map(d => ({ ...d, amount: parseFloat(d.amount) })),
        pagination: {
            total: parseInt(countResult.rows[0].count),
            page: parseInt(page), limit: parseInt(limit),
            totalPages: Math.ceil(countResult.rows[0].count / limit)
        }
    };
};

/**
 * Export donations to Excel buffer
 */
const exportDonations = async ({ status, fromDate, toDate, projectId, eventId }) => {
    const params = [];
    let whereConditions = [`d.purpose = 'donation'`];

    if (status) { whereConditions.push(`d.status = ?`); params.push(status); }
    if (fromDate) { whereConditions.push(`d.created_at >= ?`); params.push(fromDate); }
    if (toDate) { whereConditions.push(`d.created_at <= ?`); params.push(toDate); }
    pushDonationProjectFilter(whereConditions, params, projectId);
    if (eventId) { whereConditions.push(`d.event_id = ?`); params.push(eventId); }
    const whereClause = 'WHERE ' + whereConditions.join(' AND ');

    const result = await db.query(
        `SELECT ${SQL_DONATION_DONOR_NAME} as "Donor Name", ${SQL_DONATION_DONOR_EMAIL} as "Donor Email", u.phone as "Donor Phone",
                u.user_type as "Donor Type", u.city as "Donor City",
                ${SQL_DONATION_PROJECT} as "Project",
                d.amount as "Amount (INR)", d.currency as "Currency", d.status as "Payment Status",
                d.payment_method as "Payment Method",
                d.razorpay_order_id as "Razorpay Order ID",
                d.razorpay_payment_id as "Razorpay Payment ID",
                d.payment_reference as "Offline Reference",
                d.payment_received_at as "Payment Received On",
                d.reversed_at as "Reversed On",
                d.reversal_reason as "Reversal Reason",
                d.request_80g as "80G Certificate Requested",
                ref.name as "Referrer Name",
                e.event_name as "Event",
                d.created_at as "Donation Date"
         FROM donations d
         JOIN users u ON u.id = d.user_id
         LEFT JOIN users ref ON ref.id = d.referrer_id
         LEFT JOIN events e ON e.id = d.event_id
         LEFT JOIN projects p ON p.id = d.project_id
         ${whereClause} ORDER BY d.created_at DESC`,
        params
    );

    const workbook = xlsx.utils.book_new();
    const worksheet = xlsx.utils.json_to_sheet(result.rows);
    xlsx.utils.book_append_sheet(workbook, worksheet, 'Donations');
    return xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
};

/**
 * Whitelist of exportable columns for the custom-download picker.
 * Keys are the stable public identifiers; label is the Excel header;
 * sql is the SELECT expression (aliased at build time).
 */
const DONATION_EXPORT_COLUMNS = {
    donor_name:          { label: 'Donor Name',                sql: SQL_DONATION_DONOR_NAME },
    donor_email:         { label: 'Donor Email',               sql: SQL_DONATION_DONOR_EMAIL },
    donor_phone:         { label: 'Donor Phone',               sql: 'u.phone' },
    donor_type:          { label: 'Donor Type',                sql: 'u.user_type' },
    donor_city:          { label: 'Donor City',                sql: 'u.city' },
    donor_pan:           { label: 'Donor PAN',                 sql: 'u.pan_number' },
    project:             { label: 'Project',                   sql: SQL_DONATION_PROJECT },
    event:               { label: 'Event',                     sql: 'e.event_name' },
    amount:              { label: 'Amount (INR)',              sql: 'd.amount' },
    currency:            { label: 'Currency',                  sql: 'd.currency' },
    status:              { label: 'Payment Status',            sql: 'd.status' },
    payment_method:      { label: 'Payment Method',            sql: 'd.payment_method' },
    razorpay_order_id:   { label: 'Razorpay Order ID',         sql: 'd.razorpay_order_id' },
    razorpay_payment_id: { label: 'Razorpay Payment ID',       sql: 'd.razorpay_payment_id' },
    offline_reference:   { label: 'Offline Reference',         sql: 'd.payment_reference' },
    payment_received_at: { label: 'Payment Received On',       sql: 'd.payment_received_at' },
    reversed_at:         { label: 'Reversed On',               sql: 'd.reversed_at' },
    reversal_reason:     { label: 'Reversal Reason',           sql: 'd.reversal_reason' },
    request_80g:         { label: '80G Certificate Requested', sql: 'd.request_80g' },
    referrer_name:       { label: 'Referrer Name',             sql: 'ref.name' },
    num_trees:           { label: 'Trees Funded',              sql: 'd.num_trees' },
    created_at:          { label: 'Donation Date',             sql: 'd.created_at' }
};

/**
 * Export donations with a caller-chosen subset of columns.
 * `columns` is a comma-separated list of keys from DONATION_EXPORT_COLUMNS.
 * Unknown keys are silently dropped; empty list falls back to the full export.
 */
const exportDonationsCustom = async ({ status, fromDate, toDate, projectId, eventId, columns }) => {
    const requested = String(columns || '').split(',').map(s => s.trim()).filter(Boolean);
    const validKeys = requested.filter(k => Object.prototype.hasOwnProperty.call(DONATION_EXPORT_COLUMNS, k));
    if (validKeys.length === 0) {
        return exportDonations({ status, fromDate, toDate, projectId, eventId });
    }

    const params = [];
    const whereConditions = [`d.purpose = 'donation'`];
    if (status)    { whereConditions.push(`d.status = ?`);     params.push(status); }
    if (fromDate)  { whereConditions.push(`d.created_at >= ?`); params.push(fromDate); }
    if (toDate)    { whereConditions.push(`d.created_at <= ?`); params.push(toDate); }
    pushDonationProjectFilter(whereConditions, params, projectId);
    if (eventId)   { whereConditions.push(`d.event_id = ?`);   params.push(eventId); }
    const whereClause = 'WHERE ' + whereConditions.join(' AND ');

    const selectList = validKeys
        .map(k => `${DONATION_EXPORT_COLUMNS[k].sql} AS ${JSON.stringify(DONATION_EXPORT_COLUMNS[k].label)}`)
        .join(', ');

    const result = await db.query(
        `SELECT ${selectList}
         FROM donations d
         JOIN users u ON u.id = d.user_id
         LEFT JOIN users ref ON ref.id = d.referrer_id
         LEFT JOIN events e ON e.id = d.event_id
         LEFT JOIN projects p ON p.id = d.project_id
         ${whereClause} ORDER BY d.created_at DESC`,
        params
    );

    const workbook = xlsx.utils.book_new();
    const worksheet = xlsx.utils.json_to_sheet(result.rows, {
        header: validKeys.map(k => DONATION_EXPORT_COLUMNS[k].label)
    });
    xlsx.utils.book_append_sheet(workbook, worksheet, 'Donations');
    return xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
};

/**
 * Get user analytics
 */
const getUserAnalytics = async (userId) => {
    const userResult = await db.query(
        `SELECT u.id, u.user_type, u.name, u.age, u.email, u.phone, u.class_grade, u.school_name,
                u.city, u.organization_name, u.pan_number, u.profile_pic,
                u.referral_code, u.referral_points, u.created_at,
                u.enrolled_via_event_id,
                e.event_name AS enrolled_via_event_name
         FROM users u
         LEFT JOIN events e ON e.id = u.enrolled_via_event_id
         WHERE u.id = ?`,
        [userId]
    );
    if (userResult.rows.length === 0) throw { status: 404, message: 'User not found' };

    const donations = await db.query(
        `SELECT d.id, d.amount, d.status, d.razorpay_payment_id, d.created_at,
                d.project_id, d.num_trees, p.name AS project_name, p.slug AS project_slug
         FROM donations d
         LEFT JOIN projects p ON p.id = d.project_id
         WHERE d.user_id = ? AND d.purpose = 'donation'
         ORDER BY d.created_at DESC`,
        [userId]
    );

    const projectBreakdown = await db.query(
        `SELECT p.id, p.slug, p.name,
                COALESCE(SUM(d.amount), 0) AS total_amount,
                COUNT(d.id) AS donation_count
         FROM donations d
         JOIN projects p ON p.id = d.project_id
         WHERE d.user_id = ? AND d.status = 'completed' AND d.purpose = 'donation'
         GROUP BY p.id, p.slug, p.name
         ORDER BY total_amount DESC`,
        [userId]
    );

    const referralResult = await db.query(
        `SELECT COUNT(*) as referred_count,
                (SELECT COUNT(*) FROM donations d JOIN users u ON u.id = d.user_id WHERE u.referred_by = ? AND d.status = 'completed' AND d.purpose = 'donation') as donations_from_referrals,
                (SELECT COALESCE(SUM(d.amount), 0) FROM donations d JOIN users u ON u.id = d.user_id WHERE u.referred_by = ? AND d.status = 'completed' AND d.purpose = 'donation') as amount_from_referrals
         FROM users WHERE referred_by = ?`,
        [userId, userId, userId]
    );

    const referredUsers = await db.query(
        `SELECT u.id, u.name, u.email, u.user_type, u.created_at,
                COALESCE(SUM(CASE WHEN d.status = 'completed' AND d.purpose = 'donation' THEN d.amount ELSE 0 END), 0) as total_donated
         FROM users u LEFT JOIN donations d ON d.user_id = u.id
         WHERE u.referred_by = ? GROUP BY u.id ORDER BY u.created_at DESC`,
        [userId]
    );

    const eventRegistrations = await db.query(
        `SELECT er.registration_status, er.created_at, e.id as event_id, e.event_name, e.event_type, e.event_date
         FROM event_registrations er JOIN events e ON e.id = er.event_id
         WHERE er.user_id = ? ORDER BY er.created_at DESC`,
        [userId]
    );

    const certificates = await db.query(
        `SELECT cr.id, cr.pan_number, cr.status, cr.requested_at, cr.processed_at,
                d.amount as donation_amount
         FROM certificate_requests cr LEFT JOIN donations d ON d.id = cr.donation_id
         WHERE cr.user_id = ? ORDER BY cr.requested_at DESC`,
        [userId]
    );

    const user = userResult.rows[0];
    const referralStats = referralResult.rows[0];

    return {
        user,
        donations: {
            history: donations.rows.map(d => ({ ...d, amount: parseFloat(d.amount) })),
            totalAmount: donations.rows.filter(d => d.status === 'completed').reduce((sum, d) => sum + parseFloat(d.amount), 0),
            totalTrees: donations.rows.filter(d => d.status === 'completed').reduce((sum, d) => sum + (Number(d.num_trees) || 0), 0),
            count: donations.rows.length,
            byProject: projectBreakdown.rows.map(p => ({
                projectId: p.id,
                projectSlug: p.slug,
                projectName: p.name,
                totalAmount: parseFloat(p.total_amount),
                donationCount: parseInt(p.donation_count)
            }))
        },
        referrals: {
            count: parseInt(referralStats.referred_count),
            donationsGenerated: parseInt(referralStats.donations_from_referrals),
            amountGenerated: parseFloat(referralStats.amount_from_referrals),
            points: user.referral_points,
            users: referredUsers.rows.map(u => ({ ...u, total_donated: parseFloat(u.total_donated) }))
        },
        eventRegistrations: eventRegistrations.rows,
        certificates: certificates.rows.map(c => ({
            ...c,
            donation_amount: c.donation_amount ? parseFloat(c.donation_amount) : null
        }))
    };
};

/**
 * Get leaderboard with optional user type filter
 */
const _getLeaderboard = async ({ page = 1, limit = 20, userType } = {}) => {
    page = parseInt(page); limit = parseInt(limit);
    const offset = (page - 1) * limit;
    let whereClause = '';
    const params = [];

    if (userType) {
        whereClause = `WHERE user_type = ?`;
        params.push(userType);
    }

    const countResult = await db.query(
        `SELECT COUNT(*) AS count FROM leaderboard ${whereClause}`,
        params
    );
    const total = parseInt(countResult.rows[0].count);

    const result = await db.query(
        `SELECT * FROM leaderboard ${whereClause} ORDER BY score DESC LIMIT ${limit} OFFSET ${offset}`,
        params
    );

    return {
        entries: result.rows.map((row, index) => ({
            rank: offset + index + 1,
            id: row.id,
            name: row.name,
            email: row.email,
            city: row.city,
            userType: row.user_type,
            totalDonations: parseFloat(row.total_donations),
            donationCount: parseInt(row.donation_count || 0),
            referralPoints: parseInt(row.referral_points),
            score: parseFloat(row.score)
        })),
        pagination: { total, page, limit, totalPages: Math.ceil(total / limit) }
    };
};
const getLeaderboard = cached('leaderboard', 30000, _getLeaderboard);

/**
 * Export leaderboard to Excel buffer
 */
const exportLeaderboard = async () => {
    const result = await db.query(
        `SELECT name as "Name", email as "Email", user_type as "User Type", city as "City",
                total_donations as "Total Donations (INR)", donation_count as "Number of Donations",
                referral_points as "Referral Points", score as "Total Score"
         FROM leaderboard`
    );

    const dataWithRank = result.rows.map((row, index) => ({ 'Rank': index + 1, ...row }));
    const workbook = xlsx.utils.book_new();
    const worksheet = xlsx.utils.json_to_sheet(dataWithRank);
    xlsx.utils.book_append_sheet(workbook, worksheet, 'Leaderboard');
    return xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
};

/**
 * Get certificate requests with filters
 */
const getCertificateRequests = async ({ status, page = 1, limit = 20 }) => {
    page = parseInt(page); limit = parseInt(limit);
    const offset = (page - 1) * limit;
    const params = [];
    let whereConditions = [];

    if (status) { whereConditions.push(`cr.status = ?`); params.push(status); }
    const whereClause = whereConditions.length > 0 ? 'WHERE ' + whereConditions.join(' AND ') : '';

    const countResult = await db.query(`SELECT COUNT(*) as count FROM certificate_requests cr ${whereClause}`, params);

    const result = await db.query(
        `SELECT cr.id, cr.pan_number, cr.status, cr.admin_notes,
                cr.requested_at, cr.processed_at, cr.issued_at,
                cr.certificate_number, cr.pdf_url, cr.auto_generated,
                cr.generation_attempts, cr.last_generation_error,
                u.name as user_name, u.email as user_email,
                d.amount as donation_amount, d.created_at as donation_date
         FROM certificate_requests cr
         JOIN users u ON u.id = cr.user_id
         LEFT JOIN donations d ON d.id = cr.donation_id
         ${whereClause}
         ORDER BY cr.requested_at DESC
         LIMIT ${limit} OFFSET ${offset}`,
        params
    );

    return {
        requests: result.rows.map(r => ({
            ...r,
            donation_amount: r.donation_amount ? parseFloat(r.donation_amount) : null
        })),
        pagination: {
            total: parseInt(countResult.rows[0].count),
            page: parseInt(page), limit: parseInt(limit),
            totalPages: Math.ceil(countResult.rows[0].count / limit)
        }
    };
};

/**
 * Export certificate requests to Excel buffer
 */
const exportCertificates = async ({ status }) => {
    const params = [];
    let whereConditions = [];

    if (status) { whereConditions.push(`cr.status = ?`); params.push(status); }
    const whereClause = whereConditions.length > 0 ? 'WHERE ' + whereConditions.join(' AND ') : '';

    const result = await db.query(
        `SELECT u.name as "User Name", u.email as "Email", u.phone as "Phone",
                u.user_type as "User Type", u.organization_name as "Organization",
                cr.pan_number as "PAN Number",
                d.amount as "Donation Amount (INR)", d.created_at as "Donation Date",
                cr.status as "Certificate Status",
                cr.requested_at as "Requested At", cr.processed_at as "Processed At",
                cr.admin_notes as "Admin Notes"
         FROM certificate_requests cr
         JOIN users u ON u.id = cr.user_id
         LEFT JOIN donations d ON d.id = cr.donation_id
         ${whereClause} ORDER BY cr.requested_at DESC`,
        params
    );

    const workbook = xlsx.utils.book_new();
    const worksheet = xlsx.utils.json_to_sheet(result.rows);
    xlsx.utils.book_append_sheet(workbook, worksheet, '80G Certificates');
    return xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
};

/**
 * Update certificate request status
 */
const updateCertificateStatus = async (id, { status, adminNotes, certificateUrl }) => {
    const validStatuses = ['pending', 'processing', 'approved', 'rejected'];
    if (status && !validStatuses.includes(status)) {
        throw { status: 400, message: 'Invalid status' };
    }

    const updateResult = await db.query(
        `UPDATE certificate_requests
         SET status = COALESCE(?, status),
             admin_notes = COALESCE(?, admin_notes),
             certificate_url = COALESCE(?, certificate_url),
             processed_at = CASE WHEN ? IN ('approved', 'rejected') THEN NOW() ELSE processed_at END
         WHERE id = ?`,
        [status, adminNotes, certificateUrl, status, id]
    );

    if (updateResult.rowCount === 0) throw { status: 404, message: 'Certificate request not found' };
    const result = await db.query('SELECT * FROM certificate_requests WHERE id = ?', [id]);

    // Send approval email
    if (status === 'approved') {
        const userResult = await db.query('SELECT name, email FROM users WHERE id = ?', [result.rows[0].user_id]);
        if (userResult.rows.length > 0) {
            emailService.sendCertificateApprovedEmail(
                userResult.rows[0].email,
                userResult.rows[0].name
            ).catch(err => console.error('Failed to send certificate approval email:', err.message));
        }
    }

    return result.rows[0];
};

/**
 * Get user ID by URL slug (e.g. "kamalraj-ganesan" → user ID)
 */
const getUserBySlug = async (slug) => {
    const result = await db.query(
        `SELECT id FROM users WHERE LOWER(REGEXP_REPLACE(name, '[^a-zA-Z0-9 ]', '')) = LOWER(REGEXP_REPLACE(?, '-', ' ')) AND is_active = true LIMIT 1`,
        [slug]
    );
    if (result.rows.length === 0) {
        // Fallback: try LIKE with slug converted to space-separated pattern
        const namePattern = slug.replace(/-/g, ' ');
        const fallback = await db.query(
            `SELECT id FROM users WHERE name LIKE ? AND is_active = true LIMIT 1`,
            [namePattern]
        );
        if (fallback.rows.length === 0) throw { status: 404, message: 'User not found' };
        return { id: fallback.rows[0].id };
    }
    return { id: result.rows[0].id };
};

/**
 * Donor lookup for the offline-donation admin modal.
 * Priority: email → phone. Returns null when nothing matches so the UI
 * can flip to "create new donor" mode.
 */
const lookupDonorByContact = async ({ email, phone } = {}) => {
    const q = 'SELECT id, user_type, name, email, phone, city, organization_name, pan_number, referral_code FROM users WHERE ';
    if (email) {
        const r = await db.query(q + 'email = ? AND is_active = true', [String(email).toLowerCase()]);
        if (r.rows.length) return r.rows[0];
    }
    if (phone) {
        const r = await db.query(q + 'phone = ? AND is_active = true', [String(phone)]);
        if (r.rows.length) return r.rows[0];
    }
    return null;
};

module.exports = {
    getDashboardStats, getRegistrations, exportRegistrations, getReferrals, exportReferrals,
    getDonations, exportDonations, exportDonationsCustom, DONATION_EXPORT_COLUMNS, getUserAnalytics,
    getLeaderboard, exportLeaderboard,
    getCertificateRequests, exportCertificates, updateCertificateStatus,
    getUserBySlug, lookupDonorByContact
};

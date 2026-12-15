const crypto = require('crypto');
const db = require('../config/db');
const donationService = require('../services/donation.service');

// Razorpay Webhook Handler
exports.razorpayWebhook = async (req, res, next) => {
    try {
        const signature = req.headers['x-razorpay-signature'];
        const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

        // Verify webhook signature
        const expectedSignature = crypto
            .createHmac('sha256', webhookSecret)
            .update(req.body)
            .digest('hex');

        if (expectedSignature !== signature) {
            console.log('Webhook signature verification failed');
            return res.status(400).json({ error: 'Invalid signature' });
        }

        const event = JSON.parse(req.body.toString());
        const { event: eventType, payload } = event;

        console.log(`Received webhook: ${eventType}`);

        switch (eventType) {
            case 'payment.captured':
                await handlePaymentCaptured(payload.payment.entity);
                break;
            case 'payment.failed':
                await handlePaymentFailed(payload.payment.entity);
                break;
            case 'refund.created':
                await handleRefundCreated(payload.refund.entity, payload.payment.entity);
                break;
            default:
                console.log(`Unhandled event type: ${eventType}`);
        }

        res.json({ received: true });

    } catch (error) {
        console.error('Webhook error:', error);
        res.status(500).json({ error: 'Webhook processing failed' });
    }
};

// Handle successful payment. Throwing here answers 500, which makes Razorpay send the
// event again later, so only throw for problems a retry can fix.
async function handlePaymentCaptured(payment) {
    if (!payment.order_id) return;

    const result = await donationService.completeDonation({
        orderId: payment.order_id,
        paymentId: payment.id,
        method: payment.method,
        paidAt: payment.created_at ? new Date(payment.created_at * 1000) : null
    });
    if (result.found) {
        console.log(`Payment captured for order: ${payment.order_id} (${result.changed ? 'recorded now' : `already ${result.status}`})`);
        return;
    }

    // Guest donations (open /donate page) have no pending row: the donation is
    // only written once it is paid. If the donor's browser never reached
    // /guest/verify (tab closed mid-payment), record it from here instead.
    try {
        const guest = await donationService.finaliseGuestDonation(payment.order_id, payment.id);
        if (!guest) {
            // Not from this app (e.g. a Razorpay payment page), or its row is gone.
            console.error(`Captured payment ${payment.id} (order ${payment.order_id}) matches no donation`);
        } else if (!guest.alreadyRecorded) {
            console.log(`Guest donation recorded from webhook for order: ${payment.order_id}`);
        }
    } catch (err) {
        console.error('webhook guest donation failed:', payment.id, err?.message || err);
        if (err?.status !== 400) throw err;
    }
}

// Handle failed payment. One order can have several attempts, so a failure may only
// touch a donation that is still waiting, never one that has already been paid.
async function handlePaymentFailed(payment) {
    await db.query(
        `UPDATE donations SET status = 'failed' WHERE razorpay_order_id = ? AND status = 'pending'`,
        [payment.order_id]
    );
    console.log(`Payment failed for order: ${payment.order_id}`);
}

// Handle refund. A partial refund leaves the donation completed.
async function handleRefundCreated(refund, payment) {
    const fullyRefunded = payment.refund_status === 'full' || Number(payment.amount_refunded) >= Number(payment.amount);
    if (!fullyRefunded) {
        console.log(`Partial refund for payment: ${payment.id}, donation left as completed`);
        return;
    }
    await db.query(
        `UPDATE donations SET status = 'refunded' WHERE razorpay_payment_id = ? AND status = 'completed'`,
        [payment.id]
    );
    console.log(`Refund created for payment: ${payment.id}`);
}

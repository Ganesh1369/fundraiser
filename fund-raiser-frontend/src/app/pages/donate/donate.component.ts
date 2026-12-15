import { Component, OnInit, NgZone, ChangeDetectorRef, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule } from 'lucide-angular';
import { ApiService } from '../../services/api.service';
import { ProjectService } from '../../services/project.service';
import { environment } from '../../../environments/environment';

declare var Razorpay: any;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Open (no-login) donate page. Two ways to give, side by side on the ROOTS banner:
 *
 *  1. Give any amount — name + amount only. Pays through Razorpay right here
 *     and ends in a thank-you popup.
 *  2. Plant trees with an 80G receipt — name + email signs the donor in
 *     (passwordless, same as the login page) and continues to the full /dashboard.
 */
@Component({
    selector: 'app-donate',
    standalone: true,
    imports: [CommonModule, RouterLink, FormsModule, LucideAngularModule],
    templateUrl: './donate.component.html',
    styleUrl: './donate.component.css',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class DonateComponent implements OnInit {
    // Banner comes from the ROOTS project; the page still works without it.
    heroBanner: string | null = null;
    // False until the banner has downloaded (or failed), so it shows together with the cards.
    ready = false;

    // ── Card 1: give any amount ─────────────────────────────────────────
    giveName = '';
    giveAmount: number | null = null;
    readonly quickAmounts = [500, 1000, 2000, 5000];
    giveError = '';
    isPaying = false;

    // Thank-you popup, filled from the server's verified figures.
    thanks: { name: string; amount: number; paymentId: string } | null = null;

    // ── Card 2: trees + 80G ─────────────────────────────────────────────
    treeName = '';
    treeEmail = '';
    treeError = '';
    isContinuing = false;
    signedInName: string | null = null;

    // Email already on file under a different name — same prompt as the login page.
    showNameConflict = false;
    conflictExistingName = '';
    conflictSubmittedName = '';

    constructor(
        private router: Router,
        private api: ApiService,
        private projectService: ProjectService,
        private zone: NgZone,
        private cdr: ChangeDetectorRef
    ) { }

    ngOnInit(): void {
        if (typeof window !== 'undefined' && localStorage.getItem('token')) {
            try { this.signedInName = JSON.parse(localStorage.getItem('user') || 'null')?.name || null; } catch { this.signedInName = null; }
        }
        // Development only: /donate?preview=thanks shows the thank-you popup with
        // sample figures, so the design can be reviewed without making a payment.
        if (!environment.production && typeof window !== 'undefined') {
            const preview = new URLSearchParams(window.location.search).get('preview');
            if (preview === 'thanks') {
                this.thanks = { name: 'Soundarya', amount: 1000, paymentId: 'pay_SAMPLE12345678' };
            }
        }
        this.projectService.getBySlug('roots').subscribe({
            next: (res: any) => this.zone.run(() => {
                const banners = res?.data?.banner_urls;
                if (Array.isArray(banners) && banners.length) this.loadBanner(this.sizedBanner(banners[0]));
                else this.showPage(null);
            }),
            error: () => this.zone.run(() => this.showPage(null))
        });
        // Never keep a donor waiting on a slow connection: carry on without the banner.
        setTimeout(() => this.showPage(null), 5000);
    }

    private loadBanner(url: string): void {
        const img = new Image();
        img.onload = () => this.zone.run(() => this.showPage(url));
        img.onerror = () => this.zone.run(() => this.showPage(null));
        img.src = url;
    }

    /** Reveals the page once; a banner that arrives after that is ignored. */
    private showPage(banner: string | null): void {
        if (this.ready) return;
        this.heroBanner = banner;
        this.ready = true;
        this.cdr.markForCheck();
    }

    /**
     * The stored banner is the full-resolution original (several MB). Unsplash can
     * serve a screen-sized, compressed copy from the same URL, roughly a tenth of
     * the download, so the page background appears much sooner.
     */
    private sizedBanner(url: string): string {
        if (!/^https:\/\/images\.unsplash\.com\//.test(url) || url.includes('?')) return url;
        return `${url}?auto=format&fit=crop&w=1600&q=65`;
    }

    formatCurrency(amount: number): string {
        return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount || 0);
    }

    // ── Card 1 ──────────────────────────────────────────────────────────

    get giveAmountValid(): boolean {
        return this.giveAmount != null && Number.isFinite(Number(this.giveAmount)) && Number(this.giveAmount) >= 1;
    }

    give(): void {
        if (this.isPaying) return;
        const name = this.giveName.trim();
        if (!name) { this.giveError = 'Please enter your name'; return; }
        if (!this.giveAmountValid) { this.giveError = 'Please enter the amount you would like to give'; return; }

        this.giveError = '';
        this.isPaying = true;
        const amount = Math.round(Number(this.giveAmount) * 100) / 100;

        this.api.createGuestOrder(name, amount).subscribe({
            next: (res: any) => this.zone.run(() => {
                if (!res?.success) {
                    this.failGive(res?.message || 'Could not start the payment. Please try again.');
                    return;
                }
                const rzp = new Razorpay({
                    key: res.data.keyId,
                    amount: res.data.amount,
                    currency: res.data.currency,
                    name: 'ICE Network',
                    description: 'Donation · ROOTS',
                    order_id: res.data.orderId,
                    handler: (response: any) => this.zone.run(() => this.confirmGive(response)),
                    prefill: { name },
                    theme: { color: '#22c55e' },
                    modal: {
                        ondismiss: () => this.zone.run(() => {
                            this.isPaying = false;
                            this.cdr.markForCheck();
                        })
                    }
                });
                rzp.open();
            }),
            error: (err: any) => this.zone.run(() => this.failGive(this.errorText(err, 'Could not start the payment. Please try again.')))
        });
    }

    private confirmGive(response: any): void {
        this.api.verifyGuestPayment({
            razorpayOrderId: response.razorpay_order_id,
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySignature: response.razorpay_signature
        }).subscribe({
            next: (res: any) => this.zone.run(() => {
                this.isPaying = false;
                if (res?.success) {
                    this.thanks = {
                        name: res.data.name,
                        amount: res.data.amount,
                        paymentId: res.data.paymentId
                    };
                    this.giveAmount = null;
                } else {
                    this.giveError = 'We could not confirm the payment. If money was debited, please contact us with your payment ID: ' + response.razorpay_payment_id;
                }
                this.cdr.markForCheck();
            }),
            error: () => this.zone.run(() => this.failGive(
                'We could not confirm the payment. If money was debited, please contact us with your payment ID: ' + response.razorpay_payment_id
            ))
        });
    }

    private failGive(message: string): void {
        this.isPaying = false;
        this.giveError = message;
        this.cdr.markForCheck();
    }

    closeThanks(): void {
        this.thanks = null;
    }

    // ── Card 2 ──────────────────────────────────────────────────────────

    continueToTrees(): void {
        if (this.isContinuing) return;
        if (this.signedInName) { this.router.navigate(['/dashboard']); return; }

        const name = this.treeName.trim();
        const email = this.treeEmail.trim();
        if (!name || !email) { this.treeError = 'Please enter your name and email'; return; }
        if (!EMAIL_RE.test(email)) { this.treeError = 'Please enter a valid email address'; return; }

        this.treeError = '';
        this.isContinuing = true;
        // existingOnly: a known email signs in; a new one goes to /register instead.
        this.api.emailLogin(name, email, undefined, true).subscribe({
            next: (data: any) => this.handleLogin(data),
            error: (err: any) => this.zone.run(() => this.failTrees(this.errorText(err, 'Could not continue. Please try again.')))
        });
    }

    resolveNameConflict(choice: 'new' | 'keep'): void {
        this.showNameConflict = false;
        this.isContinuing = true;
        this.treeError = '';
        this.api.emailLogin(this.treeName.trim(), this.treeEmail.trim(), choice, true).subscribe({
            next: (data: any) => this.handleLogin(data),
            error: (err: any) => this.zone.run(() => this.failTrees(this.errorText(err, 'Could not continue. Please try again.')))
        });
    }

    private handleLogin(data: any): void {
        this.zone.run(() => {
            this.isContinuing = false;
            if (data?.nameConflict) {
                this.conflictExistingName = data.data?.existingName || '';
                this.conflictSubmittedName = data.data?.submittedName || this.treeName.trim();
                this.showNameConflict = true;
                this.cdr.markForCheck();
                return;
            }
            if (data?.notRegistered) {
                // New to us: finish on the usual sign-up form, with name + email already filled in.
                this.router.navigate(['/register'], {
                    queryParams: { name: this.treeName.trim(), email: this.treeEmail.trim() }
                });
                return;
            }
            if (data?.success && data.data?.token) {
                localStorage.setItem('token', data.data.token);
                localStorage.setItem('user', JSON.stringify(data.data.user));
                // 'password' is the marker that makes return visits resume on /dashboard
                localStorage.setItem('authOrigin', 'password');
                this.router.navigate(['/dashboard']);
                return;
            }
            this.failTrees(data?.message || 'Could not continue. Please try again.');
        });
    }

    private failTrees(message: string): void {
        this.isContinuing = false;
        this.treeError = message;
        this.cdr.markForCheck();
    }

    private errorText(err: any, fallback: string): string {
        const body = err?.error;
        if (body && typeof body === 'object' && body.message) return body.message;
        return fallback;
    }
}

# ROOTS Initiative — Client Requirements vs. Implementation

**Repo state:** `phase-2.1-release` @ c9191d3 (prod-ready)
**Date:** 2026-07-20
**Scope:** Gap analysis against the 9-point client requirement list, with feasibility notes for the gaps.

---

## Executive Summary

| # | Requirement Area | Status | Effort to Close Gap |
|---|---|---|---|
| 1 | Donation Management | ✅ Done | — |
| 2 | Tree Allocation | 🟡 Partial (count only, no per-tree records) | Medium (2–3 weeks) |
| 3 | Digital Tree Certificate | 🟡 Partial (80G cert done; tree-specific cert missing) | Small (3–5 days after #2) |
| 4 | Name a Tree | ❌ Not started | Small (1 week, depends on #2) |
| 5 | Tree Growth Tracker | ❌ Not started | Large (3–4 weeks) |
| 6 | Transparency Dashboard | 🟡 Partial (admin-only) | Small (1 week) |
| 7 | Financial Accountability | ✅ Mostly done (FCRA/CSR-receipt format pending) | Small (3–4 days) |
| 8 | Automated Email | ✅ Done | — |
| 9 | Referral Programme | ✅ Done (redemption channel pending) | Already have Merch Store on Phase 3 branch |

**Bottom line:** 5 of 9 areas are shippable today. The remaining 4 all orbit **individual tree records** (Trees table with unique Tree ID + GPS + status + photos). That single foundation unblocks requirements 2, 3 (tree fields), 4, and 5. Recommend scoping it as a dedicated Phase 4.

---

## 1. Donation Management ✅

### Asked
Secure online donation (UPI/cards/netbanking/wallets), unique Transaction ID, real-time confirmation, auto receipt, donation history in profile.

### Implemented
- Razorpay integration accepts all four payment method types (Razorpay checkout auto-shows UPI/cards/netbanking/wallets) — `fund-raiser-backend/src/services/donation.service.js:1-12`
- Every donation has `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature` — `donations` table
- Webhook + client-verify dual confirmation — `fund-raiser-backend/src/controllers/webhook.controller.js:9-187`, `donation.service.js:66-199`
- Signature-verified before status flips to `success`
- Auto donation-confirmation email — `email.service.js:80-112`
- User dashboard shows full donation history — `pages/user/dashboard/dashboard.component.ts:107-109`, backend `user.service.js:62-91`

### Gaps
None material. Optional polish: admin breakdown of donations by payment method (data is captured, just not surfaced in a chart).

---

## 2. Tree Allocation 🟡

### Asked
Each donation → N trees per campaign rules, each tree gets a **unique Tree ID**, donor sees their trees, GPS/location of plantation site.

### Implemented
- `donations.num_trees` column exists — count is stored
- Leaderboard aggregates tree counts per user

### Missing
- **No `trees` table** — trees exist only as an integer count, not as individual records with IDs
- **No campaign rules** — no `cost_per_tree`, `trees_per_donation`, or per-project tree pricing logic (currently null-fillable and manually set)
- **No GPS/plantation-site tracking** — no `plantation_sites` table, no lat/lng columns anywhere
- **No "My Trees" page** in the frontend

### Feasibility
**Doable — Medium effort (2–3 weeks).** Schema additions:

```sql
-- New tables needed
CREATE TABLE plantation_sites (
  id, name, latitude, longitude, address, project_id, created_at
);

CREATE TABLE trees (
  id VARCHAR(20) PRIMARY KEY,           -- e.g. "ROOTS-2026-000042"
  donation_id, donor_user_id, plantation_site_id,
  planted_at, status ENUM('pledged','planted','growing','mature','lost'),
  species, created_at
);

-- Add to projects
ALTER TABLE projects ADD COLUMN cost_per_tree DECIMAL(10,2);
```

Then a post-payment hook creates N rows in `trees` per donation. Tree ID format: `ROOTS-YYYY-######` (matches 80G cert numbering style, avoids collisions, human-readable).

**Prerequisite:** Client must decide (a) fixed ₹/tree per project, (b) tiered pricing, or (c) donor-picks-count. Recommend (a) — simplest, matches ROOTS ops.

---

## 3. Digital Tree Certificate 🟡

### Asked
Personalised PDF with donor name, tree count, date, cert number, **Tree IDs**, **plantation location**, QR verification code, ROOTS+ICE branding, auto-download + auto-email.

### Implemented
- Full 80G tax certificate pipeline is production-grade — `certificate.service.js`, `pdf.template.js`
- Cert number format `ICE/80G/<FY>/<seq>` — auto-incremented
- PDF renders donor name, PAN, amount, date, org 80G reg number, signatory image, branding — `certificate.service.js:143-150`
- Auto-generated on successful payment when `request_80g=true` and PAN valid
- Auto-emailed with download link — `email.service.js:140-165`
- Clipping bug on right edge was fixed in commit `2d99515`

### Missing (tree-specific)
- **Tree IDs list** — needs `trees` table (see #2)
- **Plantation location** — needs `plantation_sites` (see #2)
- **QR code verification** — the 80G cert does not currently include a QR (this is a separate small addition, ~1 day with `qrcode` npm package; QR would encode a public verification URL like `/verify/<cert_number>` that returns issue-status + donor initials)

### Feasibility
**Doable — Small effort (3–5 days) once #2 is done.**
- Add a new `TreeCertificate` PDF template alongside the existing 80G template (reuse `pdf.template.js` renderer)
- QR generation: `npm i qrcode` → embed as PNG buffer at fixed coordinates
- Public verify endpoint: `GET /api/verify/:certNumber` → returns `{ valid, issued_at, donor_initials, trees_count }` (no PII leak)

**Note:** the 80G tax certificate and the "tree certificate" should stay as **two separate PDFs** — different legal purposes. Donor gets both.

---

## 4. Name a Tree ❌

### Asked
Donor names a tree (self, loved one, in memory), receives a naming certificate, sees named trees in profile.

### Missing
Nothing exists. No `tree_name`, `dedication_type`, `dedication_message` columns; no naming UI.

### Feasibility
**Doable — Small effort (1 week), blocked by #2.** Once `trees` table exists:

```sql
ALTER TABLE trees ADD COLUMN dedicated_to VARCHAR(120) NULL;
ALTER TABLE trees ADD COLUMN dedication_type ENUM('self','loved_one','in_memory') NULL;
ALTER TABLE trees ADD COLUMN dedication_message VARCHAR(500) NULL;
```

UI: on the "My Trees" page (which we need to build anyway for #2), add an "Edit dedication" action. Naming certificate is a variant of the tree certificate — same template, extra header line "In dedication to …".

**Business rule to confirm:** can a donor **rename** later, or is it locked once set? Recommend locked (avoids abuse + matches "in memory of" semantics).

---

## 5. Tree Growth Tracker ❌

### Asked
Per tree: plantation date, current status, growth stage, latest photos, GPS, maintenance updates, survival status, carbon impact.

### Missing
Everything except `planted_at` and `status` (which would come from #2). No photos, no update log, no carbon-impact calc.

### Feasibility
**Doable — Large effort (3–4 weeks).** This is the biggest new build in the list. It requires:

1. **Data model:**
   ```sql
   CREATE TABLE tree_updates (
     id, tree_id, update_date, growth_stage, status, notes, created_by_admin_id
   );
   CREATE TABLE tree_photos (
     id, tree_id, photo_url, taken_at, caption
   );
   ```

2. **Field ops workflow:** someone on the ROOTS ground team has to upload photos + updates. Options:
   - Admin panel (built by us) — desktop-only, poor for field use
   - Simple mobile web form (also built by us) — usable from a phone
   - CSV batch upload (simplest MVP) — planting team maintains a spreadsheet, admin uploads weekly

3. **Frontend:** per-tree detail page with photo gallery + timeline

4. **Carbon impact:** flagged as "future feature" in the requirements — recommend **defer** to Phase 5. Formula would be species-dependent (avg 22 kg CO₂/year for mature tree of common species) and needs ecologist review.

**Recommendation:** MVP = CSV upload path + photo gallery + timeline. Skip carbon impact for v1. Sets up 80% of the value at 40% of the cost.

**Risk:** field-ops discipline. If no one on the ROOTS team uploads updates, the tracker will show stale/empty data — which is worse for trust than not having the feature. **Confirm operational owner before building.**

---

## 6. Transparency Dashboard 🟡

### Asked
Total donated, per-project allocation, trees planted, trees under maintenance, survival %, project-wise expenditure summary.

### Implemented (admin-only)
- Admin sees total donations, monthly/weekly breakdowns, cert stats — `admin.service.js:19-58`
- Public project pages show per-project raised/donor count — `project.service.js:23-68`
- Leaderboard is public
- Ticker / transparency chips exist on the project landing page (added in `c4f5a80`)

### Missing
- No **public** aggregate dashboard at, say, `/transparency` showing all projects side-by-side
- **Survival %** requires tree tracking (#5)
- **Expenditure summary** requires a new `expenditures` table or import from accounting system — not currently modelled

### Feasibility
**Doable — Small effort (1 week) for the public-facing aggregation page**, using data we already have (donations, projects, num_trees). Add expenditure & survival once #5 lands.

Recommended v1 columns:
- Total raised (all-time + rolling 30d)
- Per-project: raised / target / % / donors / trees pledged
- Recent donations feed (anonymised — first-name + last-initial)

Expenditure would require accounting integration — recommend **manually maintained** JSON/CSV for v1 (uploaded quarterly by finance team) rather than live integration.

---

## 7. Financial Accountability ✅

### Asked
Donations to official ROOTS/ICE bank, auto-reconciliation, accountant dashboard, export reports, CSR + 80G + FCRA receipts.

### Implemented
- Razorpay routes settlements to configured org bank (env-driven; no code change needed) — `reference_razorpay_env_wiring`
- Reconciliation via webhook signature + client-verify + `payments_awarded` flag
- Admin donations dashboard with filters (status, date, project, event) — `admin.service.js:179-217`, route `/admin/donations`
- **Excel export** for donations, registrations, certificates, leaderboard, share-leads — all built
- **80G certificate** generation is fully automated
- **CSR path:** phase 2.2 built a corporate-donor / CSR flow (currently held off `phase-2.1-release`, sitting on `main` at `8c2b4a2`) with corporate signup, CSR-tagged donations, CSR-format receipt PDF, corp dashboard — see `project_phase22_day3_complete`

### Missing
- **FCRA receipt format** — not implemented. FCRA rules apply only to foreign donations; needs a separate receipt template + FCRA registration number in `org_settings`.
- No dedicated "reconciliation report" (payments-vs-certificates matched view) — currently derivable from existing exports but not one-click

### Feasibility
**Doable — Small effort (3–4 days).**
- FCRA receipt: clone the 80G template, swap the legal text + reg number field, add a `donor_country` check to auto-select 80G vs FCRA
- CSR receipt is already built on the Phase 2.2 branch — merging it forward is a project decision (was intentionally excluded from `phase-2.1-release`)

**Question for client:** does ROOTS have an active FCRA registration? If no, this whole item is deferred until they do.

---

## 8. Automated Email Acknowledgement ✅

### Asked
Immediately post-donation: thank-you, receipt, tax receipt (if applicable), digital certificate, transaction details, link to tree tracker.

### Implemented
- SMTP-backed email service (nodemailer) — `email.service.js:1-196`
- Donation confirmation email sent immediately post-verify — includes amount, payment ID, date, thank-you
- 80G certificate email sent when cert is auto-generated — with download link
- OTP + password-reset emails also flowing

### Missing
- "Link to track sponsored trees" — waits on #5
- Referral-confirmation email when someone signs up via a referral code (nice-to-have; not blocking)

### Feasibility
Trivial to add tree-tracking link and referral-signup notification once the underlying features exist.

---

## 9. Referral Programme ✅

### Asked
Unique referral code per donor, share/invite flow, tracking, reward points.

### Implemented
- `users.referral_code` unique — auto-issued
- Share link served at `/user/referrals` — `user.service.js:116-137`
- `users.referred_by` FK tracks the chain
- `referral_points_history` audit table logs every point award
- Point formula versioned (v1: ₹1 = 1pt frozen for legacy donations, v2: ₹100 = 1pt for all new) — `referral-points.js`
- Points awarded on successful payment (server-side, in transaction) — `donation.service.js:106-118`
- Dashboard shows referral link + count + points — `dashboard.component.ts:39-45`

### Missing
- **Reward redemption** — points accumulate but there's no live way to spend them on `phase-2.1-release`
- **However** — the full Merch Store (points-catalogue + atomic checkout + admin CRUD) is built and sitting on `main` at commit `8c2b4a2` (see `project_phase22_day3_complete`, `project_phase3_session_2026_06_12_merch`). Was intentionally held out of `phase-2.1-release` for a Razorpay-only cutover.

### Feasibility
**Redemption is already coded.** Decision required from client: enable Merch Store now (needs artwork + product SKUs from ROOTS team) or defer to Phase 3 launch.

---

## Recommended Roadmap

### Phase 2.1 (current, prod-ready)
Ship as-is with Razorpay live. Requirements 1, 7 (except FCRA), 8, 9 (except redemption) fully satisfy the client.

### Phase 3 — Merch redemption + FCRA + Public Transparency (~2 weeks)
- Merge Merch Store off `main` (already built)
- Add FCRA receipt template
- Build public `/transparency` page
- **No new schema on donations/users — low risk**

### Phase 4 — Tree Records + Certificate + Naming (~4 weeks)
The big unlock. Adds `trees`, `plantation_sites`, tree-certificate PDF, "My Trees" page, "Name a Tree" dedication flow. Covers requirements 2, 3 (tree fields), 4.

**Client decisions needed before starting Phase 4:**
1. Fixed ₹/tree per project? What amount?
2. Backfill existing donations with tree records, or start fresh from launch date?
3. Tree ID format — proposed `ROOTS-YYYY-######`
4. Can a dedication be edited after set? (Recommend no.)

### Phase 5 — Growth Tracker (~4 weeks)
Requires committed field-ops workflow first. If the ROOTS team can't commit to uploading tree updates + photos on a cadence, this feature will hurt trust more than it helps. **Confirm ops owner before starting.**

Carbon impact deferred within Phase 5 unless ecologist input is available.

---

## Blockers / Open Questions for Client

1. **Tree pricing model** — fixed ₹/tree, tiered, or donor-chosen? (Blocks Phase 4)
2. **Field-ops owner** — who uploads tree photos/updates and how often? (Blocks Phase 5)
3. **FCRA registration** — active? If not, skip that receipt type. (Blocks small FCRA task)
4. **Merch launch** — enable now or defer? (Blocks Phase 3 timing)
5. **Backfill scope** — do historical donations get retro-assigned trees, or is #2 forward-only? (Blocks Phase 4)
6. **Carbon impact** — ecologist input available or defer indefinitely?

---

## Appendix — Key File References

| Concern | File |
|---|---|
| Razorpay + donation flow | `fund-raiser-backend/src/services/donation.service.js` |
| Payment webhooks | `fund-raiser-backend/src/controllers/webhook.controller.js` |
| 80G certificate PDF | `fund-raiser-backend/src/services/certificate.service.js`, `pdf.template.js` |
| Emails | `fund-raiser-backend/src/services/email.service.js` |
| Referral points | `fund-raiser-backend/src/services/utils/referral-points.js` |
| Admin dashboard | `fund-raiser-backend/src/services/admin.service.js` |
| User dashboard (FE) | `fund-raiser-frontend/src/app/pages/user/dashboard/dashboard.component.ts` |
| Schema baseline | `fund-raiser-backend/prisma/migrations/0_init/migration.sql` |
| Phase 2 projects/accomplishments | `.../20260505120000_phase2_projects/migration.sql` |
| Certificate schema | `.../20260507120000_phase2_certificates/migration.sql` |
| Referral cutover | `.../20260507130000_phase2_referral_cutover/migration.sql` |
| Share leads | `.../20260612130000_phase3_share_leads/migration.sql` |

---

*Report generated 2026-07-20 against branch `phase-2.1-release` @ c9191d3.*

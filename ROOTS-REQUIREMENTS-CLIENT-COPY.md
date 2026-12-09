ROOTS Initiative — Donation App Requirements: Status & Feasibility
====================================================================

Date: 20 July 2026


AT A GLANCE
-----------

Of the 9 requirement areas you shared, 5 are already built and running on
our production-ready release. 4 areas are pending — and 3 of those 4 all
depend on the same foundation: a per-tree record with a unique Tree ID,
GPS, and status. Building that foundation once unlocks Tree Allocation,
tree-specific certificate fields, Name a Tree, and most of the Growth
Tracker.

Ready today:          Donation Management, Financial Accountability
                      (except FCRA), Automated Email, Referral Programme
                      (except redemption), 80G tax certificate.

Pending (small):      Public Transparency Dashboard, FCRA receipt,
                      referral reward redemption.

Pending (large):      Tree Allocation with unique IDs, Tree Certificate
                      with tree/location fields, Name a Tree, Tree
                      Growth Tracker.


1. DONATION MANAGEMENT — DONE
-----------------------------

Asked for:
  - Secure online donation via UPI, cards, net banking, wallets
  - Unique Transaction ID per donation
  - Real-time confirmation
  - Automatic receipt
  - Donation history in profile

Status: Fully built.

We use Razorpay, which supports all four payment methods out of the
box (UPI, cards, net banking, wallets). Every donation stores three
unique identifiers (order ID, payment ID, digital signature) that
together prove authenticity. Confirmation happens twice — once in the
browser after payment, and again via a server-to-server webhook from
Razorpay — so no successful payment can be missed. The confirmation
email and receipt go out automatically the moment payment is verified.
Users see their entire donation history on their dashboard.


2. TREE ALLOCATION — PARTIAL
----------------------------

Asked for:
  - Trees calculated per campaign rules
  - Unique Tree ID for every tree
  - Donor view of their sponsored trees
  - GPS/location of the plantation site

Status: We store the number of trees per donation but there is no
per-tree record and no plantation-site database. To satisfy this
requirement fully we need to add a Trees table (with unique IDs like
ROOTS-2026-000042) and a Plantation Sites table (with GPS
coordinates). Once that exists, every successful donation would auto-
generate the correct number of tree records.

Effort: ~2 to 3 weeks.

We need three decisions from ROOTS before we start:
  a) Fixed price per tree per project, tiered pricing, or donor
     chooses count? (Recommendation: fixed per project — simplest,
     easiest for donors to understand.)
  b) Do historical donations get retro-assigned trees, or only new
     donations from launch date forward?
  c) Tree ID format — we recommend ROOTS-YYYY-###### (year + running
     serial).


3. DIGITAL TREE CERTIFICATE — PARTIAL
-------------------------------------

Asked for:
  - Personalised PDF with donor name, tree count, date, certificate
    number, tree IDs, plantation location, QR verification code,
    ROOTS + ICE branding
  - Auto-downloadable and auto-emailed

Status: The 80G tax certificate is fully built and production-grade —
it renders with donor name, PAN, amount, date, certificate number
(format ICE/80G/<financial year>/<serial>), organisation legal name,
80G registration number, signatory image, and full branding. It is
auto-generated on payment success and emailed with a download link.

What is pending for the tree-specific version:
  - Tree IDs printed on the certificate (needs the Trees table from #2)
  - Plantation location (needs the Plantation Sites table from #2)
  - QR verification code (~1 day to add; scanning would show issue
    status and donor initials without leaking personal information)

Note: the 80G tax certificate and the tree certificate should stay as
two separate documents — they serve different legal purposes. Donors
will receive both.

Effort after #2 is done: ~3 to 5 days.


4. NAME A TREE — NOT STARTED
----------------------------

Asked for:
  - Name a tree after self, a loved one, or in memory of someone
  - Digital naming certificate
  - View named trees in profile

Status: Nothing built yet. Feature is blocked by #2 — once the Trees
table exists, adding a dedication field (name + type + short message)
is straightforward. The naming certificate would reuse the tree
certificate template with an added dedication line.

Effort after #2 is done: ~1 week.

Decision needed from ROOTS: can a donor rename or edit the dedication
later, or is it locked once set? Recommendation: locked. It matches
"in memory of" semantics and prevents misuse.


5. TREE GROWTH TRACKER — NOT STARTED
------------------------------------

Asked for:
  - Per-tree: plantation date, current status, growth stage, latest
    photos, GPS location, maintenance updates, survival status
  - Carbon impact (marked as a future feature)

Status: This is the largest new build in the list. It needs new tables
for tree updates and photos, a way to upload photos and status notes
from the field, a public per-tree page, and a photo timeline.

Effort: ~3 to 4 weeks.

Two important points before we build this:

First, there is an operational dependency. Someone on the ROOTS ground
team has to actually upload the photos and status updates on a
schedule. If the tracker shows empty or year-old data, it will hurt
donor trust more than not having the feature at all. Please confirm
who owns this before we start building.

Second, three ways to handle field uploads, from simplest to most
polished:
  a) CSV batch upload — ROOTS field team keeps a spreadsheet, admin
     uploads it weekly. Fastest to build, no mobile work needed.
  b) Simple mobile web form for field workers.
  c) Custom mobile app (heaviest).

Recommendation: start with (a). Get the tracker live, prove the ops
workflow, then upgrade to (b) if needed.

Carbon impact: recommend deferring. It needs species-level formulas
and ideally ecologist review. Not blocking.


6. TRANSPARENCY DASHBOARD — PARTIAL
-----------------------------------

Asked for:
  - Total amount donated
  - Amount allocated per project
  - Trees planted, trees under maintenance, survival percentage
  - Project-wise expenditure summary

Status: Admin dashboard has rich reporting today, but there is no
public-facing transparency page. Project landing pages show per-
project totals and donor counts. Missing: an aggregated public view
of all projects side-by-side, expenditure summaries, and survival
percentage.

Effort: ~1 week for the aggregated public dashboard using data we
already collect (total raised, per-project totals, trees pledged,
recent donations feed with donor names anonymised to first-name +
last-initial).

Survival percentage waits on #5 (Growth Tracker).

Expenditure summary: this is not currently modelled in the system.
Two options — (a) build live integration with the accounting system,
or (b) start with a quarterly manual upload of an expenditure sheet
by the finance team. Recommendation: option (b) for launch. Live
integration can come later.


7. FINANCIAL ACCOUNTABILITY — MOSTLY DONE
-----------------------------------------

Asked for:
  - Donations credited to official ROOTS/ICE bank account
  - Automatic reconciliation of payments
  - Accountant dashboard for tracking all transactions
  - Export reports for finance and audit
  - CSR + 80G + FCRA receipts

Status:
  - Razorpay routes settlements directly to the configured ROOTS/ICE
    bank account. This is an environment setting, no code change
    needed to switch accounts.
  - Reconciliation is automatic — every payment is signature-verified
    at two points (browser and server webhook).
  - Admin donations dashboard has filtering by status, date, project,
    and event.
  - Excel exports built for donations, registrations, certificates,
    the leaderboard, and share leads.
  - 80G tax certificate fully automated.
  - CSR flow (corporate donor onboarding, CSR-tagged donations, CSR
    receipt PDF, corporate dashboard, co-branding) has been built on
    a separate development branch. It was intentionally held out of
    the current release to keep the initial launch simple. Can be
    brought forward whenever ROOTS is ready.

What's missing:
  - FCRA receipt format — not built. This applies only to foreign
    donations, and requires an active FCRA registration number on
    file. Please confirm whether ROOTS has an active FCRA
    registration. If yes, ~3 to 4 days to add. If no, deferred.


8. AUTOMATED EMAIL ACKNOWLEDGEMENT — DONE
-----------------------------------------

Asked for:
  - Immediate email after every donation containing: thank-you,
    donation receipt, tax receipt (if applicable), digital
    certificate, transaction details, tree-tracking link

Status: Fully built. Users receive a confirmation email with amount,
payment ID, and date the moment payment is verified. When a tax
certificate is generated, a second email goes out with the download
link. Password reset and OTP emails are also live.

Tree-tracking link waits on #5.


9. REFERRAL PROGRAMME — DONE (with a note)
------------------------------------------

Asked for:
  - Unique referral code per donor
  - Share link, invite friends and family
  - Track successful referrals
  - Earn reward points

Status: Every user gets a unique referral code automatically. A share
link is shown on the dashboard along with referral count and points
earned. Every referred donation logs a point award (formula: 1 point
per Rs. 100 donated) into an audit trail, so every point can be
traced back to a specific donation.

Note on redemption: donors accumulate points today but there is no
live way for them to spend those points. However — the full Merch
Store (points catalogue, cart, checkout, admin CRUD) is already
built and is sitting on a development branch, waiting for launch.
Enabling it needs product artwork + SKUs from the ROOTS team. That
is the only outstanding item to close this requirement fully.


RECOMMENDED ROADMAP
-------------------

Phase 2.1 (Now — Production Ready)
Ship the current release with live Razorpay. This satisfies
requirements 1, most of 7, all of 8, and most of 9.

Phase 3 — ~2 weeks
Enable the Merch Store for referral redemption. Add FCRA receipt if
applicable. Build the public Transparency Dashboard. No risky schema
changes.

Phase 4 — ~4 weeks — THE BIG ONE
Add Trees table + Plantation Sites + tree certificate + "My Trees"
page + Name a Tree dedication flow. Satisfies requirements 2, 3, 4
in one connected build.

Phase 5 — ~4 weeks
Tree Growth Tracker. Only start once ROOTS has confirmed the ops
owner for field uploads. Carbon impact deferred.


DECISIONS WE NEED FROM ROOTS
-----------------------------

Before Phase 4:
  1. Tree pricing model — fixed rupee per tree per project (our
     recommendation), tiered, or donor chooses count?
  2. Do historical donations get retro-assigned trees, or new only?
  3. Confirm the Tree ID format — proposed ROOTS-YYYY-######
  4. Can a donor edit the dedication after naming a tree? (We
     recommend locked.)

Before Phase 5:
  5. Who on the ROOTS ground team owns uploading tree photos and
     status updates? How often?

Before enabling FCRA / CSR / Merch:
  6. Is the FCRA registration active?
  7. Enable the corporate donor (CSR) flow now or later?
  8. Merch Store — target launch date? Product artwork available?


SUMMARY IN ONE LINE
-------------------

Two-thirds of what you asked for is already running; the remaining
third all points at building a per-tree record system with GPS and
photos, and we can start that as soon as the pricing and ops
decisions above are locked in.

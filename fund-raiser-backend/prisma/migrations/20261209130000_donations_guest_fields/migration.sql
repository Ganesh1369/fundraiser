-- 2026-12-09: record what a donor typed on the open /donate page.
--
-- A guest donation ("Give any amount": name required, email optional, no login)
-- is attached to a donor account like every other donation, but that account
-- may be an existing one under a different name, or a stub with a placeholder
-- email. These two columns keep exactly what was entered on the form, and
-- `guest_name IS NOT NULL` is what marks a donation as coming from that page
-- (admin panel → Donations, shown under the project "Anonymous donation").
-- Both stay NULL for every other donation.
--
-- Idempotent so it can be re-applied safely on prod.

ALTER TABLE `donations`
    ADD COLUMN IF NOT EXISTS `guest_name`  VARCHAR(100) NULL AFTER `payment_method`,
    ADD COLUMN IF NOT EXISTS `guest_email` VARCHAR(255) NULL AFTER `guest_name`;

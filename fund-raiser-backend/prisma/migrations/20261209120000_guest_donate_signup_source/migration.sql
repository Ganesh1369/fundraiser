-- 2026-12-09: add 'guest_donate' to users.signup_source.
--
-- The open /donate page lets someone give with only a name (email optional),
-- without logging in. Each such donation still needs a users row to own it, so
-- the backend creates a stub donor and marks it 'guest_donate'. Donors who gave
-- no email get a placeholder address on the reserved domain guest.invalid.
--
-- Widening an ENUM keeps every existing value, so this is safe to re-apply.

ALTER TABLE `users`
    MODIFY COLUMN `signup_source`
        ENUM('register', 'email_login', 'admin_offline', 'event_register', 'guest_donate')
        NOT NULL DEFAULT 'register';

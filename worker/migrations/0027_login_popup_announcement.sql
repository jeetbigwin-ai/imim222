-- V10.1: announcements can be flagged as a post-login popup (editable in the admin console).
-- Cooldown (60 min) and popup priority vs. rescue / check-in / VIP popups are enforced in the web client.
ALTER TABLE announcements ADD COLUMN login_popup INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_announcements_login_popup ON announcements(login_popup, status);

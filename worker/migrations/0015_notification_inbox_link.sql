ALTER TABLE user_notifications ADD COLUMN source_inbox_message_id TEXT;
CREATE INDEX IF NOT EXISTS idx_user_notifications_inbox_link ON user_notifications(user_id,source_inbox_message_id);

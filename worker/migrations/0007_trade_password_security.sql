ALTER TABLE user_security ADD COLUMN failed_trade_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_security ADD COLUMN trade_locked_until TEXT;

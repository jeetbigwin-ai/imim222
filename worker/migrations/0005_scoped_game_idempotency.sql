-- Scope game round idempotency to the owning user. Existing rows are preserved.
CREATE TABLE game_rounds_v5 (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES game_sessions(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  game_id TEXT NOT NULL REFERENCES games(id),
  idempotency_key TEXT NOT NULL,
  game_version TEXT NOT NULL,
  bet_amount REAL NOT NULL,
  payout_amount REAL NOT NULL DEFAULT 0,
  outcome_json TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  settled_at TEXT,
  UNIQUE(user_id, idempotency_key)
);
INSERT INTO game_rounds_v5 (id,session_id,user_id,game_id,idempotency_key,game_version,bet_amount,payout_amount,outcome_json,status,created_at,settled_at)
SELECT id,session_id,user_id,game_id,idempotency_key,game_version,bet_amount,payout_amount,outcome_json,status,created_at,settled_at FROM game_rounds;
DROP TABLE game_rounds;
ALTER TABLE game_rounds_v5 RENAME TO game_rounds;
CREATE INDEX idx_game_rounds_user_created ON game_rounds(user_id,created_at DESC);

-- game_records also used a globally unique idempotency index.
DROP INDEX IF EXISTS idx_game_records_idempotency;
CREATE UNIQUE INDEX idx_game_records_user_idempotency
  ON game_records(user_id,idempotency_key) WHERE idempotency_key IS NOT NULL;

-- Version registration must be idempotent across repeated deployments.
DELETE FROM game_versions WHERE id NOT IN (SELECT MIN(id) FROM game_versions GROUP BY game_id,version);
CREATE UNIQUE INDEX IF NOT EXISTS idx_game_versions_game_version ON game_versions(game_id,version);

-- V9.1 per-user game favorites. Unique pair prevents duplicate favorites.
CREATE TABLE IF NOT EXISTS user_game_favorites (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, game_id)
);
CREATE INDEX IF NOT EXISTS idx_user_game_favorites_user ON user_game_favorites(user_id, created_at DESC);

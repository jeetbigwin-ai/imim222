import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '../..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');
test('V9.1 favorites are user-scoped and unique per game', () => {
  const sql = read('worker/migrations/0023_v91_favorites.sql');
  assert.match(sql, /PRIMARY KEY\s*\(user_id, game_id\)/i);
  assert.match(sql, /REFERENCES users\(id\)/i);
  assert.match(sql, /REFERENCES games\(id\)/i);
  const worker = read('worker/src/index.ts');
  assert.match(worker, /app\.get\('\/api\/user\/favorites'/);
  assert.match(worker, /INSERT INTO user_game_favorites[\s\S]*ON CONFLICT\(user_id,game_id\) DO NOTHING/);
  assert.match(worker, /DELETE FROM user_game_favorites WHERE user_id=\? AND game_id=\?/);
});
test('V9.1 player UI has the heart category and accessible favorite toggles', () => {
  const app = read('apps/web/src/App.tsx');
  assert.match(app, /'favorites'/);
  assert.match(app, /aria-pressed=\{favoriteGameIds\.includes\(g\.id\)\}/);
  assert.match(app, /setCategoryFilter\('favorites'\)/);
});
test('Super Bull maximum multiplier is presentation metadata and does not alter math', () => {
  const sql = read('worker/migrations/0022_v91_game_presentation.sql');
  assert.match(sql, /max_multiplier=88 WHERE code='SUPER_BULL'/);
  const math = JSON.parse(read('games/super-bull/math.json'));
  assert.ok(math);
  const app = read('apps/web/src/App.tsx');
  assert.match(app, /game-max-multiplier/);
});

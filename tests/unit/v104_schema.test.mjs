import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

test('CHANAD V10.4 migration is additive and creates affiliate/Telegram campaign foundations', () => {
  const db = new DatabaseSync(':memory:');
  const migrations = fs.readdirSync('worker/migrations').filter(f => f.endsWith('.sql')).sort();
  for (const file of migrations) db.exec(fs.readFileSync(path.join('worker/migrations', file), 'utf8'));
  for (const table of ['telegram_user_links','affiliate_review_cases','affiliate_member_qualification','affiliate_monthly_commissions','telegram_exclusive_links','chanad_red_envelope_campaigns','chanad_red_envelope_claims','telegram_broadcast_jobs','telegram_broadcast_results']) {
    assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name=?").get(table).n, 1, table);
  }
  assert.equal(db.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='affiliate_turnover_rate_percent'").get().setting_value, '2');
  assert.equal(db.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='affiliate_net_loss_rate_percent'").get().setting_value, '35');
  db.close();
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { bangkokDayUtcRange, getBangkokCycleDate } from '../../worker/src/jobs/dailyRewardJob.ts';
import { calculateAccountLockUntil, hashSecretForStorage, verifyPasswordOrPin } from '../../worker/src/services/authService.ts';

test('Bangkok calendar day maps to a half-open UTC interval', () => {
  assert.deepEqual(bangkokDayUtcRange('2026-12-11'), {
    startUtc: '2026-12-10T17:00:00.000Z',
    endUtc: '2026-12-11T17:00:00.000Z'
  });
});

test('scheduled cycle defaults to the previous Bangkok day at local midnight', () => {
  const RealDate = globalThis.Date;
  class FixedDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : ['2026-12-11T17:00:00.000Z'])); }
    static now() { return new RealDate('2026-12-11T17:00:00.000Z').getTime(); }
  }
  globalThis.Date = FixedDate;
  try { assert.equal(getBangkokCycleDate(), '2026-12-11'); }
  finally { globalThis.Date = RealDate; }
});

test('account lock is calculated at the configured threshold and expires after configured duration', () => {
  const now = Date.parse('2026-12-11T00:00:00.000Z');
  assert.equal(calculateAccountLockUntil(4, 5, 15, now), null);
  assert.equal(calculateAccountLockUntil(5, 5, 15, now), '2026-12-11T00:15:00.000Z');
  assert.equal(calculateAccountLockUntil(5, 5, 999, now), '2026-12-11T02:00:00.000Z');
});

test('production password hashing preserves leading and trailing whitespace exactly', async () => {
  const stored = await hashSecretForStorage('  exact password  ');
  assert.equal(await verifyPasswordOrPin('  exact password  ', stored), true);
  assert.equal(await verifyPasswordOrPin('exact password', stored), false);
});

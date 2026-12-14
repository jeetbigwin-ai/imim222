export function getBangkokCycleDate(offsetDays = -1): string {
  const shifted = new Date(Date.now() + offsetDays * 86400 * 1000 + 7 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

export function bangkokDayUtcRange(cycleDate: string) {
  // Bangkok is UTC+07:00 year-round. Local midnight maps to 17:00 UTC on the prior day.
  const start = new Date(`${cycleDate}T00:00:00+07:00`);
  const end = new Date(start.getTime() + 86400 * 1000);
  return { startUtc: start.toISOString(), endUtc: end.toISOString() };
}

interface LossAggregate {
  user_id: string;
  total_bet: number;
  total_payout: number;
}

/**
 * Daily net-loss reward dispatch. The business date is the previous Bangkok
 * calendar day. The UTC query window is [17:00Z previous date, 17:00Z cycle end),
 * avoiding the former UTC-string LIKE bug. Reward and inbox inserts are
 * idempotent through unique dispatch_key / linked_reward_id constraints.
 */
export async function runDailyRewardDispatch(
  db: D1Database,
  rewardType: 'REBATE' | 'LOSS_RETURN',
  cycleDate: string
) {
  if (rewardType !== 'LOSS_RETURN') {
    return { skipped: true, reason: 'UNSUPPORTED_REWARD_TYPE_IN_FINAL_SPEC', created: 0 };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cycleDate) || !Number.isFinite(Date.parse(`${cycleDate}T00:00:00Z`)) || new Date(`${cycleDate}T00:00:00Z`).toISOString().slice(0,10) !== cycleDate) {
    throw new Error('INVALID_CYCLE_DATE');
  }
  const enabled = await db.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='loss_return_enabled'")
    .first<{ setting_value: string }>();
  if (enabled?.setting_value === '0') return { skipped: true, reason: 'LOSS_RETURN_DISABLED', cycleDate, created: 0 };
  const tierRows = await db.prepare('SELECT min_loss,max_loss,rate_percent FROM loss_return_tiers WHERE is_enabled=1 ORDER BY sort_order ASC')
    .all<{ min_loss: number; max_loss: number | null; rate_percent: number }>();
  const tiers = tierRows.results || [];
  if (!tiers.length) return { skipped: true, reason: 'NO_ENABLED_LOSS_RETURN_TIERS', cycleDate };
  const { startUtc, endUtc } = bangkokDayUtcRange(cycleDate);
  const now = new Date().toISOString();
  const cycleId = `loss-${cycleDate}`;
  await db.prepare(
    `INSERT INTO loss_return_cycles (cycle_date, status, started_at, updated_at)
     VALUES (?, 'RUNNING', ?, ?)
     ON CONFLICT(cycle_date) DO UPDATE SET status = 'RUNNING', started_at = excluded.started_at, updated_at = excluded.updated_at
     WHERE loss_return_cycles.status <> 'COMPLETED'`
  ).bind(cycleDate, now, now).run();

  const cycle = await db.prepare('SELECT status FROM loss_return_cycles WHERE cycle_date = ?')
    .bind(cycleDate).first<{ status: string }>();
  if (cycle?.status === 'COMPLETED') {
    return { skipped: true, reason: 'CYCLE_ALREADY_COMPLETED', cycleDate, created: 0 };
  }

  const aggregates = await db.prepare(
    `SELECT gr.user_id,
            COALESCE(SUM(gr.bet_amount), 0) AS total_bet,
            COALESCE(SUM(gr.payout_amount), 0) AS total_payout
       FROM game_records gr
       JOIN users u ON u.id = gr.user_id AND u.status = 'ACTIVE'
      WHERE gr.created_at >= ? AND gr.created_at < ?
      GROUP BY gr.user_id`
  ).bind(startUtc, endUtc).all<LossAggregate>();

  const statements: D1PreparedStatement[] = [];
  let candidates = 0;
  for (const row of aggregates.results || []) {
    const totalBet = Number(row.total_bet || 0);
    const totalPayout = Number(row.total_payout || 0);
    const netLoss = Math.max(0, Number((totalBet - totalPayout).toFixed(2)));
    const tier = tiers.find((item) => netLoss >= Number(item.min_loss) && (item.max_loss === null || netLoss <= Number(item.max_loss)));
    const rate = Number(tier?.rate_percent || 0);
    if (rate <= 0) continue;
    const rewardAmount = Number((netLoss * rate / 100).toFixed(2));
    if (rewardAmount <= 0) continue;
    candidates += 1;
    const rewardId = `rew-${crypto.randomUUID()}`;
    const dispatchKey = `${cycleDate}:${row.user_id}:LOSS_RETURN`;
    const description = `${cycleDate} rescue loss bonus (${rate}%)`;
    statements.push(db.prepare(
      `INSERT OR IGNORE INTO reward_records
        (id, dispatch_key, user_id, reward_type, cycle_date, base_amount, reward_amount, status, description, created_at, reward_name)
       VALUES (?, ?, ?, 'LOSS_RETURN', ?, ?, ?, 'UNCLAIMED', ?, ?, 'เงินช่วยเหลือขาดทุน')`
    ).bind(rewardId, dispatchKey, row.user_id, cycleDate, netLoss, rewardAmount, description, now));
    statements.push(db.prepare(
      `INSERT OR IGNORE INTO inbox_messages
        (id, user_id, title, body, message_type, linked_reward_id, target_path, is_read, created_at)
       SELECT ?, ?, 'เงินช่วยเหลือขาดทุนมาถึงแล้ว', 'ระบบโอนเงินช่วยเหลือขาดทุนของเมื่อวานแล้ว กดรับได้ทันที', 'REWARD', rr.id, '/rescue', 0, ?
         FROM reward_records rr WHERE rr.dispatch_key = ?`
    ).bind(`msg-loss-${cycleDate}-${row.user_id}`, row.user_id, now, dispatchKey));
    const inboxId = `msg-loss-${cycleDate}-${row.user_id}`;
    statements.push(db.prepare(
      `INSERT OR IGNORE INTO user_notifications (id,user_id,title,body,category,is_read,created_at,source_inbox_message_id)
       SELECT ?, ?, 'เงินช่วยเหลือขาดทุนมาถึงแล้ว', 'เงินช่วยเหลือขาดทุนของเมื่อวานพร้อมให้รับแล้ว กรุณาไปที่หน้าเงินช่วยเหลือ', 'REWARD', 0, ?, ?
        WHERE EXISTS (SELECT 1 FROM reward_records WHERE dispatch_key=?)`
    ).bind(`ntf-loss-${cycleDate}-${row.user_id}`, row.user_id, now, inboxId, dispatchKey));
    if (statements.length >= 80) {
      await db.batch(statements.splice(0, statements.length));
    }
  }
  if (statements.length) await db.batch(statements);

  const count = await db.prepare(
    `SELECT COUNT(*) AS total FROM reward_records WHERE cycle_date = ? AND reward_type = 'LOSS_RETURN'`
  ).bind(cycleDate).first<{ total: number }>();
  await db.prepare(
    `UPDATE loss_return_cycles SET status = 'COMPLETED', processed_count = ?, finished_at = ?, updated_at = ? WHERE cycle_date = ?`
  ).bind(Number(count?.total || 0), new Date().toISOString(), new Date().toISOString(), cycleDate).run();

  return { skipped: false, cycleId, cycleDate, startUtc, endUtc, candidates, created: Number(count?.total || 0) };
}

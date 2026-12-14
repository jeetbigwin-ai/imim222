import type { Hono } from 'hono';
import type { Env } from './index';
import { resolveUserSession } from './services/authService';

type DB = D1Database;
type AppT = Hono<{ Bindings: Env }>;
const nowIso = () => new Date().toISOString();
const money = (n: unknown) => Math.round(Number(n || 0) * 100) / 100;
const bkkMonth = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit' }).format(date).slice(0, 7);

async function ensureAffiliateCode(db: DB, userId: string) {
  const old = await db.prepare('SELECT code FROM referral_codes WHERE user_id=?').bind(userId).first<{code:string}>();
  if (old?.code) return old.code;
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt=0; attempt<12; attempt++) {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    const code = Array.from(bytes, b => chars[b % chars.length]).join('');
    try { await db.prepare('INSERT INTO referral_codes(user_id,code,created_at) VALUES(?,?,?)').bind(userId,code,nowIso()).run(); return code; }
    catch { const raced = await db.prepare('SELECT code FROM referral_codes WHERE user_id=?').bind(userId).first<{code:string}>(); if (raced?.code) return raced.code; }
  }
  throw new Error('AFFILIATE_CODE_CREATE_FAILED');
}

export function registerV104AffiliateRoutes(app: AppT) {
  app.get('/api/user/v104/affiliate', async c => {
    const session = await resolveUserSession(c.env.DB, c.req.header('authorization'));
    if (!session) return c.json({error:'UNAUTHORIZED'},401);
    const db = c.env.DB;
    const [code, stats, commission, qualification, tier] = await Promise.all([
      ensureAffiliateCode(db, session.userId),
      db.prepare(`SELECT COUNT(*) total, SUM(CASE WHEN qualification_status='QUALIFIED' THEN 1 ELSE 0 END) valid,
        SUM(CASE WHEN qualification_status='PENDING_REVIEW' THEN 1 ELSE 0 END) pending
        FROM affiliate_member_qualification WHERE inviter_id=?`).bind(session.userId).first<Record<string,number>>(),
      db.prepare(`SELECT COALESCE(SUM(total_commission),0) total, COALESCE(SUM(CASE WHEN status='PENDING_REVIEW' THEN total_commission ELSE 0 END),0) pending
        FROM affiliate_monthly_commissions WHERE inviter_id=?`).bind(session.userId).first<Record<string,number>>(),
      db.prepare('SELECT qualification_status,deposit_total,valid_turnover,threshold_reached_at FROM affiliate_member_qualification WHERE user_id=?').bind(session.userId).first<Record<string,unknown>>(),
      db.prepare('SELECT COUNT(*) n FROM affiliate_member_qualification WHERE inviter_id=? AND qualification_status=\'QUALIFIED\'').bind(session.userId).first<{n:number}>()
    ]);
    const botName = (c.env as Env & {FRONTEND_BOT_USERNAME?:string}).FRONTEND_BOT_USERNAME?.replace(/^@/,'');
    const telegramLink = botName ? `https://t.me/${botName}?start=${code}` : null;
    return c.json({enabled:true,code,telegramLink,agentLevel:Number(tier?.n||0)>=6?'ADVANCED':'ORDINARY',validMembers:Number(stats?.valid||0),pendingMembers:Number(stats?.pending||0),invitees:Number(stats?.total||0),commissionTotal:money(commission?.total),pendingCommission:money(commission?.pending),qualification,commissionPolicy:{turnoverRatePercent:2,netLossRatePercent:35,calculation:'BANGKOK_CALENDAR_MONTH'}});
  });

  app.get('/api/admin/v10/affiliate/reviews', async c => {
    const status = (c.req.query('status') || 'PENDING').toUpperCase();
    if (!['PENDING','APPROVED','REJECTED','ALL'].includes(status)) return c.json({error:'INVALID_STATUS'},400);
    const rows = await c.env.DB.prepare(`SELECT r.id,r.invitee_id,u.username invitee_username,r.inviter_id,iu.username inviter_username,
      r.review_status,r.deposit_total,r.valid_turnover,r.ip_match_count,r.device_match_count,r.evidence_json,r.review_note,r.created_at
      FROM affiliate_review_cases r JOIN users u ON u.id=r.invitee_id JOIN users iu ON iu.id=r.inviter_id
      WHERE (?='ALL' OR r.review_status=?) ORDER BY CASE r.review_status WHEN 'PENDING' THEN 0 ELSE 1 END,r.created_at DESC LIMIT 200`)
      .bind(status,status).all();
    return c.json({reviews:rows.results||[]});
  });

  app.post('/api/admin/v10/affiliate/reviews/:id', async c => {
    const id = c.req.param('id');
    const body = await c.req.json<{decision?:string;note?:string}>().catch(()=>({}));
    const decision = String(body.decision||'').toUpperCase();
    if (!['APPROVE','REJECT'].includes(decision)) return c.json({error:'INVALID_DECISION'},400);
    const status = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    const caseRow = await c.env.DB.prepare('SELECT id,invitee_id,inviter_id,review_status FROM affiliate_review_cases WHERE id=?').bind(id).first<{id:string;invitee_id:string;inviter_id:string;review_status:string}>();
    if (!caseRow) return c.json({error:'REVIEW_NOT_FOUND'},404);
    if (caseRow.review_status !== 'PENDING') return c.json({error:'REVIEW_ALREADY_FINAL'},409);
    const now = nowIso();
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE affiliate_review_cases SET review_status=?,review_note=?,reviewed_at=?,updated_at=? WHERE id=? AND review_status=\'PENDING\'').bind(status,String(body.note||'').slice(0,500),now,now,id),
      c.env.DB.prepare('UPDATE affiliate_member_qualification SET qualification_status=?,updated_at=? WHERE user_id=? AND review_case_id=?').bind(status==='APPROVED'?'QUALIFIED':'REJECTED',now,caseRow.invitee_id,id)
    ]);
    return c.json({ok:true,status,reviewedAt:now});
  });

  app.get('/api/admin/v10/affiliate/monthly-preview', async c => {
    const month = c.req.query('month') || bkkMonth();
    if (!/^\d{4}-\d{2}$/.test(month)) return c.json({error:'INVALID_MONTH'},400);
    const rows = await c.env.DB.prepare(`SELECT b.inviter_id,iu.username inviter_username,b.invitee_id,u.username invitee_username,
      ROUND(SUM(g.bet_amount),2) valid_turnover,ROUND(SUM(g.bet_amount-g.payout_amount),2) net_loss
      FROM referral_bindings b JOIN affiliate_member_qualification q ON q.user_id=b.invitee_id AND q.qualification_status='QUALIFIED'
      JOIN users u ON u.id=b.invitee_id JOIN users iu ON iu.id=b.inviter_id JOIN game_records g ON g.user_id=b.invitee_id
      WHERE substr(datetime(g.created_at,'+7 hours'),1,7)=? GROUP BY b.inviter_id,b.invitee_id,u.username,iu.username`).bind(month).all<Record<string,unknown>>();
    const preview = (rows.results||[]).map(r=>{const turnover=money(r.valid_turnover),loss=Math.max(0,money(r.net_loss));const turnoverCommission=money(turnover*.02),lossCommission=money(loss*.35);return {...r,turnoverCommission,lossCommission,totalCommission:money(turnoverCommission+lossCommission)}});
    return c.json({month,policy:{turnoverRatePercent:2,netLossRatePercent:35,netLossFloor:0},count:preview.length,total:money(preview.reduce((s,r)=>s+r.totalCommission,0)),rows:preview});
  });
}

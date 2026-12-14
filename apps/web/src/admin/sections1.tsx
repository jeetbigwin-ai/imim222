import React, { useCallback, useEffect, useState } from 'react';
import { Api, Card, Empty, Field, Rec, Stat, Tag, errZh, fmt, newRequestId, useAction, when } from './ui';

type P = { api: Api; toast: (m: string, ok?: boolean) => void; go: (s: string) => void };

/* ---------------------------------------------------------------- 仪表盘 */
export const Dashboard: React.FC<P> = ({ api, go }) => {
  const [d, setD] = useState<Rec | null>(null);
  useEffect(() => { void api('/api/admin/v9/dashboard').then((r) => r.ok && setD(r.data)); }, [api]);
  if (!d) return <div style={{ color: 'var(--mut)' }}>加载中…</div>;
  const t = d.today as Rec; const series = d.series as Rec[]; const max = Math.max(1, ...series.map((x) => Number(x.bet)));
  const pl = Number(t.bet) - Number(t.payout);
  return (<>
    <div className="adm-grid">
      <Stat k="今日充值" v={`฿${fmt(t.depositAmount)}`} s={`${t.depositCount} 笔`} />
      <Stat k="今日提现" v={`฿${fmt(t.withdrawAmount)}`} s={`${t.withdrawCount} 笔`} />
      <Stat k="今日投注" v={`฿${fmt(t.bet)}`} s={`${t.betCount} 注 · ${t.players} 人`} />
      <Stat k="平台游戏盈亏" v={<span style={{ color: pl >= 0 ? 'var(--ok)' : 'var(--bad)' }}>฿{fmt(pl)}</span>} s={`派彩 ฿${fmt(t.payout)}`} />
      <Stat k="今日新会员" v={t.newUsers} s={`总会员 ${d.totals.users}`} />
      <Stat k="转盘派奖" v={`฿${fmt(t.wheelPaid)}`} />
      <Stat k="会员钱包总额" v={`฿${fmt(d.totals.walletAvailable)}`} s={`冻结 ฿${fmt(d.totals.walletFrozen)}`} />
      <Stat k="未领救援金" v={`฿${fmt(d.totals.rescueUnclaimedAmount)}`} s={`${d.totals.rescueUnclaimedCount} 人`} />
    </div>
    <Card title="待办">
      <div className="adm-row">
        <button className="adm-btn pri" onClick={() => go('deposits')}>待审充值 {d.totals.pendingDeposits}</button>
        <button className="adm-btn pri" onClick={() => go('withdrawals')}>待审提现 {d.totals.pendingWithdrawals}</button>
        <button className="adm-btn" onClick={() => go('risk')}>未处理风控 {d.totals.openRisk}</button>
      </div>
    </Card>
    <Card title="近7日投注额（฿）">
      <div className="adm-bars">{series.map((s) => <div key={String(s.day)}><span>{fmt(s.bet, 0)}</span><i style={{ height: `${(Number(s.bet) / max) * 85}%` }} /><span>{String(s.day).slice(5)}</span></div>)}</div>
    </Card>
  </>);
};

/* ---------------------------------------------------------------- 用户管理 */
export const Users: React.FC<P> = ({ api, toast }) => {
  const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [rows, setRows] = useState<Rec[]>([]); const [total, setTotal] = useState(0); const [page, setPage] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const load = useCallback(async () => { const r = await api(`/api/admin/v9/users?q=${encodeURIComponent(q)}&status=${status}&limit=30&offset=${page * 30}`); if (r.ok) { setRows(r.data.users); setTotal(r.data.total); } }, [api, q, status, page]);
  useEffect(() => { void load(); }, [load]);
  return (<>
    <Card>
      <div className="adm-row">
        <Field label="搜索（用户名/昵称/手机/ID）" grow={3}><input className="adm-in" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="输入关键字" /></Field>
        <Field label="状态"><select className="adm-sel" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}><option value="">全部</option><option value="ACTIVE">正常</option><option value="SUSPENDED">已封号</option></select></Field>
      </div>
      <div className="adm-scroll"><table className="adm-tbl"><thead><tr><th>用户名</th><th>昵称</th><th>VIP</th><th>余额</th><th>冻结</th><th>状态</th><th>注册时间</th><th /></tr></thead><tbody>
        {rows.length === 0 ? <Empty cols={8} /> : rows.map((u) => (
          <tr key={u.id}><td><b>{u.username}</b></td><td>{u.nickname || '-'}</td><td>VIP{u.vip_level}{Number(u.vip_manual) === 1 && <span className="adm-tag" style={{ marginLeft: 4 }}>锁定</span>}</td><td>฿{fmt(u.available_balance)}</td><td>฿{fmt(u.frozen_balance)}</td><td><Tag s={u.status} /></td><td>{when(u.created_at)}</td><td><button className="adm-btn" onClick={() => setSel(u.id)}>详情</button></td></tr>
        ))}
      </tbody></table></div>
      <div className="adm-row" style={{ marginTop: 10, alignItems: 'center' }}><button className="adm-btn" disabled={page === 0} onClick={() => setPage(page - 1)}>上一页</button><span style={{ color: 'var(--mut)' }}>第 {page + 1} 页 · 共 {total} 人</span><button className="adm-btn" disabled={(page + 1) * 30 >= total} onClick={() => setPage(page + 1)}>下一页</button></div>
    </Card>
    {sel && <UserDrawer id={sel} api={api} toast={toast} onClose={() => { setSel(null); void load(); }} />}
  </>);
};

const UserDrawer: React.FC<{ id: string; api: Api; toast: P['toast']; onClose: () => void }> = ({ id, api, toast, onClose }) => {
  const [d, setD] = useState<Rec | null>(null); const [tab, setTab] = useState('ledger');
  const [dir, setDir] = useState('CREDIT'); const [amt, setAmt] = useState(''); const [reason, setReason] = useState(''); const [reqId, setReqId] = useState(newRequestId());
  const [vip, setVip] = useState('0'); const { busy, run } = useAction(toast);
  const load = useCallback(async () => { const r = await api(`/api/admin/v9/users/${id}`); if (r.ok) { setD(r.data); setVip(String(r.data.user.vip_level)); } }, [api, id]);
  useEffect(() => { void load(); }, [load]);
  if (!d) return <div className="adm-drawer"><div>加载中…</div></div>;
  const u = d.user as Rec; const tot = d.totals as Rec;
  const act = (path: string, body: unknown, okMsg: string, after?: (data: Rec) => void) => run(async () => {
    const r = await api(path, { method: 'POST', body }); if (!r.ok) { toast(errZh(r.data.error), false); return; } toast(okMsg); after?.(r.data); await load();
  });
  return (
    <div className="adm-drawer" onClick={onClose}><div onClick={(e) => e.stopPropagation()}>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}><h2 style={{ margin: 0 }}>{u.username} <Tag s={u.status} /></h2><button className="adm-btn" onClick={onClose}>关闭</button></div>
      <div className="adm-grid" style={{ marginTop: 14 }}>
        <Stat k="可用余额" v={`฿${fmt(u.available_balance)}`} s={`冻结 ฿${fmt(u.frozen_balance)}`} />
        <Stat k="累计充值/提现" v={`฿${fmt(tot.deposits, 0)} / ฿${fmt(tot.withdrawals, 0)}`} />
        <Stat k="累计流水" v={`฿${fmt(tot.turnover, 0)}`} s={`会员输赢 ${fmt(Number(tot.payout) - Number(tot.turnover))}`} />
        <Stat k="VIP" v={`VIP${u.vip_level}`} s={Number(u.vip_manual) === 1 ? '手动锁定' : '按流水自动升级'} />
      </div>
      <Card title="资料"><div style={{ fontSize: 13, lineHeight: 1.9 }}>ID：{u.id}<br />昵称：{u.nickname || '-'} · 绑定姓名：{u.bound_name || '-'} · 手机：{u.phone || '-'}<br />注册：{when(u.created_at)}</div></Card>
      <Card title="余额调整（写入账本，需填原因）">
        <div className="adm-row">
          <Field label="方向"><select className="adm-sel" value={dir} onChange={(e) => setDir(e.target.value)}><option value="CREDIT">加款</option><option value="DEBIT">扣款</option></select></Field>
          <Field label="金额(THB)"><input className="adm-in" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} /></Field>
          <Field label="原因" grow={2}><input className="adm-in" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="例如：活动补偿 / 误派追回" /></Field>
          <button className="adm-btn pri" disabled={busy} onClick={() => { if (!window.confirm(`确认${dir === 'CREDIT' ? '加款' : '扣款'} ฿${amt} ？`)) return; void act(`/api/admin/v9/users/${id}/adjust-balance`, { direction: dir, amount: Number(amt), reason, requestId: reqId }, '余额已调整', () => { setAmt(''); setReason(''); setReqId(newRequestId()); }); }}>提交</button>
        </div>
      </Card>
      <Card title="账号操作">
        <div className="adm-row" style={{ alignItems: 'center' }}>
          <Field label="VIP等级（手动锁定）"><select className="adm-sel" value={vip} onChange={(e) => setVip(e.target.value)}>{[0, 1, 2, 3, 4, 5].map((l) => <option key={l} value={l}>VIP{l}</option>)}</select></Field>
          <button className="adm-btn" disabled={busy} onClick={() => void act(`/api/admin/v9/users/${id}/vip`, { level: Number(vip) }, 'VIP 已设置')}>设置</button>
          <button className="adm-btn" disabled={busy} onClick={() => void act(`/api/admin/v9/users/${id}/vip`, { level: null }, '已恢复自动升级')}>恢复自动</button>
          <button className={`adm-btn ${u.status === 'ACTIVE' ? 'bad' : 'ok'}`} disabled={busy} onClick={() => run(async () => { const r = await api(`/api/admin/users/${id}`, { method: 'PATCH', body: { status: u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' } }); if (!r.ok) { toast(errZh(r.data.error), false); return; } toast('状态已更新'); await load(); })}>{u.status === 'ACTIVE' ? '封号' : '解封'}</button>
          <button className="adm-btn" disabled={busy} onClick={() => void act(`/api/admin/v9/users/${id}/kick`, {}, '已强制下线')}>强制下线</button>
          <button className="adm-btn" disabled={busy} onClick={() => { if (window.confirm('重置后将生成新的随机登录密码，并使该用户下线。继续？')) void act(`/api/admin/v9/users/${id}/reset-password`, {}, '密码已重置', (data) => window.prompt('新登录密码（请告知用户，仅显示一次）', String(data.password))); }}>重置登录密码</button>
        </div>
      </Card>
      <div className="adm-row">{[['ledger', '账本流水'], ['deposits', '充值'], ['withdrawals', '提现'], ['bets', '投注'], ['banks', '收款账户'], ['wheel', '转盘']].map(([k, n]) => <button key={k} className={`adm-btn ${tab === k ? 'pri' : ''}`} onClick={() => setTab(k)}>{n}</button>)}</div>
      <div className="adm-scroll"><table className="adm-tbl"><tbody>
        {tab === 'ledger' && (d.ledger as Rec[]).map((x, i) => <tr key={i}><td>{when(x.created_at)}</td><td>{x.entry_type}</td><td>฿{fmt(x.amount)}</td><td>余额 ฿{fmt(x.balance_after)}</td><td>{x.remark}</td></tr>)}
        {tab === 'deposits' && (d.deposits as Rec[]).map((x) => <tr key={x.order_no}><td>{x.order_no}</td><td>฿{fmt(x.requested_amount)}</td><td><Tag s={x.status} /></td><td>{when(x.created_at)}</td></tr>)}
        {tab === 'withdrawals' && (d.withdrawals as Rec[]).map((x) => <tr key={x.order_no}><td>{x.order_no}</td><td>฿{fmt(x.amount)}</td><td><Tag s={x.status} /></td><td>{when(x.created_at)}</td></tr>)}
        {tab === 'bets' && (d.bets as Rec[]).map((x, i) => <tr key={i}><td>{when(x.created_at)}</td><td>投注 ฿{fmt(x.bet_amount)}</td><td>派彩 ฿{fmt(x.payout_amount)}</td><td>{Number(x.net_result) >= 0 ? '赢' : '输'} ฿{fmt(Math.abs(x.net_result))}</td></tr>)}
        {tab === 'banks' && (d.banks as Rec[]).map((x, i) => <tr key={i}><td>{x.bank_or_wallet_name}</td><td>{x.account_number}</td><td>{x.account_holder_name}</td><td>{Number(x.is_default) ? '默认' : ''}</td></tr>)}
        {tab === 'wheel' && (d.wheel as Rec[]).map((x, i) => <tr key={i}><td>{x.day_bkk}</td><td>{x.prize_key === 'NONE' ? '谢谢参与' : `฿${fmt(x.amount)}`}</td><td><Tag s={x.status === 'PAID' ? 'PAID' : 'PENDING'} /></td></tr>)}
      </tbody></table></div>
    </div></div>
  );
};

/* ---------------------------------------------------------------- 充值/提现审核 */
export const Orders: React.FC<P & { kind: 'deposit' | 'withdrawal'; data: Rec[]; reload: () => void }> = ({ api, toast, kind, data, reload }) => {
  const { busy, run } = useAction(toast);
  const review = (no: string, decision: 'APPROVE' | 'REJECT', refundOnReject = true) => {
    const reason = decision === 'REJECT' ? window.prompt(refundOnReject ? '驳回原因（会通知用户）' : '不退款驳回原因（必填，资金将保持冻结）', '') : window.prompt('备注（可选）', '');
    if (reason === null) return;
    return run(async () => {
      const body = kind === 'deposit' ? { decision, remark: reason } : { decision, reason, refundOnReject };
      const r = await api(`/api/admin/${kind === 'deposit' ? 'deposits' : 'withdrawals'}/${no}/review`, { method: 'POST', body });
      if (!r.ok) { toast(errZh(r.data.error), false); return; } toast(decision === 'APPROVE' ? '已通过' : '已驳回'); reload();
    });
  };
  const pend = kind === 'deposit' ? 'PENDING_MANUAL_REVIEW' : 'PENDING_REVIEW';
  return (
    <Card title={kind === 'deposit' ? '充值订单（最近30条）' : '提现订单（最近30条）'}>
      <div className="adm-scroll"><table className="adm-tbl"><thead><tr><th>订单号</th><th>金额</th>{kind === 'deposit' ? <><th>实付(含尾数)</th><th>付款人</th><th>凭证</th></> : <><th>收款账户</th></>}<th>状态</th><th>时间</th><th>操作</th></tr></thead><tbody>
        {data.length === 0 ? <Empty cols={8} /> : data.map((o) => (
          <tr key={o.order_no}><td>{o.order_no}</td><td>฿{fmt(kind === 'deposit' ? o.requested_amount : o.amount)}</td>
            {kind === 'deposit' ? <><td>฿{fmt(o.payable_amount)}</td><td>{o.payer_name}</td><td>{o.tx_hash_or_ref || '-'}</td></> : <td>{o.bank_or_wallet_name} {o.account_number}<br /><span style={{ color: 'var(--mut)' }}>{o.account_holder_name}</span></td>}
            <td><Tag s={o.status} /></td><td>{when(o.created_at)}</td>
            <td>{o.status === pend ? <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><button className="adm-btn ok" disabled={busy} onClick={() => void review(o.order_no, 'APPROVE')}>{kind === 'deposit' ? '通过入账' : '确认已打款'}</button><button className="adm-btn bad" disabled={busy} onClick={() => void review(o.order_no, 'REJECT', true)}>{kind === 'deposit' ? '拒绝' : '驳回退款'}</button>{kind === 'withdrawal' && <button className="adm-btn bad" disabled={busy} onClick={() => void review(o.order_no, 'REJECT', false)}>驳回不退款</button>}</div> : '-'}</td></tr>
        ))}
      </tbody></table></div>
    </Card>
  );
};

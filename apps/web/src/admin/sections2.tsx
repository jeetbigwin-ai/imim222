import React, { useCallback, useEffect, useState } from 'react';
import { Api, Card, Empty, Field, Rec, Stat, Tag, errZh, fmt, newRequestId, useAction, when } from './ui';

type P = { api: Api; toast: (m: string, ok?: boolean) => void };

/* ---------------------------------------------------------------- 救援亏损 */
export const Rescue: React.FC<P> = ({ api, toast }) => {
  const [d, setD] = useState<Rec | null>(null); const [tiers, setTiers] = useState<Array<{ min: string; max: string; rate: string }>>([]);
  const [date, setDate] = useState(''); const { busy, run } = useAction(toast);
  const load = useCallback(async () => { const r = await api('/api/admin/v9/rescue'); if (r.ok) { setD(r.data); setTiers((r.data.tiers as Rec[]).map((t) => ({ min: String(t.min_loss), max: t.max_loss === null ? '' : String(t.max_loss), rate: String(t.rate_percent) }))); } }, [api]);
  useEffect(() => { void load(); }, [load]);
  if (!d) return <div style={{ color: 'var(--mut)' }}>加载中…</div>;
  const upd = (i: number, k: 'min' | 'max' | 'rate', v: string) => setTiers((t) => t.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const save = () => run(async () => {
    const r = await api('/api/admin/v9/rescue/tiers', { method: 'PUT', body: { tiers: tiers.map((t) => ({ minLoss: Number(t.min), maxLoss: t.max.trim() === '' ? null : Number(t.max), ratePercent: Number(t.rate) })) } });
    if (!r.ok) { toast(errZh(r.data.error), false); return; } toast('5档比例已保存，下一次 00:00 派发生效'); await load();
  });
  return (<>
    <Card title="救援亏损 · 统一比例（5档阶梯）" right={<button className={`adm-btn ${d.enabled ? 'ok' : 'bad'}`} disabled={busy} onClick={() => run(async () => { const r = await api('/api/admin/rewards/loss-return/enabled', { method: 'PUT', body: { enabled: !d.enabled } }); if (!r.ok) { toast(errZh(r.data.error), false); return; } toast(d.enabled ? '活动已关闭' : '活动已开启'); await load(); })}>{d.enabled ? '活动开启中（点击关闭）' : '活动已关闭（点击开启）'}</button>}>
      <div style={{ color: 'var(--mut)', fontSize: 13, marginBottom: 10 }}>按会员「当日游戏净亏损」（投注 − 派彩，泰国时间自然日）对应档位比例计算；次日 <b>00:00</b> 自动派发，会员登录时弹出动画通知并跳转领取页。所有会员共用同一张比例表。</div>
      <div className="adm-scroll"><table className="adm-tbl"><thead><tr><th>档位</th><th>净亏损下限(฿)</th><th>净亏损上限(฿，第5档留空)</th><th>返还比例(%)</th></tr></thead><tbody>
        {tiers.map((t, i) => (<tr key={i}><td><b>第{i + 1}档</b></td>
          <td><input className="adm-in" inputMode="decimal" value={t.min} onChange={(e) => upd(i, 'min', e.target.value)} /></td>
          <td><input className="adm-in" inputMode="decimal" value={t.max} disabled={i === 4} placeholder={i === 4 ? '无上限' : ''} onChange={(e) => upd(i, 'max', e.target.value)} /></td>
          <td><input className="adm-in" inputMode="decimal" value={t.rate} onChange={(e) => upd(i, 'rate', e.target.value)} /></td></tr>))}
      </tbody></table></div>
      <div className="adm-row" style={{ marginTop: 12 }}><button className="adm-btn pri" disabled={busy} onClick={() => void save()}>保存5档比例</button></div>
    </Card>
    <Card title="手动补发（仅限已结束的日期；已派发的日期不会重复发）">
      <div className="adm-row"><Field label="日期（泰国时间）"><input className="adm-in" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <button className="adm-btn" disabled={busy || !date} onClick={() => run(async () => { const r = await api('/api/admin/rewards/run', { method: 'POST', body: { rewardType: 'LOSS_RETURN', cycleDate: date } }); if (!r.ok) { toast(errZh(r.data.error), false); return; } toast(r.data.skipped ? `已跳过：${r.data.reason}` : `已派发 ${r.data.created} 人`); await load(); })}>执行派发</button></div>
    </Card>
    <Card title="近14日派发统计"><div className="adm-scroll"><table className="adm-tbl"><thead><tr><th>日期</th><th>人数</th><th>金额(฿)</th><th>已领取</th></tr></thead><tbody>
      {(d.stats as Rec[]).length === 0 ? <Empty cols={4} /> : (d.stats as Rec[]).map((s) => <tr key={s.cycle_date}><td>{s.cycle_date}</td><td>{s.n}</td><td>{fmt(s.total)}</td><td>{s.claimed}/{s.n}</td></tr>)}</tbody></table></div></Card>
  </>);
};

/* ---------------------------------------------------------------- 转盘 */
const PRIZES = [['P8', '฿8'], ['P18', '฿18'], ['P38', '฿38'], ['P88', '฿88'], ['P188', '฿188'], ['P588', '฿588'], ['NONE', '谢谢参与']] as const;
const AMT: Record<string, number> = { P8: 8, P18: 18, P38: 38, P88: 88, P188: 188, P588: 588, NONE: 0 };
export const Wheel: React.FC<P> = ({ api, toast }) => {
  const [d, setD] = useState<Rec | null>(null); const [w, setW] = useState<Record<number, Record<string, string>>>({}); const [set, setSet] = useState<Rec>({}); const { busy, run } = useAction(toast);
  const load = useCallback(async () => {
    const r = await api('/api/admin/v9/wheel'); if (!r.ok) return; setD(r.data); setSet(r.data.settings);
    const m: Record<number, Record<string, string>> = {}; for (let l = 0; l <= 5; l++) m[l] = {};
    for (const x of r.data.weights as Rec[]) m[x.vip_level][x.prize_key] = String(x.weight); setW(m);
  }, [api]);
  useEffect(() => { void load(); }, [load]);
  if (!d) return <div style={{ color: 'var(--mut)' }}>加载中…</div>;
  const totalOf = (l: number) => PRIZES.reduce((s, [k]) => s + Math.max(0, Number(w[l]?.[k] || 0)), 0);
  const evOf = (l: number) => { const t = totalOf(l); return t ? PRIZES.reduce((s, [k]) => s + (Number(w[l]?.[k] || 0) / t) * AMT[k], 0) : 0; };
  return (<>
    <div className="adm-grid"><Stat k="今日抽奖次数" v={d.today?.n ?? 0} /><Stat k="今日派奖" v={`฿${fmt(d.today?.paid)}`} /></div>
    <Card title="转盘设置" right={<button className={`adm-btn ${set.enabled ? 'ok' : 'bad'}`} onClick={() => setSet({ ...set, enabled: !set.enabled })}>{set.enabled ? '已开启' : '已关闭'}</button>}>
      <div className="adm-row">
        <Field label="充值：每满多少泰铢 = 1次（昨日充值）"><input className="adm-in" value={set.depositUnit} onChange={(e) => setSet({ ...set, depositUnit: e.target.value })} /></Field>
        <Field label="流水：每满多少泰铢 = 1次（昨日流水）"><input className="adm-in" value={set.turnoverUnit} onChange={(e) => setSet({ ...set, turnoverUnit: e.target.value })} /></Field>
        <Field label="单渠道每日次数上限"><input className="adm-in" value={set.channelCap} onChange={(e) => setSet({ ...set, channelCap: e.target.value })} /></Field>
        <button className="adm-btn pri" disabled={busy} onClick={() => run(async () => { const r = await api('/api/admin/v9/wheel/settings', { method: 'PUT', body: { enabled: set.enabled, depositUnit: Number(set.depositUnit), turnoverUnit: Number(set.turnoverUnit), channelCap: Number(set.channelCap) } }); if (!r.ok) { toast(errZh(r.data.error), false); return; } toast('转盘设置已保存'); await load(); })}>保存设置</button>
      </div>
      <div style={{ color: 'var(--mut)', fontSize: 12 }}>三个领取渠道：① VIP等级每日次数（VIP0=1次 … VIP5=6次，在「VIP管理」配置） ② 昨日充值 ③ 昨日流水；会员在转盘页逐渠道领取，当日有效，次日清零。</div>
    </Card>
    <Card title="各VIP等级中奖权重（整数，按比例；VIP0 默认谢谢参与 99.99%）">
      <div className="adm-scroll"><table className="adm-tbl"><thead><tr><th>等级</th>{PRIZES.map(([k, n]) => <th key={k}>{n}</th>)}<th>总权重</th><th>每次期望(฿)</th><th /></tr></thead><tbody>
        {[0, 1, 2, 3, 4, 5].map((l) => (<tr key={l}><td><b>VIP{l}</b></td>
          {PRIZES.map(([k]) => (<td key={k} style={{ minWidth: 86 }}><input className="adm-in" inputMode="numeric" value={w[l]?.[k] ?? ''} onChange={(e) => setW({ ...w, [l]: { ...w[l], [k]: e.target.value.replace(/\D/g, '') } })} /><div className="adm-pct">{totalOf(l) ? ((Number(w[l]?.[k] || 0) / totalOf(l)) * 100).toFixed(2) : '0.00'}%</div></td>))}
          <td>{totalOf(l)}</td><td>{evOf(l).toFixed(3)}</td>
          <td><button className="adm-btn" disabled={busy} onClick={() => run(async () => { const r = await api(`/api/admin/v9/wheel/weights/${l}`, { method: 'PUT', body: { weights: Object.fromEntries(PRIZES.map(([k]) => [k, Number(w[l]?.[k] || 0)])) } }); if (!r.ok) { toast(errZh(r.data.error), false); return; } toast(`VIP${l} 权重已保存`); })}>保存</button></td></tr>))}
      </tbody></table></div>
    </Card>
    <Card title="最近抽奖记录"><div className="adm-scroll"><table className="adm-tbl"><thead><tr><th>时间</th><th>用户</th><th>VIP</th><th>结果</th><th>状态</th></tr></thead><tbody>
      {(d.recent as Rec[]).length === 0 ? <Empty cols={5} /> : (d.recent as Rec[]).map((s) => <tr key={s.id}><td>{when(s.created_at)}</td><td>{s.username}</td><td>VIP{s.vip_level}</td><td>{s.prize_key === 'NONE' ? '谢谢参与' : `฿${fmt(s.amount)}`}</td><td><Tag s={s.status === 'PAID' ? 'PAID' : 'PENDING'} /></td></tr>)}</tbody></table></div></Card>
  </>);
};

/* ---------------------------------------------------------------- VIP */
export const Vip: React.FC<P> = ({ api, toast }) => {
  const [d, setD] = useState<Rec | null>(null); const [rows, setRows] = useState<Rec[]>([]); const { busy, run } = useAction(toast);
  const load = useCallback(async () => { const r = await api('/api/admin/v9/vip'); if (r.ok) { setD(r.data); setRows((r.data.levels as Rec[]).map((l) => ({ ...l }))); } }, [api]);
  useEffect(() => { void load(); }, [load]);
  if (!d) return <div style={{ color: 'var(--mut)' }}>加载中…</div>;
  const upd = (i: number, k: string, v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const dist = Object.fromEntries((d.distribution as Rec[]).map((x) => [x.vip_level, x.n]));
  return (
    <Card title="VIP 等级（仅两项权益：每周红包 + 每日转盘次数）" right={<button className={`adm-btn ${d.weeklyEnabled ? 'ok' : 'bad'}`} onClick={() => run(async () => { const r = await api('/api/admin/v9/vip', { method: 'PUT', body: { weeklyEnabled: !d.weeklyEnabled } }); if (r.ok) { toast('已更新'); await load(); } })}>周红包{d.weeklyEnabled ? '已开启' : '已关闭'}</button>}>
      <div style={{ color: 'var(--mut)', fontSize: 13, marginBottom: 10 }}>等级按「累计投注流水」自动升级（只升不降）。管理员在用户详情里手动设置等级后，该用户将被锁定，不再自动升级。</div>
      <div className="adm-scroll"><table className="adm-tbl"><thead><tr><th>等级</th><th>名称</th><th>累计流水门槛(฿)</th><th>周红包(฿)</th><th>每日转盘次数</th><th>人数</th></tr></thead><tbody>
        {rows.map((l, i) => (<tr key={l.level}><td><b>VIP{l.level}</b></td>
          <td><input className="adm-in" value={l.title} onChange={(e) => upd(i, 'title', e.target.value)} /></td>
          <td><input className="adm-in" disabled={i === 0} value={l.required_turnover} onChange={(e) => upd(i, 'required_turnover', e.target.value)} /></td>
          <td><input className="adm-in" disabled={i === 0} value={l.weekly_bonus} onChange={(e) => upd(i, 'weekly_bonus', e.target.value)} /></td>
          <td><input className="adm-in" value={l.daily_spins} onChange={(e) => upd(i, 'daily_spins', e.target.value)} /></td><td>{dist[l.level] || 0}</td></tr>))}
      </tbody></table></div>
      <div className="adm-row" style={{ marginTop: 12 }}><button className="adm-btn pri" disabled={busy} onClick={() => run(async () => {
        const r = await api('/api/admin/v9/vip', { method: 'PUT', body: { levels: rows.map((l) => ({ level: l.level, title: l.title, requiredTurnover: Number(l.required_turnover), weeklyBonus: Number(l.weekly_bonus), dailySpins: Number(l.daily_spins) })) } });
        if (!r.ok) { toast(errZh(r.data.error), false); return; } toast('VIP 配置已保存'); await load(); })}>保存 VIP 配置</button></div>
    </Card>
  );
};

/* ---------------------------------------------------------------- 奖励派发 */
export const Rewards: React.FC<P & { jobs: Rec[] }> = ({ api, toast, jobs }) => {
  const [mode, setMode] = useState('SINGLE'); const [uid, setUid] = useState(''); const [amt, setAmt] = useState(''); const [name, setName] = useState(''); const [remark, setRemark] = useState(''); const [rid, setRid] = useState(newRequestId()); const { busy, run } = useAction(toast);
  return (<>
    <Card title="手动派发奖励（会员需在奖励中心点击领取）">
      <div className="adm-row">
        <Field label="发放对象"><select className="adm-sel" value={mode} onChange={(e) => setMode(e.target.value)}><option value="SINGLE">指定用户</option><option value="ALL">全部正常会员</option></select></Field>
        {mode === 'SINGLE' && <Field label="用户ID（在用户详情中复制）" grow={2}><input className="adm-in" value={uid} onChange={(e) => setUid(e.target.value)} /></Field>}
        <Field label="金额(฿)"><input className="adm-in" value={amt} onChange={(e) => setAmt(e.target.value)} /></Field>
      </div>
      <div className="adm-row"><Field label="奖励名称（会员可见，请用泰语）" grow={2}><input className="adm-in" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="เช่น โบนัสพิเศษสุดสัปดาห์" /></Field><Field label="备注（泰语，可选）" grow={2}><input className="adm-in" value={remark} onChange={(e) => setRemark(e.target.value)} /></Field></div>
      <button className="adm-btn pri" disabled={busy} onClick={() => { if (mode === 'ALL' && !window.confirm('确定向全部正常会员发放？')) return; void run(async () => {
        const r = await api('/api/admin/rewards/dispatch', { method: 'POST', body: { requestId: rid, recipientMode: mode, rewardType: 'ACTIVITY', userId: uid, amount: Number(amt), rewardName: name, remark } });
        if (!r.ok) { toast(errZh(r.data.error), false); return; } toast(`已发放 ${r.data.createdCount} 人`); setRid(newRequestId()); }); }}>确认发放</button>
    </Card>
    <Card title="定时任务记录"><div className="adm-scroll"><table className="adm-tbl"><tbody>{jobs.length === 0 ? <Empty cols={4} /> : jobs.map((j) => <tr key={j.id}><td>{j.reward_type}</td><td>{j.cycle_date}</td><td>{zhJob(j.status)}</td><td>{when(j.started_at)}</td></tr>)}</tbody></table></div></Card>
  </>);
};
const zhJob = (s: string) => ({ COMPLETED: '已完成', RUNNING: '运行中', FAILED: '失败' } as Record<string, string>)[s] || s;

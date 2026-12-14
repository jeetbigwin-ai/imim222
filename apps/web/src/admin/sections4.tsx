import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Api, Card, Empty, Field, Rec, Stat, Tag, errZh, fmt, useAction, when } from './ui';

type P = { api: Api; toast: (m: string, ok?: boolean) => void };

/* ---------------------------------------------------------------- 对账 */
export const Reconcile: React.FC<P> = ({ api, toast }) => {
  const [d, setD] = useState<Rec | null>(null); const { busy, run } = useAction(toast);
  const load = useCallback(() => run(async () => { const r = await api('/api/admin/v10/reconcile'); if (!r.ok) { toast(errZh(r.data.error), false); return; } setD(r.data); }), [api, run, toast]);
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const LABEL: Record<string, string> = { walletMismatch: '钱包余额与账本末笔不一致', negative: '出现负余额', frozenMismatch: '冻结金额与待处理提现不一致', stuckRounds: '超过5分钟未结算的游戏回合', roundsWithoutBet: '已结算回合缺少下注账本', stuckWithdrawals: '卡在“创建中”的提现单', approvedDepositNoLedger: '已通过充值但无入账账本', paidWithdrawNoSettle: '已打款提现但无结算账本' };
  return (<>
    <Card title="资金对账" right={<button className="adm-btn pri" disabled={busy} onClick={() => void load()}>{busy ? '检查中…' : '重新检查'}</button>}>
      {!d ? <div style={{ color: 'var(--mut)' }}>加载中…</div> : (<>
        <div className="adm-grid"><Stat k="结果" v={<Tag s={d.ok ? 'ACTIVE' : 'SUSPENDED'} />} s={d.ok ? '账本与钱包完全一致' : `${d.issueCount} 项异常`} /><Stat k="钱包数" v={d.totals?.wallets ?? 0} /><Stat k="可用余额合计" v={`฿${fmt(d.totals?.available)}`} /><Stat k="冻结合计" v={`฿${fmt(d.totals?.frozen)}`} /></div>
        <div style={{ color: 'var(--mut)', fontSize: 12, margin: '8px 0' }}>检查时间：{when(d.checkedAt)}。账本逐笔记录 before/after，钱包总额必须等于最后一笔账本的 after。</div>
        {Object.entries(d.issues as Record<string, Rec[]>).map(([k, rows]) => (<div key={k} style={{ marginTop: 10 }}><b>{LABEL[k] || k}</b> <Tag s={rows.length ? 'REJECTED' : 'APPROVED'} /> {rows.length > 0 && <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, background: 'var(--bg2, #0003)', padding: 8, borderRadius: 8 }}>{JSON.stringify(rows.slice(0, 20), null, 1)}</pre>}</div>))}
      </>)}
    </Card>
  </>);
};

/* ---------------------------------------------------------------- 游戏包 */
export const GamePackages: React.FC<P> = ({ api, toast }) => {
  const [rows, setRows] = useState<Rec[]>([]); const [issues, setIssues] = useState<Rec[]>([]); const { busy, run } = useAction(toast); const file = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => { const r = await api('/api/admin/v10/game-packages'); if (r.ok) setRows((r.data.packages as Rec[]) || []); }, [api]);
  useEffect(() => { void load(); }, [load]);
  const upload = () => run(async () => {
    const f = file.current?.files?.[0]; if (!f) { toast('请选择 ZIP 文件', false); return; }
    if (f.size > 15 * 1024 * 1024) { toast('ZIP 不能超过 15MB', false); return; }
    const buf = new Uint8Array(await f.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    const r = await api('/api/admin/v10/game-packages', { method: 'POST', body: { zipBase64: btoa(bin) } });
    if (!r.ok) { setIssues((r.data.issues as Rec[]) || []); toast(errZh(r.data.error), false); return; }
    setIssues([]); toast(`校验通过：${r.data.gameCode}@${r.data.version}（${r.data.files} 个文件，理论RTP ${r.data.rtpPercent}%）`); if (file.current) file.current.value = ''; void load();
  });
  const act = (label: string, path: string, method = 'POST') => run(async () => { if (!window.confirm(`确认${label}？`)) return; const r = await api(path, { method }); if (!r.ok) { toast(errZh(r.data.error), false); return; } toast(`${label}成功`); void load(); });
  return (<>
    <Card title="上传游戏包（ZIP）">
      <div style={{ color: 'var(--mut)', fontSize: 13, marginBottom: 8 }}>ZIP 根目录需含 manifest.json（gameCode / version / categoryCode / entrypoint / loader=DOWIN GAMING）与 math.json（line-v1 结算配置）。系统自动检查：路径安全、文件类型、内联脚本、eval、外部请求、密钥特征、数学配置与 RTP(80–100%)。已发布版本不可覆盖，发布新版本即升级，重新发布旧版本即回滚。</div>
      <div className="adm-row"><input ref={file} type="file" accept=".zip,application/zip" className="adm-in" /><button className="adm-btn pri" disabled={busy} onClick={upload}>上传并校验</button></div>
      {issues.length > 0 && <div style={{ marginTop: 10 }}>{issues.map((i, n) => <div key={n} style={{ color: '#ff7a7a', fontSize: 13 }}>✗ {i.code}{i.file ? ` · ${i.file}` : ''}{i.detail ? ` · ${i.detail}` : ''}</div>)}</div>}
    </Card>
    <Card title="游戏包版本"><div className="adm-scroll"><table className="adm-tbl"><thead><tr><th>游戏代码</th><th>版本</th><th>状态</th><th>文件</th><th>SHA-256</th><th>上传时间</th><th /></tr></thead><tbody>
      {rows.length === 0 ? <Empty cols={7} /> : rows.map((r) => (<tr key={String(r.id)}><td>{r.game_code}</td><td>{r.version}</td><td><Tag s={r.status === 'UPLOADED' ? 'PENDING' : r.status === 'PUBLISHED' ? 'PUBLISHED' : 'ARCHIVED'} /></td><td>{r.file_count}</td><td style={{ fontFamily: 'monospace', fontSize: 11 }}>{String(r.sha256).slice(0, 12)}…</td><td>{when(r.uploaded_at)}</td>
        <td style={{ whiteSpace: 'nowrap' }}>{r.status !== 'PUBLISHED' && <button className="adm-btn pri" disabled={busy} onClick={() => act(r.status === 'ARCHIVED' ? '回滚到此版本' : '发布', `/api/admin/v10/game-packages/${r.game_code}/${r.version}/publish`)}>{r.status === 'ARCHIVED' ? '回滚' : '发布'}</button>} {r.status === 'UPLOADED' && <button className="adm-btn bad" disabled={busy} onClick={() => act('删除', `/api/admin/v10/game-packages/${r.game_code}/${r.version}`, 'DELETE')}>删除</button>}</td></tr>))}
    </tbody></table></div></Card>
  </>);
};

/* ---------------------------------------------------------------- 邀请与佣金 */
export const Referral: React.FC<P> = ({ api, toast }) => {
  const [d, setD] = useState<Rec | null>(null); const { busy, run } = useAction(toast); const [rate, setRate] = useState(''); const [minLoss, setMinLoss] = useState(''); const [day, setDay] = useState('');
  const load = useCallback(async () => { const r = await api('/api/admin/v10/referral'); if (r.ok) { setD(r.data); setRate(String(r.data.settings?.referral_commission_rate_percent ?? '0')); setMinLoss(String(r.data.settings?.referral_min_daily_net_loss ?? '100')); } }, [api]);
  useEffect(() => { void load(); }, [load]);
  if (!d) return <div style={{ color: 'var(--mut)' }}>加载中…</div>;
  const enabled = d.settings?.referral_enabled === '1';
  const save = (body: Rec) => run(async () => { const r = await api('/api/admin/v10/referral', { method: 'PUT', body }); if (!r.ok) { toast(errZh(r.data.error), false); return; } toast('已保存'); void load(); });
  return (<>
    <Card title="邀请佣金设置" right={<Tag s={enabled ? 'ACTIVE' : 'SUSPENDED'} />}>
      <div style={{ color: 'var(--mut)', fontSize: 13, marginBottom: 8 }}>规则：邀请人每日获得被邀请人“当日净输额（投注−派彩）”× 佣金比例，净输额需达到下限；按泰国时间日结，同一被邀请人同一天只结算一次（幂等），入账写入账本并可对账。默认关闭，待运营确认政策后再开启。</div>
      <div className="adm-row"><Field label="佣金比例(%)"><input className="adm-in" value={rate} onChange={(e) => setRate(e.target.value)} /></Field><Field label="当日净输额下限(THB)"><input className="adm-in" value={minLoss} onChange={(e) => setMinLoss(e.target.value)} /></Field>
        <button className="adm-btn pri" disabled={busy} onClick={() => save({ ratePercent: Number(rate), minDailyNetLoss: Number(minLoss) })}>保存参数</button>
        <button className={`adm-btn ${enabled ? 'bad' : 'pri'}`} disabled={busy} onClick={() => { if (window.confirm(enabled ? '确认关闭邀请佣金？' : '确认开启邀请佣金？开启后每日 00:00(泰国) 自动结算')) void save({ enabled: !enabled }); }}>{enabled ? '关闭功能' : '开启功能'}</button></div>
    </Card>
    <Card title="手动结算/补发"><div className="adm-row"><Field label="结算日期（已结束的泰国日期）"><input className="adm-in" type="date" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
      <button className="adm-btn pri" disabled={busy || !day} onClick={() => run(async () => { const r = await api('/api/admin/v10/referral/run', { method: 'POST', body: { day } }); if (!r.ok) { toast(errZh(r.data.error), false); return; } toast(`已发放 ${r.data.paid} 笔，共 ฿${fmt(r.data.total)}`); void load(); })}>结算</button></div></Card>
    <Card title="邀请排行"><div className="adm-grid"><Stat k="绑定关系" v={d.totals?.bindings ?? 0} /><Stat k="累计佣金" v={`฿${fmt(d.totals?.paid)}`} /></div>
      <div className="adm-scroll"><table className="adm-tbl"><thead><tr><th>邀请人</th><th>邀请人数</th><th>累计佣金</th></tr></thead><tbody>{(d.top as Rec[]).length === 0 ? <Empty cols={3} /> : (d.top as Rec[]).map((t) => <tr key={String(t.inviter_id)}><td>{t.username}</td><td>{t.invitees}</td><td>฿{fmt(t.commission)}</td></tr>)}</tbody></table></div></Card>
  </>);
};

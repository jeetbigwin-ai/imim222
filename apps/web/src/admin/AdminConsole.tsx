import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './admin.css';
import { Api, Rec, errZh } from './ui';
import { Dashboard, Orders, Users } from './sections1';
import { Rescue, Rewards, Vip, Wheel } from './sections2';
import { Bot, Content, Finance, Games, Logs, Payment, Risk, Thaipay } from './sections3';
import { GamePackages, Reconcile, Referral } from './sections4';
import { AffiliateReview } from './AffiliateReview';
import { Feedback } from './Feedback';

const TOKEN_KEY = 'chanad_admin_token_v14';
const NAV: Array<[string, string]> = [
  ['dashboard', '📊 仪表盘'], ['users', '👥 用户管理'], ['deposits', '💰 充值审核'], ['withdrawals', '🏧 提现审核'], ['finance', '📈 财务日报'],
  ['rescue', '🛟 救援亏损'], ['wheel', '🎡 幸运转盘'], ['vip', '👑 VIP管理'], ['rewards', '🎁 奖励派发'], ['content', '📣 公告与活动'],
  ['games', '🎰 游戏管理'], ['packages', '📦 游戏包发布'], ['thaipay', '💠 THAIPAY'], ['reconcile', '🧮 资金对账'], ['referral', '🤝 邀请佣金'], ['affiliate-review', '🛡️ 代理风控复核'], ['payment', '💳 支付与客服'], ['feedback', '📝 意见反馈'], ['risk', '🛡️ 风控中心'], ['bot', '🤖 Telegram机器人'], ['logs', '📜 审计日志']
];

export const AdminConsole: React.FC = () => {
  const [token, setToken] = useState<string | null>(() => { try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; } });
  const [pwd, setPwd] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [sec, setSec] = useState('dashboard'); const [data, setData] = useState<Rec | null>(null);
  const [toastState, setToastState] = useState<{ m: string; ok: boolean } | null>(null);
  const timer = useRef<number | null>(null);
  const toast = useCallback((m: string, ok = true) => { setToastState({ m, ok }); if (timer.current) window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setToastState(null), 3200); }, []);

  const logout = useCallback(() => { try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } setToken(null); setData(null); setPwd(''); }, []);
  const api: Api = useCallback(async (path, init) => {
    const res = await fetch(path, { method: init?.method || 'GET', headers: { ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: init?.body !== undefined ? JSON.stringify(init.body) : undefined });
    let json: any = {}; try { json = await res.json(); } catch { /* empty */ } // eslint-disable-line @typescript-eslint/no-explicit-any
    if (res.status === 401 && token && path !== '/api/admin/auth/login') { logout(); toast('登录已失效，请重新登录', false); }
    return { ok: res.ok, status: res.status, data: json };
  }, [token, logout, toast]);

  const reload = useCallback(async () => { if (!token) return; const r = await api('/api/admin/overview'); if (r.ok) setData(r.data); }, [api, token]);
  useEffect(() => { void reload(); }, [reload]);

  const login = async (e: React.FormEvent) => {
    e.preventDefault(); setLoginBusy(true);
    try {
      const res = await fetch('/api/admin/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pwd }) });
      const j = await res.json();
      if (!res.ok) { setPwd(''); toast(errZh(j.error), false); return; }
      try { sessionStorage.setItem(TOKEN_KEY, j.token); } catch { /* ignore */ }
      setToken(j.token); setPwd('');
    } catch { setPwd(''); toast('网络错误，请重试', false); } finally { setLoginBusy(false); }
  };

  const badge = useMemo(() => ({ deposits: Number(data?.stats?.pendingDepositsCount || 0), withdrawals: Number(data?.stats?.pendingWithdrawalsCount || 0) }), [data]);
  useEffect(() => { document.title = 'CHANAD 管理后台'; }, []);

  if (!token) return (
    <div className="adm" style={{ alignItems: 'center' }}>
      {toastState && <div className={`adm-toast ${toastState.ok ? 'ok' : 'err'}`}>{toastState.m}</div>}
      <form className="adm-login" onSubmit={login}>
        <div style={{ textAlign: 'center', marginBottom: 18 }}><div style={{ fontSize: 28, fontWeight: 900, color: 'var(--pri)', letterSpacing: 2 }}>CHANAD</div><div style={{ color: 'var(--mut)' }}>管理后台</div></div>
        <label style={{ display: 'block', color: 'var(--mut)', fontSize: 12, marginBottom: 6 }}>管理密码</label>
        <input className="adm-in" type="password" autoFocus autoComplete="current-password" value={pwd} onChange={(e) => setPwd(e.target.value)} placeholder="请输入管理密码" required />
        <button className="adm-btn pri" style={{ width: '100%', marginTop: 14, padding: 11 }} disabled={loginBusy || !pwd}>{loginBusy ? '验证中…' : '登录'}</button>
        <div style={{ color: 'var(--mut)', fontSize: 12, marginTop: 12, textAlign: 'center' }}>密码保存于 Cloudflare Secret：ADMIN_PASSWORD</div>
      </form>
    </div>
  );

  const common = { api, toast, data: data || {}, reload: () => void reload() };
  const title = NAV.find(([k]) => k === sec)?.[1].replace(/^\S+\s/, '') || '';
  return (
    <div className="adm">
      {toastState && <div className={`adm-toast ${toastState.ok ? 'ok' : 'err'}`}>{toastState.m}</div>}
      <aside className="adm-side"><div className="adm-brand">CHANAD 后台</div>
        <nav className="adm-nav">{NAV.map(([k, n]) => <button key={k} className={sec === k ? 'on' : ''} onClick={() => setSec(k)}>{n}{k === 'deposits' && badge.deposits > 0 && <span className="badge">{badge.deposits}</span>}{k === 'withdrawals' && badge.withdrawals > 0 && <span className="badge">{badge.withdrawals}</span>}</button>)}</nav>
      </aside>
      <main className="adm-main">
        <div className="adm-top"><h1 className="adm-h1">{title}</h1><select className="adm-mobile-nav" value={sec} onChange={(e)=>setSec(e.target.value)} aria-label="后台功能导航">{NAV.map(([k,n])=><option key={k} value={k}>{n.replace(/^\S+\s/,'')}</option>)}</select><div style={{ display: 'flex', gap: 8 }}><button className="adm-btn" onClick={() => void reload()}>刷新</button><button className="adm-btn bad" onClick={() => { void api('/api/admin/auth/logout', { method: 'POST' }); logout(); }}>退出登录</button></div></div>
        {sec === 'dashboard' && <Dashboard api={api} toast={toast} go={setSec} />}
        {sec === 'users' && <Users api={api} toast={toast} go={setSec} />}
        {sec === 'deposits' && <Orders api={api} toast={toast} go={setSec} kind="deposit" data={(data?.deposits as Rec[]) || []} reload={() => void reload()} />}
        {sec === 'withdrawals' && <Orders api={api} toast={toast} go={setSec} kind="withdrawal" data={(data?.withdrawals as Rec[]) || []} reload={() => void reload()} />}
        {sec === 'finance' && <Finance api={api} />}
        {sec === 'rescue' && <Rescue api={api} toast={toast} />}
        {sec === 'wheel' && <Wheel api={api} toast={toast} />}
        {sec === 'vip' && <Vip api={api} toast={toast} />}
        {sec === 'rewards' && <Rewards api={api} toast={toast} jobs={(data?.rewardJobs as Rec[]) || []} />}
        {sec === 'content' && <Content {...common} />}
        {sec === 'games' && <Games {...common} />}
        {sec === 'packages' && <GamePackages api={api} toast={toast} />}
        {sec === 'reconcile' && <Reconcile api={api} toast={toast} />}
        {sec === 'referral' && <Referral api={api} toast={toast} />}
        {sec === 'affiliate-review' && <AffiliateReview api={api} toast={toast} />}
        {sec === 'payment' && <Payment {...common} />}
        {sec === 'thaipay' && <Thaipay api={api} toast={toast} />}
        {sec === 'feedback' && <Feedback api={api} toast={toast} />}
        {sec === 'risk' && <Risk {...common} />}
        {sec === 'bot' && <Bot api={api} toast={toast} />}
        {sec === 'logs' && <Logs data={data || {}} />}
      </main>
    </div>
  );
};

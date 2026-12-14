import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AvatarPickerModal, BuiltInAvatar } from './components/AvatarPickerModal';
import { SplashLoader } from './components/SplashLoader';
import { MiniLoading } from './components/Loading';
import { ProfileHub } from './components/ProfileHub';
import { SecurityScore } from './components/SecurityScore';
import { beginMini } from './lib/busy';
import { GameFrameModal } from './components/GameFrameModal';
import { WheelPage } from './components/WheelPage';
import { RescuePage, RescuePopup } from './components/RescuePage';
import { BonusPopup } from './components/BonusPopup';
import { LoginAnnouncementPopup, type LoginAnnouncement } from './components/LoginAnnouncementPopup';
import { VipPage } from './components/VipPage';
import { ReferralPage } from './components/ReferralPage';
import { thaiError } from './lib/errors';
import { sfx } from './lib/sfx';
import { CheckinPage } from './components/CheckinPage';
import { AccountRecoveryPage } from './components/AccountRecoveryPage';
import { SecurityEmailCard } from './components/SecurityEmailCard';
import { TelegramSecurityCard } from './components/TelegramSecurityCard';
type UserPage =
| 'referral'
| 'home'
| 'games'
| 'wallet'
| 'deposit'
| 'withdraw'
| 'transactions'
| 'rebate'
| 'rewards'
| 'support'
| 'vip'
| 'profile'
| 'profile-edit'
| 'bank-cards'
| 'security'
| 'checkin'
| 'notifications'
| 'auth'
| 'rescue'
| 'wheel';
const VIP_BANNERS = [
  { kicker: 'LUCKY WHEEL', title: 'วงล้อนำโชค', subtitle: 'หมุนรับสูงสุด ฿588 ทุกวัน', art: '/assets/generated/rewards/reward-scroll.webp', action: 'wheel' as const, cta: 'หมุนเลย' },
  { kicker: 'LOSS RESCUE', title: 'เงินช่วยเหลือขาดทุน', subtitle: 'ขาดทุนวันนี้ รับเงินคืนเที่ยงคืน', art: '/assets/generated/rewards/premium-safe.webp', action: 'rescue' as const, cta: 'ดูรายละเอียด' },
  { kicker: 'VIP WEEKLY RED PACKET', title: 'ซองแดง VIP รายสัปดาห์', subtitle: 'รับ ฿1,000 – ฿5,000 ทุกสัปดาห์', art: '/assets/generated/vip/royal-crown.webp', action: 'vip' as const, cta: 'ดูสิทธิ์ VIP' }
];
interface GameItem {
id: string;
code: string;
name: string;
name_en?: string;
name_th?: string;
category_code: 'slots' | '3d_lottery' | 'lottery' | 'fishing' | 'sports' | 'baccarat';
integration_type?: string;
icon_url: string;
cover_url: string;
thumbnail_url?: string;
description?: string;
version: string;
entry_url: string;
is_maintenance: number;
release_status?: string;
is_enabled?: number;
is_listed?: number;
sort_order: number;
max_multiplier?: number | null;
provider_code?: string | null;
provider_name?: string | null;
provider_logo_url?: string | null;
provider_style_key?: string | null;
is_self_owned?: number;
multiplier_visible?: number;
theoretical_rtp?: number;
configured_rtp?: number | null;
supports_platform_rtp_edit?: number;
}
const GAME_COVER_NAMES: Record<string, { en: string; th: string }> = {
  'guardian-lion.webp': { en: 'Guardian Lion', th: 'สิงโตผู้พิทักษ์' },
  'neon-dragon.webp': { en: 'Neon Dragon', th: 'มังกรนีออน' },
  'phoenix-blossom.webp': { en: 'Phoenix Blossom', th: 'ฟีนิกซ์บุปผา' },
  'ocean-treasure.webp': { en: 'Ocean Treasure', th: 'สมบัติมหาสมุทร' },
  'moon-princess.webp': { en: 'Moon Princess', th: 'เจ้าหญิงจันทรา' },
  'jungle-tiger.webp': { en: 'Jungle Tiger', th: 'เสือแห่งพงไพร' },
  'royal-vault.webp': { en: 'Royal Vault', th: 'คลังสมบัติหลวง' },
  'cosmic-orbit.webp': { en: 'Cosmic Orbit', th: 'วงโคจรจักรวาล' },
  'fortune-koi.webp': { en: 'Fortune Koi', th: 'ปลาคาร์ปนำโชค' },
  'golden-bull.webp': { en: 'Golden Bull', th: 'กระทิงทองคำ' },
};
const gameDisplayName = (g: GameItem) => { const file = String(g.cover_url || '').split('/').pop() || ''; const n = GAME_COVER_NAMES[file]; return n ? n.th : (g.name_th || g.name || g.name_en || 'Game'); };
const USER_TOKEN_KEY = 'chanad_user_token_v14';
function playSoundCue(_kind: 'success' | 'alert') { /* V6 intentionally has no UI sound effects. */ }
const AuthRuleField: React.FC<{label:string;value:string;onChange:(v:string)=>void;visible:boolean;valid:boolean;hint:string;placeholder:string;password?:boolean}> = ({label,value,onChange,visible,valid,hint,placeholder,password}) => {
 const [showPassword,setShowPassword] = useState(false);
 return <div className="auth-rule-field"><label>{label}</label><div className="auth-password-wrap"><input className="ui-input" type={password && !showPassword?'password':'text'} autoComplete="off" placeholder={placeholder} value={value} onChange={(e)=>onChange(e.target.value)} required />{password && <button type="button" className="auth-password-toggle" aria-label={showPassword?'Hide password':'Show password'} onClick={()=>setShowPassword(v=>!v)}>{showPassword?'🙈':'👁'}</button>}</div>{visible && <small className={value ? (valid?'is-valid':'is-invalid') : 'is-hint'}>{value ? (valid?'✓ รูปแบบถูกต้อง':`✕ ${hint}`) : hint}</small>}</div>;
};
const AuthPasswordInput: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = (props) => {
 const [visible,setVisible] = useState(false);
 return <div className="auth-password-wrap"><input {...props} type={visible?'text':'password'} /><button type="button" className="auth-password-toggle" aria-label={visible?'Hide password':'Show password'} onClick={()=>setVisible(v=>!v)}>{visible?'🙈':'👁'}</button></div>;
};

export const App: React.FC = () => {
const [page, setPage] = useState<UserPage>('home');
const [uiLanguage, setUiLanguage] = useState<'th' | 'en'>(() => (localStorage.getItem('chanad_language') === 'en' ? 'en' : 'th'));
const setLanguage = (language: 'th' | 'en') => { setUiLanguage(language); localStorage.setItem('chanad_language', language); document.documentElement.lang = language; };
const [pageHistory, setPageHistory] = useState<UserPage[]>([]);
const [loading, setLoading] = useState(true);
const [bigBusy, setBigBusy] = useState<string | null>(null);
const [authSubmitting, setAuthSubmitting] = useState(false);
const [telegramLoginBusy, setTelegramLoginBusy] = useState(false);
const [telegramChallenge, setTelegramChallenge] = useState<string | null>(null);
const [telegramStartUrl, setTelegramStartUrl] = useState<string | null>(null);
const [telegramLoginMessage, setTelegramLoginMessage] = useState('');
const telegramMiniAppAuthRef = useRef<Promise<{ok:boolean;data:any}> | null>(null);
const telegramPollRef = useRef<Promise<{ok:boolean;data:any}> | null>(null);
const telegramMiniAppLogoutRef = useRef(false);
const [recoveryOpen, setRecoveryOpen] = useState(false);
const [feedbackOpen, setFeedbackOpen] = useState(false);
const [feedbackBusy, setFeedbackBusy] = useState(false);
const [feedbackAccount, setFeedbackAccount] = useState('');
const [feedbackProblem, setFeedbackProblem] = useState('');
const [feedbackMethod, setFeedbackMethod] = useState<'TELEGRAM'|'PHONE'|'WHATSAPP'>('TELEGRAM');
const [feedbackContact, setFeedbackContact] = useState('');
const hasBootedRef = useRef(false);
const [bootError, setBootError] = useState<string | null>(null);
const [userToken, setUserToken] = useState<string | null>(() => sessionStorage.getItem(USER_TOKEN_KEY));
const [notice, setNotice] = useState<{ text: string; type: 'success' | 'error' | 'warning' } | null>(null);
// Public & Authenticated User State
const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
const [hasTradePassword, setHasTradePassword] = useState(false);
const [passwordSetupRequired, setPasswordSetupRequired] = useState(false);
const [checkedInToday, setCheckedInToday] = useState(false);
const [unreadRewards, setUnreadRewards] = useState(0);
const [avatars, setAvatars] = useState<BuiltInAvatar[]>([]);
const [games, setGames] = useState<GameItem[]>([]);
const [activeMethod, setActiveMethod] = useState<Record<string, unknown> | null>(null);
const [depositChannels, setDepositChannels] = useState<Array<Record<string, unknown>>>([]);
const [thaipayStatus, setThaipayStatus] = useState<Record<string, unknown>>({ status: 'MAINTENANCE', maintenance: true, transactionsEnabled: false });
const [paymentAccounts, setPaymentAccounts] = useState<Array<Record<string, unknown>>>([]);
const [ledgerEntries, setLedgerEntries] = useState<Array<Record<string, unknown>>>([]);
const [depositOrders, setDepositOrders] = useState<Array<Record<string, unknown>>>([]);
const [withdrawalOrders, setWithdrawalOrders] = useState<Array<Record<string, unknown>>>([]);
const [notifications, setNotifications] = useState<Array<Record<string, unknown>>>([]);
const [inboxMessages, setInboxMessages] = useState<Array<Record<string, unknown>>>([]);
const [publicAnnouncements, setPublicAnnouncements] = useState<Array<Record<string, unknown>>>([]);
const [publicCampaigns, setPublicCampaigns] = useState<Array<Record<string, unknown>>>([]);
const [supportChannels, setSupportChannels] = useState<Array<Record<string, unknown>>>([]);
const [vipBannerIndex, setVipBannerIndex] = useState(0);
const [rewardRecords, setRewardRecords] = useState<Array<Record<string, unknown>>>([]);
const [rewardClaims, setRewardClaims] = useState<Array<Record<string, unknown>>>([]);
const [rebateInfo, setRebateInfo] = useState<Record<string, unknown> | null>(null);
const [rebateBusy, setRebateBusy] = useState(false);
const [bonusPopup, setBonusPopup] = useState<number | null>(null);
// UI Interaction States
const [categoryFilter, setCategoryFilter] = useState<'all' | 'slots' | '3d_lottery' | 'fishing' | 'sports' | 'baccarat' | 'favorites'>('all');
const [providerFilter, setProviderFilter] = useState('all');
const [favoriteGameIds, setFavoriteGameIds] = useState<string[]>([]);
const [maintenanceGame, setMaintenanceGame] = useState<GameItem | null>(null);
const [activeGame, setActiveGame] = useState<GameItem | null>(null);
const [avatarModalOpen, setAvatarModalOpen] = useState(false);
// Auth Forms
const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
const [authUsername, setAuthUsername] = useState('');
const [authPassword, setAuthPassword] = useState('');
const [authNickname, setAuthNickname] = useState('');
const [authInviteCode, setAuthInviteCode] = useState('');
const [captchaRequired, setCaptchaRequired] = useState(false);
const [captchaId, setCaptchaId] = useState('');
const [captchaImage, setCaptchaImage] = useState('');
const [captchaCode, setCaptchaCode] = useState('');
const [claimedRewardModal, setClaimedRewardModal] = useState<{ amount: number; name: string } | null>(null);
const [authBoundName, setAuthBoundName] = useState('');
const [adminUsername, setAdminUsername] = useState('');
const [adminPassword, setAdminPassword] = useState('');
// Deposit & Withdraw Forms
const [depositPayerName, setDepositPayerName] = useState('');
const [depositAmount, setDepositAmount] = useState('500');
const [selectedDepositChannel, setSelectedDepositChannel] = useState<string>('THAIQR');
const [depositModuleLoading, setDepositModuleLoading] = useState(false);
const [createdDeposit, setCreatedDeposit] = useState<Record<string, unknown> | null>(null);
const DEPOSIT_CONFIRM_PHRASE = 'ฉันยืนยันว่าโอนเงินสำเร็จแล้ว';
const [confirmPhrase, setConfirmPhrase] = useState(DEPOSIT_CONFIRM_PHRASE);
const [proofUrl, setProofUrl] = useState('/assets/icons/deposit-piggy.svg');
const [txRef, setTxRef] = useState('');
const [selectedBankId, setSelectedBankId] = useState('');
const [withdrawAmount, setWithdrawAmount] = useState('');
const [withdrawPin, setWithdrawPin] = useState('');
// Profile / Bank / Security Forms
const [editNickname, setEditNickname] = useState('');
const [editBoundName, setEditBoundName] = useState('');
const [editPhone, setEditPhone] = useState('');
const [newBankName, setNewBankName] = useState('Kasikornbank (KBANK)');
const [newBankNo, setNewBankNo] = useState('');
const [newBankDefault, setNewBankDefault] = useState(true);
const [newBankType, setNewBankType] = useState<'THAI_BANK' | 'TRC20'>('THAI_BANK');
const [bindWalletPin, setBindWalletPin] = useState('');
const [curTradePin, setCurTradePin] = useState('');
const [curLoginPwdForTrade, setCurLoginPwdForTrade] = useState('');
const [newTradePin, setNewTradePin] = useState('');
const [curLoginPwd, setCurLoginPwd] = useState('');
const [newLoginPwd, setNewLoginPwd] = useState('');
const [rescuePopup, setRescuePopup] = useState<{ id: string; amount: number; cycleDate: string } | null>(null);
const [rescueChecked, setRescueChecked] = useState(false);
const [annPopup, setAnnPopup] = useState<LoginAnnouncement | null>(null);
const [annHandled, setAnnHandled] = useState(false);
const [rewardFilter, setRewardFilter] = useState<'ALL' | 'LOSS_RETURN' | 'FREE' | 'ACTIVITY' | 'SURPRISE'>('ALL');
useEffect(() => {
// Lock the document; .app-shell is the only scroll container (see tokens.css). Also undo any layout-viewport drift left behind by the on-screen keyboard.
const root = document.documentElement;
root.classList.add('bw-locked');
const resetDrift = () => { if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0); };
const onFocusOut = () => { window.setTimeout(resetDrift, 80); };
const noGesture = (e: Event) => e.preventDefault();
const vv = window.visualViewport;
document.addEventListener('focusout', onFocusOut);
document.addEventListener('gesturestart', noGesture);
vv?.addEventListener('resize', resetDrift);
vv?.addEventListener('scroll', resetDrift);
return () => { root.classList.remove('bw-locked'); document.removeEventListener('focusout', onFocusOut); document.removeEventListener('gesturestart', noGesture); vv?.removeEventListener('resize', resetDrift); vv?.removeEventListener('scroll', resetDrift); };
}, []);
const showNotice = useCallback((text: string, type: 'success' | 'error' | 'warning' = 'success') => {
setNotice(null);
playSoundCue(type === 'success' ? 'success' : 'alert');
requestAnimationFrame(() => setNotice({ text, type }));
}, []);
const loadCaptcha = useCallback(async () => {
  try {
    const res = await fetch('/api/captcha/challenge', { method: 'POST' });
    const data = await res.json();
    if (res.ok) { setCaptchaId(String(data.captchaId)); setCaptchaImage(String(data.imageData)); setCaptchaCode(''); }
  } catch { showNotice('โหลดรหัสยืนยันไม่สำเร็จ กรุณาลองอีกครั้ง', 'error'); }
}, [showNotice]);
useEffect(() => {
if (!notice) return;
const timer = setTimeout(() => setNotice(null), 3200);
return () => clearTimeout(timer);
}, [notice]);
const navigate = useCallback((next: UserPage) => {
if (!userToken && next !== 'auth' && next !== 'support') {
  setAuthMode('login'); setPage('auth'); setPageHistory([]); return;
}
setPage((prev) => {
if (prev !== next) {
setPageHistory((h) => [...h.slice(-12), prev]);
}
return next;
});
}, [userToken]);
const goBack = useCallback(() => {
setPageHistory((h) => {
if (h.length === 0) {
setPage('home');
return [];
}
const prev = h[h.length - 1];
setPage(prev);
return h.slice(0, -1);
});
}, []);
const userFetch = useCallback(
async (url: string, init?: RequestInit) => {
const headers = new Headers(init?.headers || {});
if (userToken) headers.set('Authorization', `Bearer ${userToken}`);
if (init?.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
const method = String(init?.method || 'GET').toUpperCase();
const quiet = /\/(seen|acknowledge|favorites?|heartbeat)(\/|$|\?)|\/auth\/logout/.test(url);
const done = (method !== 'GET' || /\/checkin\/calendar/.test(url)) && !quiet ? beginMini() : null;
let res: Response;
try { res = await fetch(url, { ...init, headers }); } finally { done?.(); }
if (res.status === 401 && userToken) {
sessionStorage.removeItem(USER_TOKEN_KEY);
setUserToken(null);
setProfile(null);
}
return res;
},
[userToken]
);
const loadAllData = useCallback(async (forceLoader = false) => {
const showBootLoader = forceLoader || !hasBootedRef.current;
if (showBootLoader) setLoading(true);
setBootError(null);
try {
const [pubRes, supportRes, thaipayRes] = await Promise.all([fetch('/api/games/public'), fetch('/api/support/config'), fetch('/api/thaipay/status')]);
if (thaipayRes.ok) setThaipayStatus(await thaipayRes.json());
if (supportRes.ok) { const supportData = await supportRes.json(); setSupportChannels(Array.isArray(supportData.channels) ? supportData.channels : []); }
if (pubRes.ok) {
const pub = await pubRes.json();
setGames(pub.games || []);
}
if (userToken) {
const res = await userFetch('/api/bootstrap');
if (res.ok) {
const data = await res.json();
setProfile(data.profile || null);
setHasTradePassword(Boolean(data.hasTradePassword));
setPasswordSetupRequired(Boolean(data.passwordSetupRequired));
setCheckedInToday(Boolean(data.checkedInToday));
setUnreadRewards(Number(data.unreadRewardsCount || 0));
setAvatars(data.avatars || []);
setGames(data.games || []);
setActiveMethod(data.activeDepositMethod || null);
setDepositChannels(data.activeDepositChannels || []);
const accounts = data.paymentAccounts || [];
setPaymentAccounts(accounts);
if (accounts.length > 0 && !selectedBankId) {
setSelectedBankId(String(accounts[0].id));
}
setLedgerEntries(data.ledgerEntries || []);
setDepositOrders(data.depositOrders || []);
setWithdrawalOrders(data.withdrawalOrders || []);
setNotifications(data.notifications || []);
if (data.profile) {
setEditNickname(String(data.profile.nickname || ''));
setEditBoundName(String(data.profile.bound_name || ''));
setEditPhone(String(data.profile.phone || ''));
setDepositPayerName(String(data.profile.bound_name || ''));
}
const rewRes = await userFetch('/api/rewards');
if (rewRes.ok) {
const rewData = await rewRes.json();
setRewardRecords(rewData.records || []);
setRewardClaims(rewData.claims || []);
setUnreadRewards(Number(rewData.unreadCount || 0));
}
}
}
} catch (err) {
setBootError(err instanceof Error ? err.message : 'เครือข่ายขัดข้อง');
} finally {
if (showBootLoader) { setLoading(false); hasBootedRef.current = true; }
}
}, [userToken, userFetch, selectedBankId]);
useEffect(() => {
void loadAllData();
}, [loadAllData]);
// Telegram Mini App identity is verified by the Worker against the frontend Bot token before a session is issued.
useEffect(() => {
  if (userToken || telegramMiniAppLogoutRef.current) return;
  const telegram = (window as Window & {Telegram?:{WebApp?:{initData?:string;ready?:()=>void;initDataUnsafe?:{start_param?:string}}}}).Telegram?.WebApp;
  const initData = telegram?.initData || new URLSearchParams(window.location.search).get('tgWebAppData') || '';
  if (!initData) return;
  telegram?.ready?.();
  let active = true;
  setLoading(true);
  if (!telegramMiniAppAuthRef.current) telegramMiniAppAuthRef.current = fetch('/api/auth/telegram/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData})}).then(async(res)=>({ok:res.ok,data:await res.json()}));
  const pending = telegramMiniAppAuthRef.current!;
  void pending.then(({ok,data})=>{
    if(!active)return;
    if(!ok||!data.token){showNotice('Telegram authentication failed. Please reopen the Mini App.','error');return;}
    setLoading(false);sessionStorage.setItem(USER_TOKEN_KEY,String(data.token));setUserToken(String(data.token));
    const startParam=telegram?.initDataUnsafe?.start_param || new URLSearchParams(window.location.search).get('tgWebAppStartParam');
    setPage(startParam==='security'?'security':'home');
    showNotice(data.registered?'Welcome to CHANAD. Account created.':'Telegram login successful.','success');
  }).catch(()=>{if(active){telegramMiniAppAuthRef.current=null;showNotice('Unable to verify Telegram. Please reopen the Mini App.','error');}}).finally(()=>{if(active)setLoading(false);});
  return ()=>{active=false;};
},[userToken,showNotice]);
// Rehydrate the app when a suspended Mini App/PWA returns to the foreground.
// Browsers do not expose a reliable OS-crash event; pageshow/visibilitychange
// are the supported lifecycle signals and are intentionally handled here.
useEffect(() => {
  let wasHidden = document.visibilityState === 'hidden';
  let refreshInFlight = false;
  const refreshOnResume = async () => {
    if (refreshInFlight || document.visibilityState === 'hidden') return;
    refreshInFlight = true;
    try {
      setLoading(true);
      await loadAllData(true);
    } finally {
      refreshInFlight = false;
    }
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') { wasHidden = true; return; }
    if (wasHidden) { wasHidden = false; void refreshOnResume(); }
  };
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) { wasHidden = false; void refreshOnResume(); }
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pageshow', onPageShow);
  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pageshow', onPageShow);
  };
}, [loadAllData]);
useEffect(() => {
if (page === 'auth' && captchaRequired && !captchaImage) void loadCaptcha();
}, [page, authMode, captchaRequired, captchaImage, loadCaptcha]);
useEffect(() => {
const timer = window.setInterval(() => setVipBannerIndex((index) => (index + 1) % VIP_BANNERS.length), 5600);
return () => window.clearInterval(timer);
}, []);
useEffect(() => {
if (page !== 'home') return;
let active = true;
userFetch('/api/announcements/public').then((r) => r.json()).then((data) => { if (active) setPublicAnnouncements(Array.isArray(data.announcements) ? data.announcements : []); }).catch(() => {});
return () => { active = false; };
}, [page, userToken, userFetch]);
useEffect(() => {
if (!userToken) { setFavoriteGameIds([]); return; }
let active = true;
userFetch('/api/user/favorites').then((r) => r.ok ? r.json() : null).then((d) => { if (active && Array.isArray(d?.favorites)) setFavoriteGameIds(d.favorites.map(String)); }).catch(() => {});
return () => { active = false; };
}, [userToken, userFetch]);
const toggleFavorite = useCallback(async (gameId: string) => {
  if (!userToken) { showNotice('กรุณาเข้าสู่ระบบเพื่อบันทึกเกมโปรด', 'warning'); navigate('auth'); return; }
  const wasFavorite = favoriteGameIds.includes(gameId);
  setFavoriteGameIds((ids) => wasFavorite ? ids.filter((id) => id !== gameId) : [...ids, gameId]);
  try {
    const res = await userFetch(`/api/user/favorites/${encodeURIComponent(gameId)}`, { method: wasFavorite ? 'DELETE' : 'POST' });
    if (!res.ok) throw new Error('favorite request failed');
  } catch {
    setFavoriteGameIds((ids) => wasFavorite ? [...ids, gameId] : ids.filter((id) => id !== gameId));
    showNotice('บันทึกเกมโปรดไม่สำเร็จ กรุณาลองอีกครั้ง', 'error');
  }
}, [userToken, favoriteGameIds, userFetch, showNotice, navigate]);
const loadRebate = useCallback(async () => { if (!userToken) return; const r = await userFetch('/api/user/rebate'); if (r.ok) setRebateInfo(await r.json()); }, [userToken, userFetch]);
useEffect(() => { if (page !== 'rebate' || !userToken) return; void loadRebate(); const timer = window.setInterval(() => void loadRebate(), 15 * 60 * 1000); return () => window.clearInterval(timer); }, [page, userToken, loadRebate]);
const claimRebate = async () => { setRebateBusy(true); try { const r = await userFetch('/api/user/rebate/claim', { method: 'POST' }); const d = await r.json(); if (!r.ok) { showNotice(d.error === 'REBATE_COOLDOWN' ? 'กรุณารอรอบถัดไปก่อนรับเงินคืน' : d.error === 'NO_REBATE_AVAILABLE' ? 'ยังไม่มียอดเดิมพันที่เข้าเงื่อนไข' : 'รับเงินคืนไม่สำเร็จ กรุณาลองอีกครั้ง', 'warning'); await loadRebate(); return; } setBonusPopup(Number(d.amount || 0)); sfx.tap(); await loadRebate(); const b = await userFetch('/api/bootstrap'); if (b.ok) { const bd = await b.json(); setProfile(bd.profile || profile); } } finally { setRebateBusy(false); } };
useEffect(() => {
if (page !== 'notifications' || !userToken) return;
let active = true;
userFetch('/api/user/inbox').then((r) => r.json()).then((data) => { if (active) setInboxMessages(Array.isArray(data.messages) ? data.messages : []); }).catch(() => {});
return () => { active = false; };
}, [page, userToken, userFetch]);
useEffect(() => {
if (page !== 'rewards') return;
let active = true;
fetch('/api/campaigns/public').then((r) => r.json()).then((data) => { if (active) setPublicCampaigns(Array.isArray(data.campaigns) ? data.campaigns : []); }).catch(() => {});
return () => { active = false; };
}, [page]);
useEffect(() => {
if (!userToken) { setRescueChecked(false); setAnnHandled(false); setAnnPopup(null); return; }
let active = true;
userFetch('/api/user/rescue').then((r) => (r.ok ? r.json() : null)).then((d) => { if (active && d?.popup) setRescuePopup({ id: d.popup.id, amount: Number(d.popup.reward_amount), cycleDate: String(d.popup.cycle_date) }); }).catch(() => {}).finally(() => { if (active) setRescueChecked(true); });
return () => { active = false; };
}, [userToken, userFetch]);
// CHANAD 1.3 announcement popups are highest priority and are queued by sequence.
const loginAnnouncement = useMemo(() => (publicAnnouncements as unknown as LoginAnnouncement[]).find((a) => Number(a.login_popup) === 1 && (a.banner_asset || a.announcement_number)) || null, [publicAnnouncements]);
useEffect(() => {
if (!userToken || annHandled || !loginAnnouncement || loading || !rescueChecked || page !== 'home') return;
const number = String(loginAnnouncement.announcement_number || loginAnnouncement.id);
const accountKey = String(profile?.username || userToken.slice(-12));
const sessionKey = `chanad:announcement:shown:${accountKey}:${number}`;
if (sessionStorage.getItem(sessionKey)) {
  setPublicAnnouncements((items) => items.filter((item) => String(item.announcement_number || item.id) !== number));
  return;
}
const isTelegramMiniApp = Boolean((window as unknown as { Telegram?: { WebApp?: unknown } }).Telegram?.WebApp);
if (isTelegramMiniApp) {
  const miniKey = `chanad:telegram-announcement:last:${accountKey}`;
  const last = Number(localStorage.getItem(miniKey) || 0);
  if (last > 0 && Date.now() - last < 3 * 60 * 60 * 1000) { setAnnHandled(true); return; }
  localStorage.setItem(miniKey, String(Date.now()));
}
sessionStorage.setItem(sessionKey, '1');
setAnnHandled(true);
setAnnPopup(loginAnnouncement);
}, [userToken, annHandled, loginAnnouncement, loading, rescueChecked, page]);
const requireUserPage = (target: UserPage) => {
if (!userToken) {
showNotice('กรุณาเข้าสู่ระบบก่อนเข้าถึงหน้านี้', 'warning');
navigate('auth');
return;
}
navigate(target);
};
const handleUserAuthSubmit = async (e: React.FormEvent) => {
e.preventDefault();
const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
if (authMode === 'register') {
  const usernameOk = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z\d]{9,32}$/.test(authUsername);
  const passwordOk = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z\d]{9,128}$/.test(authPassword);
  if (!usernameOk || !passwordOk) { showNotice('กรุณาตรวจสอบชื่อผู้ใช้และรหัสผ่านตามเงื่อนไข', 'warning'); return; }
  if (authInviteCode.trim() && !/^[A-Za-z0-9]{8}$/.test(authInviteCode.trim())) { showNotice('รหัสเชิญต้องเป็นตัวอักษรหรือตัวเลข 8 หลัก', 'warning'); return; }
}
const payload = authMode === 'login'
? { username: authUsername, password: authPassword, ...(captchaRequired ? { captchaId, captchaCode } : {}) }
: { username: authUsername, password: authPassword, inviteCode: authInviteCode.trim().toUpperCase(), ...(captchaRequired ? { captchaId, captchaCode } : {}) };
setAuthSubmitting(true);
try {
 const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
 const data = await res.json();
 if (!res.ok) {
  if (data.captchaRequired) { setCaptchaRequired(true); await loadCaptcha(); }
  else if (data.error === 'CAPTCHA_INVALID_OR_EXPIRED' || data.error === 'CAPTCHA_REQUIRED_OR_INVALID') await loadCaptcha();
  showNotice(`ยืนยันไม่สำเร็จ：${data.error || 'กรุณาตรวจสอบข้อมูลที่กรอก'}`, 'error');
  return;
 }
 setCaptchaRequired(false); setCaptchaId(''); setCaptchaImage(''); setCaptchaCode('');
 sessionStorage.setItem(USER_TOKEN_KEY, data.token); setUserToken(data.token);
 showNotice(authMode === 'login' ? 'เข้าสู่ระบบสำเร็จ' : 'สมัครสมาชิกและเข้าสู่ระบบสำเร็จ', 'success');
 setPage('home');
} catch { showNotice('เครือข่ายขัดข้อง กรุณาลองอีกครั้ง', 'error'); }
finally { setAuthSubmitting(false); }
};
const beginTelegramLogin = async () => {
  if (telegramLoginBusy) return;
  const popup = window.open('about:blank','_blank');
  setTelegramLoginBusy(true); setTelegramLoginMessage('กำลังสร้างลิงก์เข้าสู่ระบบที่ปลอดภัย…');
  try {
    const res = await fetch('/api/auth/telegram/challenge',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
    const data = await res.json();
    if (!res.ok || !data.startUrl) { if (popup) popup.close(); setTelegramLoginMessage(data.error === 'TELEGRAM_LOGIN_NOT_CONFIGURED' ? 'ยังไม่ได้ตั้งค่า Telegram Login กรุณาเข้าสู่ระบบด้วยบัญชีและรหัสผ่าน' : 'ยังไม่สามารถเชื่อมต่อ Telegram ได้ กรุณาลองอีกครั้งภายหลัง'); return; }
    const start = new URL(String(data.startUrl));
    const raw = (start.searchParams.get('start') || '').replace(/^auth_/,'');
    if (!/^[a-f0-9]{48}$/.test(raw)) { if (popup) popup.close(); setTelegramLoginMessage('ลิงก์เข้าสู่ระบบ Telegram ไม่ถูกต้อง กรุณาลองอีกครั้ง'); return; }
    telegramPollRef.current = null; setTelegramChallenge(raw); setTelegramStartUrl(String(data.startUrl));
    setTelegramLoginMessage('เปิด Telegram Bot แล้ว กรุณากด “Start” เพื่อดำเนินการต่อ หน้านี้จะเข้าสู่ระบบโดยอัตโนมัติ หากยังไม่ได้ติดตั้ง Telegram โปรดติดตั้งหรือเปิด Bot ผ่าน Telegram Web');
    if (popup) { popup.opener = null; popup.location.replace(String(data.startUrl)); }
  } catch { if (popup) popup.close(); setTelegramLoginMessage('การเชื่อมต่อล้มเหลว กรุณาลองอีกครั้ง'); }
  finally { setTelegramLoginBusy(false); }
};
useEffect(() => {
  if (!telegramChallenge) return;
  let active = true;
  const poll = async () => {
    if (!active) return;
    if (!telegramPollRef.current) telegramPollRef.current = fetch('/api/auth/telegram/poll',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({challenge:telegramChallenge})}).then(async(res)=>({ok:res.ok,data:await res.json()}));
    const pending = telegramPollRef.current!;
    try {
      const result = await pending;
      if (!active) return;
      if (telegramPollRef.current === pending) telegramPollRef.current = null;
      const data = result.data;
      if (data.status === 'COMPLETED' && data.token) {
        active = false; setTelegramChallenge(null); setTelegramStartUrl(null); setTelegramLoginMessage('');
        sessionStorage.setItem(USER_TOKEN_KEY,String(data.token)); setUserToken(String(data.token)); setPage('home');
        showNotice('เข้าสู่ระบบด้วย Telegram สำเร็จ','success');
      } else if (data.status === 'EXPIRED' || data.error === 'TELEGRAM_CHALLENGE_ALREADY_USED') {
        active = false; setTelegramChallenge(null); setTelegramLoginMessage('ลิงก์เข้าสู่ระบบหมดอายุ กรุณากดเข้าสู่ระบบด้วย Telegram อีกครั้ง');
      }
    } catch { if(active && telegramPollRef.current===pending) telegramPollRef.current=null; }
  };
  void poll();
  const timer = window.setInterval(() => void poll(),2000);
  return () => { active = false; window.clearInterval(timer); };
},[telegramChallenge,showNotice]);
const submitLoginFeedback = async (e: React.FormEvent) => {
 e.preventDefault();
 if (!feedbackAccount.trim() || !feedbackProblem.trim() || !feedbackContact.trim()) { showNotice('กรุณากรอกข้อมูลให้ครบทุกช่อง', 'warning'); return; }
 setFeedbackBusy(true);
 try {
  const res = await fetch('/api/public/feedback', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ accountContact:feedbackAccount.trim(), problem:feedbackProblem.trim(), contactMethod:feedbackMethod, contactValue:feedbackContact.trim() }) });
  const data = await res.json();
  if (!res.ok) { const message = data.error === 'FEEDBACK_RATE_LIMITED' ? (uiLanguage==='en'?'Too many submissions. Please try again later.':'ส่งข้อมูลถี่เกินไป กรุณารอสักครู่แล้วลองใหม่') : (uiLanguage==='en'?'Unable to send feedback. Please try again.':'ส่งความคิดเห็นไม่สำเร็จ กรุณาลองอีกครั้ง'); showNotice(message, 'error'); return; }
  setFeedbackOpen(false); setFeedbackAccount(''); setFeedbackProblem(''); setFeedbackContact('');
  showNotice(uiLanguage==='en'?'Feedback submitted. An administrator will contact you shortly.':'ส่งข้อมูลแล้ว ผู้ดูแลระบบจะติดต่อคุณในภายหลัง～', 'success');
 } catch { showNotice('เครือข่ายขัดข้อง กรุณาลองอีกครั้ง', 'error'); }
 finally { setFeedbackBusy(false); }
};
const handleUserLogout = async () => {
setBigBusy('กำลังออกจากระบบอย่างปลอดภัย…');
const started = Date.now();
telegramMiniAppLogoutRef.current = true; telegramMiniAppAuthRef.current = null; telegramPollRef.current = null;
try { await userFetch('/api/auth/logout', { method: 'POST' }); } catch { /* still sign out locally */ }
await new Promise((r) => window.setTimeout(r, Math.max(0, 700 - (Date.now() - started))));
setBigBusy(null);
sessionStorage.removeItem(USER_TOKEN_KEY);
setUserToken(null);
setProfile(null);
showNotice('ออกจากระบบอย่างปลอดภัยแล้ว', 'success');
setPage('home');
};
const providerOptions = useMemo(() => {
const seen = new Map<string, { code: string; name: string; logo: string }>();
games.filter((g) => g.category_code === 'slots' && g.provider_code && g.is_self_owned !== 1).forEach((g) => { const code = String(g.provider_code); if (!seen.has(code)) seen.set(code, { code, name: g.provider_name || code.replaceAll('_',' '), logo: g.provider_logo_url || `/assets/providers/${code.toLowerCase()}.svg` }); });
return [...seen.values()].sort((a,b) => a.name.localeCompare(b.name));
}, [games]);
const sortedSlotGames = useMemo(() => [...games.filter((g) => g.category_code === 'slots' && g.is_self_owned !== 1)].sort((a,b) => {
const av = Number(a.multiplier_visible === 0 ? -1 : a.max_multiplier || 0), bv = Number(b.multiplier_visible === 0 ? -1 : b.max_multiplier || 0);
return bv - av || Number(a.sort_order || 0) - Number(b.sort_order || 0);
}), [games]);
const filteredGames = useMemo(() => {
if (categoryFilter === 'favorites') return games.filter((g) => favoriteGameIds.includes(g.id));
if (categoryFilter === 'all') return games;
if (categoryFilter === 'slots') return sortedSlotGames.filter((g) => providerFilter === 'all' || g.provider_code === providerFilter);
return games.filter((g) => categoryFilter === '3d_lottery' ? (g.category_code === '3d_lottery' || g.category_code === 'lottery') : g.category_code === categoryFilter);
}, [games, categoryFilter, favoriteGameIds, providerFilter, sortedSlotGames]);
const homePopularGames = useMemo(() => games.filter((g) => Number(g.is_recommended) === 1).sort((a,b) => Number(b.max_multiplier || 0)-Number(a.max_multiplier || 0) || Number(a.sort_order||0)-Number(b.sort_order||0)).slice(0,6), [games]);
const unreadMsgCount = Number(profile?.unread_messages_count || 0);
const availBalance = Number(profile?.available_balance || 0).toFixed(2);
const frozenBalance = Number(profile?.frozen_balance || 0).toFixed(2);
const vipLevel = Number(profile?.vip_level ?? 0);
return (
<div className={`app-shell chanad-shell${page === 'auth' ? ' is-auth-screen' : ''}`}>
<SplashLoader visible={loading || authSubmitting || bigBusy !== null} text={bigBusy || undefined} error={bootError} onRetry={() => void loadAllData(true)} />
<MiniLoading />
{notice && (
<div className={`floating-notice notice-${notice.type}`} role="status">
<img loading="lazy" decoding="async"
src={
notice.type === 'success'
? '/assets/icons/status-success.svg'
: notice.type === 'error'
? '/assets/icons/status-error.svg'
: '/assets/icons/status-pending.svg'
}
alt=""
width={18}
height={18}
/>
<span>{notice.text}</span>
</div>
)}
{/* Top Navigation Bar */}
<header className="app-header"
style={{
position: 'sticky',
top: 0,
zIndex: 40,
background: 'rgba(250,253,251,0.94)',
backdropFilter: 'blur(8px)',
borderBottom: '1px solid #dce9e3',
padding: '10px 14px',
display: 'flex',
alignItems: 'center',
justifyContent: 'space-between',
gap: 8
}}
>
<div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
{page !== 'home' && (
<button
type="button"
onClick={goBack}
aria-label="ย้อนกลับ"
style={{
background: '#27272a',
color: '#fff',
border: 'none',
borderRadius: 999,
width: 30,
height: 30,
cursor: 'pointer',
fontWeight: 700
}}
>
‹
</button>
)}
<img loading="lazy" decoding="async"
src="/assets/brand/chanad-c-orb.svg"
alt="CHANAD"
width={28}
height={28}
style={{ cursor: 'pointer' }}
onClick={() => navigate('home')}
/>
{page === 'home' && <span className="chanad-brand">CHANAD</span>}
</div>
<div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
<button type="button" className="chanad-language" onClick={() => setLanguage(uiLanguage === 'th' ? 'en' : 'th')} aria-label="Switch language">{uiLanguage === 'th' ? '🇹🇭 TH' : '🇺🇸 EN'}</button>
<button
type="button"
onClick={() => requireUserPage('referral')}
style={{
position: 'relative',
background: '#27272a',
border: '1px solid #3f3f46',
borderRadius: 999,
padding: '5px 10px',
display: 'flex',
alignItems: 'center',
gap: 5,
color: '#fff',
fontSize: 12,
fontWeight: 700,
cursor: 'pointer'
}}
>
<img loading="lazy" decoding="async" src="/assets/icons/trophy.svg" alt="รางวัล" width={16} height={16} />
<span>คอมมิชชัน</span>
{unreadRewards > 0 && <span className="trophy-unread-badge">{unreadRewards}</span>}
</button>
{userToken && profile ? (
<button
type="button"
onClick={() => navigate('profile')}
style={{
background: '#27272a',
border: '1px solid #3f3f46',
borderRadius: 999,
padding: '3px 10px 3px 4px',
display: 'flex',
alignItems: 'center',
gap: 6,
color: '#fff',
fontSize: 12,
cursor: 'pointer'
}}
>
<img loading="lazy" decoding="async"
src={String(profile.avatar_url || '/assets/avatars/avatar-01.svg')}
alt="รูปโปรไฟล์"
width={24}
height={24}
style={{ borderRadius: '50%' }}
/>
<span style={{ fontWeight: 700, color: '#f5c518' }}>฿{availBalance}</span>
</button>
) : (
<button
type="button"
className="ui-btn auth-allow"
onClick={() => navigate('auth')}
style={{ background: '#f5c518', color: '#18181b', padding: '5px 12px', minHeight: 30, fontSize: 12 }}
>
เข้าสู่ระบบ / สมัครสมาชิก
</button>
)}
</div>
</header>
{/* Main Content */}
<main key={page} className="page-transition" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
{/* 1. ล็อบบี้เกม */}
{page === 'home' && (
<>
<section className="v3-hero-banner v6-vip-carousel" key={vipBannerIndex}>
<div className="v3-hero-copy">
<div className="v3-hero-kicker">{VIP_BANNERS[vipBannerIndex].kicker}</div>
<div className="v3-hero-title">{VIP_BANNERS[vipBannerIndex].title}</div>
<div className="v3-hero-subtitle">{VIP_BANNERS[vipBannerIndex].subtitle}</div>
<button type="button" className="v6-banner-cta" onClick={() => requireUserPage(VIP_BANNERS[vipBannerIndex].action)}>{VIP_BANNERS[vipBannerIndex].cta} <span>›</span></button>
</div>
<img loading="lazy" decoding="async" src={VIP_BANNERS[vipBannerIndex].art} alt="VIP campaign artwork" className="v3-hero-art" />
<div className="v3-hero-glow" />
<div className="v6-banner-dots">{VIP_BANNERS.map((banner,index)=><button key={banner.kicker} type="button" aria-label={`แบนเนอร์ ${index+1}`} className={index===vipBannerIndex?'active':''} onClick={()=>setVipBannerIndex(index)}/>)}</div>
</section>
{publicAnnouncements.length > 0 && <section className="ui-card" style={{ padding: 12, borderColor: 'rgba(216,181,99,.35)' }}>
<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}><strong style={{ color: '#f2d17c', fontSize: 12 }}>ประกาศ / ประกาศ</strong><button type="button" className="ui-btn" style={{ background: '#272a30', color: '#ddd', fontSize: 10, padding: '4px 8px' }} onClick={() => navigate('notifications')}>เพิ่มเติม</button></div>
{publicAnnouncements.slice(0,2).map((item) => <div key={String(item.id)} style={{ padding: '6px 0', borderTop: '1px solid #33343a' }}><div style={{ fontSize: 12, fontWeight: 700 }}>{String(item.title_th)}</div><div style={{ fontSize: 11, color: '#aaa', marginTop: 3 }}>{String(item.body_th)}</div></div>)}
</section>}
<section className="bw-home-account">
<div className="bw-home-marquee"><span>สิทธิพิเศษและข่าวสารอัปเดตทุกวัน</span><strong>CHANAD</strong></div>
<div className="bw-home-account-body">
<div className="bw-home-balance">
{userToken && profile ? <img src={String(profile.avatar_url || '/assets/avatars/avatar-01.svg')} alt="โปรไฟล์" /> : <span className="bw-home-guest-mark">WIN</span>}
<div className="bw-home-balance-copy"><small>{userToken && profile ? `ยินดีต้อนรับ ${String(profile.nickname || profile.username || '')} · VIP ${vipLevel}` : 'เข้าสู่ระบบเพื่อใช้งานกระเป๋าเงิน'}</small><strong>฿ {availBalance}</strong><button type="button" onClick={async()=>{const r=await userFetch('/api/bootstrap');if(r.ok){const d=await r.json();setProfile(d.profile||profile);showNotice('อัปเดตยอดเงินแล้ว','success');}}} disabled={!userToken}>↻ รีเฟรชยอดเงิน</button></div>
</div>
<div className="bw-home-shortcuts">
<button type="button" onClick={()=>requireUserPage('deposit')}><img src="/assets/icons/wallet-deposit.svg" alt=""/><span>ฝากเงิน</span></button>
<button type="button" onClick={()=>requireUserPage('withdraw')}><img src="/assets/icons/wallet-withdraw.svg" alt=""/><span>ถอนเงิน</span></button>
<button type="button" onClick={()=>requireUserPage('rebate')}><img src="/assets/icons/reward.svg" alt=""/><span>เงินคืน 2.5%</span></button>
<button type="button" onClick={()=>navigate('rewards')}><img src="/assets/icons/trophy.svg" alt=""/><span>รางวัล</span></button>
</div>
</div>
</section>
{/* Five primary game categories */}
<section className="bw-category-tiles">
{([{code:'slots',label:'สล็อต',icon:'/assets/icons/cat-slots.svg'},{code:'3d_lottery',label:'หวย',icon:'/assets/icons/cat-3d-lottery.svg'},{code:'fishing',label:'เกมตกปลา',icon:'/assets/icons/cat-fishing.svg'},{code:'sports',label:'กีฬา',icon:'/assets/icons/cat-sports.svg'},{code:'baccarat',label:'บาคาร่า',icon:'/assets/icons/cat-baccarat.svg'}] as const).map((cat)=> <button key={cat.code} type="button" className="bw-category-tile" onClick={()=>{setCategoryFilter(cat.code);setProviderFilter('all');navigate('games');}}><img src={cat.icon} alt=""/><span>{cat.label}</span><small>{games.filter(g=>cat.code==='3d_lottery' ? (g.category_code==='3d_lottery'||g.category_code==='lottery') : g.category_code===cat.code).length}</small></button>)}
</section>
{/* Maintenance / Unconnected Game Notice Card */}
{maintenanceGame && (
<section className="ui-card" style={{ borderColor: '#f59e0b', background: '#272115' }}>
<div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
<img loading="lazy" decoding="async" src="/assets/icons/maintenance-gear.svg" alt="บำรุงรักษา" width={28} height={28} />
<div>
<div style={{ fontWeight: 800, color: '#fbbf24' }}>{maintenanceGame.name}</div>
<div style={{ fontSize: 11, color: '#d4d4d8' }}>
รหัส: {maintenanceGame.code} | เวอร์ชัน: v{maintenanceGame.version}
</div>
</div>
</div>
<p style={{ margin: '0 0 10px', fontSize: 12, color: '#e4e4e7', lineHeight: 1.5 }}>
{Number(maintenanceGame.is_maintenance) === 1
? 'เกมนี้อยู่ระหว่างการตั้งค่าและบำรุงรักษา ระบบชำระผลของผู้ให้บริการภายนอกยังไม่เชื่อมต่อ จึงยังไม่สามารถเริ่มเกมจริงได้'
: 'การตั้งค่าแพลตฟอร์มพร้อมแล้ว (รูปแบบการเชื่อมต่อ: ' + (maintenanceGame.integration_type || 'PLATFORM_MANAGED') + '） แต่ยังไม่ได้เชื่อมต่อเกมจากผู้ให้บริการภายนอก จึงไม่แสดงการเริ่มเกมปลอม'}
</p>
<button type="button" className="ui-btn" style={{ background: '#f5c518', color: '#18181b', width: '100%' }} onClick={() => setMaintenanceGame(null)}>
รับทราบ
</button>
</section>
)}
{/* Game Lobby Grid */}
<section>
<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
<h2 style={{ margin: 0, fontSize: 15 }}>เกมยอดนิยมแนะนำ</h2>
<button type="button" onClick={() => { setCategoryFilter('all'); setProviderFilter('all'); navigate('games'); }} style={{ background: 'transparent', border: 'none', color: '#f5c518', fontSize: 12, cursor: 'pointer' }}>
ดูเกมทั้งหมด ›
</button>
<button type="button" onClick={() => { setCategoryFilter('favorites'); navigate('games'); }} style={{ background: 'transparent', border: '1px solid rgba(245,197,24,.35)', borderRadius: 20, padding: '5px 9px', color: '#f5c518', fontSize: 11, cursor: 'pointer' }}>💗 ชอบ</button>
</div>
{homePopularGames.length === 0 ? (
<div className="ui-card" style={{ textAlign: 'center', color: '#a1a1aa' }}>ยังไม่มีเกมยอดนิยมแนะนำ</div>
) : (
<div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
{homePopularGames.map((g) => (
<div
key={g.id}
onClick={() => { if (!userToken) { navigate('auth'); return; } if (Number(g.is_maintenance) === 0 && g.release_status === 'PUBLISHED' && g.entry_url) setActiveGame(g); else setMaintenanceGame(g); }}
className="ui-card game-card-v3"
style={{ padding: 9, cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 7 }}
>
<div className="game-art-v3">
<img className="game-art-image-v3" src={g.cover_url || '/assets/games/game-placeholder.svg'} alt={gameDisplayName(g)} loading="lazy" decoding="async" />
<button type="button" className={`game-favorite-btn ${favoriteGameIds.includes(g.id) ? 'is-favorite' : ''}`} aria-label={favoriteGameIds.includes(g.id) ? 'Remove from favorites' : 'Add to favorites'} aria-pressed={favoriteGameIds.includes(g.id)} onClick={(event) => { event.stopPropagation(); void toggleFavorite(g.id); }}>★</button>
{Number(g.is_self_owned) === 1 && <span className="game-owned-ribbon"><img src="/assets/icons/win-mark.svg" alt="WIN"/> เกมของเรา</span>}
<span className="game-status-pill">{Number(g.is_maintenance) === 1 ? 'กำลังปรับปรุง' : 'พร้อมตั้งค่า'}</span>
{Number(g.multiplier_visible) !== 0 && Number(g.max_multiplier || 0) > 0 && <span className={`game-max-multiplier multiplier-${g.provider_style_key || 'default'}`}>{Number(g.max_multiplier)}x</span>}
</div>
<div style={{ fontWeight: 700, fontSize: 13 }}>{gameDisplayName(g)}</div>
<div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#a1a1aa' }}>
<span>{{ slots: 'สล็อต', '3d_lottery': 'หวย', lottery: 'หวย', fishing: 'เกมตกปลา', sports: 'กีฬา', baccarat: 'บาคาร่า' }[g.category_code] || 'เกม'}</span>

</div>
</div>
))}
</div>
)}
</section>
</>
)}
{/* 2. เกมหมวดหมู่ */}
{page === 'games' && (
<section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
<div style={{ display: 'flex', gap: 8 }}>
{(['all', 'slots', '3d_lottery', 'fishing', 'sports', 'baccarat', 'favorites'] as const).map((cat) => (
<button
key={cat}
type="button"
className="ui-btn"
onClick={() => { setCategoryFilter(cat); if (cat !== 'slots') setProviderFilter('all'); else setProviderFilter('all'); }}
style={{
flex: 1,
background: categoryFilter === cat ? '#f5c518' : '#222429',
color: categoryFilter === cat ? '#18181b' : '#ffffff'
}}
>
{cat === 'all' ? 'เกมทั้งหมด' : cat === 'slots' ? 'สล็อต' : cat === '3d_lottery' ? 'หวย' : cat === 'fishing' ? 'เกมตกปลา' : cat === 'sports' ? 'กีฬา' : cat === 'baccarat' ? 'บาคาร่า' : '💗 ชอบ'}
</button>
))}
</div>
{categoryFilter === 'slots' && <div className="bw-provider-filter">
<div className="bw-provider-logos">{providerOptions.map((provider) => <button type="button" key={provider.code} className={providerFilter === provider.code ? 'is-active' : ''} onClick={() => setProviderFilter(provider.code)} title={provider.name}><img src={provider.logo} alt=""/><span>{provider.name}</span></button>)}</div>
<label className="bw-provider-select-label">ผู้ให้บริการเกม<select value={providerFilter} onChange={(e) => setProviderFilter(e.target.value)}><option value="all">สล็อตทั้งหมด · เรียงตามตัวคูณสูงสุด</option>{providerOptions.map((provider) => <option key={provider.code} value={provider.code}>{provider.name}</option>)}</select></label>
</div>}
<div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
{filteredGames.length === 0 && <div className="ui-card" style={{ gridColumn: '1 / -1', textAlign: 'center', color: '#a1a1aa', padding: 24 }}>{categoryFilter === 'favorites' ? 'ยังไม่มีเกมที่ถูกใจ กด ★ บนปกเกมเพื่อบันทึกไว้ที่นี่' : 'ไม่มีเกมในหมวดนี้'}</div>}
{filteredGames.map((g) => (
<div key={g.id} onClick={() => { if (!userToken) { navigate('auth'); return; } if (Number(g.is_maintenance) === 0 && g.release_status === 'PUBLISHED' && g.entry_url) setActiveGame(g); else setMaintenanceGame(g); }} className="ui-card game-card-v3" style={{ padding: 9, cursor: 'pointer' }}>
<div className="game-art-v3"><img className="game-art-image-v3" src={g.cover_url || '/assets/games/game-placeholder.svg'} alt={gameDisplayName(g)} loading="lazy" decoding="async" /><button type="button" className={`game-favorite-btn ${favoriteGameIds.includes(g.id) ? 'is-favorite' : ''}`} aria-label={favoriteGameIds.includes(g.id) ? 'Remove from favorites' : 'Add to favorites'} aria-pressed={favoriteGameIds.includes(g.id)} onClick={(event) => { event.stopPropagation(); void toggleFavorite(g.id); }}>★</button>{Number(g.is_self_owned) === 1 && <span className="game-owned-ribbon"><img src="/assets/icons/win-mark.svg" alt="WIN"/> เกมของเรา</span>}<span className="game-status-pill">{Number(g.is_maintenance) === 1 ? 'กำลังปรับปรุง' : 'พร้อมตั้งค่า'}</span>{Number(g.multiplier_visible) !== 0 && Number(g.max_multiplier || 0) > 0 && <span className={`game-max-multiplier multiplier-${g.provider_style_key || 'default'}`}>{Number(g.max_multiplier)}x</span>}</div>
<div style={{ fontWeight: 700, fontSize: 13, marginTop: 6 }}>{gameDisplayName(g)}</div>
<div style={{ fontSize: 11, color: '#a1a1aa', marginTop: 2 }}>
v{g.version} · {Number(g.is_maintenance) === 1 ? 'กำลังปรับปรุง' : 'ยังไม่พร้อมเปิดให้บริการ'}
</div>
</div>
))}
</div>
</section>
)}
{/* เข้าสู่ระบบ / สมัครสมาชิก */}
{page === 'auth' && (recoveryOpen ? <AccountRecoveryPage onBack={() => setRecoveryOpen(false)} onSuccess={(token) => { setUserToken(token); setRecoveryOpen(false); setPage('home'); showNotice('รีเซ็ตรหัสผ่านสำเร็จ เข้าสู่ระบบให้อัตโนมัติแล้ว','success'); }} /> : (
<section className="auth-screen">
<div className="auth-scene" aria-hidden="true"><img src="/assets/backgrounds/chanad-beach-login.svg" alt="" /></div>
<div className="auth-glass-card">
<div className="auth-brand"><img src="/assets/brand/chanad-c-orb.svg" alt=""/><span>CHANAD</span><button type="button" className="auth-language-toggle" onClick={()=>setLanguage(uiLanguage==='th'?'en':'th')}>{uiLanguage==='th'?'EN':'ไทย'}</button></div>
<div style={{fontSize:12,color:'#6b8580',marginBottom:16}}>{uiLanguage === 'en' ? 'A calm place for your favourite games' : 'พื้นที่แห่งความผ่อนคลายและความบันเทิงของคุณ'}</div>
<div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
<button
type="button"
className="ui-btn"
onClick={() => setAuthMode('login')}
style={{ flex: 1, background: authMode === 'login' ? '#f5c518' : '#16171a', color: authMode === 'login' ? '#18181b' : '#fff' }}
>
{uiLanguage === 'en' ? 'Log in' : 'เข้าสู่ระบบ'}
</button>
<button
type="button"
className="ui-btn"
onClick={() => setAuthMode('register')}
style={{ flex: 1, background: authMode === 'register' ? '#f5c518' : '#16171a', color: authMode === 'register' ? '#18181b' : '#fff' }}
>
{uiLanguage === 'en' ? 'Create account' : 'สมัครสมาชิกใหม่'}
</button>
</div>

<form onSubmit={handleUserAuthSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
{authMode === 'register' ? <AuthRuleField label={uiLanguage==='en'?'Username':'ชื่อผู้ใช้'} value={authUsername} onChange={setAuthUsername} visible valid={/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z\d]{9,32}$/.test(authUsername)} hint={uiLanguage==='en'?'9–32 characters; include uppercase, lowercase and a number. No symbols.':'อย่างน้อย 9 ตัวอักษร ต้องมี A-Z, a-z และตัวเลข ห้ามใช้อักขระพิเศษ'} placeholder={uiLanguage==='en'?'Enter username':'กรอกชื่อผู้ใช้'} /> : <input className="ui-input" autoComplete="username" placeholder={uiLanguage==='en'?'Username':'ชื่อผู้ใช้'} value={authUsername} onChange={(e) => setAuthUsername(e.target.value)} required />}
{authMode === 'register' ? <AuthRuleField label={uiLanguage==='en'?'Password':'รหัสผ่าน'} value={authPassword} onChange={setAuthPassword} visible valid={/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z\d]{9,128}$/.test(authPassword)} hint={uiLanguage==='en'?'9–128 characters; include uppercase, lowercase and a number. No symbols.':'อย่างน้อย 9 ตัวอักษร ต้องมี A-Z, a-z และตัวเลข ห้ามใช้อักขระพิเศษ'} placeholder={uiLanguage==='en'?'Create password':'สร้างรหัสผ่าน'} password /> : <AuthPasswordInput className="ui-input" autoComplete="current-password" placeholder={uiLanguage==='en'?'Password':'รหัสผ่าน'} value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} required />}
{authMode === 'register' && <>

<div className="auth-invite-field"><label>{uiLanguage==='en'?'Invite code (optional)':'รหัสเชิญ (ไม่บังคับ)'}</label><input className="ui-input" placeholder={uiLanguage==='en'?'Enter invite code (if any)':'กรอกรหัสเชิญ (ถ้ามี)'} value={authInviteCode} onChange={(e) => setAuthInviteCode(e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0,8))} />{authInviteCode && <small className={/^[A-Za-z0-9]{8}$/.test(authInviteCode) ? 'is-valid' : 'is-invalid'}>{/^[A-Za-z0-9]{8}$/.test(authInviteCode) ? (uiLanguage==='en'?'✓ Valid format':'✓ รูปแบบถูกต้อง') : (uiLanguage==='en'?'✕ Invite code must be 8 letters or numbers':'✕ รหัสเชิญต้องมี 8 ตัวอักษรหรือตัวเลข')}</small>}</div>
</>}
{captchaRequired && <div className="auth-captcha-event"><div className="auth-captcha-title">{uiLanguage==='en'?'Security check required':'ตรวจพบความเสี่ยง กรุณายืนยันว่าไม่ใช่บอท'}</div><div style={{ display: 'grid', gridTemplateColumns: '112px 1fr auto', gap: 8, alignItems: 'center' }}>{captchaImage ? <img src={captchaImage} alt="CAPTCHA" width={112} height={44} /> : <div style={{ height:44, background:'#222429', borderRadius:8 }} />}<input className="ui-input" inputMode="numeric" maxLength={4} placeholder={uiLanguage==='en'?'4-digit code':'รหัส 4 หลัก'} value={captchaCode} onChange={(e) => setCaptchaCode(e.target.value.replace(/\D/g, '').slice(0,4))} required /><button type="button" className="ui-btn" onClick={() => void loadCaptcha()} style={{ background:'#33343a',color:'#fff' }}>↻</button></div></div>}
<button type="submit" className="ui-btn auth-submit" disabled={authSubmitting} style={{ background: '#f5c518', color: '#18181b', marginTop: 4 }}>
{authMode === 'login' ? (uiLanguage==='en'?'Log in':'เข้าสู่ระบบ') : (uiLanguage==='en'?'Create account':'สร้างบัญชี')}
</button>
</form>
{authMode === 'login' && <div className="auth-telegram-login"><div className="auth-telegram-divider"><span>หรือเข้าสู่ระบบด้วย</span></div><button type="button" className="auth-telegram-button" onClick={()=>void beginTelegramLogin()} disabled={telegramLoginBusy || Boolean(telegramChallenge)}><span aria-hidden="true">➤</span>{telegramLoginBusy?'กำลังเชื่อมต่อ…':telegramChallenge?'รอการยืนยันใน Telegram':'เข้าสู่ระบบด้วย Telegram'}</button>{telegramLoginMessage && <p role="status">{telegramLoginMessage}</p>}{telegramStartUrl && <><a href={telegramStartUrl} target="_blank" rel="noreferrer">เปิด Telegram Bot อีกครั้ง</a><a href="https://telegram.org/apps" target="_blank" rel="noreferrer">ยังไม่มี Telegram? ดาวน์โหลดแอป</a><a href="https://web.telegram.org" target="_blank" rel="noreferrer">เปิด Telegram Web</a></>}</div>}
<div className="auth-card-foot"><button type="button" onClick={()=>setRecoveryOpen(true)}>{uiLanguage === 'en' ? 'Forgot password?' : 'ลืมรหัสผ่าน'}</button><button type="button" onClick={()=>setAuthMode('register')}>{uiLanguage === 'en' ? 'Register' : 'สมัครสมาชิก'}</button></div>
</div>
{/* auth-support-entry is now an animated feedback modal; navigate('support') remains available from the main support tab. */}
<button type="button" className="auth-support-entry auth-customer-fab" aria-label={uiLanguage==='en'?'Customer support':'ติดต่อฝ่ายบริการ'} onClick={()=>setFeedbackOpen(true)}><span>✦</span><small>{uiLanguage==='en'?'Support':'ช่วยเหลือ'}</small></button>
{feedbackOpen && <div className="auth-feedback-backdrop" role="presentation" onClick={()=>setFeedbackOpen(false)}><form className="auth-feedback-card" role="dialog" aria-modal="true" aria-labelledby="auth-feedback-title" onSubmit={submitLoginFeedback} onClick={e=>e.stopPropagation()}><button type="button" className="auth-feedback-close" onClick={()=>setFeedbackOpen(false)} aria-label={uiLanguage==='en'?'Close':'ปิด'}>×</button><h2 id="auth-feedback-title">{uiLanguage==='en'?'Report a problem / Contact us':'แจ้งปัญหา / ติดต่อเรา'}</h2><p>{uiLanguage==='en'?'Describe the issue and our team will get back to you.':'กรอกรายละเอียด แล้วทีมงานจะติดต่อกลับ'}</p><label>{uiLanguage==='en'?'Account / email / phone number affected':'บัญชี / อีเมล / เบอร์โทรศัพท์ที่พบปัญหา'}</label><input className="ui-input" value={feedbackAccount} onChange={e=>setFeedbackAccount(e.target.value)} required maxLength={160}/><label>{uiLanguage==='en'?'Describe the problem':'รายละเอียดปัญหา'}</label><textarea className="ui-input" value={feedbackProblem} onChange={e=>setFeedbackProblem(e.target.value)} required rows={3} maxLength={2000}/><label>{uiLanguage==='en'?'Preferred contact method':'ช่องทางที่สะดวกให้ติดต่อ'}</label><select className="ui-input" value={feedbackMethod} onChange={e=>setFeedbackMethod(e.target.value as 'TELEGRAM'|'PHONE'|'WHATSAPP')}><option value="TELEGRAM">Telegram</option><option value="PHONE">{uiLanguage==='en'?'Phone':'หมายเลขโทรศัพท์'}</option><option value="WHATSAPP">WhatsApp</option></select><label>{uiLanguage==='en'?'Contact account or number':'บัญชีหรือหมายเลขสำหรับติดต่อกลับ'}</label><input className="ui-input" value={feedbackContact} onChange={e=>setFeedbackContact(e.target.value)} required maxLength={160}/><button className="ui-btn auth-submit" disabled={feedbackBusy}>{feedbackBusy?(uiLanguage==='en'?'Sending…':'กำลังส่ง…'):(uiLanguage==='en'?'Send feedback':'ส่งความคิดเห็น')}</button><small>{uiLanguage==='en'?'An administrator will contact you shortly.':'ผู้ดูแลระบบจะติดต่อคุณในภายหลัง～'}</small></form></div>}
</section>
))}
{/* 3. ภาพรวมกระเป๋าเงิน */}
{page === 'wallet' && (
<section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
<div className="ui-card chanad-wallet-card">
<div className="chanad-wallet-heading"><img loading="lazy" decoding="async" src="/assets/icons/wallet-balance.svg" alt="" width={25} height={25} /><h2>บัญชีของฉัน · THB</h2><span>กระเป๋าเงิน</span></div>
<div className="chanad-wallet-balance"><small>ยอดเงินที่ใช้ได้</small><strong>฿ {availBalance}</strong><span>ยอดเงินพร้อมใช้งาน</span></div>
<div className="chanad-wallet-pending"><span>เงินที่รอตรวจสอบ</span><b>฿ {frozenBalance}</b><small>ยังไม่สามารถถอนหรือใช้เดิมพันได้</small></div>
<div className="chanad-wallet-actions">
<button type="button" className="wallet-action-primary" onClick={() => navigate('deposit')}>ฝากเงิน</button>
<button type="button" className="wallet-action-secondary" onClick={() => navigate('withdraw')}>ถอนเงิน</button>
<button type="button" className="wallet-action-quiet" onClick={() => navigate('transactions')}>ประวัติรายการ</button>
</div>
</div>
</section>
)}
{/* 4. ศูนย์ฝากเงิน */}
{page === 'deposit' && (
<section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
<div className="ui-card">
<h2 style={{ margin: '0 0 8px', fontSize: 16 }}>ศูนย์ฝากเงิน</h2>
<div className="deposit-channel-grid">
{depositChannels.map((channel) => <button key={String(channel.channel_code)} type="button" className={`deposit-channel ${selectedDepositChannel===String(channel.channel_code)?'active':''}`} onClick={()=>{setSelectedDepositChannel(String(channel.channel_code));setCreatedDeposit(null);if(String(channel.channel_code)==='THAIPAY' && Boolean(thaipayStatus.maintenance))showNotice('THAIPAY อยู่ระหว่างปรับปรุง ยังไม่เปิดให้ทำธุรกรรม','warning');}}>
{Number(channel.is_recommended)===1&&<span className="deposit-hot deposit-hot-flame"><img src="/assets/icons/hot-flame.png" alt=""/> HOT</span>}
<img className="deposit-channel-upload-icon" src={String(channel.icon_data_url||(String(channel.channel_code)==='THAIQR'?'/assets/icons/thaiqr.png':String(channel.channel_code)==='USDT'?'/assets/icons/usdt.png':String(channel.channel_code)==='THAIPAY'?'/assets/icons/thaipay.png':'/assets/icons/deposit-piggy.svg'))} alt=""/>
<b>{String(channel.title||channel.channel_code)}</b><small>{String(channel.display_description||channel.channel_code)}</small>
{Number(channel.promo_percent)>0&&<span className="deposit-free">Free</span>}
</button>)}
</div>
{(() => {
const channel = depositChannels.find((item)=>String(item.channel_code)===selectedDepositChannel);
const isThaipay = selectedDepositChannel==='THAIPAY';
const promo = Number(channel?.promo_percent||0);
const amount = Number(depositAmount||0);
const promoMin = channel?.min_promo_amount==null?null:Number(channel.min_promo_amount);
const promoMax = channel?.max_promo_amount==null?null:Number(channel.max_promo_amount);
const promoEligible = promo>0 && amount>0 && (promoMin===null||amount>=promoMin) && (promoMax===null||amount<=promoMax);
const bonus = promoEligible ? Math.round(amount*promo)/100 : 0;
return <>
{channel ? <div style={{background:'#16171a',padding:12,borderRadius:12,fontSize:12,marginBottom:12}}>
<div style={{fontWeight:700,color:'#f5c518'}}>{String(channel.title)}</div>
{Boolean(channel.account_name)&&<div>ชื่อบัญชีรับเงิน: {String(channel.account_name)}</div>}
{Boolean(channel.account_no)&&<div>เลขบัญชี / กระเป๋าเงิน: {String(channel.account_no)}</div>}{Boolean(channel.qr_image_url)&&<img src={String(channel.qr_image_url)} alt="Payment QR" style={{display:'block',width:'min(100%,220px)',maxHeight:220,objectFit:'contain',margin:'10px auto',borderRadius:10}}/>}{Boolean(channel.network_name)&&<div>เครือข่าย: {String(channel.network_name)}</div>}
<div style={{whiteSpace:'pre-line',color:'#a1a1aa',marginTop:6}}>{String(channel.payment_instructions||'')}</div>
<div style={{marginTop:8,color:'#d4b56a'}}>วงเงินต่อรายการ: ฿{Number(channel.min_order_amount||1).toLocaleString()} – ฿{Number(channel.max_order_amount||500000).toLocaleString()}</div>
{promo>0&&<div style={{marginTop:5,color:'#86efac'}}>โบนัสฝากเงิน {promo}%{promoMin!==null?` · ขั้นต่ำ ฿${promoMin.toLocaleString()}`:''}{promoMax!==null?` · ยอดสูงสุดสำหรับสิทธิ์โบนัส ฿${promoMax.toLocaleString()}`:''}</div>}
</div> : <div className="deposit-channel-notice">ช่องทางฝากเงินนี้ยังไม่ได้ตั้งค่าหรือยังไม่เปิดใช้งาน</div>}
{isThaipay ? <div className="thaipay-info-panel">
<h3>{thaipayStatus.status === 'DISABLED' ? 'THAIPAY ปิดให้บริการชั่วคราว' : 'THAIPAY กำลังปรับปรุง · ขั้นตอนการฝากเงิน'}</h3>
<p>สถานะบริการ: {String(thaipayStatus.status || 'MAINTENANCE')} · เครือข่าย: {String(thaipayStatus.network || 'TRON_TRC20')} โปรดอย่าโอนเงินจนกว่าระบบธุรกรรมจะเปิดใช้งาน</p>
<div className="thaipay-steps"><div><b>01</b><span>รับคำสั่งฝากเงิน</span></div><div><b>02</b><span>เปิด Telegram</span></div><div><b>03</b><span>รอข้อความตอบกลับจากบอต</span></div><div><b>04</b><span>ตรวจสอบรายการและยืนยันรหัสธุรกรรม</span></div><div><b>05</b><span>รอระบบยืนยันยอดเงิน</span></div></div>
<p>โปรดใช้บอตและคำแนะนำการชำระเงินอย่างเป็นทางการของ CHANAD เท่านั้น การรับรอง ความร่วมมือ และเงื่อนไขการชดเชยต้องอ้างอิงเอกสารที่ตรวจสอบได้</p>
</div> : channel && <form onSubmit={async (e) => {
e.preventDefault();
setDepositModuleLoading(true);
try {
const res = await userFetch('/api/deposits/orders', {method:'POST',body:JSON.stringify({payerName:depositPayerName,amount:Number(depositAmount),channelCode:selectedDepositChannel})});
const data = await res.json();
if (!res.ok) {showNotice(thaiError(data.error,'สร้างรายการฝากเงินไม่สำเร็จ กรุณาลองอีกครั้ง'),'error');return;}
setCreatedDeposit({...data.order,channelCode:selectedDepositChannel});
showNotice(`สร้างรายการแล้ว ยอดที่ต้องชำระ ฿${data.order.payableAmount}`,'success');
await loadAllData();
} catch {showNotice('ไม่สามารถเชื่อมต่อเพื่อสร้างรายการฝากเงินได้ กรุณาลองอีกครั้ง','error');} finally {setDepositModuleLoading(false);}
}} style={{display:'flex',flexDirection:'column',gap:10}}>
<input className="ui-input" placeholder="ชื่อผู้โอนเงินจริง (ต้องตรงกับชื่อที่ผูกไว้)" value={depositPayerName} onChange={e=>setDepositPayerName(e.target.value)} required/>
<input className="ui-input" type="number" min={Number(channel.min_order_amount||1)} max={Number(channel.max_order_amount||500000)} step="0.01" placeholder="จำนวนเงินฝาก (THB)" value={depositAmount} onChange={e=>setDepositAmount(e.target.value)} required/>
{promoEligible&&<div className="deposit-promo-calc"><span>ยอดฝาก ฿{amount.toFixed(2)}</span><span>โบนัสเพิ่มเติม +฿{bonus.toFixed(2)}</span><b>ยอดเงินที่คาดว่าจะได้รับ ฿{(amount+bonus).toFixed(2)}</b></div>}
{promo>0&&!promoEligible&&<small style={{color:'#d4b56a'}}>ระบบจะคำนวณโบนัสอัตโนมัติเมื่อยอดฝากตรงตามเงื่อนไข</small>}
<button type="submit" className="ui-btn" disabled={depositModuleLoading||Number(channel.is_active)!==1} style={{background:'#f5c518',color:'#18181b'}}>สร้างรายการฝากเงิน</button>
{depositModuleLoading&&<div className="deposit-module-loader"><span className="deposit-module-spinner"/><span>โปรดรอ 1–5 วินาที ระบบกำลังสร้างรายการ</span></div>}
</form>}
{createdDeposit&&String(createdDeposit.channelCode)===selectedDepositChannel&&<form onSubmit={async(e)=>{e.preventDefault();const res=await userFetch(`/api/deposits/orders/${String(createdDeposit.orderNo)}/proof`,{method:'POST',body:JSON.stringify({confirmPhrase,proofImageUrl:proofUrl,txHashOrRef:txRef})});const data=await res.json();if(!res.ok){showNotice(`ส่งหลักฐานการชำระเงินไม่สำเร็จ：${data.error}`,'error');return;}showNotice('ส่งหลักฐานการชำระเงินแล้ว กำลังรอตรวจสอบ','success');setCreatedDeposit(null);setTxRef('');await loadAllData();}} style={{marginTop:14,paddingTop:14,borderTop:'1px solid #3f3f46',display:'flex',flexDirection:'column',gap:8}}>
<div style={{fontSize:12,color:'#4ade80'}}>หมายเลขรายการ: {String(createdDeposit.orderNo)} · ยอดชำระ: ฿{String(createdDeposit.payableAmount)}{Number(createdDeposit.bonusAmount||0)>0?` · โบนัส ฿${String(createdDeposit.bonusAmount)}`:''}</div>
<input className="ui-input" placeholder="หมายเลขธุรกรรม / Transaction ID" value={txRef} onChange={e=>setTxRef(e.target.value)} required/>
<input className="ui-input" placeholder="URL รูปหลักฐานการชำระเงิน" value={proofUrl} onChange={e=>setProofUrl(e.target.value)} required/>
<label style={{fontSize:12,color:'#a1a1aa'}}>การยืนยันการชำระเงิน: {DEPOSIT_CONFIRM_PHRASE}</label><input type="hidden" value={confirmPhrase} readOnly/>
<button type="submit" className="ui-btn" style={{background:'#16a34a',color:'#fff'}}>ส่งหลักฐานการชำระเงิน</button>
</form>}
</>;
})()}
</div>
</section>
)}
{/* 5. ศูนย์ถอนเงิน */}
{page === 'withdraw' && (
<section className="ui-card">
<h2 style={{ margin: '0 0 8px', fontSize: 16 }}>ศูนย์ถอนเงิน</h2>
<div style={{ fontSize: 12, color: '#a1a1aa', marginBottom: 10 }}>
ยอดเงินที่ถอนได้：<strong style={{ color: '#f5c518' }}>฿{availBalance}</strong>
</div>
{Number(profile?.frozen_balance || 0) > 0 && <div style={{padding:10,borderRadius:10,background:'#2b2418',border:'1px solid #8a682b',fontSize:12,color:'#f3d58e'}}>ยอดเงินที่ถูกระงับ: ฿{Number(profile?.frozen_balance || 0).toFixed(2)} · ยอดเงินส่วนนี้ยังไม่สามารถถอนได้</div>}
{withdrawalOrders.some((w)=>['CREATING','PENDING_REVIEW','REJECTED_NO_REFUND'].includes(String(w.status))) && <div style={{padding:12,borderRadius:12,background:'#2b2418',border:'1px solid #8a682b',fontSize:12,color:'#f3d58e'}}>มีคำขอถอนเงินที่ยังไม่เสร็จสิ้น กรุณารอผลการตรวจสอบจากเจ้าหน้าที่ก่อนส่งคำขอใหม่</div>}
{paymentAccounts.length === 0 ? (
<div>
<p style={{ fontSize: 12, color: '#f87171' }}>คุณยังไม่ได้เพิ่มบัญชีรับเงินของตนเอง กรุณาเพิ่มบัญชีก่อน</p>
<button type="button" className="ui-btn" style={{ background: '#f5c518', color: '#18181b' }} onClick={() => navigate('bank-cards')}>
ไปเพิ่มบัญชีรับเงิน
</button>
</div>
) : (
<form
onSubmit={async (e) => {
e.preventDefault();
const res = await userFetch('/api/withdrawals/orders', {
method: 'POST',
body: JSON.stringify({
paymentAccountId: selectedBankId || String(paymentAccounts[0].id),
amount: Number(withdrawAmount),
tradePassword: withdrawPin
})
});
const data = await res.json();
if (!res.ok) {
showNotice(thaiError(data.error, 'ถอนเงินไม่สำเร็จ กรุณาลองใหม่'), 'error');
return;
}
showNotice(`ส่งคำขอถอนเงินแล้ว (${data.orderNo}) และระงับยอดเงินเพื่อรอการตรวจสอบ`, 'success');
setWithdrawAmount('');
setWithdrawPin('');
await loadAllData();
}}
style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
>
<select className="ui-select" value={selectedBankId} onChange={(e) => setSelectedBankId(e.target.value)}>
{paymentAccounts.map((acc) => (
<option key={String(acc.id)} value={String(acc.id)}>
{String(acc.bank_or_wallet_name)} - {String(acc.account_number)} ({String(acc.account_holder_name)})
</option>
))}
</select>
<input className="ui-input" type="number" min="1" step="0.01" placeholder="จำนวนเงินถอน (THB)" value={withdrawAmount} onChange={(e) => setWithdrawAmount(e.target.value)} required />
<input className="ui-input" type="password" placeholder="รหัส PIN ธุรกรรม" value={withdrawPin} onChange={(e) => setWithdrawPin(e.target.value)} required />
{!hasTradePassword && (
<div style={{ fontSize: 11, color: '#fbbf24' }}>
คำแนะนำ: คุณยังไม่ได้ตั้งค่ารหัส PIN ธุรกรรม，กรุณาไปที่ศูนย์ความปลอดภัยเพื่อตั้งค่ารหัส PIN ธุรกรรม。
</div>
)}
<button type="submit" disabled={withdrawalOrders.some((w)=>['CREATING','PENDING_REVIEW','REJECTED_NO_REFUND'].includes(String(w.status)))} className="ui-btn" style={{ background: '#7c3aed', color: '#fff' }}>ส่งคำขอถอนเงิน</button>
</form>
)}
</section>
)}
{/* 6. ประวัติธุรกรรม */}
{page === 'transactions' && (
<section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
<div className="ui-card">
<h2 style={{ margin: '0 0 10px', fontSize: 16 }}>กระเป๋าเงินรายการบัญชีแยกประเภท</h2>
{ledgerEntries.length === 0 ? (
<div style={{ color: '#a1a1aa', fontSize: 12 }}>ยังไม่มีรายการเคลื่อนไหวในบัญชี</div>
) : (
ledgerEntries.map((item) => (
<div key={String(item.id)} style={{ padding: '8px 0', borderBottom: '1px solid #2e3138', fontSize: 12 }}>
<div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
<span>{String(item.entry_type)}</span>
<span style={{ color: '#f5c518' }}>฿ {Number(item.amount).toFixed(2)}</span>
</div>
<div style={{ color: '#a1a1aa', fontSize: 11 }}>
ยอดเงินที่ใช้ได้หลังเปลี่ยนแปลง: ฿{Number(item.balance_after).toFixed(2)}
</div>
</div>
))
)}
</div>
<div className="ui-card">
<h3 style={{ margin: '0 0 8px', fontSize: 14 }}>สถานะคำสั่งฝากและถอน</h3>
{depositOrders.map((d) => (
<div key={String(d.id)} style={{ fontSize: 12, padding: '6px 0', borderBottom: '1px solid #2e3138' }}>
[ฝากเงิน] {String(d.order_no)} · ชำระจริง ฿{Number(d.payable_amount).toFixed(2)} · <strong>{String(d.status)}</strong>
</div>
))}
{withdrawalOrders.map((w) => (
<div key={String(w.id)} style={{ fontSize: 12, padding: '6px 0', borderBottom: '1px solid #2e3138' }}>
[ถอนเงิน] {String(w.order_no)} · จำนวนเงิน ฿{Number(w.amount).toFixed(2)} · <strong>{String(w.status)}</strong>
</div>
))}
</div>
</section>
)}
{/* V6 customer support */}
{page === 'support' && (
<section style={{display:'flex',flexDirection:'column',gap:14}}>
  <div className="ui-card" style={{padding:18,background:'radial-gradient(circle at 85% 0%,rgba(207,169,91,.22),transparent 42%),linear-gradient(145deg,#20232b,#14161b)',borderColor:'rgba(216,181,99,.35)'}}>
    <div style={{fontSize:10,letterSpacing:2,color:'#d8b563',fontWeight:800}}>CHANAD CUSTOMER CARE</div>
    <h2 style={{fontSize:22,margin:'8px 0 6px',color:'#f5e3b4'}}>ศูนย์บริการลูกค้า</h2>
    <p style={{fontSize:12,color:'#c3c5cb',lineHeight:1.7,margin:0}}>ทีมบริการพร้อมช่วยเหลือคุณตลอด 24 ชั่วโมง ทุกวัน</p>
    <div style={{display:'flex',gap:8,marginTop:14,alignItems:'center'}}><span style={{width:8,height:8,borderRadius:20,background:'#35c985',boxShadow:'0 0 12px rgba(53,201,133,.7)'}}/><span style={{fontSize:11,color:'#d9e6dc'}}>บริการ 24/7</span><span style={{fontSize:11,color:'#8f949d'}}>·</span><span style={{fontSize:11,color:'#aeb4bd'}}>ช่องทางติดต่ออย่างเป็นทางการ</span></div>
  </div>
  {(['TELEGRAM','WHATSAPP'] as const).map((key)=>{ const channel=supportChannels.find((item)=>String(item.channel_key)===key); const enabled=Number(channel?.is_enabled||0)===1 && Boolean(String(channel?.contact_url||'')); const busy=String(channel?.service_status||'AVAILABLE')==='BUSY'; return <div key={key} className="ui-card" style={{display:'flex',alignItems:'center',gap:14,padding:16,background:'linear-gradient(135deg,#252932,#1b1e25)',borderColor:enabled?'rgba(216,181,99,.3)':'#343943'}}>
    <div style={{width:54,height:54,borderRadius:16,background:key==='TELEGRAM'?'#229ED9':'#25D366',display:'grid',placeItems:'center',flex:'0 0 54px',boxShadow:'0 8px 22px rgba(0,0,0,.24)'}}>
      {key==='TELEGRAM'?<svg viewBox="0 0 24 24" width="30" height="30" aria-label="Telegram"><path fill="#fff" d="M21.6 4.2 18.4 20c-.2 1.1-.9 1.4-1.8.9l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.4-5.1 9.3-8.4c.4-.4-.1-.6-.6-.2L6 13.5l-4.9-1.5c-1.1-.3-1.1-1 .2-1.5L20.4 3c.9-.3 1.6.2 1.2 1.2Z"/></svg>:<svg viewBox="0 0 24 24" width="30" height="30" aria-label="WhatsApp"><path fill="#fff" d="M12 2a9.8 9.8 0 0 0-8.4 14.8L2.3 22l5.4-1.4A10 10 0 1 0 12 2Zm0 18.1a8.1 8.1 0 0 1-4.1-1.1l-.3-.2-3.2.8.9-3.1-.2-.3A8.1 8.1 0 1 1 12 20.1Zm4.5-6.1c-.2-.1-1.4-.7-1.6-.8s-.4-.1-.5.1-.6.8-.8.9-.3.2-.5.1a6.6 6.6 0 0 1-1.9-1.2 7 7 0 0 1-1.3-1.6c-.1-.2 0-.3.1-.4l.4-.5.2-.4c.1-.1 0-.3 0-.4s-.5-1.3-.7-1.8c-.2-.5-.4-.4-.5-.4h-.5c-.2 0-.4.1-.6.3s-.8.8-.8 1.9.8 2.2.9 2.4a9 9 0 0 0 3.5 3.1c.5.2.9.4 1.2.5.5.2 1 .2 1.4.1.4-.1 1.4-.6 1.6-1.1s.2-1 .2-1.1-.2-.2-.4-.3Z"/></svg>}
    </div>
    <div style={{flex:1,minWidth:0}}><div style={{fontWeight:800,fontSize:15}}>{key==='TELEGRAM'?'Telegram':'WhatsApp'}</div><div style={{fontSize:11,color:'#aeb4bd',marginTop:4}}>{enabled?(busy?'เจ้าหน้าที่กำลังให้บริการลูกค้าท่านอื่น':'พร้อมให้บริการ'):'ช่องทางนี้ยังไม่พร้อมใช้งาน'}</div><div style={{fontSize:10,color:'#d8b563',marginTop:5}}>24 ชั่วโมง · 7 วัน</div></div>
    <button type="button" disabled={!enabled} className="ui-btn" onClick={()=>{if(enabled) window.open(String(channel?.contact_url),'_blank','noopener,noreferrer')}} style={{background:enabled?'linear-gradient(100deg,#b68b3b,#f2d27c)':'#3a3d45',color:enabled?'#171717':'#9297a1',whiteSpace:'nowrap'}}>ติดต่อ</button>
  </div>;})}
  <div className="ui-card" style={{padding:16,background:'#1c2027'}}>
    <div style={{fontSize:13,fontWeight:800,color:'#f0d28b',marginBottom:10}}>ก่อนติดต่อเจ้าหน้าที่</div>
    {['เตรียมหมายเลขสมาชิกของคุณ','ระบุรายละเอียดปัญหาให้ชัดเจน','แนบภาพหน้าจอเมื่อจำเป็น','อย่าเปิดเผยรหัสผ่านหรือรหัส PIN'].map((item,i)=><div key={item} style={{display:'flex',gap:10,padding:'8px 0',borderTop:i?'1px solid #30343c':'none',fontSize:12,color:'#c4c8cf'}}><span style={{color:'#d8b563',fontWeight:800}}>0{i+1}</span><span>{item}</span></div>)}
  </div>
  <div style={{textAlign:'center',fontSize:10,color:'#777f8b',padding:'4px 0 12px'}}>CHANAD · CUSTOMER SUPPORT · 24/7</div>
</section>
)}
{/* 6. Cashback rebate */}
{page === 'rebate' && (
<section className="bw-rebate-page">
<div className="bw-rebate-hero"><div className="bw-rebate-kicker">วันนี้</div><h2>เงินคืนจากยอดเดิมพัน</h2><strong>2.5%</strong><p>คำนวณจากยอดเดิมพันที่เข้าเงื่อนไข รอบรับเงินคืนทุก 15 นาที</p><div className="rz-stats"><div><span>ยอดเงินคืน 30 วัน</span><b>฿{Number(rebateInfo?.total30Days || 0).toFixed(2)}</b></div><div><span>จำนวนเงินที่สามารถรับได้</span><b>฿{Number(rebateInfo?.availableAmount || 0).toFixed(2)}</b></div></div><div className="bw-rebate-amount">฿{Number(rebateInfo?.availableAmount || 0).toFixed(2)}</div><small>ยอดเงินคืนที่รอรับ</small><button className="bw-gold-btn" disabled={rebateBusy || Number(rebateInfo?.availableAmount || 0) <= 0 || rebateInfo?.canClaim === false} onClick={()=>void claimRebate()}>{rebateBusy ? 'กำลังรับเงินคืน…' : 'รับเงินคืนตอนนี้'}</button><div className="bw-rebate-next">{rebateInfo?.nextClaimAt ? `รอบถัดไป: ${new Date(String(rebateInfo.nextClaimAt)).toLocaleString('th-TH')}` : 'พร้อมคำนวณรอบใหม่'}</div></div>
<div className="bw-card"><div className="bw-card-h">สรุปเงินคืน 30 วันล่าสุด</div><div className="bw-rebate-total">฿{Number(rebateInfo?.total30Days || 0).toFixed(2)}</div><small className="bw-rebate-muted">ยอดเงินคืนที่รับแล้วในช่วง 30 วันย้อนหลัง</small></div>
<div className="bw-card"><div className="bw-card-h">ประวัติการรับเงินคืน</div>{Array.isArray(rebateInfo?.history) && (rebateInfo.history as Array<Record<string,unknown>>).length ? (rebateInfo.history as Array<Record<string,unknown>>).map((x)=><div className="bw-hist-row" key={String(x.id)}><span>{new Date(String(x.created_at)).toLocaleString('th-TH')}<small className="bw-rebate-muted">ยอดเดิมพัน ฿{Number(x.turnover || 0).toFixed(2)}</small></span><em className="ok">+฿{Number(x.amount || 0).toFixed(2)}</em></div>) : <div className="bw-empty">ยังไม่มีประวัติเงินคืน</div>}</div>
</section>
)}
{/* 7. Rewards center */}
{page === 'rewards' && (
<section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
<div className="ui-card">
<h2 style={{ margin: '0 0 8px', fontSize: 16 }}>ศูนย์โบนัส (รอรับ: {unreadRewards}）</h2>
{publicCampaigns.length > 0 && <div style={{ display:'grid',gap:8,marginBottom:12 }}><div style={{fontSize:12,color:'#d9b75e',fontWeight:800}}>กิจกรรมและสิทธิพิเศษ</div>{publicCampaigns.map((campaign)=><div key={String(campaign.id)} className="ui-card" style={{display:'flex',gap:10,alignItems:'center',padding:10,borderColor:'rgba(215,174,74,.3)'}}>{Boolean(campaign.banner_asset) && <img loading="lazy" decoding="async" src={String(campaign.banner_asset)} alt="" width={78} height={54} style={{objectFit:'cover',borderRadius:8}}/>}<div style={{minWidth:0}}><strong style={{fontSize:12}}>{String(campaign.title_th)}</strong><div style={{fontSize:11,color:'#aaa',marginTop:3}}>{String(campaign.body_th)}</div><div style={{fontSize:10,color:'#c9a24c',marginTop:3}}>{String(campaign.campaign_type)} · ตัวคูณยอดเดิมพัน {Number(campaign.wagering_multiplier).toFixed(1)}x</div></div></div>)}</div>}
<div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,minmax(0,1fr))', gap: 5, marginBottom: 12 }}>
{(['ALL','LOSS_RETURN','FREE','ACTIVITY','SURPRISE'] as const).map((filter) => <button key={filter} type="button" className="ui-btn" onClick={() => setRewardFilter(filter)} style={{ padding: '7px 3px', fontSize: 10, background: rewardFilter === filter ? '#c9a24c' : '#272a30', color: rewardFilter === filter ? '#171717' : '#ddd' }}>{filter === 'ALL' ? 'ทั้งหมด' : filter === 'LOSS_RETURN' ? 'คืนเงินจากยอดขาดทุน' : filter === 'FREE' ? 'โบนัสฟรี' : filter === 'ACTIVITY' ? 'โบนัสกิจกรรม' : 'โบนัสพิเศษ'}</button>)}
</div>
{rewardRecords.filter((r) => rewardFilter === 'ALL' || String(r.reward_type) === rewardFilter).length === 0 ? (
<div style={{ fontSize: 12, color: '#a1a1aa' }}>ยังไม่มีประวัติคืนเงินหรือโบนัสจากยอดขาดทุน</div>
) : (
rewardRecords.filter((r) => rewardFilter === 'ALL' || String(r.reward_type) === rewardFilter).map((r) => (
<div key={String(r.id)} className="reward-ticket">
<div className="reward-ticket-copy">
<div className="reward-ticket-kicker"><span>{String(r.reward_type) === 'LOSS_RETURN' ? 'LOSS RETURN' : String(r.reward_type) === 'FREE' ? 'FREE REWARD' : String(r.reward_type) === 'ACTIVITY' ? 'EVENT REWARD' : 'SURPRISE REWARD'}</span><span aria-hidden="true" style={{ color: '#a94a4a' }}>◆</span></div>
<div className="reward-ticket-name">{String(r.reward_name || r.description || 'โบนัส')}</div>
{Boolean(r.reward_remark) && <div className="reward-ticket-remark">{String(r.reward_remark)}</div>}
<div style={{ fontSize: 10, color: '#777b84', marginTop: 7 }}>{String(r.cycle_date || '')}</div>
</div>
<div className="reward-ticket-amount">
<div className="reward-ticket-amount-label">จำนวนโบนัส</div>
<div className="reward-ticket-amount-value">฿{Number(r.reward_amount).toFixed(2)}</div>
<img loading="lazy" decoding="async" className="reward-ticket-roll" src="/assets/rewards/reward-scroll.svg" alt="" aria-hidden="true" />
</div>
<div className="reward-ticket-action">
{r.status === 'UNCLAIMED' ? (
<button
 type="button"
 className="reward-claim-button"
onClick={async () => {
if (!userToken) { navigate('auth'); return; }
const res = await userFetch(`/api/rewards/${String(r.id)}/claim`, { method: 'POST' });
const data = await res.json();
if (!res.ok) {
showNotice(`รับโบนัสไม่สำเร็จ：${data.error}`, 'error');
return;
}
setClaimedRewardModal({ amount: Number(data.claimedAmount), name: String(r.reward_name || r.description || 'โบนัส') });
showNotice(`รับโบนัสสำเร็จ ฿${Number(data.claimedAmount).toFixed(2)}`, 'success');
await loadAllData();
}}
>
รับทันที
</button>
) : (
<span className="reward-claimed-label">รับแล้ว</span>
)}
</div>
</div>
))
)}
</div>
<div className="ui-card">
<h3 style={{ margin: '0 0 8px', fontSize: 14 }}>ประวัติการรับโบนัส ({rewardClaims.length})</h3>
{rewardClaims.map((c) => (
<div key={String(c.id)} style={{ fontSize: 12, padding: '6px 0', borderBottom: '1px solid #2e3138', color: '#d4d4d8' }}>
จำนวนเงินที่รับ ฿{Number(c.claimed_amount).toFixed(2)} · หมายเลขบัญชี {String(c.ledger_id).slice(0, 12)}...
</div>
))}
</div>
</section>
)}
{/* 8. VIP */}
{page === 'vip' && <VipPage userFetch={userFetch} notify={showNotice} onWalletChange={loadAllData} goWheel={() => navigate('wheel')} />}
{page === 'referral' && <ReferralPage userFetch={userFetch} notify={showNotice} />}
{page === 'wheel' && <WheelPage userFetch={userFetch} notify={showNotice} onWalletChange={loadAllData} />}
{page === 'rescue' && <RescuePage userFetch={userFetch} notify={showNotice} onWalletChange={loadAllData} />}
{/* 9. แก้ไขข้อมูลส่วนตัว */}
{page === 'profile-edit' && (
<section className="ui-card">
<h2 style={{ margin: '0 0 10px', fontSize: 16 }}>แก้ไขข้อมูลส่วนตัว</h2>
<form
onSubmit={async (e) => {
e.preventDefault();
const res = await userFetch('/api/user/profile', {
method: 'POST',
body: JSON.stringify({ nickname: editNickname, boundName: editBoundName, phone: editPhone })
});
if (!res.ok) {
showNotice('บันทึกข้อมูลไม่สำเร็จ', 'error');
return;
}
showNotice('อัปเดตข้อมูลส่วนตัวแล้ว', 'success');
await loadAllData();
}}
style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
>
<input className="ui-input" placeholder="ชื่อที่แสดง" value={editNickname} onChange={(e) => setEditNickname(e.target.value)} />
<input className="ui-input" placeholder="ผูกชื่อจริง (ใช้ตรวจสอบการโอนฝากเงิน)" value={editBoundName} onChange={(e) => setEditBoundName(e.target.value)} />
<input className="ui-input" placeholder="หมายเลขโทรศัพท์" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
<button type="submit" className="ui-btn" style={{ background: '#f5c518', color: '#18181b' }}>บันทึกข้อมูลส่วนตัว</button>
</form>
</section>
)}
{/* 10. จัดการบัญชีธนาคารและบัญชีรับเงิน */}
{page === 'bank-cards' && (
<section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
<div className="ui-card">
<h2 style={{ margin: '0 0 10px', fontSize: 16 }}>บัญชีรับเงินที่ผูกไว้ ({paymentAccounts.length})</h2>
{paymentAccounts.map((acc) => (
<div key={String(acc.id)} style={{ padding: 10, borderRadius: 10, background: '#16171a', marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
<div style={{ fontSize: 12 }}>
<div style={{ fontWeight: 700 }}>{String(acc.bank_or_wallet_name)} {Number(acc.is_default) === 1 ? '(ค่าเริ่มต้น)' : ''}</div>
<div style={{ color: '#a1a1aa' }}>{String(acc.account_number)} · {String(acc.account_holder_name)}</div>
</div>
<div style={{ display: 'flex', gap: 6 }}>
{Number(acc.is_default) !== 1 && (
<button
type="button"
className="ui-btn"
style={{ background: '#27272a', color: '#f5c518', fontSize: 11, padding: '4px 10px', minHeight: 28 }}
onClick={async () => {
const pin = window.prompt('กรุณากรอกรหัสผ่านการเงิน');
if (!pin) return;
const res = await userFetch(`/api/user/payment-accounts/${String(acc.id)}/default`, { method: 'POST', body: JSON.stringify({ tradePassword: pin }) });
if (!res.ok) { showNotice('ยืนยันไม่สำเร็จ กรุณาตรวจสอบรหัส PIN ธุรกรรม', 'error'); return; }
showNotice('ตั้งเป็นบัญชีรับเงินเริ่มต้นแล้ว', 'success');
await loadAllData();
}}
>
ตั้งเป็นค่าเริ่มต้น
</button>
)}
<button
type="button"
className="ui-btn"
style={{ background: '#dc2626', color: '#fff', fontSize: 11, padding: '4px 10px', minHeight: 28 }}
onClick={async () => {
const pin = window.prompt('กรุณากรอกรหัสผ่านการเงินเพื่อยืนยันการลบ');
if (!pin) return;
const res = await userFetch(`/api/user/payment-accounts/${String(acc.id)}`, { method: 'DELETE', body: JSON.stringify({ tradePassword: pin }) });
if (!res.ok) {
showNotice('บัญชีนี้มีคำขอถอนเงินที่ยังไม่เสร็จ จึงยังลบไม่ได้', 'error');
return;
}
showNotice('ลบบัญชีรับเงินแล้ว', 'success');
await loadAllData();
}}
>
ลบ
</button>
</div>
</div>
))}
</div>
<div className="ui-card">
<h3 style={{ margin: '0 0 10px', fontSize: 14 }}>เพิ่มบัญชีธนาคาร / กระเป๋าเงินอิเล็กทรอนิกส์</h3>
<form
onSubmit={async (e) => {
e.preventDefault();
const res = await userFetch('/api/user/profile', {
method: 'POST',
body: JSON.stringify({ bankName: newBankName, accountNumber: newBankNo, setDefaultBank: newBankDefault, tradePassword: bindWalletPin, accountType: newBankType, network: newBankType === 'TRC20' ? 'TRC20' : undefined })
});
if (!res.ok) {
showNotice('เพิ่มบัญชีรับเงินไม่สำเร็จ', 'error');
return;
}
showNotice('เพิ่มบัญชีรับเงินแล้ว', 'success');
setNewBankNo('');
setBindWalletPin('');
await loadAllData();
}}
style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
>
<select className="ui-select" value={newBankType} onChange={(e) => setNewBankType(e.target.value as 'THAI_BANK' | 'TRC20')}><option value="THAI_BANK">บัญชีธนาคารไทย</option><option value="TRC20">กระเป๋า USDT TRC20</option></select>
<input className="ui-input" placeholder="ชื่อธนาคารหรือกระเป๋าเงิน (เช่น KBANK / PromptPay)" value={newBankName} onChange={(e) => setNewBankName(e.target.value)} required />
<input className="ui-input" type="password" placeholder="รหัสผ่านการเงิน" value={bindWalletPin} onChange={(e) => setBindWalletPin(e.target.value)} required />
<input className="ui-input" placeholder="เลขบัญชี / หมายเลขบัตร" value={newBankNo} onChange={(e) => setNewBankNo(e.target.value)} required />
<label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
<input type="checkbox" checked={newBankDefault} onChange={(e) => setNewBankDefault(e.target.checked)} />
ตั้งเป็นบัญชีรับเงินถอนเริ่มต้น
</label>
<button type="submit" className="ui-btn" style={{ background: '#f5c518', color: '#18181b' }}>ยืนยันการผูกบัญชี</button>
</form>
</div>
</section>
)}
{/* 11. ศูนย์ความปลอดภัย */}
{page === 'security' && (
<section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
<SecurityScore userFetch={userFetch} onNav={(t) => { if (t.startsWith('#')) document.getElementById(t.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' }); else navigate(t as UserPage); }} onLogout={() => void handleUserLogout()} />
<div id="sec-recovery" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}><SecurityEmailCard request={userFetch} />
<TelegramSecurityCard request={userFetch} /></div>
<div className="ui-card" id="sec-trade-pin">
<h2 style={{ margin: '0 0 8px', fontSize: 16 }}>ตั้งค่ารหัส PIN ธุรกรรม (จัดเก็บด้วยแฮช PBKDF2-SHA256)</h2>
<form
onSubmit={async (e) => {
e.preventDefault();
const res = await userFetch('/api/user/security/password', {
method: 'POST',
body: JSON.stringify({ currentTradePassword: curTradePin, currentLoginPassword: curLoginPwdForTrade, newTradePassword: newTradePin })
});
const data = await res.json();
if (!res.ok) {
showNotice(`แก้ไขไม่สำเร็จ：${data.error}`, 'error');
return;
}
showNotice('อัปเดตรหัส PIN ธุรกรรมอย่างปลอดภัยแล้ว', 'success');
setCurTradePin('');
setNewTradePin('');
await loadAllData();
}}
style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
>
{hasTradePassword ? <input className="ui-input" type="password" placeholder="รหัส PIN ปัจจุบัน" value={curTradePin} onChange={(e) => setCurTradePin(e.target.value)} required /> : <input className="ui-input" type="password" placeholder="ตั้งค่าครั้งแรก: ป้อนรหัสผ่านเข้าสู่ระบบเพื่อยืนยันตัวตน" value={curLoginPwdForTrade} onChange={(e) => setCurLoginPwdForTrade(e.target.value)} required />}
<input className="ui-input" type="password" placeholder="รหัส PIN ใหม่ (อย่างน้อย 6 หลัก)" value={newTradePin} onChange={(e) => setNewTradePin(e.target.value)} required />
<button type="submit" className="ui-btn" style={{ background: '#f5c518', color: '#18181b' }}>บันทึกรหัส PIN ธุรกรรม</button>
</form>
</div>
<div className="ui-card" id="sec-login-pwd">
<h3 style={{ margin: '0 0 8px', fontSize: 14 }}>{passwordSetupRequired ? 'ผูกรหัสผ่านเข้าสู่ระบบ' : 'เปลี่ยนรหัสผ่านเข้าสู่ระบบ'}</h3>
{passwordSetupRequired && <p style={{fontSize:12,color:'#a77b2b',lineHeight:1.6}}>บัญชีนี้สมัครผ่าน Telegram ยังไม่มีรหัสผ่านเข้าสู่ระบบ กรุณาตั้งรหัสผ่านเพื่อป้องกันบัญชีสูญหาย</p>}
<form
onSubmit={async (e) => {
e.preventDefault();
const res = await userFetch('/api/user/security/login-password', {
method: 'POST',
body: JSON.stringify({ ...(passwordSetupRequired ? {} : { currentPassword: curLoginPwd }), newPassword: newLoginPwd })
});
const data = await res.json();
if (!res.ok) {
showNotice(`เปลี่ยนรหัสผ่านเข้าสู่ระบบไม่สำเร็จ：${data.error}`, 'error');
return;
}
showNotice(passwordSetupRequired ? 'ผูกรหัสผ่านเข้าสู่ระบบสำเร็จ' : 'อัปเดตรหัสผ่านเข้าสู่ระบบแล้ว', 'success');
setPasswordSetupRequired(false);
setCurLoginPwd('');
setNewLoginPwd('');
}}
style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
>
{!passwordSetupRequired && <input className="ui-input" type="password" placeholder="รหัสผ่านปัจจุบัน" value={curLoginPwd} onChange={(e) => setCurLoginPwd(e.target.value)} required />}
<input className="ui-input" type="password" placeholder="รหัสผ่านใหม่ (9-128 ตัวอักษร ต้องมี A-Z, a-z และตัวเลข)" value={newLoginPwd} onChange={(e) => setNewLoginPwd(e.target.value)} required />
<button type="submit" className="ui-btn" style={{ background: '#27272a', color: '#fff' }}>{passwordSetupRequired ? 'ผูกรหัสผ่านและบันทึก' : 'อัปเดตรหัสผ่านเข้าสู่ระบบ'}</button>
</form>
</div>
</section>
)}
{/* 12. เช็กอินรายวัน */}
{page === 'checkin' && <CheckinPage userFetch={userFetch} notify={(t,k)=>showNotice(t,k||'warning')} onWalletChange={loadAllData} />}
{/* 13. การแจ้งเตือน */}
{page === 'notifications' && (
<section className="ui-card">
<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
<h2 style={{ margin: 0, fontSize: 16 }}>ข้อความภายในระบบ ({unreadMsgCount} ยังไม่อ่าน)</h2>
{unreadMsgCount > 0 && (
<button
type="button"
className="ui-btn"
style={{ background: '#27272a', color: '#f5c518', fontSize: 11, padding: '4px 10px', minHeight: 28 }}
onClick={async () => {
await Promise.all([userFetch('/api/user/notifications/read-all', { method: 'POST' }), userFetch('/api/user/inbox/read-all', { method: 'POST' })]);
setInboxMessages((items) => items.map((item) => ({ ...item, is_read: 1 })));
showNotice('ทำเครื่องหมายข้อความทั้งหมดว่าอ่านแล้ว', 'success');
await loadAllData();
}}
>
ทั้งหมดอ่านแล้ว
</button>
)}
</div>
{inboxMessages.length > 0 && <div style={{ marginBottom: 12 }}><div style={{ fontSize: 11, color: '#d8b65f', marginBottom: 6 }}>กล่องข้อความภายในระบบ</div>{inboxMessages.map((message) => <button key={String(message.id)} type="button" onClick={async () => { if (Number(message.is_read) === 0) { await userFetch(`/api/user/inbox/${String(message.id)}/read`, { method: 'POST' }); setInboxMessages((items) => items.map((item) => item.id === message.id ? { ...item, is_read: 1 } : item)); await loadAllData(); } const target = String(message.target_path || ''); const targetPage = target.split('/')[1]; if (['home','games','wallet','deposit','withdraw','rewards','profile','notifications','vip','rescue','wheel'].includes(targetPage)) navigate(targetPage as UserPage); }} style={{ width:'100%',textAlign:'left',padding:'9px 0',background:'transparent',border:0,borderBottom:'1px solid #2e3138',color:'inherit',opacity: Number(message.is_read) === 1 ? 0.7 : 1 }}><div style={{display:'flex',justifyContent:'space-between',gap:8}}><strong style={{fontSize:12}}>{String(message.title)}</strong><span style={{fontSize:9,color:'#c9a24c'}}>{Number(message.is_read)===1?'อ่านแล้ว':'ยังไม่อ่าน'}</span></div><div style={{fontSize:11,color:'#a1a1aa',marginTop:3}}>{String(message.body)}</div></button>)}</div>}
{notifications.length === 0 && inboxMessages.length === 0 ? (
<div style={{ color: '#a1a1aa', fontSize: 12 }}>ยังไม่มีข้อความจากระบบ</div>
) : notifications.map((n) => (
<div key={String(n.id)} style={{ padding: '8px 0', borderBottom: '1px solid #2e3138' }}>
<div style={{ fontWeight: 700, fontSize: 13 }}>{String(n.title)}</div>
<div style={{ fontSize: 12, color: '#a1a1aa', marginTop: 2 }}>{String(n.body)}</div>
</div>
))}
</section>
)}
{/* 14. บัญชีผู้ใช้ */}
{page === 'profile' && profile && (
<ProfileHub profile={profile} vipLevel={vipLevel} balance={availBalance} unread={unreadMsgCount}
onNav={(p) => navigate(p as UserPage)} onAvatar={() => setAvatarModalOpen(true)} onRefresh={() => void loadAllData()} onLogout={() => void handleUserLogout()} />
)}
</main>
{claimedRewardModal && (
<div className="reward-success-backdrop" role="dialog" aria-modal="true" aria-label="รับโบนัสสำเร็จ">
<div className="reward-success-modal">
<div className="reward-success-glow"></div>
<div className="reward-success-icon">✓</div>
<div style={{ color: '#e8c66d', fontSize: 12, letterSpacing: 2, marginTop: 8 }}>REWARD RECEIVED</div>
<div style={{ fontSize: 14, color: '#fff', marginTop: 8 }}>{claimedRewardModal.name}</div>
<div style={{ fontSize: 34, fontWeight: 900, color: '#ffe08a', margin: '8px 0' }}>฿{claimedRewardModal.amount.toFixed(2)}</div>
<div style={{ fontSize: 11, color: '#aaa' }}>โบนัสถูกเพิ่มเข้ากระเป๋าเงิน THB แล้ว</div>
<button type="button" className="ui-btn" style={{ marginTop: 18, minWidth: 140, background: 'linear-gradient(90deg,#b88b31,#f4d27c)', color: '#1c1710' }} onClick={() => setClaimedRewardModal(null)}>ยืนยัน</button>
</div>
</div>
)}
{rescuePopup && <RescuePopup amount={rescuePopup.amount} cycleDate={rescuePopup.cycleDate} onGo={() => { void userFetch(`/api/user/rescue/${rescuePopup.id}/seen`, { method: 'POST' }); setRescuePopup(null); navigate('rescue'); }} onClose={() => { void userFetch(`/api/user/rescue/${rescuePopup.id}/seen`, { method: 'POST' }); setRescuePopup(null); }} />}
{bonusPopup !== null && <BonusPopup amount={bonusPopup} onClose={() => setBonusPopup(null)} />}
{annPopup && userToken && <LoginAnnouncementPopup item={annPopup} onClose={(doNotShowAgain) => { const number = String(annPopup.announcement_number || annPopup.id); if (doNotShow) void userFetch(`/api/user/announcements/${encodeURIComponent(number)}/acknowledge`, { method: 'POST' }); setPublicAnnouncements((items) => items.filter((item) => String(item.announcement_number || item.id) !== number)); setAnnPopup(null); setAnnHandled(false); }} />}
{activeGame && userToken && <GameFrameModal game={activeGame} userToken={userToken} onClose={() => setActiveGame(null)} />}
{/* Bottom Tab Navigation (User mode): raised piggy deposit button in the middle, glowing active tab */}
<nav className="bw-nav" aria-label="เมนูหลัก">
{(
[
['home', 'หน้าหลัก', '/assets/nav/ico-home.svg'],
['rewards', 'กิจกรรม', '/assets/icons/trophy.svg'],
['deposit', 'ฝากเงิน', ''],
['support', 'บริการลูกค้า', '/assets/nav/ico-support.svg'],
['profile', 'บัญชีของฉัน', '/assets/nav/ico-profile.svg']
] as const
).map(([key, label, iconPath]) => {
const active = page === key;
const center = key === 'deposit';
return (
<button
key={key}
type="button"
className={`bw-nav-item${center ? ' bw-nav-center' : ''}${active ? ' is-active' : ''}`}
aria-current={active ? 'page' : undefined}
onClick={() => { sfx.tap(); if (key === 'home' || key === 'rewards' || key === 'support') navigate(key); else requireUserPage(key); }}
>
{center
? <span className="bw-nav-pig" aria-hidden="true"><img decoding="async" src="/assets/nav/nav-piggy.svg" alt="" /></span>
: <span className="bw-nav-ico" aria-hidden="true" style={{ ['--ico' as string]: `url(${iconPath})` }} />}
<span className="bw-nav-label">{label}</span>
</button>
);
})}
</nav>
<AvatarPickerModal
open={avatarModalOpen}
avatars={avatars}
currentAvatarId={String(profile?.avatar_id || 'avatar-01')}
onCancel={() => setAvatarModalOpen(false)}
onConfirm={async (avatarId) => {
const res = await userFetch('/api/user/avatar', {
method: 'POST',
body: JSON.stringify({ avatarId })
});
if (!res.ok) {
showNotice('อัปเดตรูปโปรไฟล์ไม่สำเร็จ', 'error');
return;
}
setAvatarModalOpen(false);
showNotice('อัปเดตรูปโปรไฟล์แล้ว', 'success');
await loadAllData();
}}
/>
</div>
);
};

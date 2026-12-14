import React, { useEffect, useState } from 'react';

type Status = 'LOADING' | 'BOUND' | 'UNBOUND';
export const TelegramSecurityCard: React.FC<{request:(url:string,init?:RequestInit)=>Promise<Response>}> = ({request}) => {
  const [status,setStatus]=useState<Status>('LOADING');
  const [username,setUsername]=useState('');
  const [startUrl,setStartUrl]=useState('');
  const [busy,setBusy]=useState(false);
  const [waiting,setWaiting]=useState(false);
  const [message,setMessage]=useState('');
  const refresh=async()=>{try{const r=await request('/api/user/security/telegram');const d=await r.json();if(r.ok){setStatus(d.linked?'BOUND':'UNBOUND');setUsername(String(d.telegramUsername||''));if(d.linked){setWaiting(false);setStartUrl('');}}}catch{/* retry on next poll */}};
  useEffect(()=>{void refresh();},[]);
  useEffect(()=>{if(!waiting)return;let active=true;let busyPoll=false;const poll=async()=>{if(!active||busyPoll)return;busyPoll=true;try{const r=await request('/api/user/security/telegram');const d=await r.json();if(active&&r.ok&&d.linked){setStatus('BOUND');setUsername(String(d.telegramUsername||''));setWaiting(false);setStartUrl('');setMessage('Telegram 账户绑定成功，现在可接收彩金及提现状态通知。');}}catch{/* transient */}finally{busyPoll=false;}};const timer=window.setInterval(()=>void poll(),2000);return()=>{active=false;window.clearInterval(timer);};},[waiting,request]);
  const bind=async()=>{setBusy(true);setMessage('');try{const r=await request('/api/user/security/telegram/challenge',{method:'POST',body:'{}'});const d=await r.json();if(!r.ok){setMessage(d.error==='TELEGRAM_ALREADY_BOUND'?'此账户已经绑定 Telegram。':'暂时无法创建绑定链接，请检查会员 Bot 配置。');await refresh();return;}setStartUrl(String(d.startUrl));setWaiting(true);setMessage('请打开 Telegram Bot 并点击启动，绑定完成后本页会自动更新。');}catch{setMessage('网络连接失败，请重试。');}finally{setBusy(false);}};
  return <div className="ui-card security-email-card"><h3>绑定 Telegram 通知</h3>{status==='LOADING'?<p>正在检查 Telegram 绑定状态…</p>:status==='BOUND'?<p>已绑定 Telegram{username?`：@${username}`:' 账户'}。彩金派发和提现成功后，将尝试通过 Bot 通知您。</p>:<><p>尚未绑定。绑定后可使用 Telegram 登录，并接收业务状态通知；纯 Web 账户不绑定也不受影响。</p><button className="ui-btn" disabled={busy} onClick={()=>void bind()}>{busy?'正在创建链接…':'绑定 Telegram'}</button></>}{startUrl&&<a href={startUrl} target="_blank" rel="noreferrer" style={{display:'inline-block',marginTop:10,color:'#1684a4',fontWeight:700}}>打开 Telegram Bot 完成绑定</a>}{message&&<small style={{display:'block',marginTop:8}}>{message}</small>}</div>;
};

import React, { useEffect, useState } from 'react';

const PasswordField: React.FC<{value:string;onChange:(v:string)=>void;placeholder:string}> = ({value,onChange,placeholder}) => {
  const [show,setShow] = useState(false);
  return <div className="chanad-recovery-password"><input className="ui-input" type={show?'text':'password'} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} autoComplete="new-password" required/><button type="button" aria-label={show?'Hide password':'Show password'} onClick={()=>setShow(v=>!v)}>{show?'🙈':'👁'}</button></div>;
};

export const AccountRecoveryPage: React.FC<{onBack:()=>void;onSuccess:(token:string)=>void}> = ({onBack,onSuccess}) => {
  const [step,setStep] = useState<'ACCOUNT'|'EMAIL'|'TRADE'|'RESET'>('ACCOUNT');
  const [username,setUsername] = useState('');
  const [captchaId,setCaptchaId] = useState('');
  const [captchaImage,setCaptchaImage] = useState('');
  const [captchaCode,setCaptchaCode] = useState('');
  const [captchaOpen,setCaptchaOpen] = useState(false);
  const [challengeId,setChallengeId] = useState('');
  const [maskedEmail,setMaskedEmail] = useState('');
  const [emailCode,setEmailCode] = useState('');
  const [tradePassword,setTradePassword] = useState('');
  const [password,setPassword] = useState('');
  const [confirmPassword,setConfirmPassword] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [success,setSuccess] = useState('');
  const [cooldown,setCooldown] = useState(0);

  const loadCaptcha = async () => {
    const r = await fetch('/api/captcha/challenge',{method:'POST'}); const d = await r.json();
    if (r.ok) { setCaptchaId(String(d.captchaId)); setCaptchaImage(String(d.imageData)); setCaptchaCode(''); }
  };
  useEffect(()=>{ void loadCaptcha(); },[]);
  useEffect(()=>{ if (!cooldown) return; const t=window.setTimeout(()=>setCooldown(v=>Math.max(0,v-1)),1000); return ()=>window.clearTimeout(t); },[cooldown]);
  const beginSend = async () => {
    setError(''); setSuccess('');
    if (!username.trim()) { setError('กรอกชื่อบัญชีผู้ใช้'); return; }
    setCaptchaOpen(true); await loadCaptcha();
  };
  const sendCode = async () => {
    setBusy(true); setError('');
    try {
      const r=await fetch('/api/auth/recovery/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,captchaId,captchaCode})});
      const d=await r.json();
      if (!r.ok) { setError(d.error==='EMAIL_SERVICE_NOT_CONFIGURED'?'ระบบอีเมลยังไม่ได้ตั้งค่า จึงยังส่งรหัสยืนยันไม่ได้':d.error==='EMAIL_RESEND_COOLDOWN'?`โปรดรอ ${d.retryAfterSeconds||60} วินาทีก่อนส่งอีกครั้ง`:'ยืนยันไม่สำเร็จหรือมีคำขอมากเกินไป โปรดตรวจสอบ CAPTCHA แล้วลองใหม่'); if(d.maskedEmail)setMaskedEmail(String(d.maskedEmail)); await loadCaptcha(); return; }
      setChallengeId(String(d.challengeId||'')); setMaskedEmail(String(d.maskedEmail||'')); setStep('EMAIL'); setCooldown(60); setCaptchaOpen(false); setSuccess('ส่งรหัสยืนยันแล้ว โปรดตรวจสอบอีเมลที่ผูกไว้');
    } catch { setError('เครือข่ายขัดข้อง โปรดลองอีกครั้งภายหลัง'); }
    finally { setBusy(false); }
  };
  const verifyEmail = async () => {
    setBusy(true); setError('');
    try { const r=await fetch('/api/auth/recovery/verify-email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({challengeId,code:emailCode})}); const d=await r.json(); if(!r.ok)throw new Error(d.error||'ยืนยันรหัสอีเมลไม่สำเร็จ'); setStep('TRADE'); setSuccess('ยืนยันอีเมลสำเร็จ'); }
    catch(e){setError(e instanceof Error?e.message:'ยืนยันไม่สำเร็จ');} finally{setBusy(false);}
  };
  const verifyTrade = async () => {
    setBusy(true); setError('');
    try { const r=await fetch('/api/auth/recovery/verify-trade-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({challengeId,tradePassword})}); const d=await r.json(); if(!r.ok)throw new Error(d.error==='TRADE_PASSWORD_INVALID'?'รหัสถอนเงินไม่ถูกต้อง':'ขั้นตอนกู้คืนหมดอายุ โปรดเริ่มใหม่'); setStep('RESET'); setSuccess('ยืนยันรหัสถอนเงินสำเร็จ'); }
    catch(e){setError(e instanceof Error?e.message:'ยืนยันไม่สำเร็จ');} finally{setBusy(false);}
  };
  const resetPassword = async () => {
    setBusy(true); setError('');
    try { const r=await fetch('/api/auth/recovery/reset-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({challengeId,password,confirmPassword})}); const d=await r.json(); if(!r.ok)throw new Error(d.error==='PASSWORD_CONFIRMATION_OR_POLICY_FAILED'?'รหัสผ่านทั้งสองช่องต้องตรงกันและเป็นไปตามเงื่อนไข':'รีเซ็ตไม่สำเร็จ โปรดยืนยันบัญชีอีกครั้ง'); sessionStorage.setItem('chanad_user_token_v14',String(d.token)); onSuccess(String(d.token)); }
    catch(e){setError(e instanceof Error?e.message:'รีเซ็ตไม่สำเร็จ');} finally{setBusy(false);}
  };
  return <div className="chanad-recovery-backdrop"><section className="chanad-recovery-card" role="dialog" aria-modal="true" aria-labelledby="chanad-recovery-title">
    <button type="button" className="chanad-recovery-back" onClick={onBack}>← กลับไปหน้าเข้าสู่ระบบ</button>
    <h2 id="chanad-recovery-title">กู้คืนรหัสผ่านบัญชี</h2>
    <p className="chanad-recovery-step">{step==='ACCOUNT'?'ขั้นตอนที่ 1: ตรวจสอบบัญชีและอีเมลที่ผูกไว้':step==='EMAIL'?'ขั้นตอนที่ 2: ยืนยันรหัสจากอีเมล':step==='TRADE'?'ขั้นตอนที่ 3: ยืนยันรหัสถอนเงิน':'ขั้นตอนที่ 4: ตั้งรหัสผ่านเข้าสู่ระบบใหม่'}</p>
    {step==='ACCOUNT' && <><label>บัญชีผู้ใช้</label><input className="ui-input" value={username} onChange={e=>setUsername(e.target.value)} placeholder="กรอกชื่อบัญชีเข้าสู่ระบบ" autoComplete="username"/><label>อีเมลที่ผูกไว้</label><div className="chanad-recovery-masked">{maskedEmail||'ยืนยัน CAPTCHA เพื่อแสดงอีเมลที่ปกปิดบางส่วน'}</div><button className="ui-btn" type="button" disabled={busy||cooldown>0} onClick={()=>void beginSend()}>{cooldown?`ส่งอีกครั้ง (${cooldown}s)`:'ส่งรหัสยืนยัน'}</button></>}
    {step==='EMAIL' && <><label>อีเมลที่ผูกไว้</label><div className="chanad-recovery-masked">{maskedEmail}</div><label>รหัสยืนยันทางอีเมล</label><input className="ui-input" value={emailCode} onChange={e=>setEmailCode(e.target.value.replace(/\D/g,'').slice(0,6))} inputMode="numeric" placeholder="กรอกรหัสยืนยันทางอีเมล 6 หลัก"/><button className="ui-btn" disabled={busy||emailCode.length!==6} onClick={()=>void verifyEmail()}>ยืนยันอีเมล</button><button type="button" className="chanad-recovery-resend" disabled={busy||cooldown>0} onClick={()=>void beginSend()}>{cooldown?`ส่งอีกครั้งใน ${cooldown}s`:'ส่งรหัสอีกครั้ง'}</button></>}
    {step==='TRADE' && <><label>รหัสถอนเงิน</label><PasswordField value={tradePassword} onChange={setTradePassword} placeholder="กรอกรหัสถอนเงิน"/><button className="ui-btn" disabled={busy||!tradePassword} onClick={()=>void verifyTrade()}>ยืนยันรหัสถอนเงิน</button></>}
    {step==='RESET' && <><label>รหัสผ่านเข้าสู่ระบบใหม่</label><PasswordField value={password} onChange={setPassword} placeholder="9–128 ตัวอักษร ต้องมีพิมพ์ใหญ่ พิมพ์เล็ก และตัวเลข"/><label>ยืนยันรหัสผ่านเข้าสู่ระบบใหม่อีกครั้ง</label><PasswordField value={confirmPassword} onChange={setConfirmPassword} placeholder="กรอกรหัสผ่านใหม่อีกครั้ง"/><button className="ui-btn" disabled={busy||!password||!confirmPassword} onClick={()=>void resetPassword()}>ยืนยันการรีเซ็ตและเข้าสู่ระบบ</button></>}
    {error&&<p className="chanad-recovery-error">{error}</p>}{success&&<p className="chanad-recovery-success">{success}</p>}
  </section>
  {captchaOpen&&<div className="chanad-captcha-overlay"><div className="chanad-captcha-card"><h3>การตรวจสอบความปลอดภัย</h3><p>กรอกตัวเลขในภาพเพื่อส่งรหัสยืนยันทางอีเมล</p>{captchaImage&&<img src={captchaImage} alt="CAPTCHA"/>}<button type="button" className="chanad-captcha-refresh" onClick={()=>void loadCaptcha()}>เปลี่ยนภาพ</button><input className="ui-input" value={captchaCode} onChange={e=>setCaptchaCode(e.target.value.replace(/\D/g,'').slice(0,4))} inputMode="numeric" placeholder="กรอกรหัส CAPTCHA 4 หลัก"/>{error&&<p className="chanad-recovery-error">{error}</p>}<div className="chanad-captcha-actions"><button type="button" onClick={()=>setCaptchaOpen(false)}>ยกเลิก</button><button type="button" disabled={busy||captchaCode.length!==4} onClick={()=>void sendCode()}>ยืนยันการส่ง</button></div></div></div>}
  </div>;
};

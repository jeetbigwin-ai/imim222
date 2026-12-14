import React, { useCallback, useEffect, useState } from 'react';
import { Api, Rec, Card, Tag, when } from './ui';
export const Feedback: React.FC<{api:Api;toast:(m:string,ok?:boolean)=>void}> = ({api,toast}) => {
 const [rows,setRows]=useState<Rec[]>([]); const [notes,setNotes]=useState<Record<string,string>>({}); const [busy,setBusy]=useState<string|null>(null);
 const reload=useCallback(async()=>{const r=await api<{feedback:Rec[]}>('/api/admin/feedback');if(r.ok)setRows(r.data.feedback||[]);},[api]);
 useEffect(()=>{void reload();},[reload]);
 const update=async(id:string,status:string)=>{setBusy(id);try{const r=await api(`/api/admin/feedback/${encodeURIComponent(id)}`,{method:'PATCH',body:{status,adminNote:notes[id]||''}});if(!r.ok){toast('更新反馈状态失败',false);return;}toast('反馈记录已更新');await reload();}finally{setBusy(null);}};
 return <Card title="登录页意见反馈" right={<button className="adm-btn" onClick={()=>void reload()}>刷新</button>}>
  <div style={{color:'var(--mut)',fontSize:12,marginBottom:12}}>用户登录页提交的反馈。联系方式仅供客服处理，不要复制到公开渠道。</div>
  {rows.length===0?<div style={{padding:24,textAlign:'center',color:'var(--mut)'}}>暂无反馈记录</div>:<div className="adm-scroll"><table className="adm-tbl"><thead><tr><th>提交时间</th><th>问题账户</th><th>问题内容</th><th>联系渠道</th><th>联系账号</th><th>状态</th><th>处理</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{when(r.created_at)}</td><td>{r.account_contact}</td><td style={{whiteSpace:'pre-wrap',minWidth:220}}>{r.problem}</td><td>{r.contact_method}</td><td>{r.contact_value}</td><td><Tag s={r.status}/></td><td style={{minWidth:180}}><input className="adm-in" placeholder="处理备注" value={notes[r.id]??r.admin_note??''} onChange={e=>setNotes(v=>({...v,[r.id]:e.target.value}))}/><div style={{display:'flex',gap:5,marginTop:5,flexWrap:'wrap'}}><button className="adm-btn" disabled={busy===r.id} onClick={()=>void update(r.id,'IN_PROGRESS')}>处理中</button><button className="adm-btn ok" disabled={busy===r.id} onClick={()=>void update(r.id,'RESOLVED')}>已解决</button><button className="adm-btn bad" disabled={busy===r.id} onClick={()=>void update(r.id,'IGNORED')}>忽略</button></div></td></tr>)}</tbody></table></div>}
 </Card>;
};

import React, { useEffect, useState } from 'react';
export interface BuiltInAvatar {
id: string;
title: string;
image_url: string;
}
interface Props {
open: boolean;
avatars: BuiltInAvatar[];
currentAvatarId: string;
onCancel: () => void;
onConfirm: (avatarId: string) => Promise<void>;
}
export const AvatarPickerModal: React.FC<Props> = ({
open,
avatars,
currentAvatarId,
onCancel,
onConfirm
}) => {
const [selectedId, setSelectedId] = useState(currentAvatarId);
const [saving, setSaving] = useState(false);
useEffect(() => {
if (open) {
setSelectedId(currentAvatarId);
}
}, [open, currentAvatarId]);
if (!open) return null;
const activePreview = avatars.find((a) => a.id === selectedId) || avatars[0];
const handleSave = async () => {
setSaving(true);
try {
await onConfirm(selectedId);
} finally {
setSaving(false);
}
};
return (
<div
onClick={onCancel}
style={{
position: 'fixed',
inset: 0,
zIndex: 80,
background: 'rgba(0,0,0,0.68)',
display: 'flex',
alignItems: 'center',
justifyContent: 'center',
padding: 16
}}
>
<div
onClick={(e) => e.stopPropagation()}
style={{
width: '100%',
maxWidth: 380,
maxHeight: '85dvh',
overflowY: 'auto',
background: '#ffffff',
color: '#18181b',
borderRadius: 16,
padding: 20,
position: 'relative'
}}
>
<button
aria-label="ปิด"
onClick={onCancel}
style={{
position: 'absolute',
top: 14,
right: 16,
border: 'none',
background: 'transparent',
fontSize: 20,
cursor: 'pointer'
}}
>
×
</button>
<div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
<img
src={activePreview?.image_url || '/assets/avatars/avatar-01.svg'}
alt="รูปโปรไฟล์ตัวอย่าง"
width={88}
height={88}
style={{ borderRadius: '50%', border: '3px solid #e02424' }}
/>
</div>
<div style={{ textAlign: 'center', fontSize: 13, color: '#52525b', marginBottom: 14 }}>
เลือกรูปโปรไฟล์มาตรฐานจากระบบ (ไม่รองรับการอัปโหลดรูปเอง)
</div>
<div
style={{
display: 'grid',
gridTemplateColumns: 'repeat(4, 1fr)',
gap: 12,
marginBottom: 18
}}
>
{avatars.map((item) => {
const isSelected = item.id === selectedId;
return (
<button
key={item.id}
type="button"
onClick={() => setSelectedId(item.id)}
style={{
padding: 4,
borderRadius: '50%',
border: isSelected ? '3px solid #e02424' : '2px solid transparent',
background: 'transparent',
cursor: 'pointer'
}}
>
<img
src={item.image_url}
alt={item.title}
width={58}
height={58}
style={{ borderRadius: '50%', display: 'block', margin: '0 auto' }}
/>
</button>
);
})}
</div>
<div style={{ display: 'flex', gap: 10 }}>
<button
type="button"
onClick={onCancel}
style={{
flex: 1,
height: 42,
borderRadius: 999,
border: '1px solid #d4d4d8',
background: '#f4f4f5',
color: '#18181b',
fontWeight: 600,
cursor: 'pointer'
}}
>
ยกเลิก
</button>
<button
type="button"
disabled={saving}
onClick={handleSave}
style={{
flex: 2,
height: 42,
borderRadius: 999,
border: 'none',
background: '#e02424',
color: '#ffffff',
fontWeight: 700,
cursor: 'pointer'
}}
>
{saving ? 'กำลังบันทึก...' : 'ยืนยัน'}
</button>
</div>
</div>
</div>
);
};

/** Player-facing Thai messages for API error codes (never show raw codes to players). */
const TH: Record<string, string> = {
  INSUFFICIENT_BALANCE: 'ยอดเงินคงเหลือไม่เพียงพอ',
  WITHDRAWAL_ALREADY_PENDING: 'มีคำขอถอนเงินที่กำลังดำเนินการ กรุณารอผู้ดูแลยืนยัน',
  WITHDRAWAL_BELOW_MINIMUM: 'ยอดถอนต่ำกว่าขั้นต่ำ', WITHDRAWAL_ABOVE_MAXIMUM: 'ยอดถอนเกินวงเงินต่อรายการ',
  WITHDRAWAL_DAILY_LIMIT_EXCEEDED: 'ยอดถอนรวมของวันนี้เกินวงเงินที่กำหนด', WITHDRAWAL_TURNOVER_NOT_MET: 'ยอดเดิมพันสะสมยังไม่ถึงเงื่อนไขการถอน',
  DEPOSIT_BELOW_MINIMUM: 'ยอดฝากต่ำกว่าขั้นต่ำ', DEPOSIT_ABOVE_MAXIMUM: 'ยอดฝากเกินวงเงินต่อรายการ', DEPOSIT_ORDER_RATE_LIMITED: 'สร้างคำสั่งฝากบ่อยเกินไป กรุณารอสักครู่',
  INVALID_TRADE_PASSWORD_OR_LOCKED: 'รหัสผ่านการถอนไม่ถูกต้อง หรือถูกล็อกชั่วคราว', PAYMENT_ACCOUNT_COOLDOWN: 'บัญชีที่เพิ่งผูกยังอยู่ในช่วงรอ กรุณาลองใหม่ภายหลัง',
  REAL_PAYMENTS_DISABLED: 'ระบบฝาก-ถอนปิดปรับปรุงชั่วคราว', GAME_SETTLEMENT_DISABLED: 'เกมปิดปรับปรุงชั่วคราว', PAYER_NAME_MUST_MATCH_BOUND_NAME: 'ชื่อผู้โอนต้องตรงกับชื่อที่ผูกไว้',
  NO_ACTIVE_DEPOSIT_METHOD: 'ยังไม่เปิดช่องทางฝากเงิน', UNAUTHORIZED_USER: 'กรุณาเข้าสู่ระบบอีกครั้ง', REFERRAL_DISABLED: 'ระบบเชิญเพื่อนยังไม่เปิดใช้งาน',
  INVALID_INVITE_CODE: 'รหัสเชิญไม่ถูกต้อง', INVITE_CODE_NOT_FOUND: 'ไม่พบรหัสเชิญนี้', CANNOT_INVITE_SELF: 'ไม่สามารถใช้รหัสของตัวเองได้', ALREADY_BOUND: 'คุณผูกรหัสเชิญไว้แล้ว',
  REFERRAL_LOOP_NOT_ALLOWED: 'ไม่สามารถผูกรหัสนี้ได้', INVITE_CODE_MUST_BE_BOUND_BEFORE_FIRST_DEPOSIT: 'ต้องผูกรหัสเชิญก่อนฝากเงินครั้งแรก', RATE_LIMITED: 'ทำรายการบ่อยเกินไป กรุณารอสักครู่'
};
export function thaiError(code: unknown, fallback = 'ทำรายการไม่สำเร็จ กรุณาลองใหม่'): string {
  const c = typeof code === 'string' ? code : '';
  return TH[c] || fallback;
}

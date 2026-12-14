export interface LineMathConfig {
  engine: 'line-v1'; code: string; symbols: string[]; reels: string[][]; bets: number[];
  rules: Array<{ id: string; type: 'triple'; symbol: string; mult: number } | { id: string; type: 'anyOf'; set: string[]; mult: number }>;
}
export interface LineSettlement { bet: number; window: string[][]; rule: string | null; multiplier: number; payout: number; }
export function createCryptoRng(cryptoProvider?: Crypto): () => number;
export function validateMath(c: unknown): string[];
export function evalLine(c: LineMathConfig, line: string[]): { rule: string | null; mult: number };
export function spin(c: LineMathConfig, rand: () => number): { window: string[][]; rule: string | null; mult: number };
export function settle(c: LineMathConfig, bet: number, rand: () => number): LineSettlement;
export function exactRtp(c: LineMathConfig): number;

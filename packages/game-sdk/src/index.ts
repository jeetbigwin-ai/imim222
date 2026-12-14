export const BWIN999_GAME_PROTOCOL = 'bwin999-game-v1' as const;
export type Currency = 'THB';
export interface GamePackageManifestV1 { schemaVersion: 1; protocol: typeof BWIN999_GAME_PROTOCOL; gameCode: string; version: string; categoryCode: 'slots'|'3d_lottery'|'fishing'|'sports'|'baccarat'; entrypoint: string; loader: 'DOWIN GAMING'; name: { th: string; en: string }; cover: string; providerCode?: string; multiplier?: number | null; selfOwned?: boolean; math: 'math.json'; }
export interface GamePackageHealth { protocol: typeof BWIN999_GAME_PROTOCOL; sdkVersion: string; ready: boolean; capabilities: Array<'balance'|'round'|'history'|'close'>; }
export interface HostGameSession {
  sessionId: string;
  gameCode: string;
  gameVersion: string;
  expiresAt: string;
}
export interface GameBalance {
  currency: Currency;
  availableBalance: number;
  frozenBalance: number;
}
export interface GameRoundResult {
  idempotentReplay: boolean;
  roundId: string;
  betAmount: number;
  baseBetAmount?: number;
  boostEnabled?: boolean;
  payoutAmount: number;
  outcome: { code: string; result: Record<string, unknown>; multiplier: number };
  status: 'SETTLED';
  balanceAfter?: number;
}
export interface GameApiError { error: string; code?: string; message?: string; }

export class GameApiException extends Error {
  constructor(public readonly status: number, public readonly payload: GameApiError) {
    super(payload.message || payload.error || 'GAME_API_ERROR');
    this.name = 'GameApiException';
  }
}

type GameAction = 'balance' | 'history' | 'round' | 'close';
interface RpcRequest { type: 'BWIN999_GAME_REQUEST'; nonce: string; requestId: string; action: GameAction; payload?: Record<string, unknown>; }
interface RpcResponse { type: 'BWIN999_GAME_RESPONSE'; nonce: string; requestId: string; status: number; payload: unknown; }

class HostRpcBridge {
  private pending = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: number }>();
  constructor(private readonly nonce: string, private readonly expectedHostOrigin: string) {
    window.addEventListener('message', this.onMessage);
  }
  private onMessage = (event: MessageEvent) => {
    if (event.source !== window.parent || event.origin !== this.expectedHostOrigin) return;
    const data = event.data as RpcResponse | null;
    if (!data || data.type !== 'BWIN999_GAME_RESPONSE' || data.nonce !== this.nonce) return;
    const item = this.pending.get(data.requestId);
    if (!item) return;
    window.clearTimeout(item.timer);
    this.pending.delete(data.requestId);
    if (data.status < 200 || data.status >= 300) item.reject(new GameApiException(data.status, data.payload as GameApiError));
    else item.resolve(data.payload);
  };
  call<T>(action: GameAction, payload: Record<string, unknown> = {}): Promise<T> {
    const requestId = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error('GAME_HOST_REQUEST_TIMEOUT'));
      }, 15000);
      this.pending.set(requestId, { resolve: resolve as (v: unknown) => void, reject, timer });
      const message: RpcRequest = { type: 'BWIN999_GAME_REQUEST', nonce: this.nonce, requestId, action, payload };
      window.parent.postMessage(message, this.expectedHostOrigin);
    });
  }
  dispose() {
    window.removeEventListener('message', this.onMessage);
    for (const item of this.pending.values()) {
      window.clearTimeout(item.timer);
      item.reject(new Error('GAME_HOST_BRIDGE_CLOSED'));
    }
    this.pending.clear();
  }
}

export class Bwin999GameClient {
  constructor(private readonly session: HostGameSession, private readonly bridge: HostRpcBridge) {}
  getBalance(): Promise<{ ok: true } & GameBalance> {
    return this.bridge.call('balance');
  }
  getHistory(limit = 20): Promise<{ ok: true; rounds: Array<Record<string, unknown>> }> {
    return this.bridge.call('history', { limit: Math.max(1, Math.min(100, Math.floor(limit))) });
  }
  placeBet(betAmount: number, idempotencyKey: string, boostEnabled = false): Promise<{ ok: true } & GameRoundResult> {
    if (!Number.isFinite(betAmount) || betAmount <= 0 || Math.abs(betAmount * 100 - Math.round(betAmount * 100)) > 1e-8) {
      return Promise.reject(new Error('INVALID_BET_AMOUNT'));
    }
    if (!/^[A-Za-z0-9:_-]{12,128}$/.test(idempotencyKey)) return Promise.reject(new Error('INVALID_IDEMPOTENCY_KEY'));
    return this.bridge.call('round', { betAmount, idempotencyKey, boostEnabled });
  }
  close(): Promise<{ ok: true; closed: boolean }> {
    return this.bridge.call('close');
  }
  getSessionInfo(): HostGameSession { return { ...this.session }; }
}

/**
 * Game ZIP code calls this after boot. It receives no platform user token and
 * no game session token. All privileged API calls are proxied by the parent
 * page through a nonce-bound, source/origin-checked message channel.
 */
export async function connectToBwin999Host(expectedHostOrigin?: string, timeoutMs = 10000): Promise<Bwin999GameClient> {
  if (window.parent === window) throw new Error('GAME_MUST_RUN_IN_SANDBOXED_IFRAME');
  const hostOrigin = expectedHostOrigin || (document.referrer ? new URL(document.referrer).origin : '');
  if (!hostOrigin || hostOrigin === 'null') throw new Error('GAME_HOST_ORIGIN_REQUIRED');
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      window.removeEventListener('message', onReady);
      reject(new Error('GAME_HOST_SESSION_TIMEOUT'));
    }, timeoutMs);
    const onReady = (event: MessageEvent) => {
      if (event.source !== window.parent || event.origin !== hostOrigin) return;
      const data = event.data as { type?: string; nonce?: string; session?: HostGameSession } | null;
      if (!data || data.type !== 'BWIN999_GAME_READY' || !data.nonce || !data.session) return;
      const session = data.session;
      if (typeof session.sessionId !== 'string' || typeof session.gameCode !== 'string' || typeof session.gameVersion !== 'string') return;
      window.clearTimeout(timeout);
      window.removeEventListener('message', onReady);
      resolve(new Bwin999GameClient(session, new HostRpcBridge(data.nonce, hostOrigin)));
    };
    window.addEventListener('message', onReady);
  });
}

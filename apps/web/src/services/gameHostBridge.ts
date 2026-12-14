import type { HostGameSession } from '../../../../packages/game-sdk/src/index';

interface WorkerGameSession extends HostGameSession { sessionToken: string; entryUrl: string; }
interface GameRpcRequest { type?: string; nonce?: string; requestId?: string; action?: string; payload?: Record<string, unknown>; }

export async function attachGameSessionBridge(
  gameCode: string,
  userBearerToken: string,
  iframe: HTMLIFrameElement,
  onError: (message: string) => void
): Promise<() => void> {
  const response = await fetch(`/api/games/${encodeURIComponent(gameCode)}/sessions`, {
    method: 'POST', headers: { Authorization: `Bearer ${userBearerToken}`, 'Content-Type': 'application/json' }
  });
  const session = await response.json() as WorkerGameSession & { error?: string };
  if (!response.ok) throw new Error(session.error || 'GAME_SESSION_CREATE_FAILED');
  if (!iframe.contentWindow) throw new Error('GAME_IFRAME_NOT_READY');
  const nonce = crypto.randomUUID();
  let closed = false;
  let inFlight = 0;
  let requestWindowStart = Date.now();
  let requestCount = 0;

  const listener = async (event: MessageEvent) => {
    if (closed || event.source !== iframe.contentWindow || event.origin !== 'null') return;
    const message = event.data as GameRpcRequest | null;
    if (!message || message.type !== 'BWIN999_GAME_REQUEST' || message.nonce !== nonce ||
        typeof message.requestId !== 'string' || !/^[A-Za-z0-9-]{16,80}$/.test(message.requestId)) return;
    if (Date.now() - requestWindowStart >= 60000) { requestWindowStart = Date.now(); requestCount = 0; }
    requestCount++;
    if (requestCount > 120 || inFlight >= 5) {
      iframe.contentWindow?.postMessage({ type: 'BWIN999_GAME_RESPONSE', nonce, requestId: message.requestId, status: 429, payload: { error: 'GAME_HOST_RATE_LIMITED' } }, '*');
      return;
    }
    let path = '';
    let method: 'GET' | 'POST' = 'GET';
    let body: string | undefined;
    const payload = message.payload || {};
    switch (message.action) {
      case 'balance': path = `/api/game/sessions/${encodeURIComponent(session.sessionId)}/balance`; break;
      case 'history': {
        const limit = Number(payload.limit ?? 20);
        if (!Number.isInteger(limit) || limit < 1 || limit > 100) return;
        path = `/api/game/sessions/${encodeURIComponent(session.sessionId)}/history?limit=${limit}`;
        break;
      }
      case 'round': {
        const amount = Number(payload.betAmount);
        const boostEnabled = payload.boostEnabled === true;
        const key = String(payload.idempotencyKey || '');
        if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000 || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-8 || !/^[A-Za-z0-9:_-]{12,128}$/.test(key)) return;
        path = `/api/game/sessions/${encodeURIComponent(session.sessionId)}/rounds`;
        method = 'POST'; body = JSON.stringify({ betAmount: amount, idempotencyKey: key, boostEnabled });
        break;
      }
      case 'close': path = `/api/game/sessions/${encodeURIComponent(session.sessionId)}/close`; method = 'POST'; body = '{}'; break;
      default: return;
    }
    inFlight++;
    try {
      const result = await fetch(path, {
        method,
        headers: { 'X-Game-Session-Token': session.sessionToken, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body
      });
      const data = await result.json().catch(() => ({ error: 'INVALID_SERVER_RESPONSE' }));
      iframe.contentWindow?.postMessage({ type: 'BWIN999_GAME_RESPONSE', nonce, requestId: message.requestId, status: result.status, payload: data }, '*');
      if (message.action === 'close' && result.ok) closed = true;
    } catch {
      iframe.contentWindow?.postMessage({ type: 'BWIN999_GAME_RESPONSE', nonce, requestId: message.requestId, status: 503, payload: { error: 'GAME_HOST_NETWORK_ERROR' } }, '*');
      onError('การเชื่อมต่อเกมขัดข้อง กรุณาปิดแล้วเข้าใหม่');
    } finally {
      inFlight = Math.max(0, inFlight - 1);
    }
  };
  window.addEventListener('message', listener);
  iframe.contentWindow.postMessage({
    type: 'BWIN999_GAME_READY', nonce,
    session: { sessionId: session.sessionId, gameCode: session.gameCode, gameVersion: session.gameVersion, expiresAt: session.expiresAt }
  }, '*');
  return () => {
    closed = true;
    window.removeEventListener('message', listener);
    void fetch(`/api/game/sessions/${encodeURIComponent(session.sessionId)}/close`, {
      method: 'POST', headers: { 'X-Game-Session-Token': session.sessionToken }
    });
  };
}

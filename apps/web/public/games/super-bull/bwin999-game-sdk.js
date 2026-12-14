(function (global) {
  'use strict';
  const PROTOCOL = 'bwin999-game-v1';
  function connect(options) {
    options = options || {};
    if (global.parent === global) return Promise.reject(new Error('GAME_MUST_RUN_IN_SANDBOXED_IFRAME'));
    const hostOrigin = options.hostOrigin || (document.referrer ? new URL(document.referrer).origin : '');
    if (!hostOrigin || hostOrigin === 'null') return Promise.reject(new Error('GAME_HOST_ORIGIN_REQUIRED'));
    return new Promise((resolve, reject) => {
      const timeout = global.setTimeout(() => { global.removeEventListener('message', ready); reject(new Error('GAME_HOST_SESSION_TIMEOUT')); }, options.timeoutMs || 10000);
      function ready(event) {
        if (event.source !== global.parent || event.origin !== hostOrigin || event.data?.type !== 'BWIN999_GAME_READY' || !event.data.nonce || !event.data.session) return;
        global.clearTimeout(timeout); global.removeEventListener('message', ready);
        const nonce = event.data.nonce, session = event.data.session; let closed = false;
        const pending = new Map();
        function onMessage(message) {
          if (message.source !== global.parent || message.origin !== hostOrigin) return;
          const d = message.data; if (!d || d.type !== 'BWIN999_GAME_RESPONSE' || d.nonce !== nonce) return;
          const p = pending.get(d.requestId); if (!p) return; global.clearTimeout(p.timer); pending.delete(d.requestId);
          if (d.status < 200 || d.status >= 300) p.reject(Object.assign(new Error(d.payload?.error || 'GAME_API_ERROR'), {status:d.status, payload:d.payload})); else p.resolve(d.payload);
        }
        global.addEventListener('message', onMessage);
        function call(action, payload) {
          if (closed) return Promise.reject(new Error('GAME_HOST_BRIDGE_CLOSED'));
          const requestId = global.crypto.randomUUID();
          return new Promise((res, rej) => {
            const timer = global.setTimeout(() => { pending.delete(requestId); rej(new Error('GAME_HOST_REQUEST_TIMEOUT')); }, 15000);
            pending.set(requestId, {resolve:res,reject:rej,timer});
            global.parent.postMessage({type:'BWIN999_GAME_REQUEST',nonce,requestId,action,payload:payload||{}},hostOrigin);
          });
        }
        resolve(Object.freeze({
          protocol: PROTOCOL, session: Object.freeze({...session}),
          getBalance: () => call('balance'),
          getHistory: (limit) => call('history',{limit:Math.max(1,Math.min(100,Math.floor(limit||20)))}),
          placeBet: (betAmount,idempotencyKey,boostEnabled) => { if (!Number.isFinite(betAmount)||betAmount<=0||Math.abs(betAmount*100-Math.round(betAmount*100))>1e-8) return Promise.reject(new Error('INVALID_BET_AMOUNT')); if (!/^[A-Za-z0-9:_-]{12,128}$/.test(idempotencyKey||'')) return Promise.reject(new Error('INVALID_IDEMPOTENCY_KEY')); return call('round',{betAmount,idempotencyKey,boostEnabled:boostEnabled===true}); },
          close: async () => { const result=await call('close'); closed=true; global.removeEventListener('message',onMessage); for(const p of pending.values()){global.clearTimeout(p.timer);p.reject(new Error('GAME_HOST_BRIDGE_CLOSED'));} pending.clear(); return result; }
        }));
      }
      global.addEventListener('message', ready);
    });
  }
  global.BWIN999GameSDK = Object.freeze({protocol:PROTOCOL,connect});
})(window);

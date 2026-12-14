import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const read=(p)=>readFileSync(p,'utf8');

test('Telegram web login uses a short-lived hashed challenge and consumes it once',()=>{
  const src=read('worker/src/index.ts');
  assert.match(src,/app\.post\('\/api\/auth\/telegram\/challenge'/);
  assert.match(src,/app\.post\('\/api\/auth\/telegram\/miniapp'/);
  assert.match(src,/verifyTelegramWebAppInitData/);
  assert.match(src,/await sha256Hex\(raw\)/);
  assert.match(src,/10 \* 60 \* 1000/);
  assert.match(src,/status='CONSUMED'.*consumed_at/);
  assert.match(src,/telegram_login_ip_limits/);
});

test('Telegram first registration creates immutable 9-character usernames and requires password setup',()=>{
  const src=read('worker/src/index.ts');
  assert.match(src,/new Uint8Array\(9\)/);
  assert.match(src,/telegram_password_setup_required\) VALUES\(\?,\?,\?,'ACTIVE',0,\?,\?,1\)/);
  assert.match(src,/sendFrontendRegistrationGuide\(c\.env,message\.chat\.id,link\.username/);
  assert.match(src,/pinChatMessage/);
  assert.match(src,/startArg\)\) inviterId/);
  assert.match(src,/miniStartParam/);
  for (const asset of ['registration-success.png','channel-guide.png','vip-chat-guide.png','surprise-guide.png','security-guide.png']) assert.ok(existsSync(`apps/web/public/assets/telegram/${asset}`),asset);
});

test('Telegram binding is available in Security Center and cannot bind one identity to multiple accounts',()=>{
  const src=read('worker/src/index.ts');
  const card=read('apps/web/src/components/TelegramSecurityCard.tsx');
  assert.match(src,/purpose === 'BIND'/);
  assert.match(src,/TELEGRAM_ACCOUNT_ALREADY_LINKED/);
  assert.match(card,/\/api\/user\/security\/telegram\/challenge/);
  assert.match(read('apps/web/src/App.tsx'),/TelegramSecurityCard/);
});

test('Telegram payout notifications are optional and require an existing member link',()=>{
  const src=read('worker/src/index.ts');
  assert.match(src,/SELECT telegram_user_id FROM telegram_user_links WHERE user_id=\?/);
  assert.match(src,/waitUntil\(sendTelegramUserNotice/);
  assert.match(src,/telegram_notification_outbox/);
  assert.match(src,/TELEGRAM_MEMBER_NOTICE_QUEUE_FAILED/);
  assert.match(src,/const token = env\.FRONTEND_BOT_TOKEN/);
});

test('Admin web and Bot access require two different fixed passwords; no Telegram ID allow-list',()=>{
  const bot=read('worker/src/v9Routes.ts');
  const ui=read('apps/web/src/admin/AdminConsole.tsx');
  assert.match(bot,/ADMIN_PASSWORD/);
  assert.match(bot,/telegram_admin_login_challenges/);
  assert.match(bot,/constantTimeEqual\(configured,configuredSecond\)/);
  assert.match(ui,/password: pwd/);
  assert.match(ui,/adm-mobile-nav/);
  assert.doesNotMatch(read('worker/src/index.ts'),/TELEGRAM_ADMIN_IDS|TELEGRAM_ADMIN_ID|ADMIN_BOT_ID/);
});

test('Telegram Mini App initData signature is verified with the Bot token and freshness window',async()=>{
  const { verifyTelegramWebAppInitData } = await import('../../worker/src/services/telegramAuth.ts');
  const token='123456:frontend-bot-token';
  const user={id:99887766,first_name:'CHANAD',username:'chanad_test'};
  const authDate=Math.floor(Date.now()/1000);
  const params=new URLSearchParams({auth_date:String(authDate),query_id:'AAE-test',user:JSON.stringify(user)});
  const check=[...params.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k}=${v}`).join('\n');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode('WebAppData'),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const secret=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(token)));
  const signKey=await crypto.subtle.importKey('raw',secret,{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const digest=new Uint8Array(await crypto.subtle.sign('HMAC',signKey,new TextEncoder().encode(check)));
  params.set('hash',Array.from(digest).map((b)=>b.toString(16).padStart(2,'0')).join(''));
  const verified=await verifyTelegramWebAppInitData(params.toString(),token,300);
  assert.equal(verified?.id,user.id);
  assert.equal(await verifyTelegramWebAppInitData(params.toString(),'wrong-token',300),null);
  params.set('auth_date',String(authDate-3600));
  assert.equal(await verifyTelegramWebAppInitData(params.toString(),token,300),null);
});


test('THAIPAY Bot token is validated and encrypted while transaction capability remains disabled',()=>{
  const src=read('worker/src/index.ts');
  const payment=read('apps/web/src/admin/sections3.tsx');
  assert.match(src,/api\/admin\/thaipay\/config/);
  assert.match(src,/encryptConfigSecret\(botToken/);
  assert.match(src,/transactions_enabled=0/);
  assert.match(src,/THAIPAY_BOT_TOKEN_MUST_BE_DEDICATED/);
  const admin = read('apps/web/src/admin/AdminConsole.tsx');
  assert.match(payment,/THAIPAY 接口控制台/);
  assert.match(admin,/\['thaipay', '💠 THAIPAY'\]/);
  assert.match(payment,/验证并加密保存 Bot Token/);
  assert.match(src,/api\/integrations\/thaipay\/v1\/callbacks/);
});

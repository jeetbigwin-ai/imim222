export interface TelegramEnv {
  ADMIN_BOT_TOKEN?: string;
}

/** Sends a notice to every chat that is currently authorised by the admin password (no Telegram user-id allow-list). */
export async function sendTelegramAdminNotice(env: TelegramEnv, chatIds: string[], message: string, inlineKeyboard?: Array<Array<{ text: string; callback_data: string }>>): Promise<void> {
  const token = env.ADMIN_BOT_TOKEN;
  if (!token || !chatIds.length) return;
  await Promise.all(chatIds.map(async (chatId) => {
    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: message, ...(inlineKeyboard ? { reply_markup: { inline_keyboard: inlineKeyboard } } : {}) })
      });
      if (!response.ok) console.error('TELEGRAM_SEND_FAILED', response.status);
    } catch (error) {
      console.error('TELEGRAM_SEND_FAILED', error instanceof Error ? error.message : 'UNKNOWN');
    }
  }));
}

export async function answerTelegramCallback(env: TelegramEnv, callbackQueryId: string, text?: string): Promise<void> {
  const token = env.ADMIN_BOT_TOKEN;
  if (!token) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callback_query_id: callbackQueryId, ...(text ? { text } : {}) })
    });
  } catch (error) {
    console.error('TELEGRAM_CALLBACK_ACK_FAILED', error instanceof Error ? error.message : 'UNKNOWN');
  }
}


export async function sendTelegramTextReply(env: TelegramEnv, chatId: number | string, message: string): Promise<void> {
  const token = env.ADMIN_BOT_TOKEN;
  if (!token) return;
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: message, disable_web_page_preview: true })
    });
    if (!response.ok) console.error('TELEGRAM_TEXT_REPLY_FAILED', response.status);
  } catch (error) {
    console.error('TELEGRAM_TEXT_REPLY_FAILED', error instanceof Error ? error.message : 'UNKNOWN');
  }
}

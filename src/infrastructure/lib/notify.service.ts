import { Injectable, Logger } from '@nestjs/common';
import { config } from '../../config';

// Adminga Telegram orqali xabar (TELEGRAM_BOT_TOKEN va chat id berilgan bo'lsa)
@Injectable()
export class NotifyService {
  private readonly log = new Logger('Telegram');

  get enabled(): boolean {
    return Boolean(config.telegram.botToken && config.telegram.chatId);
  }

  // Xato bo'lsa ham asosiy ish to'xtamaydi, faqat logga yoziladi
  async admin(text: string): Promise<void> {
    if (!this.enabled || config.isTest) return;
    const { botToken, chatId } = config.telegram;
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${botToken}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text,
            disable_web_page_preview: true,
          }),
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (!res.ok) this.log.warn(`Xabar ketmadi: ${res.status}`);
    } catch (err) {
      this.log.warn(`Xabar ketmadi: ${(err as Error).message}`);
    }
  }
}

import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendFounderTelegramAlert } from '@/lib/notifications/telegram';

describe('Telegram multi-bot fan-out', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('dispatches alerts to both primary and secondary bots while keeping inline buttons on primary only', async () => {
    vi.stubEnv('TELEGRAM_ALERTS_ENABLED', 'true');
    vi.stubEnv('TELEGRAM_BOT_TOKEN', '8898923626:PRIMARY_TEST');
    vi.stubEnv('TELEGRAM_SECONDARY_BOT_TOKENS', '8717067478:AIRADHA_TEST, 8898923626:PRIMARY_TEST');
    vi.stubEnv('TELEGRAM_CHAT_ID', '5238068527');

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '{"ok":true}',
    });
    vi.stubGlobal('fetch', fetchMock);

    const ok = await sendFounderTelegramAlert('<b>New Mail</b>', true, [
      [{ text: '✅ Approve APR-123456', callback_data: 'apr:approve:APR-123456' }],
    ]);

    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const primaryCall = fetchMock.mock.calls.find(([url]) => String(url).includes('8898923626:PRIMARY_TEST'));
    const secondaryCall = fetchMock.mock.calls.find(([url]) => String(url).includes('8717067478:AIRADHA_TEST'));

    expect(primaryCall).toBeDefined();
    expect(secondaryCall).toBeDefined();

    const primaryBody = JSON.parse(String(primaryCall![1].body));
    const secondaryBody = JSON.parse(String(secondaryCall![1].body));

    expect(primaryBody.chat_id).toBe('5238068527');
    expect(primaryBody.reply_markup).toEqual({
      inline_keyboard: [[{ text: '✅ Approve APR-123456', callback_data: 'apr:approve:APR-123456' }]],
    });

    expect(secondaryBody.chat_id).toBe('5238068527');
    expect(secondaryBody.text).toBe('<b>New Mail</b>');
    expect(secondaryBody.reply_markup).toBeUndefined();
  });

  it('still delivers to secondary bots if primary token is unset and skips cleanly when disabled', async () => {
    vi.stubEnv('TELEGRAM_ALERTS_ENABLED', 'true');
    vi.stubEnv('TELEGRAM_BOT_TOKEN', '');
    vi.stubEnv('TELEGRAM_SECONDARY_BOT_TOKENS', '8717067478:AIRADHA_ONLY');
    vi.stubEnv('TELEGRAM_CHAT_ID', '5238068527');

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '{"ok":true}',
    });
    vi.stubGlobal('fetch', fetchMock);

    const ok = await sendFounderTelegramAlert('Secondary bot test', true, [
      [{ text: 'Button', callback_data: 'x' }],
    ]);
    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body.reply_markup).toBeUndefined();

    fetchMock.mockClear();
    vi.stubEnv('TELEGRAM_ALERTS_ENABLED', 'false');
    const skipped = await sendFounderTelegramAlert('Disabled test');
    expect(skipped).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

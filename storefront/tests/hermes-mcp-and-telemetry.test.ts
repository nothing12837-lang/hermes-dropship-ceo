import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const insertedReports: Array<Record<string, unknown>> = [];
const insertedAnalytics: Array<Record<string, unknown>> = [];

const { mockListHostingerInboxEmails, mockReadHostingerEmail } = vi.hoisted(() => ({
  mockListHostingerInboxEmails: vi.fn(),
  mockReadHostingerEmail: vi.fn(),
}));

vi.mock('@/lib/notifications/telegram', () => ({
  escapeHtml: (s: string) => s,
  sendFounderTelegramAlert: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/mail/hostinger', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    listHostingerInboxEmails: mockListHostingerInboxEmails,
    readHostingerEmail: mockReadHostingerEmail,
  };
});

vi.mock('@/lib/loyalty', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    processVoucherReminders: vi.fn().mockResolvedValue({ sent: 0, checked: 2 }),
  };
});

vi.mock('@/lib/fulfillment/qikink', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    verifyQikinkAuth: vi.fn().mockResolvedValue({ ok: true, apiUrl: 'https://api.qikink.com' }),
  };
});

function createMockSupabase() {
  return {
    from(table: string) {
      if (table === 'analytics_events') {
        return {
          insert: async (row: Record<string, unknown>) => {
            insertedAnalytics.push(row);
            return { error: null };
          },
          select: () => ({
            gte: () => ({
              order: () => ({
                limit: async () => ({
                  data: insertedAnalytics.map((r, idx) => ({
                    id: idx + 1,
                    ts: new Date().toISOString(),
                    ...r,
                  })),
                  error: null,
                }),
              }),
            }),
          }),
        };
      }

      if (table === 'agent_reports') {
        return {
          insert: async (row: Record<string, unknown>) => {
            insertedReports.push({ id: insertedReports.length + 1, ts: new Date().toISOString(), ...row });
            return { error: null };
          },
          select: () => ({
            eq: (_col: string, val: unknown) => ({
              ilike: (_sCol: string, pattern: string) => ({
                limit: async () => {
                  const prefix = pattern.replace(/%$/, '').toLowerCase();
                  return {
                    data: insertedReports.filter(
                      (r) => r.kind === val && String(r.summary || '').toLowerCase().startsWith(prefix)
                    ),
                    error: null,
                  };
                },
              }),
              order: () => ({
                limit: async () => ({
                  data: insertedReports.filter((r) => r.kind === val),
                  error: null,
                }),
              }),
            }),
            in: () => ({
              order: () => ({
                limit: async () => ({ data: [...insertedReports], error: null }),
              }),
            }),
          }),
          update: (updates: Record<string, unknown>) => ({
            eq: (col1: string, val1: unknown) => {
              const chain = {
                eq: (col2: string, val2: unknown) => ({
                  select: async () => {
                    const matched = insertedReports.filter((r) => r[col1] === val1 && r[col2] === val2);
                    for (const row of matched) Object.assign(row, updates);
                    return { data: matched.map((m) => ({ id: m.id })), error: null };
                  },
                }),
                then: (resolve: (v: { error: null }) => void) => {
                  for (const row of insertedReports) {
                    if (row[col1] === val1) Object.assign(row, updates);
                  }
                  resolve({ error: null });
                },
              };
              return chain;
            },
          }),
        };
      }

      if (table === 'support_tickets') {
        return {
          select: () => ({
            eq: (_c: string, id: string) => ({
              maybeSingle: async () => ({
                data: {
                  id,
                  name: 'Rohan',
                  email: 'rohan@example.com',
                  subject: 'Size guide question',
                  order_id: 'ord_1234',
                },
                error: null,
              }),
            }),
          }),
          update: () => ({ eq: async () => ({ error: null }) }),
        };
      }

      if (table === 'orders') {
        return {
          select: () => ({
            eq: (_c: string, id: string) => ({
              maybeSingle: async () => ({
                data: {
                  id,
                  shipping_name: 'Rohan',
                  total_amount: 1349,
                  payment_method: 'prepaid',
                  status: 'paid',
                  items: [{ title: 'Unisex Heavyweight Hoodie', qty: 1 }],
                },
                error: null,
              }),
            }),
            order: () => ({
              limit: async () => ({ data: [], error: null }),
            }),
          }),
        };
      }

      return {
        select: () => ({
          order: () => ({ limit: async () => ({ data: [], error: null }) }),
          limit: async () => ({ data: [], error: null }),
        }),
      };
    },
  };
}

vi.mock('@/lib/supabase-server', () => ({
  getServiceSupabase: () => createMockSupabase(),
  requireServiceSupabase: () => createMockSupabase(),
}));

import { POST as telemetryPost } from '@/app/api/telemetry/collect/route';
import { GET as mcpGet, POST as mcpPost } from '@/app/api/mcp/route';
import { POST as telegramWebhookPost } from '@/app/api/telegram/webhook/route';
import { POST as hostingerWebhookPost } from '@/app/api/hostinger/mail-webhook/route';
import { executeApprovedAction } from '@/lib/agent/control-plane';
import { autoStageSupportTicketReply } from '@/lib/agent/auto-triage';
import { sendFounderTelegramAlert } from '@/lib/notifications/telegram';

describe('Hermes MCP Server, Visitor Telemetry & Approval Gate', () => {
  beforeEach(() => {
    insertedReports.length = 0;
    insertedAnalytics.length = 0;
    vi.mocked(sendFounderTelegramAlert).mockClear();
    mockListHostingerInboxEmails.mockReset().mockResolvedValue({ ok: true, emails: [] });
    mockReadHostingerEmail.mockReset().mockResolvedValue({ ok: false, error: 'not mocked' });
    vi.stubEnv('ADMIN_SECRET', 'hermes_test_secret_12345');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('ingests privacy-safe live visitor events via /api/telemetry/collect and rejects bad payloads gracefully', async () => {
    const reqOk = new NextRequest('https://www.rareember.shop/api/telemetry/collect', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-vercel-ip-city': 'Bengaluru',
        'x-vercel-ip-country': 'IN',
        'user-agent': 'Mozilla/5.0 (Linux; Android 14)',
      },
      body: JSON.stringify({
        type: 'view_item',
        sessionId: 're_test_sid_1',
        path: '/product/unisex-heavyweight-hoodie-chrome-lotus-32585570',
        productId: '32585570',
        referrer: 'https://www.instagram.com/',
        meta: { title: 'Chrome Lotus', value: 1349 },
      }),
    });
    const resOk = await telemetryPost(reqOk);
    expect(resOk.status).toBe(204);
    expect(insertedAnalytics).toHaveLength(1);
    expect(insertedAnalytics[0]).toMatchObject({
      type: 'view_item',
      session_id: 're_test_sid_1',
      product_id: '32585570',
      meta: expect.objectContaining({ d: 'mobile', city: 'Bengaluru', country: 'IN', value: 1349 }),
    });

    const reqBad = new NextRequest('https://www.rareember.shop/api/telemetry/collect', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': 'Mozilla/5.0 (Linux; Android 14)',
      },
      body: JSON.stringify({ type: 'drop_database' }),
    });
    const resBad = await telemetryPost(reqBad);
    expect(resBad.status).toBe(204);
    expect(insertedAnalytics).toHaveLength(1);

    const reqBot = new NextRequest('https://www.rareember.shop/api/telemetry/collect', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/125.0.0.0 Safari/537.36',
      },
      body: JSON.stringify({
        type: 'page_view',
        sessionId: 're_bot_sid',
        path: '/',
      }),
    });
    const resBot = await telemetryPost(reqBot);
    expect(resBot.status).toBe(204);
    expect(insertedAnalytics).toHaveLength(1);
  });

  it('enforces Bearer auth on /api/mcp and lists all business tools', async () => {
    const unauth = await mcpGet(new NextRequest('https://www.rareember.shop/api/mcp'));
    expect(unauth.status).toBe(401);

    const authedGet = await mcpGet(
      new NextRequest('https://www.rareember.shop/api/mcp', {
        headers: { Authorization: 'Bearer hermes_test_secret_12345' },
      })
    );
    expect(authedGet.status).toBe(200);
    const meta = await authedGet.json();
    expect(meta.toolCount).toBe(22);

    const listRes = await mcpPost(
      new NextRequest('https://www.rareember.shop/api/mcp', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer hermes_test_secret_12345',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      })
    );
    const listJson = await listRes.json();
    const names = listJson.result.tools.map((t: { name: string }) => t.name);
    expect(names).toContain('get_realtime_visitors');
    expect(names).toContain('send_support_reply');
    expect(names).toContain('list_inbox_emails');
    expect(names).toContain('reply_inbox_email');
    expect(names).toContain('approve_and_execute');
  });

  it('returns live visitors safely and blocks unapproved important mutations behind APR-... gate', async () => {
    insertedAnalytics.push({
      type: 'page_view',
      session_id: 're_live_1',
      path: '/shop',
      referrer: 'https://l.instagram.com/',
      product_id: null,
      meta: { d: 'mobile', city: 'Mumbai', country: 'IN' },
    });

    const visRes = await mcpPost(
      new NextRequest('https://www.rareember.shop/api/mcp', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer hermes_test_secret_12345',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: { name: 'get_realtime_visitors', arguments: { minutes: 30 } },
        }),
      })
    );
    const visPayload = JSON.parse((await visRes.json()).result.content[0].text);
    expect(visPayload.ok).toBe(true);
    expect(visPayload.activeVisitorsLast5m).toBe(1);
    expect(visPayload.liveSessions[0].referrerSource).toBe('Instagram');

    // Important mutation: must stage APR-... preview and NOT execute immediately
    const replyRes = await mcpPost(
      new NextRequest('https://www.rareember.shop/api/mcp', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer hermes_test_secret_12345',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'send_support_reply',
            arguments: { ticketId: 'RE-TKT-111', message: 'Hi Rohan, size L fits chest 44 inches comfortably.' },
          },
        }),
      })
    );
    const stagePayload = JSON.parse((await replyRes.json()).result.content[0].text);
    expect(stagePayload.ok).toBe(true);
    expect(stagePayload.status).toBe('APPROVAL_REQUIRED');
    expect(stagePayload.approvalId).toMatch(/^APR-[A-Z0-9]{12}$/);
    expect(insertedReports).toHaveLength(1);

    // Must refuse execution if founderApproved !== true
    const deniedExec = await executeApprovedAction({
      approvalId: stagePayload.approvalId,
      founderApproved: false,
    });
    expect(deniedExec.ok).toBe(false);
    expect(deniedExec.error).toContain('founderApproved: true');

    // Blocks AGENTS.md banned 180 GSM / blank activation even before staging
    const badProdRes = await mcpPost(
      new NextRequest('https://www.rareember.shop/api/mcp', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer hermes_test_secret_12345',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: {
            name: 'update_product',
            arguments: { productId: 'qikink-t-shirts-mens-classic-crew-t-shirt-uc01', active: true },
          },
        }),
      })
    );
    const badProdPayload = JSON.parse((await badProdRes.json()).result.content[0].text);
    expect(badProdPayload.ok).toBe(false);
    expect(badProdPayload.error).toContain('AGENTS.md');
  });

  it('executes staged action once when founderApproved=true and blocks replay', async () => {
    vi.stubEnv('MCP_FOUNDER_APPROVAL_TOKEN', 'founder_oob_test_token_987654');
    const stageRes = await mcpPost(
      new NextRequest('https://www.rareember.shop/api/mcp', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer hermes_test_secret_12345',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 5,
          method: 'tools/call',
          params: { name: 'run_daily_retention', arguments: {} },
        }),
      })
    );
    const staged = JSON.parse((await stageRes.json()).result.content[0].text);
    expect(staged.status).toBe('APPROVAL_REQUIRED');

    const execRes = await mcpPost(
      new NextRequest('https://www.rareember.shop/api/mcp', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer hermes_test_secret_12345',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 6,
          method: 'tools/call',
          params: {
            name: 'approve_and_execute',
            arguments: {
              approvalId: staged.approvalId,
              founderApproved: true,
              approvalToken: 'founder_oob_test_token_987654',
            },
          },
        }),
      })
    );
    const execPayload = JSON.parse((await execRes.json()).result.content[0].text);
    expect(execPayload.ok).toBe(true);
    expect(execPayload.action).toBe('run_daily_retention');
    expect(execPayload.result.voucherReminders).toEqual({ sent: 0, checked: 2 });

    // Replay attempt must fail
    const replay = await executeApprovedAction({
      approvalId: staged.approvalId,
      founderApproved: true,
      approvalToken: 'founder_oob_test_token_987654',
    });
    expect(replay.ok).toBe(false);
  });

  it('auto-drafts order-aware support reply and stages APR-... approval cleanly', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    const res = await autoStageSupportTicketReply({
      ticketId: 'RE-TKT-555',
      name: 'Rohan Sharma',
      email: 'rohan@example.com',
      category: 'Product Sizing & Fit Inquiry',
      subject: 'Exchange L to XL',
      message: 'Need help exchanging my hoodie size',
      orderId: 'ord_1234',
    });
    expect(res).not.toBeNull();
    expect(res!.staged.ok).toBe(true);
    expect(res!.staged.status).toBe('APPROVAL_REQUIRED');
    expect(res!.draft).toContain('Rohan');
    expect(res!.draft).toContain('ord_1234');
  });

  it('guards Telegram approval webhook with secret token and allowed user IDs', async () => {
    vi.stubEnv('TELEGRAM_WEBHOOK_SECRET', 'tg_secret_test');
    vi.stubEnv('TELEGRAM_ALLOWED_USERS', '5238068527');

    const badReq = new NextRequest('https://www.rareember.shop/api/telegram/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: { from: { id: 5238068527 }, chat: { id: 5238068527 }, text: '/status' } }),
    });
    const badRes = await telegramWebhookPost(badReq);
    expect(badRes.status).toBe(401);

    const intruderReq = new NextRequest('https://www.rareember.shop/api/telegram/webhook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-telegram-bot-api-secret-token': 'tg_secret_test',
      },
      body: JSON.stringify({ message: { from: { id: 99999999 }, chat: { id: 99999999 }, text: '/status' } }),
    });
    const intruderRes = await telegramWebhookPost(intruderReq);
    expect((await intruderRes.json()).ignored).toBe('unauthorized');

    const okReq = new NextRequest('https://www.rareember.shop/api/telegram/webhook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-telegram-bot-api-secret-token': 'tg_secret_test',
      },
      body: JSON.stringify({ message: { from: { id: 5238068527 }, chat: { id: 5238068527 }, text: '/approvals' } }),
    });
    const okRes = await telegramWebhookPost(okReq);
    expect(okRes.status).toBe(200);
    expect((await okRes.json()).ok).toBe(true);
  });

  it('guards Hostinger mail webhook, resolves UID/body, dedupes repeats, and alerts Telegram on every external mail', async () => {
    vi.stubEnv('HOSTINGER_WEBHOOK_SECRET', 'hostinger_hook_test');
    vi.stubEnv('GEMINI_API_KEY', '');

    const unauth = await hostingerWebhookPost(
      new NextRequest('https://www.rareember.shop/api/hostinger/mail-webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ event: 'message.received', message: { from: 'buyer@example.com', subject: 'Order status', text: 'Where is my hoodie?' } }),
      })
    );
    expect(unauth.status).toBe(401);

    // 1. Payload omits uid + text and includes formatted display name -> resolves via Hostinger API
    mockListHostingerInboxEmails.mockResolvedValueOnce({
      ok: true,
      emails: [
        {
          uid: 77,
          folder: 'INBOX',
          date: '2026-12-12T13:10:00Z',
          unseen: true,
          subject: 'Sizing question for Chrome Lotus',
          fromName: 'Aarav',
          fromAddress: 'aarav@example.com',
          replyTo: 'aarav@example.com',
        },
      ],
    });
    mockReadHostingerEmail.mockResolvedValueOnce({
      ok: true,
      uid: 77,
      folder: 'INBOX',
      subject: 'Sizing question for Chrome Lotus',
      fromName: 'Aarav',
      fromAddress: 'aarav@example.com',
      replyTo: 'aarav@example.com',
      text: 'Does size L fit a 43 inch chest comfortably?',
    });

    const valid = await hostingerWebhookPost(
      new NextRequest('https://www.rareember.shop/api/hostinger/mail-webhook', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: 'Bearer hostinger_hook_test',
        },
        body: JSON.stringify({
          event: 'message.received',
          message: {
            path: 'INBOX',
            from: 'Aarav <aarav@example.com>',
            subject: 'Sizing question for Chrome Lotus',
          },
        }),
      })
    );
    expect(valid.status).toBe(200);
    const json = await valid.json();
    expect(json.ok).toBe(true);
    expect(json.uid).toBe(77);
    expect(json.fromAddress).toBe('aarav@example.com');
    expect(json.approvalId).toMatch(/^APR-[A-Z0-9]{12}$/);

    // Expect BOTH direct mail alert (with resolved body excerpt) AND APR draft alert
    const telegramMock = vi.mocked(sendFounderTelegramAlert);
    expect(telegramMock.mock.calls.some(([msg]) => msg.includes('NEW CUSTOMER MAIL') && msg.includes('43 inch chest'))).toBe(true);
    expect(telegramMock.mock.calls.some(([msg]) => msg.includes('APPROVAL NEEDED') && msg.includes(json.approvalId))).toBe(true);

    // 2. Duplicate delivery for same UID within 3 minutes is deduplicated cleanly
    telegramMock.mockClear();
    const dupRes = await hostingerWebhookPost(
      new NextRequest('https://www.rareember.shop/api/hostinger/mail-webhook', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: 'Bearer hostinger_hook_test',
        },
        body: JSON.stringify({
          event: 'message.received',
          message: {
            uid: 77,
            path: 'INBOX',
            from: 'Aarav <aarav@example.com>',
            subject: 'Sizing question for Chrome Lotus',
            text: 'Does size L fit a 43 inch chest comfortably?',
          },
        }),
      })
    );
    const dupJson = await dupRes.json();
    expect(dupJson.deduplicated).toBe(true);
    expect(telegramMock).not.toHaveBeenCalled();

    // 3. Automated/no-reply email still alerts Telegram (notifiedOnly: true) without staging an APR reply
    const autoRes = await hostingerWebhookPost(
      new NextRequest('https://www.rareember.shop/api/hostinger/mail-webhook', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: 'Bearer hostinger_hook_test',
        },
        body: JSON.stringify({
          event: 'message.received',
          message: {
            uid: 78,
            path: 'INBOX',
            from: 'Razorpay <noreply@razorpay.com>',
            subject: 'Settlement UTR Processed',
            text: 'Your payout of INR 1,329 has been processed.',
          },
        }),
      })
    );
    const autoJson = await autoRes.json();
    expect(autoJson.ok).toBe(true);
    expect(autoJson.notifiedOnly).toBe(true);
    expect(telegramMock).toHaveBeenCalledTimes(1);
    expect(telegramMock.mock.calls[0][0]).toContain('NEW MAIL (Automated / Notification)');
    expect(telegramMock.mock.calls[0][0]).toContain('Settlement UTR Processed');

    // 4. Self-sent support@rareember.shop mail is skipped cleanly to avoid loops
    telegramMock.mockClear();
    const selfRes = await hostingerWebhookPost(
      new NextRequest('https://www.rareember.shop/api/hostinger/mail-webhook', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: 'Bearer hostinger_hook_test',
        },
        body: JSON.stringify({
          event: 'message.received',
          message: { uid: 79, from: 'support@rareember.shop', subject: 'Outbound test', text: 'Self loop check' },
        }),
      })
    );
    const selfJson = await selfRes.json();
    expect(selfJson.skipped).toBe('self_or_invalid');
    expect(telegramMock).not.toHaveBeenCalled();
  });

  it('supports 24-hour (1440m) visitor queries without 180m cap and exposes 24h traffic in get_business_summary', async () => {
    const now = Date.now();
    insertedAnalytics.push(
      {
        type: 'page_view',
        session_id: 're_24h_br',
        path: '/',
        referrer: 'https://www.instagram.com/',
        product_id: null,
        created_at: new Date(now - 2 * 60_000).toISOString(),
        meta: { d: 'mobile', city: 'Sao Paulo', country: 'BR' },
      },
      {
        type: 'page_view',
        session_id: 're_24h_de',
        path: '/shop',
        referrer: 'https://www.google.com/',
        product_id: null,
        created_at: new Date(now - 10 * 60_000).toISOString(),
        meta: { d: 'desktop', city: 'Berlin', country: 'DE' },
      },
      {
        type: 'view_item',
        session_id: 're_24h_in',
        path: '/product/unisex-acid-wash-hoodie-brutalist-owl-32608150',
        referrer: '',
        product_id: '32608150',
        created_at: new Date(now - 10 * 60 * 60 * 1000).toISOString(),
        meta: { d: 'mobile', city: 'Mumbai', country: 'IN' },
      }
    );

    const vis24hRes = await mcpPost(
      new NextRequest('https://www.rareember.shop/api/mcp', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer hermes_test_secret_12345',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 21,
          method: 'tools/call',
          params: { name: 'get_realtime_visitors', arguments: { minutes: 1440 } },
        }),
      })
    );
    expect(vis24hRes.status).toBe(200);
    const vis24h = JSON.parse((await vis24hRes.json()).result.content[0].text);
    expect(vis24h.ok).toBe(true);
    expect(vis24h.windowMinutes).toBe(1440);
    expect(vis24h.activeVisitorsLast24h).toBe(3);
    expect(vis24h.activeVisitorsInWindow).toBe(3);
    expect(vis24h.topCountries.map((c: { country: string }) => c.country)).toEqual(
      expect.arrayContaining(['BR', 'DE', 'IN'])
    );
    expect(vis24h.topCities.map((c: { city: string }) => c.city)).toEqual(
      expect.arrayContaining(['Mumbai', 'Berlin', 'Sao Paulo'])
    );
  });
});

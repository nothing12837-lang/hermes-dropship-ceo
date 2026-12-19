import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  executeApprovedAction,
  getBusinessSummary,
  getRealtimeVisitors,
  listPendingApprovals,
  listSupportOps,
  rejectPendingAction,
} from '@/lib/agent/control-plane';
import { escapeHtml } from '@/lib/notifications/telegram';

export const runtime = 'nodejs';

function getExpectedTelegramWebhookSecret(): string | null {
  const explicit = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (explicit) return explicit;
  const adminSecret = process.env.ADMIN_SECRET?.trim();
  if (!adminSecret) return null;
  return crypto.createHmac('sha256', adminSecret).update('telegram-webhook-v1').digest('hex').slice(0, 32);
}

function isAuthorizedTelegramUser(senderId: string, _chatId: string): boolean {
  const allowedSenders = new Set(
    (process.env.TELEGRAM_ALLOWED_USERS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  // Only fall back to TELEGRAM_CHAT_ID when TELEGRAM_ALLOWED_USERS is unset AND it is a private user chat (positive ID).
  if (allowedSenders.size === 0) {
    const chatFallback = (process.env.TELEGRAM_CHAT_ID || '').trim();
    if (chatFallback && !chatFallback.startsWith('-')) {
      allowedSenders.add(chatFallback);
    }
  }
  if (allowedSenders.size === 0 || !senderId) return false;
  return allowedSenders.has(senderId);
}

async function callTelegramApi(method: string, body: Record<string, unknown>) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    // non-fatal reply
  }
}

export async function POST(req: NextRequest) {
  const expectedSecret = getExpectedTelegramWebhookSecret();
  const providedSecret = req.headers.get('x-telegram-bot-api-secret-token')?.trim() || '';
  if (!expectedSecret || !providedSecret) {
    return NextResponse.json({ error: 'Unauthorized webhook' }, { status: 401 });
  }
  const expBuf = Buffer.from(expectedSecret);
  const provBuf = Buffer.from(providedSecret);
  if (expBuf.length !== provBuf.length || !crypto.timingSafeEqual(expBuf, provBuf)) {
    return NextResponse.json({ error: 'Invalid webhook secret' }, { status: 401 });
  }

  let update: Record<string, any>;
  try {
    update = (await req.json()) as Record<string, any>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const cb = update.callback_query;
  if (cb) {
    const senderId = String(cb.from?.id || '');
    const chatId = String(cb.message?.chat?.id || senderId);
    if (!isAuthorizedTelegramUser(senderId, chatId)) {
      await callTelegramApi('answerCallbackQuery', {
        callback_query_id: cb.id,
        text: 'Unauthorized founder account.',
        show_alert: true,
      });
      return NextResponse.json({ ok: false, ignored: 'unauthorized' });
    }

    const dataStr = String(cb.data || '');
    const match = dataStr.match(/^apr:(approve|reject):(APR-[A-Z0-9]+)$/i);
    if (!match) {
      await callTelegramApi('answerCallbackQuery', { callback_query_id: cb.id, text: 'Unknown action.' });
      return NextResponse.json({ ok: true });
    }

    const decision = match[1].toLowerCase();
    const approvalId = match[2].toUpperCase();

    if (decision === 'approve') {
      const exec = await executeApprovedAction({ approvalId, founderApproved: true, actor: 'telegram-tap' });
      await callTelegramApi('answerCallbackQuery', {
        callback_query_id: cb.id,
        text: exec.ok ? `Executed ${approvalId}` : `Failed: ${String((exec as any).error || 'error').slice(0, 120)}`,
        show_alert: !exec.ok,
      });
      return NextResponse.json({ ok: exec.ok, approvalId });
    }

    const rej = await rejectPendingAction({ approvalId, reason: 'Rejected via Telegram tap' });
    await callTelegramApi('answerCallbackQuery', {
      callback_query_id: cb.id,
      text: rej.ok ? `Rejected ${approvalId}` : 'Could not reject.',
    });
    if (rej.ok) {
      await callTelegramApi('sendMessage', {
        chat_id: chatId,
        text: `❌ Rejected <code>${escapeHtml(approvalId)}</code>.`,
        parse_mode: 'HTML',
      });
    }
    return NextResponse.json({ ok: true, approvalId, status: 'rejected' });
  }

  const msg = update.message;
  if (!msg || !msg.text) {
    return NextResponse.json({ ok: true });
  }

  const senderId = String(msg.from?.id || '');
  const chatId = String(msg.chat?.id || '');
  if (!isAuthorizedTelegramUser(senderId, chatId)) {
    return NextResponse.json({ ok: false, ignored: 'unauthorized' });
  }

  const text = String(msg.text || '').trim();
  const cmd = text.toLowerCase();

  let replyHtml = '';
  const approveMatch = text.match(/^\/?approve\s+(APR-[A-Z0-9]+)/i);
  const rejectMatch = text.match(/^\/?reject\s+(APR-[A-Z0-9]+)/i);

  if (approveMatch) {
    const aprId = approveMatch[1].toUpperCase();
    const res = await executeApprovedAction({ approvalId: aprId, founderApproved: true, actor: 'telegram-cmd' });
    replyHtml = res.ok
      ? `✅ <b>${escapeHtml(aprId)} executed cleanly</b> (${escapeHtml(res.action || '')}).`
      : `❌ Could not execute <code>${escapeHtml(aprId)}</code>: ${escapeHtml(String((res as any).error || 'failed'))}`;
  } else if (rejectMatch) {
    const aprId = rejectMatch[1].toUpperCase();
    const res = await rejectPendingAction({ approvalId: aprId, reason: 'Rejected via Telegram command' });
    replyHtml = res.ok ? `❌ Rejected <code>${escapeHtml(aprId)}</code>.` : `⚠️ ${escapeHtml(String((res as any).error || 'Not found'))}`;
  } else if (cmd.startsWith('/visitors')) {
    const vis = await getRealtimeVisitors(1440);
    const countriesLine =
      vis.ok && Array.isArray((vis as any).topCountries) && (vis as any).topCountries.length > 0
        ? `\n• Top Countries (24h): ${(vis as any).topCountries.slice(0, 4).map((c: any) => `${escapeHtml(c.country)}(${c.visitors})`).join(', ')}`
        : '';
    replyHtml = vis.ok
      ? `👀 <b>Live &amp; 24h Visitors</b>\n• Last 5m: <b>${vis.activeVisitorsLast5m}</b>\n• Last 30m: <b>${(vis as any).activeVisitorsLast30m ?? vis.activeVisitorsInWindow}</b>\n• Last 24h: <b>${(vis as any).activeVisitorsLast24h ?? vis.activeVisitorsInWindow}</b> (${vis.totalEventsInWindow} events)${countriesLine}`
      : `⚠️ ${escapeHtml(String(vis.error || 'Error'))}`;
  } else if (cmd.startsWith('/tickets')) {
    const sup = await listSupportOps();
    const open = (sup.tickets || []).filter((t: any) => t.status === 'open' || t.status === 'in_progress');
    replyHtml =
      open.length === 0
        ? `🎫 <b>0 open support tickets.</b>`
        : `🎫 <b>Open Tickets (${open.length}):</b>\n` +
          open.slice(0, 5).map((t: any) => `• <code>${escapeHtml(t.id)}</code> — ${escapeHtml(t.subject)}`).join('\n');
  } else if (cmd.startsWith('/approvals')) {
    const list = await listPendingApprovals();
    const pending = list.pending || [];
    replyHtml =
      pending.length === 0
        ? `🛡️ <b>No pending approvals.</b>`
        : `🛡️ <b>Pending Approvals (${pending.length}):</b>\n` +
          pending.slice(0, 5).map((p: any) => `• <code>${escapeHtml(p.approvalId)}</code> — ${escapeHtml(p.preview)}`).join('\n');
  } else if (cmd.startsWith('/status') || cmd.startsWith('/summary')) {
    const sum = await getBusinessSummary(30);
    replyHtml = sum.ok
      ? [
          `🏛️ <b>RARE EMBER LIVE STATUS</b>`,
          `• Live 5m / 30m / 24h Visitors: <b>${(sum.liveTraffic as any)?.activeVisitorsLast5m ?? 0} / ${(sum.liveTraffic as any)?.activeVisitorsLast30m ?? 0} / ${(sum.liveTraffic as any)?.activeVisitorsLast24h ?? 0}</b>`,
          `• 30d Paid Orders: <b>${sum.commercials?.realOrdersInWindow ?? 0}</b> (₹${sum.commercials?.grossRevenueInr ?? 0})`,
          `• Open Tickets / Returns: <b>${sum.operationsQueue?.openSupportTickets ?? 0} / ${sum.operationsQueue?.pendingReturnClaims ?? 0}</b>`,
          `• Pending Approvals: <b>${sum.operationsQueue?.pendingFounderApprovals ?? 0}</b>`,
        ].join('\n')
      : `⚠️ Failed to fetch summary`;
  } else {
    replyHtml = [
      `🤖 <b>Rare Ember Ops Commands</b>`,
      `/status — Live visitors, orders & queue`,
      `/visitors — Last 5m & 30m active traffic`,
      `/tickets — Open support queue`,
      `/approvals — Pending APR requests`,
      `/approve APR-XXXXXX — Approve & run action`,
      `/reject APR-XXXXXX — Cancel staged action`,
    ].join('\n');
  }

  await callTelegramApi('sendMessage', {
    chat_id: chatId,
    text: replyHtml,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  });

  return NextResponse.json({ ok: true });
}

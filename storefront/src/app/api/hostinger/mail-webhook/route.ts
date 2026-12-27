import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { listHostingerInboxEmails, readHostingerEmail } from '@/lib/mail/hostinger';
import { draftSupportReplyWithAI } from '@/lib/agent/auto-triage';
import { stageImportantAction } from '@/lib/agent/control-plane';
import { escapeHtml, sendFounderTelegramAlert } from '@/lib/notifications/telegram';
import { getServiceSupabase } from '@/lib/supabase-server';
import { fixedTimeEqual, readTextWithLimit } from '@/lib/security/pq-crypto';

export const runtime = 'nodejs';

function safeEqual(a: string, b: string): boolean {
  return fixedTimeEqual(a, b);
}

function parseEmailIdentity(rawFrom: string, rawName = ''): { email: string; name: string } {
  const trimmed = String(rawFrom || '').trim();
  const angleMatch = trimmed.match(/^(.*?)<\s*([^>\s]+@[^>\s]+)\s*>/);
  if (angleMatch) {
    const parsedName = angleMatch[1].replace(/^["'\s]+|["'\s]+$/g, '').trim();
    return {
      email: angleMatch[2].trim().toLowerCase(),
      name: String(rawName || parsedName || '').trim(),
    };
  }
  const plainMatch = trimmed.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return {
    email: plainMatch ? plainMatch[0].trim().toLowerCase() : trimmed.toLowerCase(),
    name: String(rawName || '').trim(),
  };
}

function normalizeMailSubject(subject: string): string {
  return subject.trim().toLowerCase().replace(/^(?:(?:re|fwd?):\s*)+/i, '').trim();
}

function isSelfOrInvalidEmail(email: string): boolean {
  const lower = email.toLowerCase().trim();
  if (!lower || !lower.includes('@')) return true;
  const [, domain] = lower.split('@');
  if (!domain) return true;
  return domain === 'rareember.shop' || domain.endsWith('.rareember.shop');
}

function isAutomatedSender(email: string): boolean {
  const lower = email.toLowerCase();
  return /(?:no-?reply|noreply|do-?not-?reply|mailer-daemon|postmaster|bounces?|notifications?@)/i.test(lower);
}

/**
 * POST /api/hostinger/mail-webhook
 * Receives Hostinger Agentic Mail `message.received` deliveries for support@rareember.shop.
 * Verified strictly via Bearer HOSTINGER_WEBHOOK_SECRET. Alerts all configured Telegram bots
 * on every external inbound email, and stages an APR-XXXXXX founder approval reply for customer mail.
 */
export async function POST(req: NextRequest) {
  const expectedSecret = process.env.HOSTINGER_WEBHOOK_SECRET?.trim();
  if (!expectedSecret) {
    return NextResponse.json({ error: 'HOSTINGER_WEBHOOK_SECRET not configured' }, { status: 503 });
  }

  const auth = req.headers.get('authorization') || '';
  const provided = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!provided || !safeEqual(provided, expectedSecret)) {
    return NextResponse.json({ error: 'Unauthorized webhook delivery' }, { status: 401 });
  }

  const rawBody = await readTextWithLimit(req, 131_072);
  if (!rawBody.ok) {
    return NextResponse.json({ error: rawBody.error }, { status: rawBody.status });
  }
  let body: Record<string, any>;
  try {
    body = JSON.parse(rawBody.text) as Record<string, any>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const event = String(body.event || body.type || 'message.received');
  if (event !== 'message.received' && event !== 'webhook.test') {
    return NextResponse.json({ ok: true, ignored: event });
  }
  if (event === 'webhook.test') {
    return NextResponse.json({ ok: true, pong: true });
  }

  const msg = (body.message || body.data || body) as Record<string, any>;
  const rawUid = msg.uid ?? body.uid;
  let uid = rawUid != null && Number.isFinite(Number(rawUid)) ? Number(rawUid) : undefined;
  const folder = String(msg.path || msg.folder || 'INBOX');

  const rawFrom =
    typeof msg.from === 'string'
      ? msg.from
      : String(msg.from?.address || msg.from?.text || msg.replyTo?.[0]?.address || '');
  const rawFromName = typeof msg.from === 'object' ? String(msg.from?.name || '') : '';
  const initialIdentity = parseEmailIdentity(rawFrom, rawFromName);
  let fromEmail = initialIdentity.email;
  let fromName = initialIdentity.name;
  let subject = String(msg.subject || '(Customer Inquiry)').trim();
  let textContent = String(msg.text || msg.snippet || '').trim();

  // Hostinger webhooks frequently omit UID and plain-text body; resolve newest INBOX match via API.
  if (!uid && fromEmail) {
    try {
      const list = await listHostingerInboxEmails({ folder, limit: 5 });
      const listedEmails: Array<{
        uid?: number;
        subject?: string;
        fromAddress?: string | null;
        replyTo?: string | null;
      }> = list.ok && Array.isArray(list.emails) ? list.emails : [];
      if (listedEmails.length > 0) {
        const targetSubjLower = subject.toLowerCase();
        const targetBaseSubj = normalizeMailSubject(subject);
        const bySender = listedEmails.filter((item) => {
          const candidate = parseEmailIdentity(String(item.fromAddress || item.replyTo || '')).email;
          return Boolean(candidate) && candidate === fromEmail;
        });
        const matched =
          bySender.find((item) => String(item.subject || '').trim().toLowerCase() === targetSubjLower) ||
          bySender.find((item) => normalizeMailSubject(String(item.subject || '')) === targetBaseSubj) ||
          bySender[0];
        if (matched?.uid) {
          uid = matched.uid;
        }
      }
    } catch {
      // Fall back to webhook payload metadata when Hostinger listing is unreachable
    }
  }

  // Fetch full message text + headers from Hostinger when UID is known without full body
  if (uid && (!textContent || !fromEmail || !fromName)) {
    try {
      const fetched = await readHostingerEmail({ uid, folder });
      if (fetched.ok) {
        const resolved = parseEmailIdentity(
          String(fetched.fromAddress || fromEmail),
          String(fetched.fromName || fromName)
        );
        if (resolved.email) fromEmail = resolved.email;
        if (resolved.name) fromName = resolved.name;
        subject = String(fetched.subject || subject).trim();
        textContent = String(fetched.text || textContent || '').trim();
      }
    } catch {
      // Preserve webhook payload content when full body fetch fails
    }
  }

  if (isSelfOrInvalidEmail(fromEmail)) {
    return NextResponse.json({ ok: true, skipped: 'self_or_invalid', fromAddress: fromEmail });
  }

  const supabase = getServiceSupabase();
  if (supabase) {
    try {
      const threeMinAgoMs = Date.now() - 3 * 60_000;
      const { data: recentRows, error: dedupErr } = await supabase
        .from('agent_reports')
        .select('id, body, ts')
        .eq('kind', 'inbound_email')
        .order('id', { ascending: false })
        .limit(50);

      if (dedupErr) {
        console.warn('[Mail Webhook] Dedup lookup error (failing closed):', dedupErr.message);
        return NextResponse.json({ ok: false, error: 'Deduplication store unavailable' }, { status: 503 });
      }

      const targetSubjLower = subject.toLowerCase();
      const isDuplicate =
        Array.isArray(recentRows) &&
        recentRows.some((row: any) => {
          const rowTs = row?.ts ? Date.parse(String(row.ts)) : NaN;
          if (Number.isFinite(rowTs) && rowTs < threeMinAgoMs) return false;
          const rb = (row?.body || {}) as Record<string, unknown>;
          const rowUid = rb.uid != null ? Number(rb.uid) : undefined;
          if (uid && rowUid === uid) return true;
          const rowEmail = String(rb.fromAddress || '').toLowerCase();
          const rowSubj = String(rb.subject || '').trim().toLowerCase();
          return rowEmail === fromEmail && rowSubj === targetSubjLower;
        });

      if (isDuplicate) {
        return NextResponse.json({ ok: true, deduplicated: true, uid: uid || null, fromAddress: fromEmail });
      }
    } catch {
      console.warn('[Mail Webhook] Dedup lookup exception (failing closed)');
      return NextResponse.json({ ok: false, error: 'Deduplication store unavailable' }, { status: 503 });
    }
  }

  const automated = isAutomatedSender(fromEmail);

  // Persist inbound email signal cleanly in agent_reports
  if (supabase) {
    await supabase
      .from('agent_reports')
      .insert({
        kind: 'inbound_email',
        summary: `Email from ${fromEmail} | ${subject}`.slice(0, 500),
        body: {
          uid,
          folder,
          fromAddress: fromEmail,
          fromName,
          subject,
          excerpt: textContent.slice(0, 600),
          automated,
        },
      })
      .then(() => undefined, () => undefined);
  }

  const senderLabel = fromName ? `${fromName} (${fromEmail})` : fromEmail;
  const excerptText = (textContent || '(No plain-text preview available)').slice(0, 450);

  await sendFounderTelegramAlert(
    [
      automated ? `📩 <b>NEW MAIL (Automated / Notification)</b>` : `📩 <b>NEW CUSTOMER MAIL</b>`,
      `<b>From:</b> ${escapeHtml(senderLabel)}`,
      `<b>Subject:</b> ${escapeHtml(subject)}`,
      uid ? `<b>UID:</b> <code>${uid}</code>` : '',
      `<blockquote>${escapeHtml(excerptText)}</blockquote>`,
    ]
      .filter(Boolean)
      .join('\n'),
    true
  ).catch(() => false);

  if (automated) {
    return NextResponse.json({
      ok: true,
      notifiedOnly: true,
      uid: uid || null,
      fromAddress: fromEmail,
    });
  }

  const orderMatch = `${subject} ${textContent}`.match(/\b([0-9a-f]{8}-[0-9a-f-]{27}|order_[A-Za-z0-9]+)\b/i);
  const { draft, aiGenerated } = await draftSupportReplyWithAI({
    ticketId: uid ? `EMAIL-${uid}` : 'EMAIL-INBOX',
    name: fromName || fromEmail.split('@')[0] || 'Collector',
    email: fromEmail,
    category: 'Direct Email Inquiry',
    subject,
    message: textContent || subject,
    orderId: orderMatch?.[1] || null,
  });

  const cleanSubj = /^re:/i.test(subject) ? subject : `Re: ${subject}`;
  const staged = await stageImportantAction(
    'reply_inbox_email',
    {
      toEmail: fromEmail,
      customerName: fromName || undefined,
      subject: cleanSubj,
      message: draft,
      inReplyToUid: uid,
      folder,
    },
    aiGenerated ? 'hermes-hostinger-ai' : 'hermes-hostinger-triage'
  );

  return NextResponse.json({
    ok: true,
    uid: uid || null,
    fromAddress: fromEmail,
    approvalId: staged.ok ? staged.approvalId : null,
  });
}

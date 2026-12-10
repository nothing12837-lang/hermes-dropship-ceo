import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { readHostingerEmail } from '@/lib/mail/hostinger';
import { draftSupportReplyWithAI } from '@/lib/agent/auto-triage';
import { stageImportantAction } from '@/lib/agent/control-plane';
import { getServiceSupabase } from '@/lib/supabase-server';

export const runtime = 'nodejs';

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function isAutomatedOrSelfEmail(fromAddr: string): boolean {
  const lower = fromAddr.toLowerCase();
  if (!lower || !lower.includes('@')) return true;
  return (
    lower === 'support@rareember.shop' ||
    /(?:no-?reply|mailer-daemon|postmaster|bounces?|notifications?@)/i.test(lower)
  );
}

/**
 * POST /api/hostinger/mail-webhook
 * Receives Hostinger Agentic Mail `message.received` deliveries for support@rareember.shop.
 * Verified strictly via Bearer HOSTINGER_WEBHOOK_SECRET. Never sends replies automatically —
 * auto-drafts a Rare Ember response and stages an APR-XXXXXX founder approval.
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

  let body: Record<string, any>;
  try {
    body = (await req.json()) as Record<string, any>;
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
  const uid = rawUid != null && Number.isFinite(Number(rawUid)) ? Number(rawUid) : undefined;
  const folder = String(msg.path || msg.folder || 'INBOX');

  let fromAddress =
    typeof msg.from === 'string'
      ? msg.from
      : String(msg.from?.address || msg.replyTo?.[0]?.address || '');
  let fromName = typeof msg.from === 'object' ? String(msg.from?.name || '') : '';
  let subject = String(msg.subject || '(Customer Inquiry)');
  let textContent = String(msg.text || msg.snippet || '');

  // Fetch full message text + headers from Hostinger when payload includes uid without full text
  if (uid && (!textContent || !fromAddress)) {
    const fetched = await readHostingerEmail({ uid, folder });
    if (fetched.ok) {
      fromAddress = String(fetched.replyTo || fetched.fromAddress || fromAddress || '');
      fromName = String(fetched.fromName || fromName || '');
      subject = String(fetched.subject || subject);
      textContent = String(fetched.text || textContent || '');
    }
  }

  if (isAutomatedOrSelfEmail(fromAddress)) {
    return NextResponse.json({ ok: true, skipped: 'automated_or_self', fromAddress });
  }

  // Persist inbound email signal cleanly in agent_reports
  const supabase = getServiceSupabase();
  if (supabase) {
    await supabase
      .from('agent_reports')
      .insert({
        kind: 'inbound_email',
        summary: `Email from ${fromAddress} | ${subject}`.slice(0, 500),
        body: { uid, folder, fromAddress, fromName, subject, excerpt: textContent.slice(0, 600) },
      })
      .then(() => undefined, () => undefined);
  }

  const orderMatch = `${subject} ${textContent}`.match(/\b([0-9a-f]{8}-[0-9a-f-]{27}|order_[A-Za-z0-9]+)\b/i);
  const { draft, aiGenerated } = await draftSupportReplyWithAI({
    ticketId: uid ? `EMAIL-${uid}` : 'EMAIL-INBOX',
    name: fromName || fromAddress.split('@')[0] || 'Collector',
    email: fromAddress,
    category: 'Direct Email Inquiry',
    subject,
    message: textContent || subject,
    orderId: orderMatch?.[1] || null,
  });

  const cleanSubj = /^re:/i.test(subject) ? subject : `Re: ${subject}`;
  const staged = await stageImportantAction(
    'reply_inbox_email',
    {
      toEmail: fromAddress,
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
    fromAddress,
    approvalId: staged.ok ? staged.approvalId : null,
  });
}

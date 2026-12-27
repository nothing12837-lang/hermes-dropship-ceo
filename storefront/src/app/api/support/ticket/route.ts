import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { clientIp, normalizeEmail, sanitizeMessage } from '@/lib/security/validation';
import { readTextWithLimit } from '@/lib/security/pq-crypto';
import { notifyTelegramSupportTicket } from '@/lib/notifications/telegram';
import { sendSupportTicketConfirmationEmail } from '@/lib/notifications/email';
import { autoStageSupportTicketReply } from '@/lib/agent/auto-triage';

export const runtime = 'nodejs';

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`ticket:${clientIp(req.headers)}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests. Please wait a moment.' }, { status: 429 });
  }

  try {
    const rawBody = await readTextWithLimit(req, 16_384);
    if (!rawBody.ok) {
      return NextResponse.json({ error: rawBody.error }, { status: rawBody.status });
    }
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(rawBody.text) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }
    const ALLOWED_PRIORITIES = new Set(['Normal', 'High', 'Urgent']);
    const name = sanitizeMessage(body.name, 100) ?? '';
    const phone = String(body.phone || '').trim().slice(0, 20);
    const email = normalizeEmail(body.email);
    const orderId = sanitizeMessage(body.orderId, 80) ?? '';
    const category = sanitizeMessage(body.category, 60) ?? 'General Assistance';
    const subject = sanitizeMessage(body.subject, 150) ?? '';
    const message = sanitizeMessage(body.message, 2000) ?? '';
    const rawPriority = sanitizeMessage(body.priority, 20) ?? '';
    const priority = ALLOWED_PRIORITIES.has(rawPriority) ? rawPriority : 'Normal';

    if (!name || name.length < 2) {
      return NextResponse.json({ error: 'Please enter your full name.' }, { status: 400 });
    }
    const cleanPhone = phone.replace(/\D/g, '');
    if (!cleanPhone || (cleanPhone.length !== 10 && cleanPhone.length !== 12)) {
      return NextResponse.json({ error: 'Please enter a valid 10-digit mobile number.' }, { status: 400 });
    }
    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
    }
    if (!subject || subject.length < 3) {
      return NextResponse.json({ error: 'Please enter a subject for your ticket.' }, { status: 400 });
    }
    if (!message || message.length < 5) {
      return NextResponse.json({ error: 'Please describe your query or issue.' }, { status: 400 });
    }

    const ticketId = `RE-TKT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    // 1. Persist to database via service-role
    let dbSaved = false;
    const sb = getSupabase();
    if (sb) {
      try {
        const { error: insertErr } = await sb.from('support_tickets').insert({
          id: ticketId,
          name,
          phone: cleanPhone.slice(-10),
          email,
          order_id: orderId || null,
          category,
          subject,
          message,
          priority,
          status: 'open',
          created_at: new Date().toISOString(),
        });
        if (insertErr) {
          console.error('[Support Ticket] DB insert failed:', insertErr.message);
        } else {
          dbSaved = true;
        }
      } catch (dbErr) {
        console.error('[Support Ticket] DB exception:', dbErr);
      }
    }

    // 2. Dispatch high-priority Telegram alert
    let alertSent = false;
    try {
      alertSent = await notifyTelegramSupportTicket({
        ticketId,
        name,
        phone: cleanPhone.slice(-10),
        email,
        orderId: orderId || undefined,
        category,
        subject,
        message,
        priority,
      });
    } catch (telegramErr) {
      console.error('[Support Ticket] Telegram alert error:', telegramErr);
    }

    // 3. Dispatch official confirmation email to customer
    try {
      await sendSupportTicketConfirmationEmail({
        ticketId,
        name,
        email,
        phone: cleanPhone.slice(-10),
        subject,
        category,
        message: 'Your message has been securely logged with our Rare Ember Care Desk.',
        orderId: orderId || undefined,
      });
    } catch (emailErr) {
      console.warn('[Support Ticket] Confirmation email warning:', emailErr);
    }

    // 4. Auto-draft support reply & stage APR-XXXXXX founder approval
    let approvalId: string | undefined;
    try {
      const auto = await autoStageSupportTicketReply({
        ticketId,
        name,
        email,
        category,
        subject,
        message,
        orderId: orderId || null,
      });
      if (auto?.staged?.ok && auto.staged.approvalId) {
        approvalId = auto.staged.approvalId;
      }
    } catch (triageErr) {
      console.warn('[Support Ticket] Auto-triage staging warning:', triageErr);
    }

    if (!dbSaved && !alertSent) {
      return NextResponse.json(
        { error: 'Unable to register support ticket at this time. Please WhatsApp us directly.' },
        { status: 503 }
      );
    }

    return NextResponse.json({
      success: true,
      ticketId,
      approvalId,
      sla: '12 Hours Guarantee',
      message: 'Your ticket has been officially registered with our founder desk. We will reply to your email and phone within 12 hours.',
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Support ticket error:', err);
    return NextResponse.json({ error: 'Failed to submit ticket. Please try again or WhatsApp us.' }, { status: 500 });
  }
}

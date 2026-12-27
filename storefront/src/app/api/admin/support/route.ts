import { NextRequest, NextResponse } from 'next/server';
import { isAdmin } from '@/lib/security/auth';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { clientIp } from '@/lib/security/validation';
import { getServiceSupabase } from '@/lib/supabase-server';
import { sendSupportReplyEmail } from '@/lib/notifications/email';

export const runtime = 'nodejs';

/**
 * GET /api/admin/support
 * List support tickets and custom B2B leads for the founder operations portal.
 * Gated by ADMIN_SECRET / Bearer admin token.
 */
export async function GET(req: NextRequest) {
  const rl = checkRateLimit(`admin:support:${clientIp(req.headers)}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  if (!isAdmin(req)) {
    return NextResponse.json({ error: 'Unauthorized. Valid admin key required.' }, { status: 401 });
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ error: 'Database service unavailable (SUPABASE_SERVICE_ROLE_KEY required)' }, { status: 503 });
  }

  try {
    const [ticketsRes, leadsRes] = await Promise.all([
      supabase.from('support_tickets').select('*').order('created_at', { ascending: false }).limit(50),
      supabase.from('custom_leads').select('*').order('created_at', { ascending: false }).limit(50),
    ]);

    return NextResponse.json({
      ok: true,
      tickets: ticketsRes.data || [],
      leads: leadsRes.data || [],
    });
  } catch (err: any) {
    console.error('[Admin Support] Query error:', err);
    return NextResponse.json({ error: 'Failed to query support tickets' }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/support
 * Update ticket or lead status (e.g. resolve, in_progress, contacted).
 */
export async function PATCH(req: NextRequest) {
  const rl = checkRateLimit(`admin:support:patch:${clientIp(req.headers)}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }
  if (!isAdmin(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ error: 'Database service unavailable' }, { status: 503 });
  }

  try {
    const body = await req.json();
    const { type, id, status, notes } = body;

    const ALLOWED_STATUSES = new Set(['open', 'in_progress', 'contacted', 'resolved', 'closed']);
    const cleanStatus = String(status || '').trim().toLowerCase();
    if (!id || !ALLOWED_STATUSES.has(cleanStatus)) {
      return NextResponse.json({ error: 'Valid id and status required' }, { status: 400 });
    }

    const table = type === 'lead' ? 'custom_leads' : 'support_tickets';
    const idColumn = type === 'lead' ? 'lead_id' : 'id';

    const updates: Record<string, any> = {
      status: cleanStatus,
      updated_at: new Date().toISOString(),
    };
    if (notes) updates.notes = String(notes).slice(0, 2000);

    const { error } = await supabase.from(table).update(updates).eq(idColumn, id);
    if (error) {
      // Fallback if optional `notes` column is absent in an older schema migration
      if (notes && /notes/i.test(error.message)) {
        delete updates.notes;
        const retry = await supabase.from(table).update(updates).eq(idColumn, id);
        if (!retry.error) return NextResponse.json({ ok: true, id, status: cleanStatus });
      }
      console.error('[Admin Support PATCH] DB error:', error.message);
      return NextResponse.json({ error: 'Database update failed' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, id, status: cleanStatus });
  } catch (err: any) {
    console.error('[Admin Support PATCH] Error:', err);
    return NextResponse.json({ error: 'Update failed' }, { status: 500 });
  }
}

/**
 * POST /api/admin/support
 * Send a support reply email to a customer via Resend and update the ticket status.
 */
export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`admin:support:post:${clientIp(req.headers)}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }
  if (!isAdmin(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ error: 'Database service unavailable' }, { status: 503 });
  }

  try {
    const body = await req.json();
    const ticketId = String(body.ticketId || '').trim();
    const message = String(body.message || '').trim();
    const markResolved = body.markResolved !== false;

    if (!message || message.length < 3) {
      return NextResponse.json({ error: 'Reply message is required' }, { status: 400 });
    }

    let ticket: Record<string, any> | null = null;
    if (ticketId) {
      const { data } = await supabase.from('support_tickets').select('*').eq('id', ticketId).maybeSingle();
      ticket = data;
    }

    const toEmail = String(body.toEmail || ticket?.email || '').trim();
    if (!toEmail || !toEmail.includes('@') || toEmail === 'callback@rareember.shop') {
      return NextResponse.json({ error: 'Valid customer recipient email is required (callbacks must be answered by phone/WhatsApp)' }, { status: 400 });
    }

    const subject = String(body.subject || ticket?.subject || 'Update on your Rare Ember request').trim();
    const customerName = String(body.customerName || ticket?.name || 'Valued Collector').trim();
    const orderId = body.orderId ? String(body.orderId).trim() : (ticket?.order_id ? String(ticket.order_id) : null);

    const emailRes = await sendSupportReplyEmail({
      ticketId: ticketId || 'CARE-DESK',
      toEmail,
      customerName,
      subject,
      message,
      orderId,
    });

    if (!emailRes.ok) {
      return NextResponse.json({ ok: false, error: emailRes.error || 'Email delivery failed' }, { status: 502 });
    }

    if (ticketId && ticket) {
      const nextStatus = markResolved ? 'resolved' : 'in_progress';
      await supabase
        .from('support_tickets')
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq('id', ticketId);
    }

    return NextResponse.json({
      ok: true,
      ticketId: ticketId || null,
      toEmail,
      status: markResolved ? 'resolved' : 'in_progress',
      emailSent: true,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to send support reply' }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/support?id=...&type=ticket|lead
 * Delete ticket or lead (admin only).
 */
export async function DELETE(req: NextRequest) {
  const rl = checkRateLimit(`admin:support:delete:${clientIp(req.headers)}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }
  if (!isAdmin(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ error: 'Database service unavailable' }, { status: 503 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const type = searchParams.get('type') || 'ticket';

    if (!id) {
      return NextResponse.json({ error: 'id parameter is required' }, { status: 400 });
    }

    const table = type === 'lead' ? 'custom_leads' : 'support_tickets';
    const idColumn = type === 'lead' ? 'lead_id' : 'id';

    const { error } = await supabase.from(table).delete().eq(idColumn, id);
    if (error) {
      console.error('[Admin Support DELETE] DB error:', error.message);
      return NextResponse.json({ error: 'Delete failed' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, id, deleted: true });
  } catch (err: any) {
    console.error('[Admin Support DELETE] Error:', err);
    return NextResponse.json({ error: 'Delete failed' }, { status: 500 });
  }
}

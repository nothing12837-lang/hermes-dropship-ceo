import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase-server';
import { isAdmin } from '@/lib/security/auth';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { clientIp, escapePostgrestLike, isUuid, normalizeEmail } from '@/lib/security/validation';
import { readTextWithLimit } from '@/lib/security/pq-crypto';

export const runtime = 'nodejs';

/**
 * POST /api/loyalty/customer-status
 * Authenticated-only check returning whether the caller's verified session has prior orders.
 * Blocks unauthenticated email/phone/UUID enumeration oracles.
 */
export async function POST(req: NextRequest) {
  const ip = clientIp(req.headers);
  const rl = checkRateLimit(`cust_status_${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ isFirstOrder: true, error: 'Rate limit exceeded' }, { status: 429 });
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ error: 'Service unavailable' }, { status: 503 });
  }

  const adminCaller = isAdmin(req);
  let verifiedUser: { id: string; email?: string } | null = null;
  if (!adminCaller) {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    try {
      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data?.user) {
        return NextResponse.json({ error: 'Invalid session token' }, { status: 401 });
      }
      verifiedUser = { id: data.user.id, email: data.user.email };
    } catch {
      return NextResponse.json({ error: 'Invalid session token' }, { status: 401 });
    }
  }

  try {
    const rawBody = await readTextWithLimit(req, 4_096);
    if (!rawBody.ok) {
      return NextResponse.json({ error: rawBody.error }, { status: rawBody.status });
    }
    const body = JSON.parse(rawBody.text) as {
      email?: string;
      phone?: string;
      userId?: string;
    };

    const cleanEmail = adminCaller
      ? normalizeEmail(body.email)
      : normalizeEmail(verifiedUser?.email || '');
    const cleanPhone = adminCaller ? String(body.phone || '').replace(/\D/g, '').slice(-10) : '';
    const cleanUserId = adminCaller
      ? (typeof body.userId === 'string' && isUuid(body.userId.trim()) ? body.userId.trim() : null)
      : (verifiedUser?.id && isUuid(verifiedUser.id) ? verifiedUser.id : null);

    if (!cleanEmail && cleanPhone.length !== 10 && !cleanUserId) {
      return NextResponse.json({ isFirstOrder: true });
    }

    const conditions: string[] = [];
    if (cleanEmail) conditions.push(`user_email.ilike.${escapePostgrestLike(cleanEmail)}`);
    if (cleanPhone && cleanPhone.length === 10) conditions.push(`shipping_address->>phone.ilike.%${cleanPhone}%`);
    if (cleanUserId) conditions.push(`user_id.eq.${cleanUserId}`);

    const { count, error } = await supabase
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .or(conditions.join(','))
      .in('status', ['paid', 'partial_paid_cod_pending', 'pending_cod', 'delivered', 'shipped', 'processing', 'completed']);

    if (error) {
      console.warn('[Customer Status API] Query warning:', error.message);
      return NextResponse.json({ isFirstOrder: true });
    }

    return NextResponse.json({ isFirstOrder: (Number(count) || 0) === 0 });
  } catch (err: any) {
    console.error('[Customer Status API] Error checking status:', err);
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}

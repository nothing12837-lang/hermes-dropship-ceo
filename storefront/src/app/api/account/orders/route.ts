import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getServiceSupabase } from '@/lib/supabase-server';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { clientIp } from '@/lib/security/validation';
import { isPlaceholderTracking, sanitizeTrackingUrl } from '@/lib/fulfillment/qikink';

export const runtime = 'nodejs';

/**
 * GET /api/account/orders
 * Returns order history for the authenticated user, verified by their Supabase JWT session.
 * Fixes RLS restriction where orders table is restricted to service_role only.
 */
export async function GET(req: NextRequest) {
  const rl = checkRateLimit(`account_orders:${clientIp(req.headers)}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return NextResponse.json({ error: 'Auth service unavailable' }, { status: 503 });
  }

  // Verify JWT session
  const authClient = createClient(url, anonKey);
  const { data: { user }, error: authError } = await authClient.auth.getUser(token);
  if (authError || !user) {
    return NextResponse.json({ error: 'Invalid or expired session' }, { status: 401 });
  }

  const serviceSb = getServiceSupabase();
  if (!serviceSb) {
    return NextResponse.json({ error: 'Database service unavailable' }, { status: 503 });
  }

  try {
    const userId = user.id;
    const isEmailVerified = Boolean(user.email_confirmed_at);
    const rawEmail = isEmailVerified ? (user.email || '').toLowerCase().trim() : '';
    const cleanEmail = rawEmail && /^[^,\s()]+@[^,\s()]+\.[^,\s()]+$/.test(rawEmail) ? rawEmail : '';

    // Fetch user orders matching user_id, plus user_email ONLY when email ownership is confirmed.
    let q = serviceSb
      .from('orders')
      .select('id, user_email, total_amount, status, payment_method, cj_order_id, items, created_at, tracking_number, tracking_url, shipping_address, shipping_name')
      .order('created_at', { ascending: false })
      .limit(50);

    if (userId && cleanEmail) {
      q = q.or(`user_id.eq.${userId},user_email.eq.${cleanEmail}`);
    } else if (userId) {
      q = q.eq('user_id', userId);
    } else if (cleanEmail) {
      q = q.eq('user_email', cleanEmail);
    } else {
      return NextResponse.json({ orders: [] });
    }

    const { data: orders, error: dbError } = await q;
    if (dbError) {
      console.error('[Account Orders] DB query error:', dbError.message);
      return NextResponse.json({ error: 'Failed to retrieve orders' }, { status: 500 });
    }

    const cleanOrders = (orders || []).map((o: any) => ({
      ...o,
      tracking_number: isPlaceholderTracking(o.tracking_number, o.cj_order_id) ? null : o.tracking_number,
      tracking_url: sanitizeTrackingUrl(o.tracking_url, o.tracking_number, o.cj_order_id),
    }));

    return NextResponse.json({
      ok: true,
      orders: cleanOrders,
    });
  } catch (err: any) {
    console.error('[Account Orders] Exception:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

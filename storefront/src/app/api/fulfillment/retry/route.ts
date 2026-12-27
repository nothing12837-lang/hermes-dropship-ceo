import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { fulfillQikinkOrder, syncActiveQikinkOrders } from '@/lib/fulfillment/qikink';
import { isCron } from '@/lib/security/auth';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { clientIp } from '@/lib/security/validation';

export const runtime = 'nodejs';

/**
 * GET|POST /api/fulfillment/retry
 * Cron worker: picks up paid orders missing a CJ order and fulfills them.
 * Auth: Authorization: Bearer <CRON_SECRET> (or ADMIN_SECRET).
 * Vercel Cron is configured in vercel.json. On the Hobby plan only a DAILY
 * schedule is allowed, so recovery runs once a day; on Pro, change the
 * schedule to every-10-minutes cron schedule so paid orders dispatch within minutes.
 */

const BATCH = Number(process.env.FULFILLMENT_BATCH_SIZE || 10);

/** An order that has failed this many times is dead-lettered, not retried forever. */
const MAX_ATTEMPTS = 5;

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Service role ONLY. The anon key cannot read `orders` under RLS, so the
  // anon fallback turned the whole cron into a silent 500.
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

async function runBatch() {
  const supabase = getAdminSupabase();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });
  }

  const requireCodConfirmation = process.env.COD_CONFIRM_REQUIRED !== 'false';

  let query = supabase
    .from('orders')
    .select('id')
    .in('status', ['paid', 'pending_cod', 'partial_paid_cod_pending', 'processing'])
    // IMPORTANT: this .or() is an INCLUSION list (rows matching it are
    // picked up), so a bare `ilike.QUEUE_%` also re-selected the
    // QUEUE_PENDING_SYNC_<ref> rows parked after a factory ACCEPTED an order
    // but the local write failed -- re-dispatching those prints a second
    // parcel. The nested and() excludes exactly those rows.
    .or(
      'cj_order_id.is.null,cj_order_id.eq.,and(cj_order_id.ilike.QUEUE_%,cj_order_id.not.ilike.QUEUE_PENDING_SYNC_%)'
    )
    // Dead-letter: a permanently failing order must not occupy a batch slot
    // forever and starve every new order behind it.
    .lt('fulfillment_attempts', MAX_ATTEMPTS)
    .order('created_at', { ascending: true })
    .limit(BATCH);

  if (requireCodConfirmation) {
    // COD parcels are held until the customer confirms the address.
    // `cod_confirmed` is a BOOLEAN column, not a status value.
    query = query.or('status.neq.pending_cod,cod_confirmed.eq.true');
  }

  const { data, error } = await query;

  if (error) {
    return NextResponse.json({ error: 'Order query failed' }, { status: 500 });
  }

  const ids = ((data ?? []) as Array<{ id: string }>).map((o) => o.id);
  const fulfilled: string[] = [];
  const failed: Array<{ orderId: string; reason: string }> = [];

  for (const id of ids) {
    // Each order MUST be isolated. A single throw (for example a legacy order
    // with a malformed pincode) previously aborted the whole batch, and since
    // the oldest row is selected first, that one bad order wedged the cron
    // permanently and NO order shipped again.
    try {
      const result = await fulfillQikinkOrder(supabase, id);
      if (result.ok) fulfilled.push(id);
      else failed.push({ orderId: id, reason: result.reason || 'Failed' });
    } catch (err) {
      console.error(`[FulfillmentRetry] Order ${id} failed:`, err);
      failed.push({
        orderId: id,
        reason: 'Fulfillment attempt failed',
      });
    }
  }

  // Also sync status + real courier AWB for already-dispatched active Qikink orders
  let syncSummary = { checked: 0, updated: 0 };
  const { data: activeOrders } = await supabase
    .from('orders')
    .select('id,cj_order_id,status,tracking_number,tracking_url,shipping_address')
    .in('status', ['paid', 'pending_cod', 'processing', 'shipped'])
    .not('cj_order_id', 'is', null)
    .order('created_at', { ascending: false })
    .limit(20);
  if (Array.isArray(activeOrders) && activeOrders.length > 0) {
    syncSummary = await syncActiveQikinkOrders(supabase, activeOrders, 20);
  }

  return NextResponse.json({ processed: ids.length, fulfilled, failed, qikinkSync: syncSummary });
}

function guard(req: NextRequest): NextResponse | null {
  const rl = checkRateLimit(`fulfill:${clientIp(req.headers)}`, 12, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }
  if (!isCron(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return null;
}

export async function GET(req: NextRequest) {
  const denied = guard(req);
  if (denied) return denied;
  return runBatch();
}

export async function POST(req: NextRequest) {
  const denied = guard(req);
  if (denied) return denied;
  return runBatch();
}

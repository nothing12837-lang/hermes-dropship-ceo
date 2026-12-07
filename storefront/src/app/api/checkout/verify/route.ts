import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import Razorpay from 'razorpay';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { clientIp } from '@/lib/security/validation';
import { processCapturedRazorpayOrder } from '@/lib/payments/process-captured-order';

export const runtime = 'nodejs';

/**
 * POST /api/checkout/verify
 * Instant client-side Razorpay Checkout signature verification.
 * Runs immediately when Razorpay Checkout UI finishes so Telegram, confirmation email,
 * and Qikink dispatch do not have to wait for asynchronous webhook delivery.
 */
export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`rzp_verify:${clientIp(req.headers)}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many verification attempts' }, { status: 429 });
  }

  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  const keyId = process.env.RAZORPAY_KEY_ID;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!keySecret || !url || !serviceKey) {
    return NextResponse.json({ error: 'Payment verification not configured' }, { status: 503 });
  }

  let body: {
    razorpay_order_id?: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const rzpOrderId = String(body.razorpay_order_id || '').trim();
  const rzpPaymentId = String(body.razorpay_payment_id || '').trim();
  const rzpSignature = String(body.razorpay_signature || '').trim();

  if (!rzpOrderId || !rzpPaymentId || !rzpSignature) {
    return NextResponse.json({ error: 'Missing Razorpay payment signature fields' }, { status: 400 });
  }

  const expectedSig = crypto
    .createHmac('sha256', keySecret)
    .update(`${rzpOrderId}|${rzpPaymentId}`)
    .digest('hex');

  const sigBuf = Buffer.from(rzpSignature, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return NextResponse.json({ error: 'Invalid payment signature' }, { status: 400 });
  }

  let paidAmountPaise: number | null = null;
  if (keyId) {
    try {
      const rzp = new Razorpay({ key_id: keyId, key_secret: keySecret });
      const payment = await rzp.payments.fetch(rzpPaymentId);
      if (payment && (payment.status === 'captured' || payment.status === 'authorized')) {
        paidAmountPaise = Number(payment.amount);
      }
    } catch (fetchErr) {
      console.warn('[Checkout Verify] Razorpay payment fetch warning:', fetchErr);
    }
  }

  const supabase = createClient(url, serviceKey);
  const result = await processCapturedRazorpayOrder({
    supabase,
    razorpayOrderId: rzpOrderId,
    razorpayPaymentId: rzpPaymentId,
    paidAmountPaise,
  });

  if (result.error) {
    return NextResponse.json({ error: result.error.message }, { status: result.error.status });
  }

  return NextResponse.json({
    ok: true,
    orderId: rzpOrderId,
    alreadyProcessed: result.alreadyProcessed,
    fulfilled: result.fulfilled,
  });
}

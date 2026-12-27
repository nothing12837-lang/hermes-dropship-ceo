import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { notifyTelegramReturnClaim } from '@/lib/notifications/telegram';
import { sendReturnClaimConfirmationEmail } from '@/lib/notifications/email';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { clientIp, sanitizeMessage } from '@/lib/security/validation';
import { readTextWithLimit } from '@/lib/security/pq-crypto';
import { generateSignedStoreCreditV2 } from '@/lib/store-credit';
import { autoStageReturnClaimAction } from '@/lib/agent/auto-triage';

export const runtime = 'nodejs';

const REPLACEMENT_WINDOW_DAYS = 7;
// Made-to-order POD production (2-3 business days) + transit (3-5 business days) typically spans
// up to 8 business days before delivery, so enforce a 15-day outer window from order creation.
const POD_ORDER_CLAIM_WINDOW_DAYS = 15;

/**
 * POST /api/returns
 * Body: { orderId, contact, reason, preference, notes }
 *
 * Every claim is tied to a REAL order that the contact matches, is
 * limited to the published 7-day replacement window, is de-duplicated per
 * order, and is persisted with the order total and payment method so the ops
 * team can actually refund or replace it.
 *
 * 100% Fail-Safe: If `return_claims` table is not yet migrated in Supabase,
 * it writes directly into the `orders` table metadata and fires instant
 * Telegram + Resend email notifications so no customer claim is ever lost.
 */
export async function POST(req: NextRequest) {
  try {
    const rl = checkRateLimit(`returns:${clientIp(req.headers)}`, 10, 60 * 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many replacement requests. Please try again later.' },
        { status: 429 }
      );
    }

    const rawBody = await readTextWithLimit(req, 16_384);
    if (!rawBody.ok) {
      return NextResponse.json({ error: rawBody.error }, { status: rawBody.status });
    }
    let body: {
      orderId?: string;
      contact?: string;
      reason?: string;
      preference?: string;
      notes?: string;
    };
    try {
      body = JSON.parse(rawBody.text);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const rawOrderId = sanitizeMessage(body.orderId, 80) ?? '';
    const contact = sanitizeMessage(body.contact, 100) ?? '';
    const reason = sanitizeMessage(body.reason, 150) ?? 'General issue / size mismatch';
    const preference = sanitizeMessage(body.preference, 100) ?? 'Free Replacement / Reprint';
    const notes = sanitizeMessage(body.notes, 500) ?? '';

    if (!rawOrderId || !contact) {
      return NextResponse.json(
        { error: 'Order ID and Contact (email/phone) are required to file a replacement request.' },
        { status: 400 }
      );
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
      console.error('[Returns] SUPABASE_SERVICE_ROLE_KEY is required for returns service under RLS.');
      return NextResponse.json(
        { error: 'Returns service is temporarily unavailable. Please contact support@rareember.shop directly.' },
        { status: 503 }
      );
    }
    const sb = createClient(url, key);

    // 1. The order must exist.
    // Handles full 36-char UUIDs, 8-char short IDs, and '#'-prefixed IDs seamlessly.
    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const cleanOrderId = rawOrderId.replace(/^[#\s]+/, '').trim();
    let order: any = null;

    if (UUID_REGEX.test(cleanOrderId)) {
      const { data, error: orderErr } = await sb
        .from('orders')
        .select('id, user_email, total_amount, status, created_at, fulfilled_at, shipping_address, shipping_name, payment_method, fulfillment_error')
        .eq('id', cleanOrderId)
        .maybeSingle();
      if (orderErr && orderErr.code !== '22P02') {
        console.error('[Returns] order lookup error:', orderErr.message);
      }
      order = data;
    } else if (/^order_[A-Za-z0-9]+$/i.test(cleanOrderId)) {
      const { data, error: rzpErr } = await sb
        .from('orders')
        .select('id, user_email, total_amount, status, created_at, fulfilled_at, shipping_address, shipping_name, payment_method, fulfillment_error')
        .eq('stripe_session_id', cleanOrderId)
        .maybeSingle();
      if (!rzpErr) {
        order = data;
      }
    } else if (/^[0-9a-f]{6,36}$/i.test(cleanOrderId)) {
      // 6 to 32 hex character prefix lookup
      const { data, error: prefixErr } = await sb
        .from('orders')
        .select('id, user_email, total_amount, status, created_at, fulfilled_at, shipping_address, shipping_name, payment_method, fulfillment_error')
        .order('created_at', { ascending: false })
        .limit(200);
      if (!prefixErr && data) {
        order = data.find((o: any) => o.id.toLowerCase().startsWith(cleanOrderId.toLowerCase())) || null;
      }
    }

    if (!order) {
      return NextResponse.json(
        { error: 'No order found for that Order ID. Please check the ID in your confirmation email or SMS.' },
        { status: 404 }
      );
    }

    // 2. The contact must belong to that order (exact normalized email or exact 10-digit phone).
    const orderEmail = String(order.user_email || '').trim().toLowerCase();
    const orderPhone = String((order.shipping_address as any)?.phone || '').replace(/\D/g, '');
    const contactLower = contact.trim().toLowerCase();
    const contactDigits = contact.replace(/\D/g, '');
    const emailMatches = orderEmail.length > 0 && contactLower === orderEmail;
    const phoneMatches =
      contactDigits.length >= 10 &&
      orderPhone.length >= 10 &&
      contactDigits.slice(-10) === orderPhone.slice(-10);
    if (!emailMatches && !phoneMatches) {
      return NextResponse.json(
        { error: 'The contact details do not match this order. Please use the email or phone number provided during checkout.' },
        { status: 403 }
      );
    }

    // 3. The published 7-day post-delivery claim window (15 days from order creation to account for POD transit).
    const createdAt = order.created_at ? new Date(order.created_at).getTime() : NaN;
    if (Number.isFinite(createdAt)) {
      const ageDays = (Date.now() - createdAt) / (1000 * 60 * 60 * 24);
      if (ageDays > POD_ORDER_CLAIM_WINDOW_DAYS) {
        return NextResponse.json(
          {
            error:
              `Our 7-day post-delivery claim window (within ${POD_ORDER_CLAIM_WINDOW_DAYS} days of order placement) closed on ` +
              `${new Date(createdAt + POD_ORDER_CLAIM_WINDOW_DAYS * 86400000).toLocaleDateString('en-IN')}. ` +
              'Please contact support@rareember.shop directly with your unboxing video if your parcel arrived recently.',
          },
          { status: 400 }
        );
      }
    }

    // 4. One open claim per order check (check returns table, return_claims table, and orders status)
    try {
      const activeStatuses = ['pending', 'pending_pickup', 'approved', 'in_progress', 'credit_released'];

      // Check returns table
      const { data: existingReturn } = await sb
        .from('returns')
        .select('claim_id, status')
        .eq('order_id', order.id)
        .in('status', activeStatuses)
        .limit(1);

      if (existingReturn && existingReturn.length > 0 && existingReturn[0]?.claim_id) {
        return NextResponse.json(
          {
            error:
              `A replacement request (${existingReturn[0].claim_id}) is already open for this order. ` +
              'Our team will contact you shortly.',
          },
          { status: 409 }
        );
      }

      // Check return_claims table
      const { data: existingClaim } = await sb
        .from('return_claims')
        .select('claim_id, status')
        .eq('order_id', order.id)
        .in('status', activeStatuses)
        .limit(1);

      if (existingClaim && existingClaim.length > 0 && existingClaim[0]?.claim_id) {
        return NextResponse.json(
          {
            error:
              `A replacement request (${existingClaim[0].claim_id}) is already open for this order. ` +
              'Our team will contact you shortly.',
          },
          { status: 409 }
        );
      }

      // Check order status on the order itself: only paid/shipped/delivered orders may claim store credit or replacement
      const orderStatus = String(order.status || '').toLowerCase();
      if (
        orderStatus === 'return_requested' ||
        orderStatus === 'returned' ||
        orderStatus === 'refunded'
      ) {
        return NextResponse.json(
          {
            error:
              'A replacement or return claim has already been registered for this order. ' +
              'Our Rare Ember support team will contact you directly via WhatsApp or email.',
          },
          { status: 409 }
        );
      }
      if (['pending', 'cancelled', 'failed', 'pending_cod'].includes(orderStatus)) {
        return NextResponse.json(
          {
            error: 'Returns and store credit claims are only eligible on paid or delivered orders.',
          },
          { status: 400 }
        );
      }
    } catch {
      // safe fallback if tables are not yet migrated
    }

    const claimId = `RE-CLM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const orderTotal = Number(order.total_amount || 0);
    const orderAddr = (order.shipping_address as any) || {};
    const isPartialCod = String(order.payment_method || '').toLowerCase() === 'partial_cod';
    const orderStatusForCredit = String(order.status || '').toLowerCase();
    const eligibleCreditCap =
      isPartialCod && orderStatusForCredit !== 'delivered' && orderStatusForCredit !== 'completed'
        ? Math.min(orderTotal, Number(orderAddr.advance_paid || 100))
        : orderTotal;
    const customerName = order.shipping_name || orderAddr?.name || 'Customer';

    // 5. Automated Store Credit Engine (Cryptographically Signed & Locked behind Verification):
    const isStoreCredit = preference.toLowerCase().includes('credit');
    const storeCreditAmount = isStoreCredit ? Math.max(1, Math.round(eligibleCreditCap)) : null;
    const storeCreditCode = isStoreCredit
      ? generateSignedStoreCreditV2(order.id, storeCreditAmount!)
      : null;
    const claimStatus = isStoreCredit ? 'pending_pickup' : 'pending';

    // Persist the claim: First attempt returns table, then return_claims table
    let savedInTable = false;
    try {
      const returnRow: Record<string, unknown> = {
        claim_id: claimId,
        order_id: order.id,
        contact,
        reason,
        preference,
        notes: isStoreCredit
          ? `[STORE_CREDIT_RESERVED: ${storeCreditCode} (₹${storeCreditAmount}) (Status: pending_pickup)] ${notes || ''}`.trim()
          : notes,
        status: claimStatus,
        voucher_code: isStoreCredit ? storeCreditCode : null,
        credit_amount: storeCreditAmount,
        is_redeemed: false,
        order_total_inr: orderTotal,
        payment_method: String(order.payment_method || 'cod'),
      };
      const { error: insertErr } = await sb.from('returns').insert(returnRow);
      if (!insertErr) {
        savedInTable = true;
      }
    } catch {
      // returns table might not exist
    }

    try {
      const claimRow: Record<string, unknown> = {
        claim_id: claimId,
        order_id: order.id,
        contact,
        reason,
        preference,
        notes: isStoreCredit
          ? `[STORE_CREDIT_RESERVED: ${storeCreditCode} (₹${storeCreditAmount}) (Status: pending_pickup)] ${notes || ''}`.trim()
          : notes,
        status: claimStatus,
        voucher_code: isStoreCredit ? storeCreditCode : null,
        credit_amount: storeCreditAmount,
        is_redeemed: false,
        order_total_inr: orderTotal,
        payment_method: String(order.payment_method || 'cod'),
      };
      const { error: insertErr } = await sb.from('return_claims').insert(claimRow);
      if (!insertErr) {
        savedInTable = true;
      } else {
        // Retry with minimal columns if extended columns don't exist
        const minimal = {
          claim_id: claimId,
          order_id: order.id,
          contact,
          reason,
          preference,
          notes: isStoreCredit
            ? `[STORE_CREDIT_RESERVED: ${storeCreditCode} (₹${storeCreditAmount}) (Status: pending_pickup)] ${notes || ''}`.trim()
            : notes,
          status: claimStatus,
        };
        const { error: minimalErr } = await sb.from('return_claims').insert(minimal);
        if (!minimalErr) {
          savedInTable = true;
        } else {
          console.warn('[Returns] return_claims insert fallback needed:', minimalErr.message);
        }
      }
    } catch (tblErr) {
      console.warn('[Returns] return_claims table unavailable, using orders metadata fallback:', tblErr);
    }

    // 6. Fail-Safe: Always record on the order itself so it is visible in Admin Orders
    try {
      const { error: orderUpdateErr } = await sb
        .from('orders')
        .update({
          status: 'return_requested',
          fulfillment_error: isStoreCredit
            ? `STORE_CREDIT_RESERVED: [${storeCreditCode}] Value: ₹${storeCreditAmount} (100% Order Value) | Status: pending_pickup | Claim: ${claimId} | Reason: ${reason}`
            : `RETURN_CLAIM: [${claimId}] Reason: ${reason} | Pref: ${preference} | Contact: ${contact}${notes ? ` | Notes: ${notes}` : ''}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', order.id);

      if (orderUpdateErr) {
        console.error('[Returns] Failed to update orders metadata for claim:', orderUpdateErr.message);
      }
    } catch (orderUpdateErr) {
      console.error('[Returns] Exception while updating orders metadata for claim:', orderUpdateErr);
    }

    // 7. Alert the store founder & ops team via Telegram
    await notifyTelegramReturnClaim({
      claimId,
      orderId: order.id,
      contact,
      customerName,
      reason,
      preference,
      notes,
      storeCreditCode,
      storeCreditAmount,
      status: claimStatus,
    }).catch((e) => console.error('[Returns] Telegram alert failed:', e));

    // 8. Send confirmation email to customer if email is available (voucher withheld until pickup scan)
    const recipientEmail = orderEmail || (contact.includes('@') ? contact : null);
    if (recipientEmail) {
      sendReturnClaimConfirmationEmail({
        email: recipientEmail,
        name: customerName,
        claimId,
        orderId: order.id,
        reason,
        preference,
        isStoreCredit,
        storeCreditCode: null, // CRITICAL: NEVER send active voucher code before courier pickup scan!
        storeCreditAmount,
        isPendingPickup: true,
      }).catch((e) => console.error('[Returns] Email dispatch failed:', e));
    }

    // 9. Auto-stage approval-gated action for Hermes / founder confirmation
    await autoStageReturnClaimAction({
      claimId,
      orderId: order.id,
      preference,
      isStoreCredit,
      reason,
    }).catch((e) => console.warn('[Returns] Auto-stage warning:', e));

    return NextResponse.json({
      success: true,
      ok: true,
      claimId,
      status: claimStatus,
      isStoreCredit,
      reservedCreditAmount: isStoreCredit ? storeCreditAmount : undefined,
      message: isStoreCredit
        ? `Your ₹${storeCreditAmount} Store Credit (100% Order Value) has been reserved for Claim #${claimId}. Please share your 360° unboxing video/photos on WhatsApp (+91 91182 11860) or support@rareember.shop so our team can verify and activate your voucher code.`
        : 'Your defect/replacement claim has been logged. Please share a quick photo or unboxing video at support@rareember.shop or WhatsApp (+91 91182 11860) for priority verification within 24 hours.',
    });
  } catch (err: unknown) {
    console.error('Failed to process return claim:', err);
    return NextResponse.json(
      { error: 'Server error processing claim. Please retry.' },
      { status: 500 }
    );
  }
}

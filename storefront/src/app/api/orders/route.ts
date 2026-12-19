import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { clientIp, escapePostgrestLike, isValidOrderId, normalizeEmail, sanitizeCheckoutItems, cleanOrderId, isUuid, isHexPrefix, isNumericTracking, isRazorpayOrderId } from '@/lib/security/validation';
import { notifyTelegramOrder } from '@/lib/notifications/telegram';
import { sendOrderConfirmationEmail, sendOrderDeliveredInvoiceEmail } from '@/lib/notifications/email';
import { issueOrderLoyaltyVoucher, verifyLoyaltyVoucher, redeemLoyaltyVoucher, calculateTierAutoDiscount, isPrepaidOnlyCoupon, applyMarginSafeDiscountCap } from '@/lib/loyalty';
import { isAdmin } from '@/lib/security/auth';
import { validateCouponCode } from '@/lib/festivals';
import { verifyStoreCreditCode, redeemStoreCredit } from '@/lib/store-credit';
import { products as fallbackCatalog, getProduct, enforcePriceFloor } from '@/lib/data/products';
import { fulfillQikinkOrder, isTestOrder, isPlaceholderTracking, sanitizeTrackingUrl, syncQikinkOrderStatus } from '@/lib/fulfillment/qikink';

async function getVerifiedUserId(req: NextRequest, supabase: any): Promise<string | null> {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ') || !supabase) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    const res = await supabase.auth.getUser(token);
    if (!res || res.error || !res.data?.user) return null;
    return res.data.user.id || null;
  } catch {
    return null;
  }
}

// GET /api/orders?email=x&orderId=y — Public /track read path & Admin lookup
export async function GET(req: NextRequest) {
  const rl = checkRateLimit(`orders:${clientIp(req.headers)}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ orders: [], error: 'Too many requests' }, { status: 429 });
  }

  const params = new URL(req.url).searchParams;
  const email = normalizeEmail(params.get('email'));
  const rawOrderId = params.get('orderId')?.trim() ?? '';
  const cleanedId = cleanOrderId(rawOrderId);
  const orderId = isValidOrderId(rawOrderId) ? cleanedId : null;

  const adminAuthorized = isAdmin(req);

  // IDOR & PII Protection: Public users MUST provide BOTH orderId AND email.
  if (!adminAuthorized) {
    if (!email || !orderId) {
      return NextResponse.json(
        { orders: [], error: 'Both valid Order ID and Email are required to track an order.' },
        { status: 400 }
      );
    }
  } else {
    if (!email && !orderId) {
      return NextResponse.json({ orders: [], error: 'Email or Order ID required for admin query' }, { status: 400 });
    }
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Service role only. The anon key cannot read `orders` under RLS, so the
  // previous fallback made every customer order lookup silently return empty.
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return NextResponse.json(
      { orders: [], demo: true, error: 'SUPABASE_SERVICE_ROLE_KEY not configured' },
      { status: 503 }
    );
  }

  try {
    const sb = createClient(url, key);
    let data: any[] | null = null;
    let error: any = null;

    if (adminAuthorized) {
      let q = sb
        .from('orders')
        .select('id,user_email,total_amount,status,cj_order_id,tracking_number,tracking_url,items,payment_method,shipping_name,shipping_address,created_at')
        .order('created_at', { ascending: false });
      if (email) q = q.eq('user_email', email);
      if (orderId) {
        if (isUuid(orderId)) {
          q = q.eq('id', orderId);
        } else if (isNumericTracking(rawOrderId) || isNumericTracking(orderId)) {
          const num = isNumericTracking(rawOrderId) ? rawOrderId : orderId;
          q = q.or(`tracking_number.eq.${num},cj_order_id.eq.${num}`);
        } else if (isRazorpayOrderId(rawOrderId)) {
          q = q.eq('stripe_session_id', rawOrderId);
        } else if (isHexPrefix(orderId)) {
          const p = orderId.slice(0, 8).toLowerCase();
          q = q.gte('id', `${p}-0000-0000-0000-000000000000`).lte('id', `${p}-ffff-ffff-ffff-ffffffffffff`);
        }
      }
      const res = await q.limit(20);
      data = res.data;
      error = res.error;
    } else {
      const normalizedEmail = email!.toLowerCase().trim();
      const PUBLIC_SELECT = 'id,user_email,total_amount,subtotal,status,cj_order_id,items,payment_method,shipping_name,shipping_address,tracking_number,tracking_url,created_at';
      // Secure public tracking: exact match on both order ID and email via service-role query
      if (isUuid(orderId!)) {
        const res = await sb
          .from('orders')
          .select(PUBLIC_SELECT)
          .eq('id', orderId!)
          .eq('user_email', normalizedEmail)
          .limit(1);
        data = res.data;
        error = res.error;
      } else if (isRazorpayOrderId(rawOrderId)) {
        const res = await sb
          .from('orders')
          .select(PUBLIC_SELECT)
          .eq('user_email', normalizedEmail)
          .eq('stripe_session_id', rawOrderId)
          .limit(1);
        data = res.data;
        error = res.error;
      } else if (isNumericTracking(rawOrderId) || isNumericTracking(orderId!)) {
        const num = isNumericTracking(rawOrderId) ? rawOrderId : orderId!;
        const res = await sb
          .from('orders')
          .select(PUBLIC_SELECT)
          .eq('user_email', normalizedEmail)
          .or(`tracking_number.eq.${num},cj_order_id.eq.${num}`)
          .limit(1);
        data = res.data;
        error = res.error;
        if ((!data || data.length === 0) && isHexPrefix(orderId!)) {
          const p = orderId!.slice(0, 8).toLowerCase();
          const pRes = await sb
            .from('orders')
            .select(PUBLIC_SELECT)
            .gte('id', `${p}-0000-0000-0000-000000000000`)
            .lte('id', `${p}-ffff-ffff-ffff-ffffffffffff`)
            .eq('user_email', normalizedEmail)
            .limit(1);
          data = pRes.data;
          error = pRes.error;
        }
      } else if (isHexPrefix(orderId!)) {
        const p = orderId!.slice(0, 8).toLowerCase();
        const res = await sb
          .from('orders')
          .select(PUBLIC_SELECT)
          .gte('id', `${p}-0000-0000-0000-000000000000`)
          .lte('id', `${p}-ffff-ffff-ffff-ffffffffffff`)
          .eq('user_email', normalizedEmail)
          .limit(1);
        data = res.data;
        error = res.error;
      } else {
        // Safe exit for non-UUID / non-prefix formats — guarantees zero Postgres 22P02 syntax crashes
        return NextResponse.json({ orders: [] });
      }
    }

    if (error) {
      console.error('Orders lookup failed:', error.message);
      if (error.code === '22P02') {
        return NextResponse.json({ orders: [] });
      }
      return NextResponse.json({ orders: [], error: 'Lookup failed' }, { status: 500 });
    }

    // Live Qikink AWB / status sync when a tracked active order has a numeric Qikink ID
    if (Array.isArray(data) && data.length === 1 && !adminAuthorized) {
      const target = data[0] as Record<string, any>;
      if (
        target.cj_order_id &&
        /^\d{5,20}$/.test(String(target.cj_order_id)) &&
        !['delivered', 'cancelled', 'refunded', 'returned'].includes(String(target.status || '').toLowerCase())
      ) {
        const syncRes = await syncQikinkOrderStatus(sb, {
          id: String(target.id),
          cj_order_id: String(target.cj_order_id),
          status: target.status,
          tracking_number: target.tracking_number,
          tracking_url: target.tracking_url,
          shipping_address: target.shipping_address,
        });
        if (syncRes.synced && syncRes.updated) {
          target.status = syncRes.mappedStatus || target.status;
          target.tracking_number = syncRes.awb || '';
          target.tracking_url = syncRes.trackingUrl || '';
          target.shipping_address = {
            ...(target.shipping_address || {}),
            qikink_sync: {
              qikink_status: syncRes.qikinkStatus,
              courier: syncRes.courier,
              awb: syncRes.awb,
            },
          };
        }
      }
    }

    // Public view masks full street address / sensitive PII
    const orders = (data ?? []).map((o: Record<string, unknown>) => {
      const isPublic = !adminAuthorized;
      const addr = (o.shipping_address as Record<string, unknown>) || {};
      const syncMeta = (addr.qikink_sync as Record<string, unknown>) || null;
      const safeAddress = isPublic
        ? {
            city: addr.city || null,
            state: addr.state || null,
            zip: addr.zip || null,
            country: addr.country || 'India',
          }
        : o.shipping_address;

      const advancePaid = addr.advance_paid != null ? Number(addr.advance_paid) : null;
      const codBalance = addr.cod_balance != null ? Number(addr.cod_balance) : null;
      const rawTn = (o.tracking_number as string) ?? null;
      const cjId = (o.cj_order_id as string) ?? null;
      const cleanTn = isPlaceholderTracking(rawTn, cjId) ? null : rawTn;
      const cleanUrl = sanitizeTrackingUrl((o.tracking_url as string) ?? null, rawTn, cjId);

      return {
        id: String(o.id),
        email: isPublic ? String(o.user_email ?? '').replace(/(?<=.{2}).(?=[^@]*?@)/g, '*') : String(o.user_email ?? ''),
        user_email: isPublic ? undefined : String(o.user_email ?? ''),
        items: Array.isArray(o.items) ? o.items : [],
        subtotal: Number(o.subtotal ?? o.total_amount ?? 0),
        total: Number(o.total_amount ?? 0),
        total_amount: Number(o.total_amount ?? 0),
        advance_paid: Number.isFinite(advancePaid) ? advancePaid : null,
        cod_balance: Number.isFinite(codBalance) ? codBalance : null,
        status: String(o.status ?? 'pending'),
        payment_method: String(o.payment_method ?? 'online'),
        shipping_name: (o.shipping_name as string) ?? null,
        shipping_address: safeAddress,
        cj_order_id: cjId,
        courier: syncMeta?.courier ? String(syncMeta.courier) : null,
        qikink_status: syncMeta?.qikink_status ? String(syncMeta.qikink_status) : null,
        tracking_number: cleanTn,
        tracking_url: cleanUrl,
        created_at: String(o.created_at ?? ''),
      };
    });

    return NextResponse.json({ orders });
  } catch (e) {
    console.error('Orders lookup error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ orders: [], error: 'Lookup failed' }, { status: 500 });
  }
}

// POST /api/orders — Create COD Order (Server-recalculated pricing & stock check)
export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`order_create:${clientIp(req.headers)}`, 6, 600_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests. Please wait a few minutes.' }, { status: 429 });
  }

  try {
    const body = await req.json();

    // Anti-bot honeypot check
    if (body._hp_company) {
      return NextResponse.json({ error: 'Automated submission rejected' }, { status: 400 });
    }

    // Public / Buyer Tax Invoice email request (verified via track_order security-definer RPC)
    if (body.action === 'email_invoice') {
      const rawTarget = String(body.orderId || '').trim();
      const targetOrderId = cleanOrderId(rawTarget);
      const targetEmail = normalizeEmail(body.email);
      if (!targetOrderId || !targetEmail) {
        return NextResponse.json({ error: 'orderId and email required' }, { status: 400 });
      }

      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!url || !key) return NextResponse.json({ error: 'Database service unavailable (SUPABASE_SERVICE_ROLE_KEY required)' }, { status: 503 });
      const sb = createClient(url, key);

      let q = sb
        .from('orders')
        .select('id,user_email,total_amount,subtotal,status,items,payment_method,shipping_name,shipping_address,tracking_number,tracking_url,created_at')
        .eq('user_email', targetEmail.toLowerCase().trim());

      if (isUuid(targetOrderId)) {
        q = q.eq('id', targetOrderId);
      } else if (isNumericTracking(rawTarget) || isNumericTracking(targetOrderId)) {
        const num = isNumericTracking(rawTarget) ? rawTarget : targetOrderId;
        q = q.or(`tracking_number.eq.${num},cj_order_id.eq.${num}`);
      } else if (isRazorpayOrderId(rawTarget)) {
        q = q.eq('stripe_session_id', rawTarget);
      } else if (isHexPrefix(targetOrderId)) {
        const p = targetOrderId.slice(0, 8).toLowerCase();
        q = q.gte('id', `${p}-0000-0000-0000-000000000000`).lte('id', `${p}-ffff-ffff-ffff-ffffffffffff`);
      } else {
        return NextResponse.json({ error: 'Order not found or email does not match' }, { status: 404 });
      }

      const { data, error } = await q.limit(1);

      if (error || !data || data.length === 0) {
        return NextResponse.json({ error: 'Order not found or email does not match' }, { status: 404 });
      }

      const order = data[0];
      const orderStatus = String(order.status || '').toLowerCase();
      if (!['paid', 'partial_paid_cod_pending', 'processing', 'shipped', 'delivered', 'completed'].includes(orderStatus)) {
        return NextResponse.json(
          { error: 'Official invoice is only available for confirmed paid or delivered orders.' },
          { status: 400 }
        );
      }
      const addr = (order.shipping_address as any) || {};
      let voucherData: any = undefined;
      if (orderStatus === 'delivered' || orderStatus === 'completed') {
        try {
          voucherData = await issueOrderLoyaltyVoucher({
            id: String(order.id),
            email: String(order.user_email || targetEmail),
            name: order.shipping_name,
            total: Number(order.total_amount || 0),
            purchasedItemTitle: Array.isArray(order.items) && order.items[0]?.title ? order.items[0].title : undefined,
          }, sb);
        } catch (vErr) {
          console.warn('[Orders API] Loyalty voucher query/issue error:', vErr);
        }
      }

      const isPartialCodOrder = String(order.payment_method || '').toLowerCase() === 'partial_cod' || Number(addr.advance_paid || 0) === 100;
      const computedAdvance = addr.advance_paid != null ? Number(addr.advance_paid) : (isPartialCodOrder ? 100 : 0);
      const computedBalance = addr.cod_balance != null
        ? Number(addr.cod_balance)
        : (isPartialCodOrder ? Math.max(0, Number(order.total_amount || 0) - 100) : 0);

      const sendRes = await sendOrderDeliveredInvoiceEmail({
        voucher: voucherData || undefined,
        orderId: String(order.id),
        email: String(order.user_email || targetEmail),
        name: order.shipping_name,
        phone: addr.phone || '',
        total: Number(order.total_amount || 0),
        subtotal: Number(order.subtotal || order.total_amount || 0),
        paymentMethod: String(order.payment_method || 'cod'),
        advancePaid: Number((order as any).advance_paid ?? computedAdvance),
        codBalance: Number((order as any).cod_balance ?? computedBalance),
        trackingNumber: order.tracking_number,
        deliveryDate: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
        items: Array.isArray(order.items) ? order.items : [],
        address: {
          line1: addr.line1 || addr.street || '',
          flat: addr.flat || addr.flatHouse || '',
          street: addr.street || addr.areaStreet || '',
          landmark: addr.landmark || '',
          city: addr.city || '',
          state: addr.state || '',
          zip: addr.zip || '',
        },
      });

      if (!sendRes.ok) {
        return NextResponse.json({ ok: false, error: sendRes.error || 'Failed to dispatch order receipt email' }, { status: 502 });
      }

      return NextResponse.json({ ok: true, message: 'Order receipt dispatched successfully' });
    }

    // Payment method is a CLOSED enum. Any other value previously slipped past
    // the COD guards and triggered an unpaid dispatch to the print factory.
    const rawPaymentMethod =
      typeof body.payment_method === 'string' ? body.payment_method.trim().toLowerCase() : '';
    if (!['cod', 'partial_cod', 'prepaid', 'online'].includes(rawPaymentMethod)) {
      return NextResponse.json(
        { error: 'Unsupported payment method. Use "cod", "partial_cod", or "prepaid".' },
        { status: 400 }
      );
    }

    // Direct zero-advance COD orders must present a valid cryptographic 6-digit email OTP verification token
    // issued by /api/cod-otp/verify (unless invoked by authenticated founder admin).
    if (rawPaymentMethod === 'cod' && !isAdmin(req)) {
      const otpSecret = process.env.COD_OTP_SECRET || process.env.ADMIN_SECRET;
      const providedToken = typeof body.codVerifiedToken === 'string' ? body.codVerifiedToken.trim() : '';
      const orderEmail = normalizeEmail(body.email);
      const orderPhone = String(body.phone || body.address?.phone || '').replace(/\D/g, '').slice(-10);

      if (!otpSecret) {
        return NextResponse.json(
          { error: 'Please complete Partial COD (₹100 Advance) or Online UPI checkout.' },
          { status: 400 }
        );
      }

      const tokenParts = providedToken.split(':');
      if (
        tokenParts.length !== 5 ||
        tokenParts[0] !== 'cod-verified' ||
        tokenParts[1] !== orderEmail ||
        tokenParts[2] !== orderPhone
      ) {
        return NextResponse.json(
          { error: 'COD orders require 6-digit email OTP verification or ₹100 advance booking at checkout.' },
          { status: 400 }
        );
      }

      const tokenTs = Number(tokenParts[3]);
      if (!Number.isFinite(tokenTs) || Date.now() - tokenTs > 30 * 60 * 1000) {
        return NextResponse.json(
          { error: 'COD OTP verification expired. Please request a fresh verification code.' },
          { status: 400 }
        );
      }

      const expectedSig = crypto
        .createHmac('sha256', otpSecret)
        .update(`cod-verified:${tokenParts[1]}:${tokenParts[2]}:${tokenTs}`)
        .digest('hex');
      const sigA = Buffer.from(expectedSig, 'utf8');
      const sigB = Buffer.from(tokenParts[4], 'utf8');
      if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
        return NextResponse.json(
          { error: 'Invalid COD OTP verification signature.' },
          { status: 400 }
        );
      }
    }
    const isCod = rawPaymentMethod === 'cod' || rawPaymentMethod === 'partial_cod';
    const isPartialCod = rawPaymentMethod === 'partial_cod' || body.payment_type === 'partial_cod' || Number(body.advance_paid || 0) === 100;
    const paymentMethod = isPartialCod ? 'partial_cod' : (isCod ? 'cod' : 'prepaid');

    const email = normalizeEmail(body.email);
    if (!email) {
      return NextResponse.json({ error: 'Valid email required' }, { status: 400 });
    }

    // Enforce Partial COD & Razorpay payment verification: direct /api/orders POST cannot bypass
    // Razorpay ₹100 advance capture unless invoked by authenticated founder admin.
    if (isCod && !isAdmin(req)) {
      if (!isPartialCod) {
        return NextResponse.json(
          { error: 'Zero-advance Cash on Delivery is discontinued. Please use ₹100 Advance Booking or Prepaid UPI at checkout.' },
          { status: 400 }
        );
      }
      return NextResponse.json(
        { error: 'Partial COD orders must be completed through Razorpay checkout (/api/checkout).' },
        { status: 400 }
      );
    }

    // Validate checkout items schema and bounded quantities
    const validatedItems = sanitizeCheckoutItems(body.items);
    if (!validatedItems || validatedItems.length === 0) {
      return NextResponse.json({ error: 'Invalid cart items or quantities (1–99)' }, { status: 400 });
    }

    // Address verification: line1, city, zip required
    const addr = body.address || {};
    if (!addr.line1 || !addr.city || !addr.zip) {
      return NextResponse.json({ error: 'Complete delivery address (street, city, pincode) is required' }, { status: 400 });
    }

    // Indian PIN codes are exactly 6 digits and never start with 0.
    // Without this the factory payload silently defaulted a malformed PIN to
    // 560001 (Bengaluru) and the parcel was routed to the wrong city.
    const pincode = String(addr.zip).trim();
    if (!/^[1-9][0-9]{5}$/.test(pincode)) {
      return NextResponse.json({ error: 'Invalid Indian pincode. Must be 6 digits.' }, { status: 400 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    // Service role MANDATORY for order writes. No anon fallback: the public
    // anon key must never be able to write an order row.
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url) {
      return NextResponse.json({ ok: true, mock: true, order_id: `mock_${Date.now()}` });
    }
    if (!key) {
      console.error(
        '[Orders API] SUPABASE_SERVICE_ROLE_KEY is not set - order creation is blocked. The anon key cannot read orders under RLS and must not write them.'
      );
      return NextResponse.json(
        { error: 'Order service is not configured. Set SUPABASE_SERVICE_ROLE_KEY.' },
        { status: 503 }
      );
    }

    const sb = createClient(url, key);

    // Fetch product catalog to recalculate prices & verify stock server-side
    const itemIds = [...new Set(validatedItems.map((i) => i.id.split('__')[0]))];
    const { data: dbProducts, error: prodErr } = await sb
      .from('products')
      .select('id, title, price_inr, price, active, stock')
      .in('id', itemIds);

    if (prodErr) {
      console.error('Products fetch failed:', prodErr.message);
      return NextResponse.json({ error: 'Unable to verify catalog prices' }, { status: 500 });
    }

    const prodMap = new Map((dbProducts ?? []).map((p) => [p.id, p]));

    let calculatedSubtotal = 0;
    const enrichedItems: Array<{
      id: string;
      title: string;
      price: number;
      qty: number;
      imageUrl?: string;
      selectedStyle?: string;
      size?: string;
      color?: string;
      phoneModel?: string;
      customText?: string;
      customPlacement?: string;
      customPosition?: string;
      customScale?: number;
      customTextColor?: string;
      customFont?: string;
      customImage?: string;
      customImageName?: string;
    }> = [];

    for (const item of validatedItems) {
      const baseId = item.id.split('__')[0];
      const rawProd = (prodMap.get(baseId) || prodMap.get(item.id) || getProduct(baseId) || getProduct(item.id) || fallbackCatalog.find((f) => f.id === baseId || f.id === item.id || f.slug === baseId)) as any;
      if (!rawProd) {
        return NextResponse.json({ error: `Product "${item.id}" is not available in catalog` }, { status: 400 });
      }
      const prod = enforcePriceFloor(rawProd);
      if ((prod as any).active === false || ((prod as any).stock != null && Number((prod as any).stock) <= 0)) {
        return NextResponse.json(
          { error: `"${prod.title}" is currently out of stock. Order cannot be placed.` },
          { status: 400 }
        );
      }

      let unitPrice = 449;
      const isUsdFloat = (p: number) => p > 0 && p < 60 && !Number.isInteger(p);
      if ((prod as any).price_inr != null && Number((prod as any).price_inr) > 0) {
        unitPrice = Math.round(Number((prod as any).price_inr));
      } else if (prod.price != null && Number(prod.price) > 0) {
        const p = Number(prod.price);
        unitPrice = isUsdFloat(p) ? Math.round(p * 85) : Math.round(p);
      }
      calculatedSubtotal += unitPrice * item.qty;
      enrichedItems.push({
        id: item.id,
        title: prod.title,
        price: unitPrice,
        qty: item.qty,
        imageUrl: item.imageUrl || (prod as any).image_url,
        selectedStyle: item.selectedStyle || (item.imageUrl ? 'Selected Design' : undefined),
        size: item.size,
        color: item.color,
        phoneModel: item.phoneModel,
        customText: item.customText,
        customPlacement: item.customPlacement,
        customPosition: item.customPosition,
        customScale: item.customScale,
        customTextColor: item.customTextColor,
        customFont: item.customFont,
        customImage: item.customImage,
        customImageName: item.customImageName,
      });
    }

    const verifiedUserId = await getVerifiedUserId(req, sb);

    // First-Order Privilege verification (strictly 0 previous confirmed/delivered orders across email, phone, or verified account)
    let isFirstOrder = true;
    try {
      const cleanEmail = normalizeEmail(body.email);
      const cleanPhone = String(body.phone || addr?.phone || '').replace(/\D/g, '').slice(-10);
      const cleanUserId = verifiedUserId && isUuid(verifiedUserId) ? verifiedUserId : null;
      if ((cleanEmail || cleanPhone || cleanUserId) && sb) {
        const conditions: string[] = [];
        if (cleanEmail) conditions.push(`user_email.ilike.${escapePostgrestLike(cleanEmail)}`);
        if (cleanPhone && cleanPhone.length === 10) conditions.push(`shipping_address->>phone.ilike.%${cleanPhone}%`);
        if (cleanUserId) conditions.push(`user_id.eq.${cleanUserId}`);

        if (conditions.length > 0) {
          const { count } = await sb
            .from('orders')
            .select('id', { count: 'exact', head: true })
            .or(conditions.join(','))
            .in('status', ['paid', 'partial_paid_cod_pending', 'pending_cod', 'delivered', 'shipped', 'processing', 'completed']);

          if (count && count > 0) {
            isFirstOrder = false;
          }
        }
      }
    } catch (checkErr) {
      console.warn('[Orders API] First order check failed, defaulting to true:', checkErr);
    }

    // First-Order Privilege: ₹69 on ₹1,000+ | ₹149 on ₹2,000+ (First time orders ONLY)
    // Returning customers receive ₹0 auto-discount and redeem their issued RE-GIFT- vouchers instead
    const autoTierSavings = isFirstOrder ? calculateTierAutoDiscount(calculatedSubtotal) : 0;

    // Apply Coupon / Loyalty Voucher Code server-side (stacks with tier auto-discount for returning customers)
    let couponSavings = 0;
    let verifiedCoupon = '';
    const hasBundle = validatedItems.some((i) => i.id.startsWith('bundle-'));
    if (body.coupon_code) {
      if (hasBundle) {
        console.log(`[Orders API] Coupon ${body.coupon_code} disallowed on bundle order.`);
        return NextResponse.json({ error: 'Coupon codes cannot be applied to combo bundles.' }, { status: 400 });
      } else {
        const normalizedCode = String(body.coupon_code).trim().toUpperCase();
        if (isCod && isPrepaidOnlyCoupon(normalizedCode)) {
          return NextResponse.json({
            error: `The ${normalizedCode} coupon is exclusively valid for online prepaid orders.`
          }, { status: 400 });
        }
        if (normalizedCode.startsWith('CREDIT-') || normalizedCode.startsWith('RECREDIT-') || normalizedCode.startsWith('RE-CREDIT-')) {
          const credCheck = await verifyStoreCreditCode(normalizedCode, sb);
          if (!credCheck.valid) {
            return NextResponse.json({ error: credCheck.error || 'Invalid store credit voucher.' }, { status: 400 });
          }
          couponSavings = Math.min(credCheck.creditAmount, Math.max(0, calculatedSubtotal - autoTierSavings));
          verifiedCoupon = normalizedCode;
        } else if (normalizedCode.startsWith('RE-GIFT-')) {
          const voucherCheck = await verifyLoyaltyVoucher(normalizedCode, calculatedSubtotal, sb);
          if (!voucherCheck.valid) {
            return NextResponse.json({ error: voucherCheck.error || 'Invalid gift voucher.' }, { status: 400 });
          }
          // Returning customer stacks valid gift voucher with any active tier auto-deduction
          couponSavings = voucherCheck.discountAmount;
          verifiedCoupon = normalizedCode;
        } else {
          // Regular promotional coupon validation (enforce first-order and quantity-gated rules)
          const totalQty = validatedItems.reduce((sum, it) => sum + Math.max(1, Number(it.qty) || 1), 0);
          const couponCheck = validateCouponCode(body.coupon_code, calculatedSubtotal, undefined, { isFirstOrder, totalQty });
          if (couponCheck.valid) {
            couponSavings = couponCheck.discountAmount;
            verifiedCoupon = normalizedCode;
          } else {
            return NextResponse.json({
              error: couponCheck.error || `Coupon code "${body.coupon_code}" is invalid or order requirements not met.`
            }, { status: 400 });
          }
        }
      }
    }

    const discountAmount = applyMarginSafeDiscountCap(calculatedSubtotal, autoTierSavings, couponSavings, verifiedCoupon);
    const finalTotal = Math.max(1, calculatedSubtotal - discountAmount);

    // ₹0 COD Handling Surcharge across all payment rails
    const codFee = 0;
    const chargedTotal = finalTotal + codFee;

    // Strict Idempotency Guard
    const idempotencyKey = (req.headers.get('x-idempotency-key') || body.idempotency_key || '').trim();
    if (idempotencyKey) {
      const existing = await sb
        .from('orders')
        .select('id')
        .eq('stripe_session_id', idempotencyKey)
        .maybeSingle();
      if (existing.data?.id) {
        return NextResponse.json({ ok: true, order_id: existing.data.id, idempotent: true });
      }
    } else {
      // Deduplication window (60s) for identical email + total + pending_cod
      const recent = await sb
        .from('orders')
        .select('id, created_at')
        .eq('user_email', email)
        .eq('total_amount', chargedTotal)
        .eq('status', 'pending_cod')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (recent.data?.id && recent.data?.created_at) {
        const orderTime = new Date(recent.data.created_at).getTime();
        if (Date.now() - orderTime < 60_000) {
          return NextResponse.json({ ok: true, order_id: recent.data.id, idempotent: true });
        }
      }
    }

    const orderId = crypto.randomUUID();
    const orderRef = idempotencyKey || `cod_${Date.now()}`;

    const advancePaid = isPartialCod ? 100 : (isCod ? 0 : chargedTotal);
    const codBalance = isPartialCod ? Math.max(0, chargedTotal - 100) : (isCod ? chargedTotal : 0);
    const orderStatus = (isCod && !isPartialCod) ? 'pending_cod' : 'pending';

    const newOrder = {
      id: orderId,
      user_email: email,
      user_id: verifiedUserId,
      stripe_session_id: orderRef,
      total_amount: chargedTotal,
      status: orderStatus,
      payment_method: paymentMethod,
      items: enrichedItems,
      subtotal: calculatedSubtotal,
      shipping: 0,
      shipping_name: typeof body.name === 'string' ? body.name.slice(0, 100) : null,
      shipping_address: {
        line1: String(addr.line1).slice(0, 200),
        city: String(addr.city).slice(0, 100),
        state: String(addr.state || '').slice(0, 100),
        zip: String(addr.zip).slice(0, 20),
        country: 'India',
        phone: String(addr.phone || body.phone || '').slice(0, 20),
        advance_paid: advancePaid,
        cod_balance: codBalance,
      },
      fulfillment_error: verifiedCoupon ? `STORE_CREDIT_APPLIED: [${verifiedCoupon}] Discount: ₹${discountAmount}` : null,
    };

    // Explicit UUID supplied: We omit .select('id') so Supabase executes return=minimal,
    // avoiding the Postgres RLS 42501 error on anon key where SELECT is restricted to authenticated users.
    const { error } = await sb.from('orders').insert([newOrder]);

    if (error) {
      console.warn('Orders insert retry minimal:', error.message);
      const minimal = {
        id: orderId,
        user_email: email,
        user_id: verifiedUserId,
        stripe_session_id: orderRef,
        total_amount: chargedTotal,
        status: orderStatus,
        payment_method: paymentMethod,
        items: enrichedItems,
        subtotal: calculatedSubtotal,
        shipping: 0,
        shipping_name: typeof body.name === 'string' ? body.name.slice(0, 100) : null,
        shipping_address: newOrder.shipping_address,
        fulfillment_error: newOrder.fulfillment_error,
      };
      const retry = await sb.from('orders').insert([minimal]);
      if (retry.error) {
        console.error('Order creation failed:', retry.error.message);
        return NextResponse.json({ error: 'Failed to record order' }, { status: 500 });
      }
    }

    const finalOrderId = orderId;

    if (verifiedCoupon && (verifiedCoupon.startsWith('CREDIT-') || verifiedCoupon.startsWith('RECREDIT-') || verifiedCoupon.startsWith('RE-CREDIT-'))) {
      const redemption = await redeemStoreCredit(verifiedCoupon, finalOrderId, sb);
      if (!redemption.success) {
        await sb.from('orders').delete().eq('id', finalOrderId);
        return NextResponse.json(
          { error: redemption.error || 'This store credit voucher has already been used.' },
          { status: 400 }
        );
      }
    } else if (verifiedCoupon && verifiedCoupon.startsWith('RE-GIFT-')) {
      const voucherRedeemed = await redeemLoyaltyVoucher(verifiedCoupon, finalOrderId, sb);
      if (!voucherRedeemed) {
        await sb.from('orders').delete().eq('id', finalOrderId);
        return NextResponse.json(
          { error: 'This loyalty voucher has already been redeemed or expired.' },
          { status: 400 }
        );
      }
    }

    // Automated Alert to Store Owner on Telegram
    await notifyTelegramOrder({
      id: finalOrderId,
      total: chargedTotal,
      paymentMethod,
      email,
      name: body.name,
      itemsCount: enrichedItems.length,
      city: addr.city,
      items: enrichedItems,
      address: newOrder.shipping_address,
    }).catch((e) => console.error('Telegram background alert error:', e));

    // Automated Order Confirmation Email to Customer (awaited so serverless never drops socket)
    await sendOrderConfirmationEmail({
      orderId: finalOrderId,
      email,
      name: body.name,
      total: chargedTotal,
      paymentMethod,
      items: enrichedItems.map((it: any) => ({
        title: it.title,
        qty: it.qty,
        price: it.price,
        size: it.size,
        color: it.color,
      })),
      address: {
        city: addr.city,
        state: addr.state,
        zip: addr.zip,
      },
    }).then((emailRes) => {
      if (!emailRes.ok) {
        console.warn(`[Orders API] Customer order confirmation email deferred/failed for ${finalOrderId}:`, emailRes.error);
      }
    }).catch((e) => console.error('Customer email confirmation error:', e));

    // Automated Order Dispatch to Qikink (Domestic hub)
    // ONLY dispatch genuine customer orders; test/temp orders are strictly blocked.
    // COD orders are safely held in 'pending_cod' awaiting WhatsApp address confirmation,
    // protecting against ₹345 RTO dead-inventory losses. Prepaid orders dispatch immediately!
    if (isTestOrder(newOrder)) {
      console.log(`[Orders API] Order ${finalOrderId} identified as test/temp order. Skipping Qikink factory dispatch.`);
    } else if (isAdmin(req) && isCod && !isPartialCod) {
      console.log(`[Orders API] Dispatching Admin-approved COD Order ${finalOrderId} to Qikink manufacturing hub.`);
      await fulfillQikinkOrder(sb, finalOrderId, newOrder).then((res) => {
        if (res.ok) console.log(`[Orders API] COD Order ${finalOrderId} transmitted to Qikink: ${res.qikinkOrderId}`);
        else console.warn(`[Orders API] COD Order ${finalOrderId} Qikink dispatch failed: ${res.reason}`);
      });
    } else {
      // Prepaid orders are NOT paid yet at this point (Razorpay has not
      // captured the payment). Dispatching here printed and shipped free
      // merchandise. Factory transmission now happens only from the verified
      // Razorpay webhook, or from the retry worker once status='paid'.
      console.log(
        `[Orders API] Prepaid order ${finalOrderId} recorded as pending. Factory dispatch deferred until Razorpay confirms payment.`
      );
    }

    return NextResponse.json({
      ok: true,
      order_id: finalOrderId,
      // Factory dispatch no longer happens here for prepaid orders: the
      // payment is not confirmed at this point. It happens from the verified
      // Razorpay webhook, or from the retry worker once status='paid'.
      qikink_order_id: null,
      courier: null,
    });
  } catch (err) {
    console.error('POST /api/orders error:', err);
    return NextResponse.json({ error: 'Internal order error' }, { status: 500 });
  }
}

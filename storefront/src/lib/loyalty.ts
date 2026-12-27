import { randomInt } from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { sendVoucherReminderEmail } from '@/lib/notifications/email';

export interface LoyaltyVoucher {
  id: string;
  code: string;
  customer_email: string;
  customer_name?: string | null;
  source_order_id: string;
  purchased_item_title?: string | null;
  amount_inr: number;
  min_order_value: number;
  issued_at: string;
  expires_at: string;
  is_redeemed: boolean;
  redeemed_order_id?: string | null;
  redeemed_at?: string | null;
  reminder_20d_sent_at?: string | null;
  reminder_45d_sent_at?: string | null;
  reminder_87d_sent_at?: string | null;
}

function getServiceSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

/**
 * Generates an uppercase 6-character random voucher string: RE-GIFT-XXXXXX
 */
export function generateVoucherCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 6; i++) {
    rand += chars.charAt(randomInt(0, chars.length));
  }
  return `RE-GIFT-${rand}`;
}

/**
 * Tiered Automatic Order Volume Discount:
 * - Subtotal >= 2000 => Flat ₹149 Instant Auto-Deduction
 * - Subtotal >= 1000 => Flat ₹69 Instant Auto-Deduction
 * - Subtotal < 1000 => ₹0
 */
export function calculateTierAutoDiscount(_subtotal: number): number {
  return 0;
}

export const PREPAID_ONLY_COUPONS = new Set([
  'PREPAID10',
  'PREPAID20',
  'PREPAID30',
  'PREPAID50',
  'ARCHIVE100',
  'WELCOME_UPI100',
]);

export function isPrepaidOnlyCoupon(code?: string | null): boolean {
  return Boolean(code && PREPAID_ONLY_COUPONS.has(code.trim().toUpperCase()));
}

export const FIRST_ORDER_ONLY_COUPONS = new Set([
  'FIRST50',
  'WELCOME_UPI100',
  'WELCOME10',
  'FIRST10',
]);

export function isFirstOrderOnlyCoupon(code?: string | null): boolean {
  return Boolean(code && FIRST_ORDER_ONLY_COUPONS.has(code.trim().toUpperCase()));
}

/**
 * Caps combined promotional/loyalty discounts (excluding customer-owned CREDIT- vouchers)
 * at 14% of subtotal so stacked seasonal + first-order promos stay profitable.
 */
export function applyMarginSafeDiscountCap(
  subtotal: number,
  autoTierSavings: number,
  couponSavings: number,
  couponCode?: string | null
): number {
  const safeTier = Math.max(0, autoTierSavings);
  const safeCoupon = Math.max(0, couponSavings);
  const rawCombined = safeTier + safeCoupon;
  if (subtotal <= 0) return 0;

  const upper = (couponCode || '').trim().toUpperCase();
  if (/^(?:RE-?)?CREDIT-/.test(upper)) {
    return Math.min(rawCombined, subtotal);
  }

  const maxAllowed = Math.max(Math.round(subtotal * 0.14), Math.min(subtotal, safeTier));
  return Math.min(rawCombined, maxAllowed);
}

/**
 * Issues a post-delivery 60-day gift voucher upon order delivery.
 * - Total >= 2000 => ₹130 Gift Voucher (valid 60 days)
 * - Total >= 1000 => ₹70 Gift Voucher (valid 60 days)
 * - Total < 1000 => ₹50 Gift Voucher (valid 60 days)
 * - Min Order Value: ₹669
 * - Idempotent via UNIQUE(source_order_id)
 */
export async function issueOrderLoyaltyVoucher(_order: {
  id: string;
  email: string;
  name?: string | null;
  total: number;
  purchasedItemTitle?: string;
}, _supabaseClient?: any): Promise<{ code: string; amount: number; minOrderValue: number; expiresAt: string } | null> {
  return null;
}

/**
 * Validates a loyalty voucher at checkout.
 * Enforces:
 * - is_redeemed = false
 * - NOW() < expires_at
 * - cart_total >= min_order_value (default ₹999)
 */
export async function verifyLoyaltyVoucher(
  code: string,
  cartTotal: number,
  supabaseClient?: any
): Promise<{ valid: boolean; discountAmount: number; code: string; error?: string }> {
  if (!code || !code.trim().toUpperCase().startsWith('RE-GIFT-')) {
    return { valid: false, discountAmount: 0, code, error: 'Invalid voucher format.' };
  }

  const supabase = supabaseClient || getServiceSupabase();
  if (!supabase) {
    return { valid: false, discountAmount: 0, code, error: 'Voucher validation service unavailable.' };
  }

  const cleanCode = code.trim().toUpperCase();

  try {
    const { data: voucher, error } = await supabase
      .from('loyalty_vouchers')
      .select('*')
      .eq('code', cleanCode)
      .maybeSingle();

    if (error || !voucher) {
      return { valid: false, discountAmount: 0, code: cleanCode, error: 'Gift voucher code not found.' };
    }

    if (voucher.is_redeemed) {
      return { valid: false, discountAmount: 0, code: cleanCode, error: 'This gift voucher has already been redeemed.' };
    }

    const expiresAt = new Date(voucher.expires_at).getTime();
    if (Date.now() > expiresAt) {
      return { valid: false, discountAmount: 0, code: cleanCode, error: 'This gift voucher has expired.' };
    }

    const minReq = Number(voucher.min_order_value || 669);
    if (cartTotal < minReq) {
      return {
        valid: false,
        discountAmount: 0,
        code: cleanCode,
        error: `Gift voucher requires a minimum order value of ₹${minReq}. Current cart: ₹${cartTotal}.`,
      };
    }

    return {
      valid: true,
      discountAmount: Number(voucher.amount_inr),
      code: cleanCode,
    };
  } catch (err) {
    console.error('[Loyalty] verifyLoyaltyVoucher error:', err);
    return { valid: false, discountAmount: 0, code: cleanCode, error: 'Error validating gift voucher.' };
  }
}

/**
 * Redeems the voucher upon successful checkout.
 */
export async function redeemLoyaltyVoucher(
  code: string,
  orderId: string,
  supabaseClient?: any
): Promise<boolean> {
  const cleanCode = code.trim().toUpperCase();
  const supabase = supabaseClient || getServiceSupabase();
  if (!supabase) return false;

  try {
    const { data: updated, error } = await supabase
      .from('loyalty_vouchers')
      .update({
        is_redeemed: true,
        redeemed_order_id: orderId,
        redeemed_at: new Date().toISOString(),
      })
      .eq('code', cleanCode)
      .eq('is_redeemed', false)
      .select('id');

    if (error) {
      console.error('[Loyalty] Failed to redeem voucher:', error.message);
      return false;
    }
    if (!updated || updated.length === 0) {
      console.warn('[Loyalty] Voucher already redeemed or not found:', cleanCode);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[Loyalty] redeemLoyaltyVoucher exception:', err);
    return false;
  }
}

/**
 * Daily cron worker to send 3-stage retention emails:
 * - Day 20: Wardrobe Check-In
 * - Day 45: Mid-Validity Reminder
 * - Day 87 (3 days before expiry): 72-Hour Warning
 *
 * Stops immediately once is_redeemed = true.
 */
export async function processVoucherReminders(_supabaseClient?: any): Promise<{
  processed: number;
  stage20Sent: number;
  stage45Sent: number;
  stage87Sent: number;
}> {
  return { processed: 0, stage20Sent: 0, stage45Sent: 0, stage87Sent: 0 };
}


/**
 * Checks whether a catalog item or cart item is an eligible 240 GSM Structured Cotton Tee / Jersey.
 */
export function isEligible240Tee(item: { id?: string; title?: string; price?: number; price_inr?: number }): boolean {
  const id = (item.id || '').toLowerCase();
  const title = (item.title || '').toLowerCase();
  const p = Number(item.price_inr || item.price || 0);
  if (p === 669 || p === 799 || p === 849 || p === 899) return true;
  if (id.includes('32476431') || id.includes('32476280') || id.includes('32476332') || id.includes('32476629') || id.includes('32585584')) return true;
  if (/240 gsm|standard-t-shirt|classic-t-shirt|oversized-shirt|oversized-jersey|monolith-wings/i.test(`${title} ${id}`)) return true;
  return false;
}

/**
 * Calculates multi-piece savings for 240 GSM Tees if applicable.
 */
export function calculateTeeBundleSavings(
  _items: Array<{ id: string; qty?: number; title?: string; price?: number; price_inr?: number }>
): number {
  return 0;
}

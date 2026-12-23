import { describe, it, expect } from 'vitest';
import {
  generateVoucherCode,
  isEligible240Tee,
  calculateTeeBundleSavings,
  calculateTierAutoDiscount,
  isPrepaidOnlyCoupon,
  applyMarginSafeDiscountCap,
} from '@/lib/loyalty';
import { EVERGREEN_COUPONS, validateCouponCode } from '@/lib/festivals';
import { ACTIVE_OFFERS, CURATED_DROP_BUNDLES, resolveCuratedBundles } from '@/lib/data/bundles';

describe('Coupons & Duos Permanently Removed (All-Inclusive Pricing)', () => {
  it('generates valid voucher format string if referenced internally', () => {
    const code = generateVoucherCode();
    expect(code).toMatch(/^RE-GIFT-[A-Z0-9]{6}$/);
    expect(code.length).toBe(14);
  });

  it('disables all tier auto-discounts and tee bundle savings (always ₹0)', () => {
    expect(calculateTierAutoDiscount(669)).toBe(0);
    expect(calculateTierAutoDiscount(1000)).toBe(0);
    expect(calculateTierAutoDiscount(1349)).toBe(0);
    expect(calculateTierAutoDiscount(2000)).toBe(0);
    expect(calculateTierAutoDiscount(5000)).toBe(0);

    expect(
      calculateTeeBundleSavings([
        { id: '32585584', qty: 2, price_inr: 849 },
        { id: '32585577', qty: 2, price_inr: 949 },
      ])
    ).toBe(0);
  });

  it('keeps zero evergreen coupons, zero curated duos, and zero active offers', () => {
    expect(Object.keys(EVERGREEN_COUPONS)).toEqual([]);
    expect(CURATED_DROP_BUNDLES).toEqual([]);
    expect(ACTIVE_OFFERS).toEqual([]);
    expect(resolveCuratedBundles()).toEqual([]);
  });

  it('rejects all promotional and gift voucher codes while preserving signed CREDIT- handling', () => {
    const blocked = [
      'FIRST50',
      'PREPAID50',
      'PREPAID30',
      'ARCHIVE100',
      'DUO99',
      'EMBERARCHIVE',
      'WELCOME10',
      'DIWALI100',
      'NEWYEAR2026',
      'RE-GIFT-ABC123',
    ];
    for (const code of blocked) {
      expect(validateCouponCode(code, 2999).valid, `${code} should be rejected`).toBe(false);
    }

    expect(isPrepaidOnlyCoupon('PREPAID50')).toBe(true);
    expect(isPrepaidOnlyCoupon('FIRST50')).toBe(false);
    expect(applyMarginSafeDiscountCap(1849, 0, 500, 'CREDIT-500-TAG')).toBe(500);
    expect(isEligible240Tee({ id: '32585584', price_inr: 849, title: 'Monolith Wings Edition' })).toBe(true);
  });
});

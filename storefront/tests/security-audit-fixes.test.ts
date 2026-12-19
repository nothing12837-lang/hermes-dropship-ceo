import { describe, expect, it, vi } from 'vitest';
import { safeRedirectPath } from '@/lib/canonical';
import { sanitizeTrackingUrl } from '@/lib/fulfillment/qikink';
import { redeemLoyaltyVoucher } from '@/lib/loyalty';
import { trackPageView } from '@/lib/telemetry/dataLayer';
import { checkRateLimit, clearRateLimits } from '@/lib/security/rate-limit';

describe('Security Audit Remediation Regression Tests (run-1)', () => {
  describe('safeRedirectPath (backslash & cross-origin redirect guard)', () => {
    it('allows clean internal paths with query and hash', () => {
      expect(safeRedirectPath('/profile', '/')).toBe('/profile');
      expect(safeRedirectPath('/shop?cat=tees#rack', '/')).toBe('/shop?cat=tees#rack');
    });

    it('blocks protocol-relative, backslash, control-char, and absolute URLs', () => {
      expect(safeRedirectPath('//evil.com', '/profile')).toBe('/profile');
      expect(safeRedirectPath('/\\evil.com', '/profile')).toBe('/profile');
      expect(safeRedirectPath('/\t/evil.com', '/profile')).toBe('/profile');
      expect(safeRedirectPath('/\n/evil.com', '/profile')).toBe('/profile');
      expect(safeRedirectPath('https://evil.com/phish', '/profile')).toBe('/profile');
      expect(safeRedirectPath('javascript:alert(1)', '/profile')).toBe('/profile');
      expect(safeRedirectPath('', '/profile')).toBe('/profile');
    });
  });

  describe('sanitizeTrackingUrl (tracking URL scheme allowlist)', () => {
    it('allows valid https/http courier URLs', () => {
      expect(
        sanitizeTrackingUrl('https://shiprocket.co/tracking/123456', '123456', 'QK1')
      ).toBe('https://shiprocket.co/tracking/123456');
    });

    it('rejects javascript:, data:, and vbscript: URLs and falls back safely', () => {
      expect(sanitizeTrackingUrl('javascript:alert(1)', '123456', 'QK1')).toContain('https://');
      expect(sanitizeTrackingUrl('javascript:alert(1)', null, 'QK1')).toBeNull();
      expect(sanitizeTrackingUrl('data:text/html,<script>alert(1)</script>', null, 'QK1')).toBeNull();
      expect(sanitizeTrackingUrl('vbscript:msgbox(1)', null, 'QK1')).toBeNull();
    });
  });

  describe('redeemLoyaltyVoucher (atomic single-use predicate)', () => {
    it('enforces .eq("is_redeemed", false) and fails closed when 0 rows updated', async () => {
      const selectFn = vi.fn().mockResolvedValue({ data: [], error: null });
      const eqRedeemedFn = vi.fn().mockReturnValue({ select: selectFn });
      const eqCodeFn = vi.fn().mockReturnValue({ eq: eqRedeemedFn });
      const updateFn = vi.fn().mockReturnValue({ eq: eqCodeFn });
      const mockSb = { from: vi.fn().mockReturnValue({ update: updateFn }) };

      const ok = await redeemLoyaltyVoucher('RE-GIFT-TEST1', 'ord-2', mockSb);
      expect(eqCodeFn).toHaveBeenCalledWith('code', 'RE-GIFT-TEST1');
      expect(eqRedeemedFn).toHaveBeenCalledWith('is_redeemed', false);
      expect(ok).toBe(false);
    });

    it('returns true only when exactly a row is atomically updated', async () => {
      const selectFn = vi.fn().mockResolvedValue({ data: [{ id: 'v-1' }], error: null });
      const eqRedeemedFn = vi.fn().mockReturnValue({ select: selectFn });
      const eqCodeFn = vi.fn().mockReturnValue({ eq: eqRedeemedFn });
      const updateFn = vi.fn().mockReturnValue({ eq: eqCodeFn });
      const mockSb = { from: vi.fn().mockReturnValue({ update: updateFn }) };

      const ok = await redeemLoyaltyVoucher('RE-GIFT-TEST2', 'ord-1', mockSb);
      expect(ok).toBe(true);
    });
  });

  describe('trackPageView (/admin & ?key= leak guard)', () => {
    it('skips pushing /admin page_view events and strips ?key= query param', () => {
      const prevWindow = (globalThis as any).window;
      const dl: any[] = [];
      (globalThis as any).window = {
        location: { href: 'https://www.rareember.shop/admin?key=SECRET123', origin: 'https://www.rareember.shop', pathname: '/admin' },
        dataLayer: dl,
      };
      try {
        trackPageView('/admin?key=SECRET123');
        expect(dl.length).toBe(0);

        (globalThis as any).window.location = {
          href: 'https://www.rareember.shop/shop?key=SECRET123&cat=tees',
          origin: 'https://www.rareember.shop',
          pathname: '/shop',
        };
        trackPageView('/shop?cat=tees');
        expect(dl.length).toBe(1);
        expect(String(dl[0].page_location)).not.toContain('SECRET123');
        expect(String(dl[0].page_location)).toContain('cat=tees');
      } finally {
        (globalThis as any).window = prevWindow;
      }
    });
  });

  describe('checkRateLimit (per-bucket windowMs preservation)', () => {
    it('does not prune 600s buckets with another route 60s windowMs', () => {
      clearRateLimits();
      const t0 = 1_000_000;
      checkRateLimit('cod-otp:target', 1, 600_000, t0);
      // Fill > 1000 short-window keys so global prune runs with windowMs = 60_000
      for (let i = 0; i < 1050; i++) {
        checkRateLimit(`short:${i}`, 10, 60_000, t0 + 120_000);
      }
      // 600s bucket should STILL be active at t0 + 120_000
      const r = checkRateLimit('cod-otp:target', 1, 600_000, t0 + 120_000);
      expect(r.allowed).toBe(false);
    });
  });
});

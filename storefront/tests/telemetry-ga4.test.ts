import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  resolveSafeGaMeasurementId,
  trackAddToCart,
  trackBeginCheckout,
  trackPageView,
  trackPurchase,
  trackViewItem,
} from '@/lib/telemetry/dataLayer';

describe('GA4 Measurement ID & Telemetry Dispatch', () => {
  const origWindow = globalThis.window;

  beforeEach(() => {
    vi.unstubAllEnvs();
    (globalThis as unknown as { window: Record<string, unknown> }).window = {
      location: { href: 'https://www.rareember.shop/shop' },
      dataLayer: [],
    };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    (globalThis as unknown as { window: unknown }).window = origWindow;
  });

  it('validates GA4 measurement IDs safely', () => {
    expect(resolveSafeGaMeasurementId(' G-AB12CD34EF ')).toBe('G-AB12CD34EF');
    expect(resolveSafeGaMeasurementId('')).toBeNull();
    expect(resolveSafeGaMeasurementId("G-123456';alert(1)//")).toBeNull();
    expect(resolveSafeGaMeasurementId('UA-123456-1')).toBeNull();
  });

  it('queues gtag js/config once and dispatches GA4 events when NEXT_PUBLIC_GA_MEASUREMENT_ID is set', () => {
    vi.stubEnv('NEXT_PUBLIC_GA_MEASUREMENT_ID', 'G-TEST123456');
    vi.stubEnv('NEXT_PUBLIC_GTM_ID', '');

    const dl = (globalThis.window as unknown as { dataLayer: unknown[] }).dataLayer;
    trackPageView('/shop', 'Rare Ember Shop');
    trackViewItem({ id: '32476431', title: 'Chrome Bengaluru', price: 669, qty: 1 });
    trackAddToCart({ id: '32476431', title: 'Chrome Bengaluru', price: 669, qty: 1 });
    trackBeginCheckout([{ id: '32476431', title: 'Chrome Bengaluru', price: 669, qty: 1 }], 669, 'INR', 'FIRST50');
    trackPurchase({
      transactionId: 'ord_1',
      value: 619,
      coupon: 'FIRST50',
      items: [{ id: '32476431', title: 'Chrome Bengaluru', price: 669, qty: 1 }],
    });

    const gtagCommands = dl.filter((entry) => typeof entry === 'object' && entry !== null && 0 in (entry as object)) as Array<ArrayLike<unknown>>;
    expect(gtagCommands[0][0]).toBe('js');
    expect(gtagCommands[1][0]).toBe('config');
    expect(gtagCommands[1][1]).toBe('G-TEST123456');
    expect(gtagCommands[1][2]).toEqual({ send_page_view: false });

    const eventNames = gtagCommands.filter((c) => c[0] === 'event').map((c) => c[1]);
    expect(eventNames).toEqual(['page_view', 'view_item', 'add_to_cart', 'begin_checkout', 'purchase']);
  });

  it('skips duplicate direct gtag dispatch when GTM container handles dataLayer', () => {
    vi.stubEnv('NEXT_PUBLIC_GA_MEASUREMENT_ID', 'G-TEST123456');
    vi.stubEnv('NEXT_PUBLIC_GTM_ID', 'GTM-XYZ1234');

    trackPageView('/shop', 'Rare Ember Shop');
    const dl = (globalThis.window as unknown as { dataLayer: unknown[] }).dataLayer;
    expect(dl.length).toBe(1);
    expect((dl[0] as Record<string, unknown>).event).toBe('page_view');
  });
});

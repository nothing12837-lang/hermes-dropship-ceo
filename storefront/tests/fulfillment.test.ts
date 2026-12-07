import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isTestOrder,
  expandBundleItems,
  fulfillQikinkOrder,
  syncQikinkOrderStatus,
  isPlaceholderTracking,
  sanitizeTrackingUrl,
  estimateOrderFactoryCost,
  mapQikinkStatusToOrderStatus,
} from '@/lib/fulfillment/qikink';

describe('isTestOrder', () => {
  it('detects test emails', () => {
    expect(isTestOrder({ user_email: 'test@example.com' })).toBe(true);
    expect(isTestOrder({ user_email: 'customer@gmail.com', phone: '9123456789', shipping_name: 'Rahul Sharma' })).toBe(false);
  });

  it('detects dummy phone numbers', () => {
    expect(isTestOrder({ user_email: 'real@gmail.com', phone: '9876543210' })).toBe(true);
    expect(isTestOrder({ user_email: 'real@gmail.com', phone: '0000000000' })).toBe(true);
  });

  it('detects test addresses and names', () => {
    expect(isTestOrder({ shipping_name: 'Test Customer', user_email: 'real@gmail.com', phone: '9812345678' })).toBe(true);
    expect(isTestOrder({ shipping_address: { line1: 'Dummy Street 123' }, user_email: 'real@gmail.com' })).toBe(true);
  });

  it('detects ₹10 live gateway test drop and passes as test order', () => {
    expect(isTestOrder({
      user_email: 'realbuyer@gmail.com',
      shipping_name: 'Rahul Sharma',
      phone: '9820112345',
      items: [{ id: 'rare-ember-gateway-test-pass', price: 10, qty: 1 }],
      total_amount: 10,
    })).toBe(true);

    expect(isTestOrder({
      user_email: 'realbuyer@gmail.com',
      shipping_name: 'Rahul Sharma',
      phone: '9820112345',
      total_amount: 10,
    })).toBe(true);
  });

  it('passes genuine production orders even if items omit price or address has "West"/"Estate"', () => {
    const order = {
      user_email: 'ajaykumar.tech@gmail.com',
      shipping_name: 'Ajay Kumar',
      phone: '9820112345',
      total_amount: 1399,
      items: [{ id: 'qikink-32585561-unisex-heavyweight-hoodie', qty: 1, size: 'L', color: 'Light Baby Pink' }],
      shipping_address: {
        line1: 'Flat 402, West Lotus Estate',
        city: 'Bengaluru',
        state: 'Karnataka',
        zip: '560001',
      },
    };
    expect(isTestOrder(order)).toBe(false);
  });
});

describe('expandBundleItems', () => {
  it('passes regular single items through unchanged', () => {
    const items = [{ id: 'qikink-32477737-mens-full-sleeve-t-shirt', qty: 2, size: 'L' }];
    const res = expandBundleItems(items);
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe('qikink-32477737-mens-full-sleeve-t-shirt');
  });

  it('expands multi-piece winter bundles into sub-items', () => {
    const items = [{ id: 'bundle-winter-spec-ops', qty: 1, size: 'XL' }];
    const res = expandBundleItems(items);
    expect(res.length).toBeGreaterThan(1);
    expect(res[0].size).toBe('XL');
  });
});

describe('fulfillQikinkOrder payload contract', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('omits custom_neck_label from line_items and transmits My Products partial COD payload cleanly', async () => {
    vi.stubEnv('QIKINK_CLIENT_ID', '658581');
    vi.stubEnv('QIKINK_CLIENT_SECRET', 'test-secret');
    vi.stubEnv('QIKINK_API_URL', 'https://api.qikink.com');

    let capturedOrderPayload: Record<string, any> | null = null;
    const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const target = String(url);
      if (target.endsWith('/api/token')) {
        return new Response(JSON.stringify({ Accesstoken: 'tok_123' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (target.endsWith('/api/order/create')) {
        capturedOrderPayload = JSON.parse(String(init?.body || '{}'));
        return new Response(JSON.stringify({ order_id: '78901234', status_code: '200' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const fakeOrder = {
      id: '2ebc9526-b0a7-4bbd-903b-043ea61672b6',
      status: 'paid',
      payment_method: 'partial_cod',
      total_amount: 1399,
      user_email: 'ajayrajbharrr0@gmail.com',
      shipping_name: 'Ajay Kumar',
      cj_order_id: null,
      fulfillment_attempts: 0,
      items: [
        {
          id: 'qikink-32585561-unisex-heavyweight-hoodie__size-L__color-Light_Baby_Pink',
          title: 'Unisex Heavyweight Hoodie — Cyber Ronin Edition',
          price: 1399,
          qty: 1,
          size: 'L',
          color: 'Light Baby Pink',
        },
      ],
      shipping_address: {
        line1: 'Focal Point',
        city: 'Moga',
        state: 'Punjab',
        zip: '142001',
        phone: '9118211860',
        advance_paid: 100,
        cod_balance: 1299,
      },
    };

    const makeChain = () => {
      const chain: any = {
        select: () => chain,
        update: () => chain,
        eq: () => chain,
        maybeSingle: async () => ({ data: fakeOrder, error: null }),
        single: async () => ({ data: fakeOrder, error: null }),
        then: (resolve: (val: any) => void) => resolve({ data: null, error: null }),
      };
      return chain;
    };
    const fakeSupabase: any = {
      from: () => makeChain(),
      rpc: async () => ({ error: null }),
    };

    const result = await fulfillQikinkOrder(fakeSupabase, fakeOrder.id, fakeOrder);
    expect(result.ok).toBe(true);
    expect(result.qikinkOrderId).toBe('78901234');
    expect(result.trackingUrl).toBeUndefined();
    expect(capturedOrderPayload).not.toBeNull();
    expect(capturedOrderPayload!.gateway).toBe('COD');
    expect(capturedOrderPayload!.total_order_value).toBe('1299');
    expect(capturedOrderPayload!.line_items).toHaveLength(1);
    expect(capturedOrderPayload!.line_items[0]).not.toHaveProperty('custom_neck_label');
    expect(capturedOrderPayload!.line_items[0].search_from_my_products).toBe(1);
  });

  it('syncs Qikink Cancelled status cleanly and strips placeholder BD- tracking', async () => {
    vi.stubEnv('QIKINK_CLIENT_ID', '658581');
    vi.stubEnv('QIKINK_CLIENT_SECRET', 'test-secret');
    vi.stubEnv('QIKINK_API_URL', 'https://api.qikink.com');

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const target = String(url);
        if (target.endsWith('/api/token')) {
          return new Response(JSON.stringify({ Accesstoken: 'tok_sync' }), { status: 200 });
        }
        if (target.includes('/api/order?id=18502421952')) {
          return new Response(
            JSON.stringify([
              {
                order_id: 18502421952,
                status: 'Cancelled',
                delivered_on: null,
                live_date: null,
                shipping: {
                  awb: null,
                  tracking_link: 'https://courierupdates.com/?awb=',
                  courier_provider_name: null,
                },
              },
            ]),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 404 });
      })
    );

    let updatedRow: Record<string, any> | null = null;
    const makeChain = () => {
      const chain: any = {
        update: (vals: any) => {
          updatedRow = vals;
          return chain;
        },
        eq: async () => ({ error: null }),
      };
      return chain;
    };
    const fakeSupabase: any = { from: () => makeChain() };

    const res = await syncQikinkOrderStatus(fakeSupabase, {
      id: '2ebc9526-b0a7-4bbd-903b-043ea61672b6',
      cj_order_id: '18502421952',
      status: 'processing',
      tracking_number: 'BD-18502421952',
      tracking_url: 'https://courierupdates.com/?awb=',
      shipping_address: { city: 'Moga', advance_paid: 100, cod_balance: 1299 },
    });

    expect(res.synced).toBe(true);
    expect(res.updated).toBe(true);
    expect(res.qikinkStatus).toBe('Cancelled');
    expect(res.mappedStatus).toBe('cancelled');
    expect(updatedRow).not.toBeNull();
    expect(updatedRow!.status).toBe('cancelled');
    expect(updatedRow!.tracking_number).toBe('');
    expect(updatedRow!.tracking_url).toBe('');
  });

  it('strips fake BD- tracking and estimates variant factory costs accurately', () => {
    expect(isPlaceholderTracking('BD-18502421952', '18502421952')).toBe(true);
    expect(isPlaceholderTracking('46600611743280', '18023747616')).toBe(false);
    expect(sanitizeTrackingUrl('https://courierupdates.com/?awb=', 'BD-18502421952', '18502421952')).toBeNull();
    expect(sanitizeTrackingUrl('https://courierupdates.com/?awb=46600611743280', '46600611743280', '18023747616')).toBe(
      'https://courierupdates.com/?awb=46600611743280'
    );
    expect(mapQikinkStatusToOrderStatus('Delivered', 'processing', '46600611743280', '2026-10-30')).toBe('delivered');
    expect(mapQikinkStatusToOrderStatus('In Transit', 'processing', '46600611743280', null)).toBe('shipped');

    const est = estimateOrderFactoryCost([
      { id: 'qikink-32585561-unisex-heavyweight-hoodie', size: 'L', color: 'Light Baby Pink', qty: 1 },
    ]);
    expect(est.baseCost).toBeGreaterThan(700);
    expect(est.shippingCost).toBe(100);
    expect(est.landedCost).toBe(est.baseCost + 100);
  });
});

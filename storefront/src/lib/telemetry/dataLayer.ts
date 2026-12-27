/**
 * E-Commerce Telemetry Engine for RareEmber
 * Dual-dispatch: Google Tag Manager / GA4 dataLayer + Meta Pixel (fbq)
 * Implements strict event_id generation for Meta CAPI deduplication and GA4 e-commerce schema.
 */

type FbqFunc = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue?: unknown[][];
  push?: (...args: unknown[]) => void;
  loaded?: boolean;
  version?: string;
};

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    fbq?: FbqFunc;
    _fbq?: FbqFunc;
    _reMetaPixelInited?: boolean;
    _reGaInited?: boolean;
  }
}

/** Validates a GA4 Measurement ID before injecting or calling gtag. */
export function resolveSafeGaMeasurementId(raw?: string | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  return /^G-[A-Z0-9]{6,16}$/i.test(trimmed) ? trimmed : null;
}

let fallbackMemorySessionId: string | null = null;

function randomToken(bytes = 6): string {
  try {
    if (typeof globalThis.crypto?.getRandomValues === 'function') {
      const buf = new Uint8Array(bytes);
      globalThis.crypto.getRandomValues(buf);
      return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {}
  return Date.now().toString(36);
}

function getAnonymousSessionId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const key = 're_sid';
    const existing = window.sessionStorage?.getItem(key);
    if (existing) return existing.slice(0, 64);
    const created = `re_${Date.now().toString(36)}_${randomToken(6)}`;
    window.sessionStorage?.setItem(key, created);
    return created;
  } catch {
    if (!fallbackMemorySessionId) {
      fallbackMemorySessionId = `re_${Date.now().toString(36)}_${randomToken(6)}`;
    }
    return fallbackMemorySessionId;
  }
}

function isAutomatedClient(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (navigator.webdriver === true) return true;
  const ua = navigator.userAgent || '';
  return /(bot|crawler|spider|headless|playwright|puppeteer|selenium|phantomjs|lighthouse|pagespeed)/i.test(ua);
}

export function sendFirstPartyTelemetry(event: {
  type: 'page_view' | 'view_item' | 'add_to_cart' | 'begin_checkout' | 'add_shipping_info' | 'purchase' | 'session_ping';
  path?: string;
  productId?: string;
  title?: string;
  value?: number;
}) {
  if (typeof window === 'undefined' || typeof document === 'undefined' || isAutomatedClient()) return;
  try {
    const path = event.path || window.location?.pathname || '/';
    if (path.startsWith('/admin')) return;
    const payload = JSON.stringify({
      type: event.type,
      sessionId: getAnonymousSessionId(),
      path: path.slice(0, 300),
      referrer: (document.referrer || '').slice(0, 700),
      productId: event.productId ? String(event.productId).slice(0, 200) : undefined,
      meta: {
        title: event.title ? String(event.title).slice(0, 120) : undefined,
        value: typeof event.value === 'number' && Number.isFinite(event.value) ? Math.round(event.value) : undefined,
      },
    });
    if (payload.length > 1500) return;

    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      if (navigator.sendBeacon('/api/telemetry/collect', blob)) return;
    }
    if (typeof fetch === 'function') {
      void fetch('/api/telemetry/collect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => undefined);
    }
  } catch {
    // Non-blocking telemetry
  }
}

export function trackSessionPing(pathname: string) {
  sendFirstPartyTelemetry({ type: 'session_ping', path: pathname });
}

function sendGtagEvent(eventName: string, params: Record<string, unknown>) {
  if (typeof window === 'undefined' || isAutomatedClient()) return;
  // Let GTM route dataLayer events when a GTM container is explicitly configured
  if (process.env.NEXT_PUBLIC_GTM_ID) return;
  const gaId = resolveSafeGaMeasurementId(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID);
  if (!gaId) return;

  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function () {
      // gtag.js requires raw Arguments objects when draining queued commands
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer!.push(arguments);
    };
  }
  if (!window._reGaInited) {
    window._reGaInited = true;
    window.gtag('js', new Date());
    window.gtag('config', gaId, { send_page_view: false });
  }
  window.gtag('event', eventName, params);
}

function trackMetaPixel(
  eventName: string,
  params: Record<string, unknown>,
  eventID: string
) {
  if (typeof window === 'undefined' || isAutomatedClient()) return;
  const pixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID;
  if (!window.fbq && pixelId) {
    // Queue early events before afterInteractive fbevents.js loads so cold-load PageView/Purchase aren't dropped
    const stub: FbqFunc = function (...args: unknown[]) {
      if (stub.callMethod) {
        stub.callMethod(...args);
      } else {
        stub.queue!.push(args);
      }
    };
    stub.push = stub;
    stub.loaded = true;
    stub.version = '2.0';
    stub.queue = [];
    window.fbq = stub;
    if (!window._fbq) window._fbq = stub;
  }

  if (typeof window.fbq === 'function') {
    if (pixelId && !window._reMetaPixelInited) {
      window._reMetaPixelInited = true;
      window.fbq('init', pixelId);
    }
    window.fbq('track', eventName, params, { eventID });
  }
}

export interface EcomItem {
  id: string;
  title: string;
  price: number;
  qty: number;
  size?: string;
  category?: string;
  variant?: string;
}

export interface PurchasePayload {
  transactionId: string;
  value: number;
  currency?: string;
  tax?: number;
  shipping?: number;
  coupon?: string;
  items: EcomItem[];
}

function formatEcomItems(items: EcomItem[]) {
  return items.map((item, index) => ({
    item_id: item.id,
    item_name: item.title,
    index,
    item_brand: 'RareEmber',
    item_category: item.category || 'Streetwear Apparel',
    item_variant: item.variant || item.size || 'L',
    price: item.price,
    quantity: item.qty || 1,
  }));
}

function getSafeDataLayer(): Record<string, unknown>[] {
  if (typeof window === 'undefined') return [];
  window.dataLayer = window.dataLayer || [];
  return window.dataLayer as Record<string, unknown>[];
}

export function generateEventId(prefix = 'evt'): string {
  const ts = Date.now();
  return `${prefix}_${ts}_${randomToken(4)}`;
}

function logTelemetry(eventName: string, eventId: string, payload: unknown) {
  if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'production') {
    // Visual telemetry logger for QA and DevTools inspection
    console.group(`📡 [TELEMETRY SENTINEL] Event: %c${eventName}`, 'color: #FF4D24; font-weight: bold;');
    console.log('Event ID:', eventId);
    console.log('Payload:', payload);
    console.groupEnd();
  }
}

/**
 * 1. Track Page View
 */
export function trackPageView(pathname: string, title?: string) {
  if (typeof window === 'undefined') return;
  if (pathname.startsWith('/admin') || window.location?.pathname?.startsWith('/admin')) return;
  const dl = getSafeDataLayer();
  const eventId = generateEventId('pv');
  const pageTitle = title || (typeof document !== 'undefined' ? document.title : '');
  const sanitizedHref = (() => {
    try {
      const u = new URL(window.location.href);
      u.searchParams.delete('key');
      u.searchParams.delete('email');
      u.searchParams.delete('orderId');
      u.searchParams.delete('token');
      return u.toString();
    } catch {
      return window.location.origin + window.location.pathname;
    }
  })();
  const pageLocation = sanitizedHref;

  dl.push({
    event: 'page_view',
    event_id: eventId,
    page_path: pathname,
    page_title: pageTitle,
    page_location: pageLocation,
  });

  sendGtagEvent('page_view', {
    page_path: pathname,
    page_title: pageTitle,
    page_location: pageLocation,
  });

  sendFirstPartyTelemetry({
    type: 'page_view',
    path: pathname,
    title: pageTitle,
  });

  trackMetaPixel('PageView', {}, eventId);

  logTelemetry('page_view', eventId, { pathname, title });
}

/**
 * 2. Track View Item (Product Detail Page)
 */
export function trackViewItem(item: EcomItem, currency = 'INR') {
  if (typeof window === 'undefined') return;
  const dl = getSafeDataLayer();
  const eventId = generateEventId('vi');
  const ecommerce = {
    currency,
    value: item.price * (item.qty || 1),
    items: formatEcomItems([item]),
  };

  // GA4 requires clearing ecommerce object first
  dl.push({ ecommerce: null });
  dl.push({
    event: 'view_item',
    event_id: eventId,
    ecommerce,
  });

  sendGtagEvent('view_item', ecommerce);

  sendFirstPartyTelemetry({
    type: 'view_item',
    productId: item.id,
    title: item.title,
    value: ecommerce.value,
  });

  trackMetaPixel(
    'ViewContent',
    {
      content_name: item.title,
      content_ids: [item.id],
      content_type: 'product',
      value: item.price * (item.qty || 1),
      currency,
    },
    eventId
  );

  logTelemetry('view_item', eventId, item);
}

/**
 * 3. Track Add to Cart
 */
export function trackAddToCart(item: EcomItem, currency = 'INR') {
  if (typeof window === 'undefined') return;
  const dl = getSafeDataLayer();
  const eventId = generateEventId('atc');

  const totalValue = item.price * item.qty;
  const ecommerce = {
    currency,
    value: totalValue,
    items: formatEcomItems([item]),
  };

  dl.push({ ecommerce: null });
  dl.push({
    event: 'add_to_cart',
    event_id: eventId,
    ecommerce,
  });

  sendGtagEvent('add_to_cart', ecommerce);

  sendFirstPartyTelemetry({
    type: 'add_to_cart',
    productId: item.id,
    title: item.title,
    value: totalValue,
  });

  trackMetaPixel(
    'AddToCart',
    {
      content_name: item.title,
      content_ids: [item.id],
      content_type: 'product',
      value: totalValue,
      currency,
      num_items: item.qty,
    },
    eventId
  );

  logTelemetry('add_to_cart', eventId, item);
}

/**
 * 4. Track Begin Checkout
 */
export function trackBeginCheckout(items: EcomItem[], value: number, currency = 'INR', coupon?: string) {
  if (typeof window === 'undefined') return;
  const dl = getSafeDataLayer();
  const eventId = generateEventId('chk');
  const ecommerce = {
    currency,
    value,
    coupon,
    items: formatEcomItems(items),
  };

  dl.push({ ecommerce: null });
  dl.push({
    event: 'begin_checkout',
    event_id: eventId,
    ecommerce,
  });

  sendGtagEvent('begin_checkout', ecommerce);

  sendFirstPartyTelemetry({
    type: 'begin_checkout',
    path: '/checkout',
    productId: items[0]?.id,
    value,
  });

  trackMetaPixel(
    'InitiateCheckout',
    {
      content_ids: items.map((i) => i.id),
      content_type: 'product',
      value,
      currency,
      num_items: items.reduce((acc, i) => acc + i.qty, 0),
    },
    eventId
  );

  logTelemetry('begin_checkout', eventId, { value, itemsCount: items.length });
}

/**
 * 5. Track Add Shipping Info
 */
export function trackAddShippingInfo(items: EcomItem[], value: number, shippingTier = 'Express Insured Air', currency = 'INR') {
  if (typeof window === 'undefined') return;
  const dl = getSafeDataLayer();
  const eventId = generateEventId('shp');
  const ecommerce = {
    currency,
    value,
    shipping_tier: shippingTier,
    items: formatEcomItems(items),
  };

  dl.push({ ecommerce: null });
  dl.push({
    event: 'add_shipping_info',
    event_id: eventId,
    ecommerce,
  });

  sendGtagEvent('add_shipping_info', ecommerce);

  sendFirstPartyTelemetry({
    type: 'add_shipping_info',
    path: '/checkout',
    productId: items[0]?.id,
    value,
  });

  trackMetaPixel(
    'AddShippingInfo',
    {
      content_ids: items.map((i) => i.id),
      content_type: 'product',
      value,
      currency,
    },
    eventId
  );

  logTelemetry('add_shipping_info', eventId, { shippingTier, value });
}

/**
 * 6. Track Purchase (Order Confirmation / Success)
 */
export function trackPurchase(payload: PurchasePayload) {
  if (typeof window === 'undefined') return;
  const dl = getSafeDataLayer();
  const eventId = generateEventId('pur');
  const currency = payload.currency || 'INR';
  const ecommerce = {
    transaction_id: payload.transactionId,
    value: payload.value,
    tax: payload.tax || 0,
    shipping: payload.shipping || 0,
    currency,
    coupon: payload.coupon,
    items: formatEcomItems(payload.items),
  };

  dl.push({ ecommerce: null });
  dl.push({
    event: 'purchase',
    event_id: eventId,
    ecommerce,
  });

  sendGtagEvent('purchase', ecommerce);

  sendFirstPartyTelemetry({
    type: 'purchase',
    path: '/success',
    productId: payload.items[0]?.id,
    title: payload.transactionId,
    value: payload.value,
  });

  trackMetaPixel(
    'Purchase',
    {
      content_ids: payload.items.map((i) => i.id),
      content_type: 'product',
      value: payload.value,
      currency,
      num_items: payload.items.reduce((acc, i) => acc + i.qty, 0),
    },
    eventId
  );

  logTelemetry('purchase', eventId, payload);
}

/**
 * Shared input validation for API routes (pure functions — unit-tested).
 * Keep limits tight: these run before any DB or upstream call.
 */

import { isSafeHttpsAssetUrl } from './pq-crypto';

const EMAIL_RE = /^[^\s@,()*%;"'<>\\]+@[^\s@,()*%;"'<>\\]+\.[^\s@,()*%;"'<>\\]{2,}$/;

const ALLOWED_IMAGE_HOSTS = [
  'qikink-stores.s3.ap-south-1.amazonaws.com',
  'qikink-assets.s3.ap-south-1.amazonaws.com',
  '*.supabase.co',
  '*.rareember.shop',
  'rareember.shop',
] as const;

export function escapePostgrestLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function isSafeImageRef(value: unknown, allowDataImage = false): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^https:\/\//i.test(trimmed)) return isSafeHttpsAssetUrl(trimmed, ALLOWED_IMAGE_HOSTS, 2000);
  if (/^\/(?!\/)/.test(trimmed)) return trimmed.length <= 1000 && !trimmed.includes('..');
  if (allowDataImage && /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 1_000_000;
  }
  return false;
}
const ORDER_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const SKU_RE = /^[a-zA-Z0-9_:-]{2,64}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_PREFIX_RE = /^[0-9a-f]{8,35}$/i;
const NUMERIC_TRACKING_RE = /^\d{8,25}$/;
const RAZORPAY_ORDER_ID_RE = /^order_[A-Za-z0-9]{6,40}$/;

export function isValidEmail(v: unknown): v is string {
  return typeof v === 'string' && v.length <= 254 && EMAIL_RE.test(v.trim());
}

export function normalizeEmail(v: unknown): string | null {
  if (!isValidEmail(v)) return null;
  let email = (v as string).toLowerCase().trim();
  // Autocorrect common typo domains (e.g. @gma.com, @gmial.com -> @gmail.com)
  email = email.replace(/@(gma|gmial|gamil|gmai|gmaill)\.com$/i, '@gmail.com');
  email = email.replace(/@(hotmial|hotmaill|hotmai)\.com$/i, '@hotmail.com');
  email = email.replace(/@(yaho|yahooo)\.com$/i, '@yahoo.com');
  return email;
}

export function cleanOrderId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let cleaned = raw.trim();
  // Strip leading hash symbols or spaces
  cleaned = cleaned.replace(/^[#\s]+/, '');
  // Strip partner/carrier ID prefixes like 658581_ or BD- or DL-
  cleaned = cleaned.replace(/^(?:\d+_(?:RE-?)?|(?:BD|DL)-)/i, '');
  // Strip invoice / order / brand prefixes: INV-RE-, ORD-, RE-, RE
  cleaned = cleaned.replace(/^(?:INV-RE-|ORD-|RE-?|RE)/i, '');
  return cleaned.trim();
}

export function isUuid(id: string): boolean {
  return UUID_RE.test(id.trim());
}

export function isHexPrefix(id: string): boolean {
  return HEX_PREFIX_RE.test(id.trim());
}

export function isNumericTracking(id: string): boolean {
  return NUMERIC_TRACKING_RE.test(id.trim());
}

export function isRazorpayOrderId(id: string): boolean {
  return RAZORPAY_ORDER_ID_RE.test(id.trim());
}

export function isValidOrderId(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const raw = v.trim();
  const cleaned = cleanOrderId(v);
  return ORDER_ID_RE.test(cleaned) || ORDER_ID_RE.test(raw);
}

export function isValidSku(v: unknown): v is string {
  return typeof v === 'string' && SKU_RE.test(v.trim());
}

export interface CheckoutItemInput {
  id: string;
  qty: number;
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
  imageUrl?: string;
  selectedStyle?: string;
}

export function sanitizeCheckoutItems(v: unknown): CheckoutItemInput[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > 25) return null;
  const out: CheckoutItemInput[] = [];
  for (const raw of v) {
    if (!raw || typeof raw !== 'object') return null;
    const {
      id,
      qty,
      size,
      color,
      phoneModel,
      customText,
      customPlacement,
      customPosition,
      customScale,
      customTextColor,
      customFont,
      customImage,
      customImageName,
      imageUrl,
      selectedStyle,
    } = raw as Record<string, unknown>;
    if (typeof id !== 'string' || id.length === 0 || id.length > 128) return null;
    const q = Math.floor(Number(qty));
    if (!Number.isFinite(q) || q < 1 || q > 99) return null;
    out.push({
      id: id.trim(),
      qty: q,
      size: typeof size === 'string' && size.length <= 10 ? size.trim() : undefined,
      color: typeof color === 'string' && color.length <= 50 ? color.trim() : undefined,
      phoneModel: typeof phoneModel === 'string' && phoneModel.length <= 50 ? phoneModel.trim() : undefined,
      customText: typeof customText === 'string' && customText.length <= 100 ? customText.trim() : undefined,
      customPlacement: typeof customPlacement === 'string' && customPlacement.length <= 50 ? customPlacement.trim() : undefined,
      customPosition: typeof customPosition === 'string' && ['center', 'pocket', 'mural'].includes(customPosition) ? customPosition : undefined,
      customScale: typeof customScale === 'number' && Number.isFinite(customScale) && customScale >= 50 && customScale <= 200 ? Math.round(customScale) : undefined,
      customTextColor: typeof customTextColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(customTextColor) ? customTextColor : undefined,
      customFont: typeof customFont === 'string' && customFont.length <= 100 ? customFont.trim() : undefined,
      customImage: isSafeImageRef(customImage, true) ? customImage.trim() : undefined,
      customImageName: typeof customImageName === 'string' && customImageName.length <= 100 ? customImageName.trim() : undefined,
      imageUrl: isSafeImageRef(imageUrl, false) ? imageUrl.trim() : undefined,
      selectedStyle: typeof selectedStyle === 'string' && selectedStyle.length <= 50 ? selectedStyle.trim() : undefined,
    });
  }
  return out;
}

export function sanitizeMessage(v: unknown, max = 1000): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(/\0/g, '');
  if (t.length === 0 || t.length > max) return null;
  return t;
}

/**
 * Resolve the client IP for rate limiting and abuse controls.
 *
 * The LEFT-most x-forwarded-for entry is supplied by the caller and can be
 * rotated at will, which made every rate limit bypassable. Prefer the edge
 * platform headers, then fall back to the LAST proxy-appended hop.
 */
export function clientIp(headers: Headers): string {
  const platform =
    headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
    headers.get('cf-connecting-ip')?.trim() ||
    headers.get('true-client-ip')?.trim();
  if (platform) return platform;

  const xff = headers.get('x-forwarded-for');
  if (xff) {
    const hops = xff.split(',').map((h) => h.trim()).filter(Boolean);
    if (hops.length) return hops[hops.length - 1];
  }

  return headers.get('x-real-ip')?.trim() || 'unknown';
}

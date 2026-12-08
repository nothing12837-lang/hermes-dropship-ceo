'use client';

import { useMemo, useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useCart } from '@/lib/store/cart';
import { formatPrice, products, cleanBrandTitle, getProduct, enforcePriceFloor } from '@/lib/data/products';
import { resolveProductImage } from '@/lib/data/fallback-images';
import { CURATED_PRODUCT_GALLERIES } from '@/lib/data/product-gallery';
import { supabase } from '@/lib/supabase-client';
import { useGeo } from '@/context/GeoContext';
import { validateCouponCode } from '@/lib/festivals';
import { calculateTierAutoDiscount, PREPAID_ONLY_COUPONS, isFirstOrderOnlyCoupon, applyMarginSafeDiscountCap } from '@/lib/loyalty';
import { scoreRtoRisk } from '@/lib/rto';
import { trackBeginCheckout, trackAddShippingInfo } from '@/lib/telemetry/dataLayer';

const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
  'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka',
  'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram',
  'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
  'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry'
];

export function normalizeIndianState(raw: string): string {
  if (!raw) return '';
  const clean = raw.trim().toLowerCase().replace(/[^a-z0-9]/g, '');

  if (/delhi|nct/i.test(clean)) return 'Delhi';
  if (/jammu|kashmir/i.test(clean)) return 'Jammu and Kashmir';
  if (/odisha|orissa/i.test(clean)) return 'Odisha';
  if (/puducherry|pondicherry/i.test(clean)) return 'Puducherry';
  if (/uttarakhand|uttaranchal/i.test(clean)) return 'Uttarakhand';
  if (/andaman|nicobar/i.test(clean)) return 'Andaman and Nicobar Islands';
  if (/dadra|nagar|daman|diu/i.test(clean)) return 'Dadra and Nagar Haveli and Daman and Diu';
  if (/chattisgarh|chhattisgarh/i.test(clean)) return 'Chhattisgarh';
  if (/tamilnadu|tamil/i.test(clean)) return 'Tamil Nadu';
  if (/telangana/i.test(clean)) return 'Telangana';
  if (/karnataka/i.test(clean)) return 'Karnataka';
  if (/maharashtra/i.test(clean)) return 'Maharashtra';
  if (/westbengal|bengal/i.test(clean)) return 'West Bengal';
  if (/uttarpradesh/i.test(clean)) return 'Uttar Pradesh';
  if (/madhyapradesh/i.test(clean)) return 'Madhya Pradesh';
  if (/andhra/i.test(clean)) return 'Andhra Pradesh';
  if (/arunachal/i.test(clean)) return 'Arunachal Pradesh';
  if (/himachal/i.test(clean)) return 'Himachal Pradesh';
  if (/rajasthan/i.test(clean)) return 'Rajasthan';
  if (/punjab/i.test(clean)) return 'Punjab';
  if (/haryana/i.test(clean)) return 'Haryana';
  if (/gujarat/i.test(clean)) return 'Gujarat';
  if (/bihar/i.test(clean)) return 'Bihar';
  if (/jharkhand/i.test(clean)) return 'Jharkhand';
  if (/kerala/i.test(clean)) return 'Kerala';
  if (/assam/i.test(clean)) return 'Assam';
  if (/goa/i.test(clean)) return 'Goa';
  if (/sikkim/i.test(clean)) return 'Sikkim';
  if (/tripura/i.test(clean)) return 'Tripura';
  if (/manipur/i.test(clean)) return 'Manipur';
  if (/meghalaya/i.test(clean)) return 'Meghalaya';
  if (/mizoram/i.test(clean)) return 'Mizoram';
  if (/nagaland/i.test(clean)) return 'Nagaland';
  if (/chandigarh/i.test(clean)) return 'Chandigarh';
  if (/ladakh/i.test(clean)) return 'Ladakh';
  if (/lakshadweep/i.test(clean)) return 'Lakshadweep';

  const exact = INDIAN_STATES.find(s => s.toLowerCase().replace(/[^a-z0-9]/g, '') === clean);
  return exact || raw.trim();
}

const SIZE_CHEST_MAP: Record<string, string> = {
  XS: '36" Chest',
  S: '38" Chest',
  M: '40" Chest',
  L: '42" Chest',
  XL: '44" Chest',
  '2XL': '46" Chest',
  XXL: '46" Chest',
  '3XL': '48" Chest',
};

export default function CheckoutPage() {
  const router = useRouter();
  const { market } = useGeo();
  const { items, setQty, remove, clear } = useCart();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [flatHouse, setFlatHouse] = useState('');
  const [areaStreet, setAreaStreet] = useState('');
  const [landmark, setLandmark] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [zip, setZip] = useState('');
  const [addressType, setAddressType] = useState<'home' | 'office' | 'other'>('home');
  const [pincodeLoading, setPincodeLoading] = useState(false);
  const [pincodeInfo, setPincodeInfo] = useState<{ city: string; state: string; valid: boolean; error?: string } | null>(null);
  const pincodeTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [hasSavedAddress, setHasSavedAddress] = useState(false);
  // Default to 100% Prepaid UPI. Partial COD is available via ₹100 Advance Booking (₹0 handling fee).
  const [paymentMethod, setPaymentMethod] = useState<'online' | 'cod'>('online');
  const [showMobileSummary, setShowMobileSummary] = useState(false);

  const handleSelectPaymentMethod = (method: 'online' | 'cod') => {
    setPaymentMethod(method);
    setError('');

    if (method === 'cod') {
      if (PREPAID_ONLY_COUPONS.has(appliedCouponCode)) {
        setCoupon('');
        setAppliedCouponCode('');
        setAppliedCouponLabel('');
        setDiscount(0);
        setCouponApplied(false);
      }
    }
  };
  const [coupon, setCoupon] = useState('');
  const [couponApplied, setCouponApplied] = useState(false);
  const [appliedCouponCode, setAppliedCouponCode] = useState('');
  const [appliedCouponLabel, setAppliedCouponLabel] = useState('');
  const [discount, setDiscount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [hpCompany, setHpCompany] = useState('');
  const [showCodConfirmModal, setShowCodConfirmModal] = useState(false);
  const [isFirstOrder, setIsFirstOrder] = useState<boolean>(true);
  const [checkingCustomerStatus, setCheckingCustomerStatus] = useState<boolean>(false);

  // Check customer status when email, phone, or userId is available
  useEffect(() => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    const hasValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);
    const hasValidPhone = cleanPhone.length === 10;

    if (!hasValidEmail && !hasValidPhone && !userId) {
      setIsFirstOrder(true);
      return;
    }

    const timer = setTimeout(async () => {
      setCheckingCustomerStatus(true);
      try {
        const res = await fetch('/api/loyalty/customer-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail, phone: cleanPhone, userId }),
        });
        const data = await res.json();
        if (typeof data.isFirstOrder === 'boolean') {
          setIsFirstOrder(data.isFirstOrder);
        }
      } catch (err) {
        console.warn('Customer status check failed:', err);
      } finally {
        setCheckingCustomerStatus(false);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [email, phone, userId]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }: any) => {
      const session = data?.session;
      if (session?.user) {
        setUserId(session.user.id);
        setUserEmail(session.user.email || null);
        // Functional update: `email` in this closure was the value from the
        // FIRST render, so `!email` was always true and the session address
        // overwrote whatever the customer had typed.
        if (session.user.email) {
          setEmail((current) => (current && current.trim() !== '' ? current : session.user!.email!));
        }
      }
      setAuthChecking(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event: any, session: any) => {
      if (session?.user) {
        setUserId(session.user.id);
        setUserEmail(session.user.email || null);
        if (session.user.email) setEmail((cur) => (cur && cur.trim() !== '' ? cur : session.user.email!));
      } else {
        setUserId(null);
        setUserEmail(null);
      }
    });

    try {
      const savedAddressRaw = localStorage.getItem('rareember_saved_address');
      if (savedAddressRaw) {
        const s = JSON.parse(savedAddressRaw);
        if (s.name) setName(s.name);
        if (s.email) setEmail(s.email);
        if (s.phone) setPhone(s.phone);
        if (s.flatHouse) setFlatHouse(s.flatHouse);
        if (s.areaStreet) setAreaStreet(s.areaStreet);
        if (s.landmark) setLandmark(s.landmark);
        if (s.city) setCity(s.city);
        if (s.state) setState(s.state);
        if (s.zip) setZip(s.zip);
        if (s.addressType) setAddressType(s.addressType);
        if (s.flatHouse || s.areaStreet || s.line1) {
          setHasSavedAddress(true);
          if (s.zip && s.zip.length === 6) {
            setPincodeInfo({ city: s.city || '', state: s.state || '', valid: true });
          }
        }
      } else {
        const savedPin = localStorage.getItem('rareember_pincode');
        const savedPinData = localStorage.getItem('rareember_pincode_data');
        if (savedPin) setZip(savedPin);
        if (savedPinData) {
          const parsed = JSON.parse(savedPinData);
          if (parsed.city) setCity(parsed.city);
          if (parsed.state) setState(parsed.state);
          if (savedPin && parsed.city) {
            setPincodeInfo({ city: parsed.city, state: parsed.state || '', valid: true });
          }
        }
      }
    } catch {}

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const lookupPincode = async (cleanPin: string) => {
    if (!/^[1-9][0-9]{5}$/.test(cleanPin)) {
      setPincodeInfo({ city: '', state: '', valid: false, error: 'Indian PIN codes must start with digits 1-9 and be 6 digits.' });
      return;
    }
    setPincodeLoading(true);
    try {
      // 1. Try fast edge-cached internal route first (bypasses CSP & third-party limits)
      let res = await fetch(`/api/pincode/${cleanPin}`);
      if (!res.ok) {
        // 2. Direct external fallback
        res = await fetch(`https://api.postalpincode.in/pincode/${cleanPin}`);
      }
      const data = await res.json();
      if (data && data[0]?.Status === 'Success' && data[0].PostOffice?.length > 0) {
        const po = data[0].PostOffice[0];
        const detectedCity = po.District || po.Name || '';
        const detectedState = normalizeIndianState(po.State || '');
        if (detectedCity) setCity(detectedCity);
        if (detectedState) setState(detectedState);
        setPincodeInfo({
          city: detectedCity,
          state: detectedState,
          valid: true,
        });
        localStorage.setItem('rareember_pincode', cleanPin);
        localStorage.setItem('rareember_pincode_data', JSON.stringify({
          pincode: cleanPin,
          city: detectedCity,
          state: detectedState,
          serviceable: true,
          codAvailable: true,
          deliveryDate: '5–8 Business Days (Print + Air Transit)',
          stockStatus: 'Made-to-Order Dispatch',
        }));
      } else {
        setPincodeInfo({
          city: '',
          state: '',
          valid: false,
          error: `Postal PIN ${cleanPin} is not recognized. Please check your 6-digit PIN code.`
        });
      }
    } catch {
      // Offline fallback: don't block shopper
    } finally {
      setPincodeLoading(false);
    }
  };

  const detailed = useMemo(
    () =>
      items
        .map((i) => {
          const baseId = i.id.split('__')[0];
          const found = getProduct(i.id) || getProduct(baseId) || products.find((p) => p.id === i.id || p.id === baseId);
          const resolvedColorImage = (() => {
            const itemColor = (i as any).color;
            if (found && itemColor && found.colors) {
              const colorIdx = found.colors.findIndex(
                (c) => c.toLowerCase() === itemColor.toLowerCase()
              );
              if (colorIdx >= 0) {
                if (Array.isArray(found.images) && found.images[colorIdx]) {
                  return found.images[colorIdx];
                }
                if (CURATED_PRODUCT_GALLERIES[found.id]?.[colorIdx]) {
                  return CURATED_PRODUCT_GALLERIES[found.id][colorIdx];
                }
              }
            }
            if (i.imageUrl) return i.imageUrl;
            return found ? resolveProductImage(found.id, found.image_url) : resolveProductImage(i.id, i.imageUrl);
          })();

          if (found) {
            const floored = enforcePriceFloor({
              id: found.id,
              title: found.title,
              price: found.price_inr ?? found.price,
              price_inr: found.price_inr ?? found.price,
            } as any);
            const canonicalPrice = floored.price_inr || floored.price;
            return {
              ...i,
              price: canonicalPrice,
              price_inr: canonicalPrice,
              imageUrl: resolvedColorImage || i.imageUrl,
              product: {
                ...found,
                price: canonicalPrice,
                price_inr: canonicalPrice,
                image_url: resolvedColorImage || resolveProductImage(found.id, found.image_url),
              },
            };
          }
          const isUsdFloat = (p: number) => p > 0 && p < 60 && !Number.isInteger(p);
          const rawPrice = i.price_inr != null 
            ? Number(i.price_inr) 
            : (i.price ? (isUsdFloat(Number(i.price)) ? Math.round(Number(i.price) * 85) : Math.round(Number(i.price))) : 449);
          const floored = enforcePriceFloor({
            id: i.id,
            title: i.title || '',
            price: rawPrice,
            price_inr: rawPrice,
          } as any);
          const inferredInr = floored.price_inr || floored.price;
          return {
            ...i,
            price: inferredInr,
            price_inr: inferredInr,
            imageUrl: resolvedColorImage || i.imageUrl,
            product: {
              id: i.id,
              slug: i.id,
              title: i.title || 'Curated Lifestyle Drop',
              price: inferredInr,
              price_inr: inferredInr,
              emoji: i.emoji || '',
              image_url: resolvedColorImage || resolveProductImage(i.id, i.imageUrl),
              gradient: i.gradient || 'linear-gradient(135deg, #f1f5f9, #e2e8f0)',
              short: '',
              story: '',
              details: [],
              rating: 4.8,
              reviews: 120,
              tag: '',
              tagColor: '',
              tagBg: '',
              chapter: '',
              pet: 'both' as const,
              ages: ['all' as const],
              benefits: [],
              safety: '',
              vetNote: '',
              subscribeEligible: false,
              wash: '',
              badges: [],
            },
          };
        })
        .filter((d): d is NonNullable<typeof d> => Boolean(d)),
    [items]
  );

  const isIndia = market === 'IN';
  const getProductItemPrice = (p: { price: number; price_inr?: number }) => {
    if (isIndia) {
      if (p.price_inr && p.price_inr > 0) return p.price_inr;
      const isUsdFloat = p.price > 0 && p.price < 60 && !Number.isInteger(p.price);
      return isUsdFloat ? Math.round(p.price * 85) : Math.round(p.price);
    }
    return p.price >= 80 ? p.price / 85 : p.price;
  };
  const subtotal = detailed.reduce((a, b) => a + getProductItemPrice(b.product) * b.qty, 0);
  const totalQty = detailed.reduce((sum, d) => sum + Math.max(1, d.qty || 1), 0);
  const hasBundle = detailed.some((d) => String(d.product?.id || d.id).startsWith('bundle-'));

  // Clear first-order-only coupons immediately if lookup identifies a returning customer
  useEffect(() => {
    if (!isFirstOrder && appliedCouponCode && isFirstOrderOnlyCoupon(appliedCouponCode)) {
      setCoupon('');
      setAppliedCouponCode('');
      setAppliedCouponLabel('');
      setDiscount(0);
      setCouponApplied(false);
      setError('Welcome back! First-order codes apply to 1st orders only — use DUO99 / EMBERARCHIVE (2+ items) or your RE-GIFT- voucher.');
    }
  }, [isFirstOrder, appliedCouponCode]);

  // Clear prepaid-only coupons if switching to COD
  useEffect(() => {
    if (paymentMethod === 'cod' && PREPAID_ONLY_COUPONS.has(appliedCouponCode)) {
      setCoupon('');
      setAppliedCouponCode('');
      setAppliedCouponLabel('');
      setDiscount(0);
      setCouponApplied(false);
    }
  }, [paymentMethod, appliedCouponCode]);
  // First-Order Privilege (₹69 on ₹1,000+, ₹149 on ₹2,000+) - First-time buyers ONLY per email/phone/account
  // Returning customers receive ₹0 auto-discount and use their issued RE-GIFT- drop voucher
  const autoTierSavings = isIndia && isFirstOrder ? calculateTierAutoDiscount(subtotal) : 0;
  const totalDiscount = applyMarginSafeDiscountCap(subtotal, autoTierSavings, discount, appliedCouponCode);
  const effectiveCouponDiscount = Math.max(0, totalDiscount - autoTierSavings);
  const postDiscountSubtotal = Math.max(0, subtotal - totalDiscount);
  const isAboveCodThreshold = isIndia && postDiscountSubtotal >= 3000;

  // Auto-switch away from COD if cart crosses ₹3,000 threshold
  useEffect(() => {
    if (isAboveCodThreshold && paymentMethod === 'cod') {
      setPaymentMethod('online');
    }
  }, [isAboveCodThreshold, paymentMethod]);

  const codFee = 0; // ₹0 COD Handling Fee across all payment rails (Waived 100%)
  const rawTotal = subtotal + codFee - totalDiscount;
  const total = Math.max(0, rawTotal);

  // Telemetry: track begin_checkout on checkout load
  useEffect(() => {
    if (detailed.length > 0) {
      trackBeginCheckout(
        detailed.map((d) => ({
          id: d.id,
          title: d.product.title,
          price: d.product.price_inr || d.product.price,
          qty: d.qty,
          size: d.size,
          category: 'Streetwear Apparel',
        })),
        total,
        isIndia ? 'INR' : 'USD',
        appliedCouponCode
      );
    }
  }, []);

  const formatCheckoutPrice = (val: number) => {
    if (market === 'GLOBAL') {
      const usdVal = val >= 80 ? val / 85 : val;
      return `$${Number(usdVal).toFixed(2)}`;
    }
    const isUsdFloat = val > 0 && val < 60 && !Number.isInteger(val);
    const inrVal = isUsdFloat ? Math.round(val * 85) : Math.round(val);
    return `₹${inrVal.toLocaleString('en-IN')}`;
  };

  const applyCoupon = async (codeOverride?: unknown) => {
    const candidate = typeof codeOverride === 'string' ? codeOverride : coupon;
    const rawCode = candidate.trim().toUpperCase();
    if (!rawCode) {
      setError('Please enter a discount code.');
      return;
    }
    if (typeof codeOverride === 'string') {
      setCoupon(rawCode);
    }

    // Check RE-GIFT- Loyalty Voucher
    if (rawCode.startsWith('RE-GIFT-')) {
      try {
        const verifyRes = await fetch('/api/loyalty/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: rawCode, subtotal }),
        });
        const vData = await verifyRes.json();
        if (!vData.valid) {
          setError(vData.error || 'Invalid or expired gift voucher code.');
          setCouponApplied(false);
          setDiscount(0);
          setAppliedCouponCode('');
          setAppliedCouponLabel('');
          return;
        }
        const voucherSavings = vData.discountAmount;
        setDiscount(voucherSavings);
        setAppliedCouponCode(rawCode);
        setAppliedCouponLabel(`VIP Gift Voucher: ₹${voucherSavings} OFF (${rawCode})`);
        setCouponApplied(true);
        setError('');
        return;
      } catch (vErr) {
        console.error('Failed to verify loyalty voucher:', vErr);
      }
    }

      const res = validateCouponCode(rawCode, subtotal, undefined, { isFirstOrder, totalQty });
      if (!res.valid) {
        setError(res.error || 'Invalid coupon code.');
        setCouponApplied(false);
        setDiscount(0);
        setAppliedCouponCode('');
        setAppliedCouponLabel('');
        return;
      }

      setDiscount(res.discountAmount);
      setAppliedCouponCode(rawCode);
      setAppliedCouponLabel(res.label);
      setCouponApplied(true);
      setError('');
    };

  interface RazorpaySuccessResponse {
    razorpay_order_id?: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
  }

  interface RazorpayInstance {
    open(): void;
    on(event: 'payment.failed', cb: (resp: { error: { description: string } }) => void): void;
  }

  interface RazorpayWindow extends Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }

  const pay = async () => {
    setError('');
    if (hpCompany) return setError('Automated submission rejected.');

    // COMPULSORY FIELD 1: Full Name
    const cleanName = name.trim();
    if (!cleanName || cleanName.length < 2) {
      return setError('Full Name is compulsory for courier delivery. Please enter your name.');
    }

    // COMPULSORY FIELD 2: 10-Digit Mobile Phone (Sanitize +91, spaces, dashes)
    const digitsOnly = phone.replace(/\D/g, '');
    const normalizedPhone = digitsOnly.length >= 10 ? digitsOnly.slice(-10) : digitsOnly;
    if (!normalizedPhone || normalizedPhone.length !== 10) {
      return setError('Mobile Number is compulsory. Please enter your 10-digit mobile number.');
    }

    // COMPULSORY FIELD 3: Email Address
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      return setError('Email Address is compulsory for order confirmation, tracking updates, and order receipt.');
    }

    // COMPULSORY FIELD 4: 6-Digit Indian Postal PIN Code (Strictly ^[1-9][0-9]{5}$)
    const resolvedZip = zip.trim();
    if (!resolvedZip || (isIndia && !/^[1-9][0-9]{5}$/.test(resolvedZip))) {
      return setError('Valid 6-digit Indian PIN code is compulsory for courier routing (must start with 1-9).');
    }

    // COMPULSORY FIELD 5: Flat / House No. & Building
    const resolvedFlat = flatHouse.trim();
    if (!resolvedFlat || resolvedFlat.length < 2) {
      return setError('Flat / House No. and Building / Society Name is compulsory.');
    }

    // COMPULSORY FIELD 6: Street / Colony / Locality
    const resolvedStreet = areaStreet.trim();
    if (!resolvedStreet || resolvedStreet.length < 3) {
      return setError('Street, Colony, Locality, or Area is compulsory for delivery rider navigation.');
    }

    // COMPULSORY FIELD 7: City / District
    const resolvedCity = city.trim();
    if (!resolvedCity || resolvedCity.length < 2) {
      return setError('City / District is compulsory.');
    }

    // COMPULSORY FIELD 8: State / Union Territory
    const resolvedState = state.trim();
    if (!resolvedState) {
      return setError('State / Union Territory is compulsory. Please select your state.');
    }

    // STATE & PIN CODE MATCHING (Resilient alias normalization)
    if (pincodeInfo && pincodeInfo.state) {
      const pinStateNorm = normalizeIndianState(pincodeInfo.state);
      const userStateNorm = normalizeIndianState(resolvedState);
      if (pinStateNorm && userStateNorm && pinStateNorm.toLowerCase() !== userStateNorm.toLowerCase()) {
        return setError(`PIN Code & State Mismatch: PIN code ${resolvedZip} is located in ${pinStateNorm}, but you selected "${resolvedState}". Please select "${pinStateNorm}" to avoid courier delivery failure.`);
      }
    }

    // Landmark (Optional for extra delivery precision)
    const resolvedLandmark = landmark.trim();

    const fullStreetLine = [resolvedFlat, resolvedStreet].filter(Boolean).join(', ') || address.trim();

    const finalFullAddress = resolvedLandmark
      ? `${fullStreetLine} (Landmark: ${resolvedLandmark})`
      : fullStreetLine;

    const shippingAddressPayload = {
      line1: finalFullAddress,
      line2: resolvedLandmark ? `Landmark: ${resolvedLandmark}` : (resolvedStreet || ''),
      flat: resolvedFlat,
      street: resolvedStreet,
      landmark: resolvedLandmark,
      city: resolvedCity,
      state: resolvedState,
      zip: resolvedZip,
      phone: normalizedPhone,
      address_type: addressType,
    };

    if (detailed.length === 0) return setError('Your cart is empty. Add a product first.');
    if (loading || processing) return;
    if (paymentMethod === 'cod') {
      if (isAboveCodThreshold) {
        return setError('Cash on Delivery is limited to orders up to ₹2,999. Please select Instant Online Payment (UPI / Cards) for priority doorstep dispatch.');
      }
      const rto = scoreRtoRisk({ phone, pincode: resolvedZip, totalInr: 0 });
      if (rto.recommendation === 'PREPAID_ONLY') {
        return setError(`Cash on Delivery is currently unavailable for PIN code ${resolvedZip}. Please select Instant Online Payment (UPI / Cards) for priority doorstep delivery.`);
      }
    }

    // Telemetry: track add_shipping_info before order submission
    trackAddShippingInfo(
      detailed.map((d) => ({
        id: d.id,
        title: d.product.title,
        price: d.product.price_inr || d.product.price,
        qty: d.qty,
        size: d.size,
        category: 'Streetwear Apparel',
      })),
      total,
      paymentMethod === 'cod' ? 'Cash on Delivery Air' : 'Insured Express Air',
      isIndia ? 'INR' : 'USD'
    );

    localStorage.setItem('rareember_email', email);
    try {
      localStorage.setItem('rareember_saved_address', JSON.stringify({
        name: name.trim(),
        email: email.trim(),
        phone: normalizedPhone,
        flatHouse: resolvedFlat,
        areaStreet: resolvedStreet,
        landmark: resolvedLandmark,
        city: resolvedCity,
        state: resolvedState,
        zip: resolvedZip,
        addressType,
      }));
    } catch {}

    // If Partial COD selected, open confirmation modal to lock in ₹100 booking advance
    if (paymentMethod === 'cod') {
      setShowCodConfirmModal(true);
      return;
    }

    setLoading(true);
    setProcessing(true);

    // Razorpay Online Flow
    const rzWindow = window as unknown as RazorpayWindow;
    if (!rzWindow.Razorpay) {
      const existingScript = document.querySelector('script[src*="checkout.razorpay.com"]');
      if (existingScript) {
        await new Promise((r) => setTimeout(r, 300));
      } else {
        try {
          await new Promise<void>((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://checkout.razorpay.com/v1/checkout.js';
            script.async = true;
            script.onload = () => resolve();
            script.onerror = () => reject(new Error('Razorpay SDK failed to load'));
            document.body.appendChild(script);
          });
        } catch {
          setError('Payment gateway failed to load. Please check your internet connection or ad blocker.');
          setLoading(false);
          setProcessing(false);
          return;
        }
      }
    }

    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          name,
          phone: normalizedPhone,
          address: shippingAddressPayload,
          items: detailed.map((d) => ({
            id: d.id,
            product_id: d.id.split('__')[0],
            title: cleanBrandTitle(d.product.title),
            qty: d.qty,
            imageUrl: d.imageUrl || (d.product as any).image_url,
            selectedStyle: (d as any).selectedStyle,
            size: d.size,
            color: (d as any).color,
            phoneModel: d.phoneModel,
            customText: d.customText,
            customPlacement: d.customPlacement,
            customPosition: (d as any).customPosition,
            customScale: (d as any).customScale,
            customTextColor: (d as any).customTextColor,
            customFont: (d as any).customFont,
            customImage: (d as any).customImage,
            customImageName: (d as any).customImageName,
            customBackText: (d as any).customBackText,
            customBackImage: (d as any).customBackImage,
            customBackPlacement: (d as any).customBackPlacement,
            customRotation: (d as any).customRotation,
          })),
          user_id: userId,
          market,
          coupon_code: appliedCouponCode || undefined,
          discount: discount || 0,
          _hp_company: hpCompany,
        }),
      });
      const data = await res.json();

      if (data.mock) {
        clear();
        router.push(`/success?mock=1&email=${encodeURIComponent(email)}&total=${total.toFixed(2)}`);
        return;
      }

      if (data.error) {
        setError(data.error);
        setLoading(false);
        setProcessing(false);
        return;
      }

      const options = {
        key: data.key_id,
        amount: data.amount,
        currency: data.currency,
        name: 'Rare Ember',
        description: 'Secure Store Purchase',
        order_id: data.order_id,
        handler: async function (response: RazorpaySuccessResponse) {
          try {
            await fetch('/api/checkout/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_order_id: response?.razorpay_order_id || data.order_id,
                razorpay_payment_id: response?.razorpay_payment_id,
                razorpay_signature: response?.razorpay_signature,
              }),
            });
          } catch {
            // Webhook fallback guarantees eventual fulfillment even if client connection drops
          }
          clear();
          window.location.href = `/success?session_id=${data.order_id}&email=${encodeURIComponent(email.trim())}&total=${total.toFixed(2)}`;
        },
        modal: {
          ondismiss: function () {
            setLoading(false);
            setProcessing(false);
          },
        },
        prefill: { name: name.trim(), email: email.trim(), contact: normalizedPhone },
        theme: { color: '#FF4D24' },
      };

      const RazorpayCtor = (window as unknown as RazorpayWindow).Razorpay;
      if (!RazorpayCtor) {
        setError('Payment gateway failed to initialize. Please refresh.');
        setLoading(false);
        setProcessing(false);
        return;
      }

      const rzp = new RazorpayCtor(options);
      rzp.on('payment.failed', function (response) {
        setError('Payment Unsuccessful: ' + response.error.description);
        setLoading(false);
        setProcessing(false);
      });
      rzp.open();
      setLoading(false);
    } catch {
      setError('Connection interrupted. Please check network and retry.');
      setLoading(false);
      setProcessing(false);
    }
  };

  const executePartialCodPayment = async () => {
    setLoading(true);
    setProcessing(true);
    setError('');

    const rzWindow = window as unknown as RazorpayWindow;
    if (!rzWindow.Razorpay) {
      const existingScript = document.querySelector('script[src*="checkout.razorpay.com"]');
      if (existingScript) {
        await new Promise((r) => setTimeout(r, 300));
      } else {
        try {
          await new Promise<void>((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://checkout.razorpay.com/v1/checkout.js';
            script.async = true;
            script.onload = () => resolve();
            script.onerror = () => reject(new Error('Razorpay SDK failed to load'));
            document.body.appendChild(script);
          });
        } catch {
          setError('Payment gateway failed to load. Please check your internet connection or ad blocker.');
          setLoading(false);
          setProcessing(false);
          return;
        }
      }
    }

    const resolvedZip = zip.trim().replace(/\D/g, '');
    const cleanDigits = phone.replace(/\D/g, '');
    const normalizedPhone = cleanDigits.length >= 10 ? cleanDigits.slice(-10) : cleanDigits;
    const resolvedFlat = flatHouse.trim();
    const resolvedStreet = areaStreet.trim();
    const resolvedLandmark = landmark.trim();
    const fullStreetLine = [resolvedFlat, resolvedStreet].filter(Boolean).join(', ') || address.trim();
    const finalFullAddress = resolvedLandmark ? `${fullStreetLine} (Landmark: ${resolvedLandmark})` : fullStreetLine;

    const shippingAddressPayload = {
      line1: finalFullAddress,
      line2: resolvedLandmark ? `Landmark: ${resolvedLandmark}` : (resolvedStreet || ''),
      flat: resolvedFlat,
      street: resolvedStreet,
      landmark: resolvedLandmark,
      city: city.trim(),
      state: state.trim(),
      zip: resolvedZip,
      phone: normalizedPhone,
      address_type: addressType,
    };

    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          name: name.trim(),
          phone: normalizedPhone,
          address: shippingAddressPayload,
          items: detailed.map((d) => ({
            id: d.id,
            product_id: d.id.split('__')[0],
            title: cleanBrandTitle(d.product.title),
            qty: d.qty,
            imageUrl: d.imageUrl || (d.product as any).image_url,
            selectedStyle: (d as any).selectedStyle,
            size: d.size,
            color: (d as any).color,
            phoneModel: d.phoneModel,
            customText: d.customText,
            customPlacement: d.customPlacement,
            customPosition: (d as any).customPosition,
            customScale: (d as any).customScale,
            customTextColor: (d as any).customTextColor,
            customFont: (d as any).customFont,
            customImage: (d as any).customImage,
            customImageName: (d as any).customImageName,
            customBackText: (d as any).customBackText,
            customBackImage: (d as any).customBackImage,
            customBackPlacement: (d as any).customBackPlacement,
            customRotation: (d as any).customRotation,
          })),
          user_id: userId,
          market,
          payment_method: 'partial_cod',
          coupon_code: appliedCouponCode || undefined,
          discount: discount || 0,
          _hp_company: hpCompany,
        }),
      });

      const data = await res.json();

      if (data.mock) {
        clear();
        router.push(`/success?mock=1&cod=1&partial=1&email=${encodeURIComponent(email)}&total=${total.toFixed(2)}&advance=100&balance=${Math.max(0, total - 100).toFixed(2)}`);
        return;
      }

      if (data.error) {
        setError(data.error);
        setLoading(false);
        setProcessing(false);
        setShowCodConfirmModal(false);
        return;
      }

      const options = {
        key: data.key_id,
        amount: data.amount,
        currency: data.currency,
        name: 'Rare Ember',
        description: '₹100 COD Advance Booking',
        order_id: data.order_id,
        handler: async function (response: RazorpaySuccessResponse) {
          try {
            await fetch('/api/checkout/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_order_id: response?.razorpay_order_id || data.order_id,
                razorpay_payment_id: response?.razorpay_payment_id,
                razorpay_signature: response?.razorpay_signature,
              }),
            });
          } catch {
            // Webhook fallback guarantees eventual fulfillment even if client connection drops
          }
          clear();
          window.location.href = `/success?cod=1&partial=1&session_id=${data.order_id}&email=${encodeURIComponent(email.trim())}&total=${total.toFixed(2)}&advance=100&balance=${Math.max(0, total - 100).toFixed(2)}`;
        },
        modal: {
          ondismiss: function () {
            setLoading(false);
            setProcessing(false);
          },
        },
        prefill: { name: name.trim(), email: email.trim(), contact: normalizedPhone },
        theme: { color: '#FF4D24' },
      };

      const RazorpayCtor = (window as unknown as RazorpayWindow).Razorpay;
      if (!RazorpayCtor) {
        setError('Payment gateway failed to initialize. Please refresh.');
        setLoading(false);
        setProcessing(false);
        return;
      }

      const rzp = new RazorpayCtor(options);
      rzp.on('payment.failed', function (response) {
        setError('Advance Payment Unsuccessful: ' + response.error.description);
        setLoading(false);
        setProcessing(false);
      });
      setShowCodConfirmModal(false);
      rzp.open();
      setLoading(false);
    } catch {
      setError('Connection interrupted while booking Partial COD order.');
      setLoading(false);
      setProcessing(false);
      setShowCodConfirmModal(false);
    }
  };

  return (
    <main className="page-top min-h-screen bg-[#FFFBF5] text-[#161311] pt-20 sm:pt-24 md:pt-28 pb-20">
      <div className="max-w-6xl mx-auto px-4 md:px-8">
        {/* Mobile Sticky Order Summary Accordion */}
        {detailed.length > 0 && (
          <div className="lg:hidden mb-4 rounded-2xl bg-[#161311] text-white border border-white/10 overflow-hidden shadow-md">
            <button
              type="button"
              onClick={() => setShowMobileSummary((prev) => !prev)}
              className="w-full p-3.5 flex items-center justify-between text-left cursor-pointer border-none bg-transparent text-white"
            >
              <div className="flex items-center gap-2">
                <span className="text-base">🛍️</span>
                <span className="text-xs font-bold">
                  Order Summary ({detailed.length} {detailed.length === 1 ? 'item' : 'items'})
                </span>
                <span className="text-[10px] text-neutral-400 font-mono">
                  {showMobileSummary ? '▲ Hide' : '▼ View'}
                </span>
              </div>
              <span className="text-sm font-black text-white">{formatCheckoutPrice(total)}</span>
            </button>
            {!hasBundle && ((isFirstOrder && subtotal >= 669) || subtotal >= 1499 || (subtotal >= 1349 && totalQty >= 2)) && (
              <div className="px-3.5 pb-3 pt-0.5 flex flex-wrap items-center gap-1.5 border-t border-white/10">
                <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 mr-1">Save now:</span>
                {isFirstOrder && subtotal >= 669 && (
                  <button
                    type="button"
                    onClick={() => applyCoupon('FIRST50')}
                    className={`px-2.5 py-1.5 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer border ${
                      appliedCouponCode === 'FIRST50'
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                        : 'bg-white/[0.08] border-white/15 text-white hover:border-[#FF4D24]/60'
                    }`}
                  >
                    {appliedCouponCode === 'FIRST50' ? '✓ FIRST50 (−₹50)' : 'Tap: FIRST50 (₹50 OFF)'}
                  </button>
                )}
                  {subtotal >= 1499 && (
                    <button
                      type="button"
                      onClick={() => applyCoupon('DUO99')}
                      className={`px-2.5 py-1.5 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer border ${
                        appliedCouponCode === 'DUO99'
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                          : 'bg-white/[0.08] border-white/15 text-white hover:border-[#FF4D24]/60'
                      }`}
                    >
                      {appliedCouponCode === 'DUO99' ? '✓ DUO99 (−₹99)' : 'Tap: DUO99 (₹99 OFF)'}
                    </button>
                  )}
                  {subtotal >= 1349 && totalQty >= 2 && (
                    <button
                      type="button"
                      onClick={() => applyCoupon('EMBERARCHIVE')}
                      className={`px-2.5 py-1.5 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer border ${
                        appliedCouponCode === 'EMBERARCHIVE'
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                          : 'bg-white/[0.08] border-white/15 text-white hover:border-[#FF4D24]/60'
                      }`}
                    >
                      {appliedCouponCode === 'EMBERARCHIVE' ? '✓ EMBERARCHIVE (−₹100)' : 'Tap: EMBERARCHIVE (₹100 OFF)'}
                    </button>
                  )}
                </div>
            )}
            {showMobileSummary && (
              <div className="p-3.5 pt-0 border-t border-white/10 space-y-3">
                <div className="flex flex-col gap-2.5 max-h-56 overflow-y-auto no-scrollbar pt-2">
                  {detailed.map((d) => (
                    <div key={d.id} className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-lg bg-white/10 relative overflow-hidden shrink-0">
                        {(d.imageUrl || d.product.image_url) ? (
                          <Image src={(d.imageUrl || d.product.image_url)!} alt={d.product.title} fill className="object-cover" />
                        ) : (
                          <span className="text-base flex items-center justify-center h-full">{d.product.emoji}</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0 text-xs">
                        <p className="font-bold text-white truncate">{cleanBrandTitle(d.product.title)}</p>
                        <p className="text-[10px] text-neutral-400">
                          {d.size ? `Size: ${d.size}` : ''} {(d as any).color ? ` • ${(d as any).color}` : ''} • Qty: {d.qty}
                        </p>
                      </div>
                      <span className="text-xs font-bold text-white shrink-0">
                        {formatCheckoutPrice(getProductItemPrice(d.product) * d.qty)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="pt-2 border-t border-white/10 flex justify-between text-xs text-neutral-300">
                  <span>Pan-India Courier Dispatch:</span>
                  <span className="text-emerald-400 font-bold">INCLUDED (₹0 Extra)</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Top Header bar */}
        <div className="flex items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-2.5">
            <Link
              href="/shop"
              className="text-xs font-bold text-neutral-500 hover:text-black no-underline"
            >
              ← Shop
            </Link>
            <span className="text-neutral-300">•</span>
            <h1 className="text-xl sm:text-2xl font-black text-neutral-900 tracking-tight">
              Express Checkout
            </h1>
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-800 text-[11px] font-bold border border-emerald-500/20">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>100% Secure Checkout</span>
          </div>
        </div>

        {/* Empty Bag Warning Banner */}
        {detailed.length === 0 && (
          <div className="mb-8 p-6 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-amber-500/20 text-amber-900 flex items-center justify-center font-mono text-xs font-bold">
                00
              </div>
              <div>
                <h2 className="text-sm font-bold text-amber-950">Your shopping bag is currently empty</h2>
                <p className="text-xs text-amber-800 mt-0.5">Click &ldquo;ORDER NOW&rdquo; on any product in our shop to checkout immediately.</p>
              </div>
            </div>
            <Link
              href="/shop"
              className="px-5 py-2.5 rounded-lg bg-[#12100E] hover:bg-black text-white text-xs font-bold transition-all shadow-xs shrink-0 text-center no-underline"
            >
              Explore Collection →
            </Link>
          </div>
        )}

        {userId && (
          <div className="mb-4 p-2.5 px-3.5 rounded-xl bg-emerald-500/[0.08] border border-emerald-500/20 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[10px] font-bold shrink-0">
                ✓
              </span>
              <p className="text-emerald-950 font-semibold truncate">
                Signed in as <span className="font-bold">{userEmail || email}</span>
              </p>
            </div>
            <Link href="/profile" className="text-xs font-bold text-emerald-900 hover:underline no-underline whitespace-nowrap">
              My Orders →
            </Link>
          </div>
        )}

        {/* 2-Column Checkout Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* LEFT COLUMN: Shipping & Payment (7 cols) */}
          <div className="lg:col-span-7 flex flex-col gap-6">
            {/* Step 1: Destination */}
            <div className="rounded-[1.75rem] bg-white border border-black/[0.06] p-6 md:p-8 shadow-[0_4px_20px_rgba(0,0,0,0.03)]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                <div className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-full bg-[#161311] text-white text-xs font-black flex items-center justify-center">
                    1
                  </span>
                  <h2 className="text-base font-bold text-neutral-900 tracking-tight">
                    Delivery Destination & Contact
                  </h2>
                </div>
                {zip.trim().length === 6 && (
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-500/20 px-3 py-1 rounded-full flex items-center gap-1.5 font-mono">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    {city ? `${city}${state ? `, ${state}` : ''}` : 'PIN Verified'}
                  </span>
                )}
              </div>

              {hasSavedAddress && (
                <div className="mb-5 p-3.5 rounded-xl bg-neutral-50 border border-black/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                  <div className="flex items-center gap-2.5">
                    <div>
                      <span className="font-bold text-neutral-900">Saved address auto-filled:</span>{' '}
                      <span className="text-neutral-700">
                        {flatHouse ? `${flatHouse}, ${areaStreet}` : address} — {city}, {state} ({zip})
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFlatHouse('');
                      setAreaStreet('');
                      setLandmark('');
                      setAddress('');
                      setCity('');
                      setState('');
                      setZip('');
                      setPincodeInfo(null);
                      setHasSavedAddress(false);
                    }}
                    className="text-[#FF4D24] hover:underline font-bold text-xs whitespace-nowrap self-end sm:self-auto cursor-pointer"
                  >
                    + Use Different Address
                  </button>
                </div>
              )}

              <div className="flex flex-col gap-3.5">
                {/* Email */}
                <div>
                  <label className="block text-xs font-bold text-neutral-800 mb-1">
                    Email Address <span className="text-neutral-400 font-normal text-[11px]">(for tracking updates &amp; invoice)</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-black/10 bg-neutral-50/50 text-neutral-900 outline-none focus:border-[#FF4D24] focus:bg-white focus:ring-2 focus:ring-[#FF4D24]/10 transition-all placeholder:text-neutral-400"
                  />
                </div>

                {/* Contact Row: Full Name & Mobile */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-neutral-800 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-black/10 bg-neutral-50/50 text-neutral-900 outline-none focus:border-[#FF4D24] focus:bg-white focus:ring-2 focus:ring-[#FF4D24]/10 transition-all placeholder:text-neutral-400"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-neutral-800">
                        Mobile Number
                      </label>
                      <span className="text-[10px] text-emerald-700 font-semibold font-mono">
                        WhatsApp Alerts
                      </span>
                    </div>
                    <div className="flex rounded-xl border border-black/10 bg-neutral-50/50 overflow-hidden focus-within:border-[#FF4D24] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#FF4D24]/10 transition-all">
                      <span className="inline-flex items-center px-2.5 bg-neutral-100 text-neutral-700 text-xs font-mono font-bold border-r border-black/10 select-none">
                        +91
                      </span>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, '');
                          setPhone(digits.length > 10 ? digits.slice(-10) : digits);
                        }}
                        placeholder="98765 43210"
                        maxLength={16}
                        className="w-full px-3 py-2.5 text-sm bg-transparent text-neutral-900 outline-none placeholder:text-neutral-400"
                      />
                    </div>
                  </div>
                </div>

                {/* PIN Code Lookup Row (Positioned early so city & state auto-fill!) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-neutral-800">
                        {market === 'IN' ? '6-Digit PIN Code' : 'Postal / ZIP Code'}
                      </label>
                      {pincodeLoading && (
                        <span className="text-[10px] text-[#FF4D24] font-medium animate-pulse flex items-center gap-1">
                          Checking...
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        required
                        value={zip}
                        onChange={(e) => {
                          const val = e.target.value.replace(/\D/g, '').slice(0, 6);
                          setZip(val);
                          if (pincodeTimerRef.current) clearTimeout(pincodeTimerRef.current);
                          if (val.length === 6) {
                            if (!/^[1-9][0-9]{5}$/.test(val)) {
                              setPincodeInfo({ city: '', state: '', valid: false, error: 'PIN must start with 1-9' });
                            } else {
                              pincodeTimerRef.current = setTimeout(() => {
                                lookupPincode(val);
                              }, 300);
                            }
                          } else {
                            setPincodeInfo(null);
                          }
                        }}
                        placeholder={market === 'IN' ? 'e.g. 560001' : 'e.g. 10001'}
                        maxLength={6}
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-black/10 bg-neutral-50/50 text-neutral-900 font-mono tracking-wider outline-none focus:border-[#FF4D24] focus:bg-white focus:ring-2 focus:ring-[#FF4D24]/10 transition-all placeholder:text-neutral-400"
                      />
                      {zip.length === 6 && !pincodeLoading && (
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] font-bold">
                          ✓
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col justify-end pt-0 sm:pt-6">
                    {pincodeLoading ? (
                      <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-900 text-xs flex items-center gap-2">
                        <span className="w-3 h-3 border-2 border-amber-600 border-t-transparent rounded-full animate-spin shrink-0" />
                        <span className="text-[11px] font-semibold">Verifying Postal Hub…</span>
                      </div>
                    ) : pincodeInfo?.valid && pincodeInfo.city ? (
                      <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-500/30 text-emerald-900 text-xs flex items-center gap-1.5 font-bold">
                        <span>🟢</span>
                        <span className="text-[11px]">Tracked Air to {pincodeInfo.city}, {pincodeInfo.state}</span>
                      </div>
                    ) : pincodeInfo && !pincodeInfo.valid ? (
                      <div className="p-2 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs">
                        <span className="text-[11px] font-bold">⚠️ {pincodeInfo.error || 'PIN code not recognized'}</span>
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Structured Address: Flat / House No. & Building */}
                <div>
                  <label className="block text-xs font-bold text-neutral-800 mb-1">
                    House / Flat No., Floor &amp; Building
                  </label>
                  <input
                    type="text"
                    required
                    value={flatHouse}
                    onChange={(e) => setFlatHouse(e.target.value)}
                    placeholder="e.g. Flat 402, Sunshine Heights, 4th Floor"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-black/10 bg-neutral-50/50 text-neutral-900 outline-none focus:border-[#FF4D24] focus:bg-white focus:ring-2 focus:ring-[#FF4D24]/10 transition-all placeholder:text-neutral-400"
                  />
                </div>

                {/* Structured Address: Street / Area / Sector */}
                <div>
                  <label className="block text-xs font-bold text-neutral-800 mb-1">
                    Street, Area &amp; Locality
                  </label>
                  <input
                    type="text"
                    required
                    value={areaStreet}
                    onChange={(e) => setAreaStreet(e.target.value)}
                    placeholder="e.g. 12th Main Road, Indiranagar"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-black/10 bg-neutral-50/50 text-neutral-900 outline-none focus:border-[#FF4D24] focus:bg-white focus:ring-2 focus:ring-[#FF4D24]/10 transition-all placeholder:text-neutral-400"
                  />
                </div>

                {/* Landmark */}
                <div>
                  <label className="block text-xs font-bold text-neutral-800 mb-1">
                    Landmark <span className="text-neutral-400 font-normal text-[11px]">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={landmark}
                    onChange={(e) => setLandmark(e.target.value)}
                    placeholder="e.g. Near Metro Station / Opp. SBI Bank"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-black/10 bg-neutral-50/50 text-neutral-900 outline-none focus:border-[#FF4D24] focus:bg-white focus:ring-2 focus:ring-[#FF4D24]/10 transition-all placeholder:text-neutral-400"
                  />
                </div>

                {/* City & State (Auto-filled from PIN with matching validation) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-neutral-800 mb-1">
                      City
                    </label>
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Bengaluru"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-black/10 bg-neutral-50/50 text-neutral-900 outline-none focus:border-[#FF4D24] focus:bg-white focus:ring-2 focus:ring-[#FF4D24]/10 transition-all placeholder:text-neutral-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-neutral-800 mb-1">
                      State
                    </label>
                    <select
                      required
                      value={state}
                      onChange={(e) => setState(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-black/10 bg-neutral-50/50 text-neutral-900 outline-none focus:border-[#FF4D24] focus:bg-white focus:ring-2 focus:ring-[#FF4D24]/10 transition-all cursor-pointer"
                    >
                      <option value="">Select State</option>
                      {INDIAN_STATES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Address Type Tagging */}
                <div className="flex items-center gap-2.5 pt-1">
                  <span className="text-xs font-bold text-neutral-700">Type:</span>
                  <div className="inline-flex gap-1 bg-neutral-100 p-1 rounded-xl">
                    {[
                      { id: 'home', label: '🏠 Home' },
                      { id: 'office', label: '🏢 Work' },
                      { id: 'other', label: '📍 Other' },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setAddressType(t.id as any)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border-none ${
                          addressType === t.id
                            ? 'bg-white text-neutral-950 shadow-xs'
                            : 'bg-transparent text-neutral-600 hover:text-black'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Anti-Bot Honeypot */}
                <input
                  type="text"
                  name="_hp_company"
                  value={hpCompany}
                  onChange={(e) => setHpCompany(e.target.value)}
                  style={{ display: 'none', position: 'absolute', left: '-9999px', opacity: 0 }}
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                />
              </div>
            </div>

            {/* Step 2: Payment Method */}
            <div className="rounded-[1.75rem] bg-white border border-black/[0.06] p-6 md:p-8 shadow-[0_4px_20px_rgba(0,0,0,0.03)]">
              <div className="flex items-center gap-2.5 mb-5">
                <span className="w-7 h-7 rounded-full bg-[#161311] text-white text-xs font-black flex items-center justify-center">
                  2
                </span>
                <h2 className="text-base font-bold text-neutral-900 tracking-tight">
                  Payment Method
                </h2>
              </div>

              <div className="flex flex-col gap-3">
                {/* Option 1: Instant Online (UPI/Cards) */}
                <label
                  onClick={() => handleSelectPaymentMethod('online')}
                  className={`flex items-start gap-3.5 p-4 rounded-2xl border cursor-pointer transition-all ${
                    paymentMethod === 'online'
                      ? 'border-[#FF4D24] bg-amber-500/[0.04] ring-1 ring-[#FF4D24]/20'
                      : 'border-black/10 hover:border-black/20 bg-white'
                  }`}
                >
                  <input
                    type="radio"
                    name="payment"
                    checked={paymentMethod === 'online'}
                    onChange={() => handleSelectPaymentMethod('online')}
                    className="mt-1 accent-[#FF4D24]"
                  />
                  <div className="flex-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-bold text-sm text-neutral-900">
                        Online Payment (UPI, Cards, NetBanking)
                      </span>
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 border border-emerald-500/20">
                        Fastest • Priority Dispatch
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500 mt-1">
                      Instant 1-click payment via Google Pay, PhonePe, Paytm, Cards &amp; NetBanking.
                    </p>
                    <div className="mt-2 text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200/60 inline-flex items-center gap-1.5 flex-wrap">
                      <span>⚡</span>
                      <span>Zero Gateway Convenience Fees • Insured Priority Air Dispatch</span>
                    </div>
                  </div>
                </label>

                {/* Option 2: ₹100 Partial COD (Advance Booking) */}
                {isAboveCodThreshold ? (
                  <div className="p-4 rounded-xl border border-dashed border-amber-300 bg-amber-500/[0.04]">
                    <div className="flex items-start gap-3">
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-sm text-neutral-800">
                            Partial COD (Capped at ₹2,999)
                          </span>
                          <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-900 border border-amber-500/30">
                            High-Value Order Protection
                          </span>
                        </div>
                        <p className="text-xs text-neutral-600 mt-1.5 leading-relaxed">
                          To protect against courier transit damages and guarantee insured air delivery, orders of <b>₹3,000 and above</b> require Instant Online Payment (UPI / Cards). Enjoy <b>zero COD fees</b>, <b>shipping included</b>, and priority domestic tracking.
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <label
                    onClick={() => handleSelectPaymentMethod('cod')}
                    className={`flex items-start gap-3.5 p-4 rounded-2xl border cursor-pointer transition-all ${
                      paymentMethod === 'cod'
                        ? 'border-[#FF4D24] bg-amber-500/[0.04] ring-1 ring-[#FF4D24]/20'
                        : 'border-black/10 hover:border-black/20 bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="payment"
                      checked={paymentMethod === 'cod'}
                      onChange={() => handleSelectPaymentMethod('cod')}
                      className="mt-1 accent-[#FF4D24]"
                    />
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm text-neutral-900">
                          Cash on Delivery (₹100 Advance Booking)
                        </span>
                        {market === 'IN' && (
                          <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">₹0 COD Handling Fee</span>
                        )}
                      </div>
                      <p className="text-xs text-neutral-500 mt-1">
                        Pay ₹100 online now via UPI to verify intent &amp; book fulfillment. Pay remaining balance at doorstep upon delivery.
                      </p>
                      <div className="mt-2 text-[11px] font-medium text-neutral-700 bg-neutral-100 px-2.5 py-1 rounded-lg border border-black/[0.08] flex items-center justify-between">
                        <span>Due Now: <b className="text-neutral-900 font-bold">₹100</b></span>
                        <span className="text-neutral-300">•</span>
                        <span>Pay at Doorstep: <b className="text-emerald-700 font-bold">₹{Math.max(0, Math.round(total - 100)).toLocaleString('en-IN')}</b></span>
                      </div>

                      {/* Transparent Reason for ₹100 Advance */}
                      <div className="mt-2.5 p-3 rounded-xl bg-amber-500/[0.07] border border-amber-500/20 text-xs">
                        <div className="flex items-center gap-1.5 font-bold text-neutral-900 mb-1.5">
                          <span className="text-[#FF4D24]">💡</span>
                          <span>Why do we collect a ₹100 booking advance for COD?</span>
                        </div>
                        <ul className="space-y-1 text-[11px] text-neutral-700 list-none pl-0">
                          <li className="flex items-start gap-1.5">
                            <span className="text-emerald-600 font-bold shrink-0">✓</span>
                            <span><strong>Zero Courier Transit Fraud:</strong> Confirms genuine delivery intent and verified shipping address to eliminate fake/unreachable orders.</span>
                          </li>
                          <li className="flex items-start gap-1.5">
                            <span className="text-emerald-600 font-bold shrink-0">✓</span>
                            <span><strong>Atelier Reservation &amp; Express AWB:</strong> Immediately reserves your custom piece at our domestic maker atelier and issues your insured BlueDart/Delhivery air waybill.</span>
                          </li>
                          <li className="flex items-start gap-1.5">
                            <span className="text-emerald-600 font-bold shrink-0">✓</span>
                            <span><strong>100% Credited to Your Order:</strong> The ₹100 is deducted upfront from your total. You only pay the balance of <strong>₹{Math.max(0, Math.round(total - 100)).toLocaleString('en-IN')}</strong> at doorstep delivery (₹0 COD fee).</span>
                          </li>
                          <li className="flex items-start gap-1.5">
                            <span className="text-emerald-600 font-bold shrink-0">✓</span>
                            <span><strong>Zero-Risk Guarantee:</strong> 100% refundable if canceled prior to airway dispatch or in the event of non-delivery.</span>
                          </li>
                        </ul>
                      </div>
                    </div>
                  </label>
                )}
              </div>

              {/* Error box */}
              {error && (
                <div className="mt-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                  <div className="flex items-center gap-2">
                    <span>⚠️</span>
                    <span>{error}</span>
                  </div>
                  {paymentMethod === 'online' && !isAboveCodThreshold && /payment|gateway|declined|cancelled|failed|unsuccessful/i.test(error) && !/verification code|cod|address|phone|email|pin|name|empty/i.test(error) && (
                    <button
                      type="button"
                      onClick={() => handleSelectPaymentMethod('cod')}
                      className="mt-2.5 w-full py-2 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-xs border-none"
                    >
                      <span>📦</span> Switch to Cash on Delivery (COD) &amp; Complete Order
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: Order Summary & Action (5 cols) */}
          <div className="lg:col-span-5 flex flex-col gap-6 lg:sticky lg:top-24">
            <div className="rounded-[1.75rem] bg-[#161311] text-white p-6 md:p-8 shadow-2xl border border-white/10">
              <div className="flex items-center justify-between pb-4 border-b border-white/10 mb-4">
                <h3 className="font-bold text-base text-white">Your Order Summary</h3>
                <span className="text-xs font-medium text-neutral-400">
                  {detailed.length} item{detailed.length === 1 ? '' : 's'}
                </span>
              </div>

              {/* Items List */}
              <div className="flex flex-col gap-3 max-h-64 overflow-y-auto no-scrollbar mb-4">
                {detailed.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.04] border border-white/[0.06]"
                  >
                    <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center text-xl shrink-0 overflow-hidden relative">
                      {(d.imageUrl || d.product.image_url) ? (
                        <Image
                          src={(d.imageUrl || d.product.image_url)!}
                          alt={d.product.title}
                          fill
                          className="object-cover"
                        />
                      ) : (
                        <span>{d.product.emoji}</span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className="block font-bold text-xs text-white truncate">
                        {cleanBrandTitle(d.product.title)}
                      </span>
                      {(d.size || (d as any).color || d.phoneModel || d.customText) && (
                        <div className="flex flex-wrap gap-1 mt-0.5 mb-0.5 text-[10px]">
                          {(d as any).color && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 text-neutral-200 border border-white/15 font-semibold">
                              <span className="w-2 h-2 rounded-full border border-white/20" style={{ backgroundColor: (d as any).color.toLowerCase() === 'white' ? '#FFFFFF' : (d as any).color.toLowerCase() === 'black' ? '#111111' : (d as any).color.toLowerCase().includes('navy') ? '#1E293B' : (d as any).color.toLowerCase().includes('grey') ? '#9CA3AF' : (d as any).color.toLowerCase().includes('red') ? '#DC2626' : (d as any).color.toLowerCase().includes('blue') ? '#2563EB' : (d as any).color.toLowerCase().includes('green') ? '#15803D' : '#888888' }} />
                              Color: {(d as any).color}
                            </span>
                          )}
                          {d.size && (
                            <span className="px-1.5 py-0.5 rounded bg-white/10 text-neutral-200 border border-white/15 font-semibold">
                              Size: {d.size}{SIZE_CHEST_MAP[d.size] ? ` (${SIZE_CHEST_MAP[d.size]})` : ''}
                            </span>
                          )}
                          {d.phoneModel && (
                            <span className="px-1.5 py-0.5 rounded bg-white/10 text-neutral-300 border border-white/15">
                              {d.phoneModel}
                            </span>
                          )}
                          {d.customText && (
                            <span className="px-1.5 py-0.5 rounded bg-[#FF4D24]/20 text-[#FF4D24] border border-[#FF4D24]/30 font-semibold">
                              &quot;{d.customText}&quot; {d.customPlacement ? `(${d.customPlacement})` : ''}
                            </span>
                          )}
                          {((d as any).customImageName || (d as any).customImage) && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-semibold">
                              Artwork: {(d as any).customImageName || 'Attached'} {d.customPlacement ? `(${d.customPlacement})` : ''}
                            </span>
                          )}
                        </div>
                      )}
                      <span className="text-[11px] text-neutral-400">
                        Qty: {d.qty} × {formatCheckoutPrice(getProductItemPrice(d.product))}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => setQty(d.id, Math.max(1, d.qty - 1))}
                        className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 text-white border-none flex items-center justify-center cursor-pointer text-xs"
                      >
                        −
                      </button>
                      <span className="text-xs font-bold w-4 text-center">{d.qty}</span>
                      <button
                        onClick={() => setQty(d.id, d.qty + 1)}
                        className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 text-white border-none flex items-center justify-center cursor-pointer text-xs"
                      >
                        +
                      </button>
                      <button
                        onClick={() => remove(d.id)}
                        className="text-[11px] text-neutral-500 hover:text-rose-400 border-none bg-transparent cursor-pointer ml-1"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Returning Customer Notice */}
              {!isFirstOrder && (
                <div className="mb-3 p-3 rounded-xl bg-white/[0.04] border border-white/10 text-neutral-300 text-xs space-y-1">
                  <div className="font-bold flex items-center justify-between text-white">
                    <span className="flex items-center gap-1.5">
                      <span>👑</span>
                      <span>Returning Collector Status</span>
                    </span>
                    <span className="text-[10px] font-mono uppercase bg-[#FF4D24]/20 text-[#FF4D24] px-2 py-0.5 rounded font-black border border-[#FF4D24]/40">
                      2nd+ Drop
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-400 leading-relaxed">
                    First-Order privilege already claimed on your account. Paste your <strong>₹70</strong> or <strong>₹130 Gift Voucher</strong> below to apply your repeat credit!
                  </p>
                </div>
              )}

              {/* Promo Code Input */}
              <div className="flex items-center gap-2 mb-2.5">
                <input
                  type="text"
                  value={coupon}
                  onChange={(e) => setCoupon(e.target.value)}
                  placeholder={!isFirstOrder ? "Paste gift voucher (e.g. RE-GIFT-...)" : "Discount code (e.g. FIRST50)"}
                  className="flex-1 px-3 py-2 text-xs rounded-xl bg-white/[0.06] border border-white/10 text-white outline-none focus:border-[#FF4D24] uppercase placeholder:normal-case placeholder:text-neutral-500"
                />
                <button
                  type="button"
                  onClick={() => applyCoupon()}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white/15 text-white hover:bg-white/25 active:scale-95 transition-all border-none cursor-pointer"
                >
                  Apply
                </button>
              </div>

              {/* 1-Tap Eligible Privilege Pills */}
              {!hasBundle && ((isFirstOrder && subtotal >= 669) || subtotal >= 1499 || (subtotal >= 1349 && totalQty >= 2)) && (
                <div className="flex flex-wrap items-center gap-1.5 mb-4 pb-4 border-b border-white/10">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 mr-1">Available:</span>
                  {isFirstOrder && subtotal >= 669 && (
                    <button
                      type="button"
                      onClick={() => applyCoupon('FIRST50')}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer border ${
                        appliedCouponCode === 'FIRST50'
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                          : 'bg-white/[0.06] border-white/10 text-neutral-200 hover:border-[#FF4D24]/60'
                      }`}
                    >
                      {appliedCouponCode === 'FIRST50' ? '✓ FIRST50' : 'FIRST50 (₹50 OFF)'}
                    </button>
                  )}
                  {subtotal >= 1499 && (
                    <button
                      type="button"
                      onClick={() => applyCoupon('DUO99')}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer border ${
                        appliedCouponCode === 'DUO99'
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                          : 'bg-white/[0.06] border-white/10 text-neutral-200 hover:border-[#FF4D24]/60'
                      }`}
                    >
                      {appliedCouponCode === 'DUO99' ? '✓ DUO99' : 'DUO99 (₹99 OFF)'}
                    </button>
                  )}
                  {subtotal >= 1349 && totalQty >= 2 && (
                    <button
                      type="button"
                      onClick={() => applyCoupon('EMBERARCHIVE')}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer border ${
                        appliedCouponCode === 'EMBERARCHIVE'
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                          : 'bg-white/[0.06] border-white/10 text-neutral-200 hover:border-[#FF4D24]/60'
                      }`}
                    >
                      {appliedCouponCode === 'EMBERARCHIVE' ? '✓ EMBERARCHIVE' : 'EMBERARCHIVE (₹100 OFF)'}
                    </button>
                  )}
                </div>
              )}
              {(hasBundle || !((isFirstOrder && subtotal >= 669) || subtotal >= 1499 || (subtotal >= 1349 && totalQty >= 2))) && (
                <div className="mb-4 pb-2 border-b border-white/10" />
              )}

              {/* Financial Breakdown */}
              <div className="flex flex-col gap-2 text-xs text-neutral-300 pb-4 border-b border-white/10 mb-4">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="font-semibold text-white">{formatCheckoutPrice(subtotal)}</span>
                </div>
                {isFirstOrder && autoTierSavings > 0 && (
                  <div className="flex justify-between text-emerald-400 font-semibold">
                    <span>First-Order Privilege ({subtotal >= 2000 ? 'Cart ₹2,000+' : 'Cart ₹1,000+'})</span>
                    <span className="font-bold">−{formatCheckoutPrice(autoTierSavings)}</span>
                  </div>
                )}
                {effectiveCouponDiscount > 0 && (
                  <div className="flex justify-between text-emerald-400 font-semibold">
                    <span>
                      {appliedCouponLabel || `Voucher (${appliedCouponCode})`}
                      {effectiveCouponDiscount < discount ? ' (Max 14% Promo Cap)' : ''}
                    </span>
                    <span className="font-bold">−{formatCheckoutPrice(effectiveCouponDiscount)}</span>
                  </div>
                )}
                {!isFirstOrder && discount === 0 && (
                  <div className="text-[11px] text-amber-400/90 bg-amber-400/[0.08] p-2 rounded-lg border border-amber-400/20">
                    💡 <strong>Have a repeat drop voucher?</strong> Enter your <code>RE-GIFT-</code> code above to deduct ₹70 or ₹130!
                  </div>
                )}
                <div className="flex justify-between text-neutral-300">
                    <span>Doorstep COD Fee</span>
                    <span className="font-bold text-emerald-400">WAIVED (₹0)</span>
                  </div>
                <div className="flex justify-between">
                  <span>Pan-India Courier Dispatch</span>
                  <span className="font-bold text-emerald-400 flex items-center gap-1">
                    INCLUDED (₹0 Extra)
                  </span>
                </div>
                {paymentMethod === 'cod' && (
                  <div className="pt-2 border-t border-white/10 space-y-1">
                    <div className="flex justify-between text-amber-300 font-bold">
                      <span>Advance Due Now (Online UPI)</span>
                      <span>₹100</span>
                    </div>
                    <div className="flex justify-between text-emerald-400 font-bold">
                      <span>Collectible at Doorstep (COD)</span>
                      <span>₹{Math.max(0, Math.round(total - 100)).toLocaleString('en-IN')}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Total Row */}
              <div className="flex items-baseline justify-between mb-6">
                <div>
                  <span className="block text-xs uppercase tracking-wider text-neutral-400 font-bold">
                    Total Amount
                  </span>
                  <span className="text-[10px] text-neutral-500">Includes all taxes & duties</span>
                </div>
                <span className="text-2xl font-black tracking-tight text-white">
                  {formatCheckoutPrice(total)}
                </span>
              </div>

              {/* Error Box above Place Order button */}
              {error && (
                <div className="mb-4 p-3.5 rounded-2xl bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs font-bold">
                  <div className="flex items-center gap-2">
                    <span>⚠️</span>
                    <span>{error}</span>
                  </div>
                  {paymentMethod === 'online' && !isAboveCodThreshold && /payment|gateway|declined|cancelled|failed|unsuccessful/i.test(error) && !/verification code|cod|address|phone|email|pin|name|empty/i.test(error) && (
                    <button
                      type="button"
                      onClick={() => handleSelectPaymentMethod('cod')}
                      className="mt-2.5 w-full py-2 px-3 rounded-xl bg-white text-rose-950 text-[11px] font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-sm border-none"
                    >
                      <span>📦</span> Switch to Cash on Delivery (COD) &amp; Place Order
                    </button>
                  )}
                </div>
              )}

              {/* Partial COD Intent Banner */}
              {paymentMethod === 'cod' && (
                <div className="mb-4 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-left transition-all space-y-2">
                  <div className="flex items-center justify-between text-amber-300 font-bold text-xs flex-wrap gap-1">
                    <span className="flex items-center gap-1.5">
                      <span>⚡</span>
                      <span>₹100 Online Advance Booking • Balance on Delivery</span>
                    </span>
                    <span className="text-[10px] text-emerald-400 bg-emerald-500/20 px-2 py-0.5 rounded-full border border-emerald-500/30 font-black">
                      100% Credited to Total
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-300 leading-relaxed">
                    Pay ₹100 now via UPI to verify shipping intent and reserve your piece. The remaining balance of <b className="text-white">₹{Math.max(0, Math.round(total - 100)).toLocaleString('en-IN')}</b> is collected at your doorstep upon delivery (₹0 COD fee).
                  </p>
                  <div className="pt-2 border-t border-amber-500/20 text-[10.5px] text-amber-200/90 flex flex-col gap-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-emerald-400 font-bold">✓</span>
                      <span><strong>Why ₹100 advance?</strong> Confirms authentic intent, prevents courier transit waste, and locks factory production.</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-emerald-400 font-bold">✓</span>
                      <span><strong>Zero-Risk Guarantee:</strong> 100% refundable if canceled prior to airway dispatch.</span>
                    </div>
                  </div>
                </div>
              )}

              {/* High-Converting Executive Checkout Button */}
              <button
                onClick={pay}
                disabled={loading || processing || detailed.length === 0}
                className="w-full py-4 rounded-full font-black text-sm tracking-tight border-none cursor-pointer text-white bg-gradient-to-r from-[#FF4D24] via-[#FF6B35] to-[#FF9900] shadow-[0_12px_36px_rgba(255,77,36,0.45)] hover:shadow-[0_16px_44px_rgba(255,77,36,0.6)] hover:brightness-105 active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading || processing ? (
                  <>
                    <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                    <span>{paymentMethod === 'cod' ? 'Confirming COD Order…' : 'Processing Order…'}</span>
                  </>
                ) : detailed.length === 0 ? (
                  <span>Bag is Empty</span>
                ) : paymentMethod === 'cod' ? (
                  <>
                    <span>Pay ₹100 Advance &amp; Book COD</span>
                    <span>• ₹{Math.max(0, Math.round(total - 100)).toLocaleString('en-IN')} Doorstep</span>
                  </>
                ) : (
                  <>
                    <span>Pay with UPI / Cards</span>
                    <span>• {formatCheckoutPrice(total)}</span>
                  </>
                )}
              </button>

              {/* Trust & Guarantee strip */}
              <div className="mt-4 pt-4 border-t border-white/10 flex flex-col gap-2 text-center text-[11px] text-neutral-400">
                <div className="flex items-center justify-center gap-3 text-neutral-300 font-medium">
                  <span>100% Secure Checkout</span>
                  <span>•</span>
                  <span>7-Day Defect Shield</span>
                  <span>•</span>
                  <span>Est. 5–8 Business Days</span>
                </div>
                <p className="text-[10px] text-neutral-500">
                  Instant order confirmation & tracking details sent to your email.
                </p>
                <p className="text-[10px] text-neutral-400">
                  By placing your order, you agree to our{' '}
                  <Link href="/terms" className="text-neutral-300 underline hover:text-white">Terms</Link> &{' '}
                  <Link href="/privacy" className="text-neutral-300 underline hover:text-white">Privacy Policy</Link>{' '}
                  (in compliance with India&apos;s DPDP Act, 2023).
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Explicit Partial COD Advance Booking Modal */}
      {showCodConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-md rounded-3xl bg-white border border-black/10 p-6 md:p-7 shadow-2xl space-y-4 text-left">
            <div className="flex items-center justify-between pb-3 border-b border-black/5">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-neutral-900 text-white flex items-center justify-center text-xs font-mono font-bold">
                  COD
                </span>
                <h3 className="text-base font-bold text-neutral-900">
                  Confirm Partial COD Booking
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCodConfirmModal(false)}
                className="w-7 h-7 rounded-full bg-neutral-100 hover:bg-neutral-200 text-neutral-600 border-none flex items-center justify-center cursor-pointer text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 leading-relaxed space-y-2">
                <p className="font-bold text-amber-900 mb-1">
                  ⚡ Pay ₹100 Advance Now • ₹{Math.max(0, Math.round(total - 100)).toLocaleString('en-IN')} on Doorstep
                </p>
                <p className="text-[11px] text-amber-800">
                  To verify shipping intent and issue your insured airway bill, pay a ₹100 booking advance via UPI/Card. The remaining balance of ₹{Math.max(0, Math.round(total - 100)).toLocaleString('en-IN')} is collected at your doorstep upon delivery (₹0 COD fee).
                </p>
                <div className="pt-2 border-t border-amber-200/80 text-[10.5px] text-amber-900 space-y-1">
                  <div className="font-bold text-amber-950">Why do we take this ₹100 advance?</div>
                  <div className="flex items-start gap-1.5">
                    <span className="text-emerald-700 font-bold shrink-0">✓</span>
                    <span><strong>Address &amp; Intent Verification:</strong> Eliminates fake orders and protects our courier network.</span>
                  </div>
                  <div className="flex items-start gap-1.5">
                    <span className="text-emerald-700 font-bold shrink-0">✓</span>
                    <span><strong>100% Deducted from Total:</strong> Fully credited to your bill—you only pay the balance at your doorstep.</span>
                  </div>
                  <div className="flex items-start gap-1.5">
                    <span className="text-emerald-700 font-bold shrink-0">✓</span>
                    <span><strong>Zero-Risk Guarantee:</strong> 100% refundable if canceled before airway dispatch.</span>
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-neutral-50 border border-black/5 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-neutral-500 font-medium">Customer:</span>
                  <span className="font-bold text-neutral-900">{name.trim()}</span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-neutral-500 font-medium">Phone:</span>
                  <span className="font-mono font-bold text-neutral-900">+91 {phone.replace(/\D/g, '').slice(-10)}</span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-neutral-500 font-medium">Destination:</span>
                  <span className="font-bold text-neutral-900">{city}, {state} ({zip})</span>
                </div>
                <div className="flex items-center justify-between text-[11px] pt-1 border-t border-black/5">
                  <span className="text-neutral-500 font-medium">Advance Due Now:</span>
                  <span className="font-extrabold text-[#FF4D24]">₹100 (Online UPI)</span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-neutral-500 font-medium">Balance at Doorstep:</span>
                  <span className="font-bold text-emerald-700">₹{Math.max(0, Math.round(total - 100)).toLocaleString('en-IN')} (Cash/UPI)</span>
                </div>
              </div>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center gap-2.5">
              <button
                type="button"
                disabled={loading || processing}
                onClick={() => setShowCodConfirmModal(false)}
                className="w-full sm:w-1/2 py-3 rounded-full bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-xs font-bold border-none cursor-pointer transition-all text-center"
              >
                ← Edit Address
              </button>
              <button
                type="button"
                disabled={loading || processing}
                onClick={executePartialCodPayment}
                className="w-full sm:w-1/2 py-3 rounded-lg btn-ember text-white text-xs font-bold uppercase tracking-wider border-none shadow-md cursor-pointer transition-all flex items-center justify-center gap-1.5"
              >
                {loading || processing ? (
                  <>
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                    <span>Opening UPI…</span>
                  </>
                ) : (
                  <>
                    <span>Pay ₹100 Advance ➔</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Mobile Sticky Floating Checkout Bar */}
      {detailed.length > 0 && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-black/10 px-4 py-2.5 flex items-center justify-between gap-3 shadow-[0_-6px_25px_rgba(0,0,0,0.12)]">
          <div className="min-w-0">
            <span className="block text-[10px] text-neutral-500 font-bold uppercase tracking-wider">Total</span>
            <span className="text-base font-black text-neutral-900 leading-tight">
              {formatCheckoutPrice(total)}
            </span>
          </div>
          <button
            type="button"
            onClick={pay}
            disabled={loading || processing}
            className="px-6 py-2.5 rounded-full font-black text-xs uppercase tracking-wider text-white bg-gradient-to-r from-[#FF4D24] to-[#FF6B35] shadow-md active:scale-95 transition-all border-none cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
          >
            {loading || processing ? (
              <span>Processing…</span>
            ) : paymentMethod === 'cod' ? (
              <span>Pay ₹100 Advance &amp; Book COD →</span>
            ) : (
              <span>Complete Instant Payment →</span>
            )}
          </button>
        </div>
      )}
    </main>
  );
}

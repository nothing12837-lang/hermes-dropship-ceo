'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion';
import {
  ArrowUpRight,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Ruler,
  ShieldCheck,
  Shirt,
  Sparkles,
  Truck,
  X,
  Zap,
} from 'lucide-react';
import {
  cleanBrandTitle,
  computeDiscount,
  enforcePriceFloor,
  formatPrice,
  getDropThemes,
  getGarmentFabricSpecs,
  getGarmentSpecBadge,
  sortSizes,
  type Product,
} from '@/lib/data/products';
import {
  getColorHex,
  isColorLight,
  pickAvailableSize,
  resolveColorImage,
} from '@/lib/data/colors';
import { useCart } from '@/lib/store/cart';
import { useTheme } from '@/context/ThemeContext';
import { NativeModalDialog } from './NativeModalDialog';

type HeroRackFilter =
  | 'all'
  | 'animals'
  | 'riders'
  | 'nature'
  | 'memes'
  | 'dark'
  | 'tees240'
  | 'terry260'
  | 'shirts'
  | 'hoodies'
  | 'sweats'
  | 'varsity';

const HERO_FILTERS: Array<{ id: HeroRackFilter; label: string }> = [
  { id: 'all', label: 'All Drops' },
  { id: 'animals', label: 'Animals & Myth' },
  { id: 'riders', label: 'Riders & Moto' },
  { id: 'nature', label: 'Nature & Heritage' },
  { id: 'memes', label: 'Memes & Culture' },
  { id: 'dark', label: 'Dark Archive' },
  { id: 'hoodies', label: 'Hoodies' },
  { id: 'varsity', label: 'Varsity' },
  { id: 'sweats', label: 'Sweatshirts' },
  { id: 'shirts', label: 'Shirts' },
  { id: 'tees240', label: '240 GSM Tees' },
  { id: 'terry260', label: '260 GSM Terry' },
];

const STUDIO_MOODS = [
  {
    id: 'obsidian',
    label: 'Obsidian Neutral',
    hex: '#171717',
    glowLight: 'rgba(23, 23, 23, 0.08)',
    glowDark: 'rgba(255, 255, 255, 0.09)',
  },
  {
    id: 'ember',
    label: 'Ember Coral',
    hex: '#FF4D1C',
    glowLight: 'rgba(255, 77, 28, 0.16)',
    glowDark: 'rgba(255, 77, 28, 0.22)',
  },
  {
    id: 'signal',
    label: 'Signal Yellow',
    hex: '#FACC15',
    glowLight: 'rgba(250, 204, 21, 0.20)',
    glowDark: 'rgba(250, 204, 21, 0.18)',
  },
] as const;

// Shuffled editorial rack order — alternates colorways & silhouettes (Hoodie / Tee / Sweatshirt / Varsity / Shirt)
const HERO_LEAD_ORDER = [
  '32646933', // Kintsugi Wings Edition (Maroon, 240 GSM Tee Max 15x20, 9 colors!)
  '32646973', // Himalayan Peaks Sumi-e (Baby Blue, 240 GSM Summer Tee Max 15x20, 7 pastel colors!)
  '32646981', // Marwari Stallion Edition (Black, 260 GSM Terry Max 15x20, 5 colors!)
  '32646920', // Sacred Banyan Edition (Bottle Green, 260 GSM Terry Max 15x20, 5 colors!)
  '32646792', // Borrowed Time (Black, 260 GSM Terry Max 15x20, 5 colors!)
  '32643014', // Silence Sumi-e Edition (Baby Blue, 240 GSM Tee)
  '32646817', // Still Water Twin Koi (Navy Blue, 240 GSM Tee Max 15x20, 9 colors!)
  '32643060', // Chrome Metamorphosis (Maroon, 380 GSM Hoodie)
  '32646760', // True North Edition (Black, 240 GSM Tee Max 15x20, 9 colors!)
  '32646714', // Above The Tide (Navy Blue, 260 GSM Terry Max 15x20, 3 colors)
  '32643147', // Quiet Discipline (Black, 380 GSM Hoodie)
  '32611552', // Colosseum Rome (Grey Melange, 300 GSM Sweatshirt)
  '32643072', // Monsoon Flora Fig. 04 (Bottle Green, 260 GSM Terry)
  '32493938', // Unstoppable Tiger (Mustard Yellow, 380 GSM Hoodie)
  '32585584', // Monolith Wings (Black, 240 GSM Tee)
  '32643123', // Midnight Tiger (Bottle Green, 380 GSM Hoodie)
  '32585577', // Apex Motorsport (Maroon, 260 GSM Terry)
  '32608139', // Crimson Oni (Navy Blue, 320 GSM Acid Hoodie)
  '32611694', // Lion Heraldry (Bottle Green, 300 GSM Varsity)
  '32476629', // Flame Embroidered Icon (Black, 240 GSM Shirt)
  '32608173', // Midnight Koi (Maroon, 320 GSM Acid Hoodie)
  '32585570', // Chrome Lotus (Black, 380 GSM Hoodie)
  '32607990', // Imperial Crest (Black, 300 GSM Varsity)
  '32608150', // Brutalist Owl (Bottle Green, 320 GSM Acid Hoodie)
  '32585561', // Cyber Ronin (Black, 400 GSM Hoodie)
  '32608032', // Sovereign Lion Shield (300 GSM Varsity)
  '32608180', // Zenith Phoenix (Bottle Green, 240 GSM Acid Tee)
  '32611509', // Skull Heraldry (Maroon, 240 GSM Acid Tee)
  '32608189', // Shadow Wolf (Navy Blue, 240 GSM Acid Tee)
  '32611148', // 260 GSM Terry
  '32611173', // Rhino (260 GSM Terry)
  '32608231', // Kinetic Vector (260 GSM Terry)
  '32608216', // Urban Dagger (260 GSM Terry)
  '32611555', // Four Horsemen (White, 240 GSM Jersey)
  '32476620', // Not Today (260 GSM Terry)
];

// Color matching for pre-composited Qikink hanger cutouts so color swatch accuracy stays exact
const HANGER_DEFAULT_COLOR: Record<string, string> = {
  '32646981': 'Black',
  '32646973': 'Baby Blue',
  '32646933': 'Maroon',
  '32646920': 'Bottle Green',
  '32646817': 'Navy Blue',
  '32646792': 'Black',
  '32646760': 'Black',
  '32646714': 'Navy Blue',
  '32643147': 'Black',
  '32643123': 'Bottle Green',
  '32643060': 'Maroon',
  '32643072': 'Bottle Green',
  '32643014': 'Baby Blue',
  '32585584': 'Black',
  '32585577': 'Maroon',
  '32608139': 'Navy Blue',
  '32585570': 'Black',
  '32585561': 'Black',
  '32476629': 'Black',
  '32493938': 'Mustard Yellow',
  '32611552': 'Grey Melange',
  '32611694': 'Bottle Green',
};

const SIZE_MEASUREMENTS_TEE: Record<string, string> = {
  XS: 'Chest 36" · Length 26.5"',
  S: 'Chest 38" · Length 27.5"',
  M: 'Chest 40" · Length 28.5"',
  L: 'Chest 42" · Length 29.5"',
  XL: 'Chest 44" · Length 30.5"',
  XXL: 'Chest 46" · Length 31.5"',
  '2XL': 'Chest 46" · Length 31.5"',
  '3XL': 'Chest 48" · Length 32.5"',
};

const SIZE_MEASUREMENTS_OUTER: Record<string, string> = {
  XS: 'Chest 36" · Length 26"',
  S: 'Chest 38" · Length 27"',
  M: 'Chest 40" · Length 28"',
  L: 'Chest 42" · Length 29"',
  XL: 'Chest 44" · Length 30"',
  XXL: 'Chest 46" · Length 31"',
  '2XL': 'Chest 46" · Length 31"',
  '3XL': 'Chest 48" · Length 32"',
};

const FLOATING_MOTES = [
  { left: '12%', bottom: '18%', size: 4, dur: 11, delay: 0 },
  { left: '26%', bottom: '28%', size: 3, dur: 14, delay: 2.2 },
  { left: '41%', bottom: '15%', size: 5, dur: 12, delay: 4.5 },
  { left: '62%', bottom: '22%', size: 3, dur: 13, delay: 1.4 },
  { left: '78%', bottom: '16%', size: 4, dur: 15, delay: 3.6 },
  { left: '88%', bottom: '32%', size: 3, dur: 10, delay: 5.2 },
];

function circularOffset(index: number, activeIndex: number, total: number): number {
  if (total <= 1) return 0;
  let diff = index - activeIndex;
  while (diff > total / 2) diff -= total;
  while (diff < -total / 2) diff += total;
  return diff;
}

function toProductHref(p: Product): string {
  const cleanSlug = (p.slug || p.id)
    .replace(
      /^qikink-(?:t-shirts-|tops-|hoodies-|accessories-|bottomwear-|bags-|drinkware-|home-decor-|kids-clothes-|pet-products-)?/,
      'rare-ember-'
    )
    .replace(/^qikink-/, 'rare-ember-')
    .replace(/^meesho-/, '');
  return `/product/${cleanSlug}`;
}

function getPrintTechnique(p: Product): string {
  const id = `${p.qikinkClientProductId || ''} ${p.id} ${p.title}`.toLowerCase();
  if (/32476629|embroider/.test(id)) return 'High-Density Studio Embroidery';
  if (/32476280|32611555|jersey|sublimation/.test(id)) return 'Fade-Proof Sublimation Print';
  return 'Archival DTF Studio Print';
}

function matchesHeroFilter(filter: HeroRackFilter, p: Product): boolean {
  if (filter === 'all') return true;
  if (filter === 'animals' || filter === 'riders' || filter === 'nature' || filter === 'memes' || filter === 'dark') {
    return getDropThemes(p).includes(filter);
  }
  const gsm = getGarmentFabricSpecs(p).gsm;
  const text = `${p.title || ''} ${p.id || ''}`.toLowerCase();
  if (filter === 'tees240') return gsm === 240;
  if (filter === 'terry260') return gsm === 260;
  if (filter === 'shirts') return /\bshirt\b/i.test(text) && !/t-shirt|sweatshirt/i.test(text);
  if (filter === 'hoodies') return /hoodie/i.test(text);
  if (filter === 'sweats') return /sweatshirt/i.test(text);
  if (filter === 'varsity') return /varsity|jacket/i.test(text);
  return true;
}

function getHangerUrl(p: Product): string | null {
  const qid = p.qikinkClientProductId;
  if (!qid) return null;
  return `/images/rack/${qid}.webp?v=4`;
}

function getShortDisplayName(title: string): { collection: string; name: string } {
  const clean = cleanBrandTitle(title);
  if (clean.includes('—')) {
    const [prefix, ...rest] = clean.split('—');
    return { collection: prefix.trim(), name: rest.join('—').trim() };
  }
  return { collection: 'Rare Ember', name: clean };
}

function getDefaultColorForProduct(p: Product): string {
  const qid = p.qikinkClientProductId || '';
  if (qid && HANGER_DEFAULT_COLOR[qid] && p.colors?.includes(HANGER_DEFAULT_COLOR[qid])) {
    return HANGER_DEFAULT_COLOR[qid];
  }
  return p.colors?.[0] || 'Black';
}

function getWashCare(p: Product): string {
  const text = `${p.title} ${p.id}`.toLowerCase();
  if (/acid/.test(text)) {
    return 'Wash cold separately inside-out. Mild liquid detergent only; shade dry flat to preserve acid-wash tone.';
  }
  if (/embroider/.test(text)) {
    return 'Gentle cold wash inside-out. Do not iron directly over embroidery; hang or flat dry in shade.';
  }
  if (/hoodie|varsity|sweatshirt/.test(text)) {
    return 'Cold gentle wash inside-out. Do not bleach or tumble dry. Dry flat to keep collar & cuff structure crisp.';
  }
  return 'Cold machine wash inside-out with similar colors. Do not iron directly on print; dry in shade.';
}

function getFitNote(p: Product): string {
  const text = `${p.title} ${p.id}`.toLowerCase();
  if (/varsity|jacket/.test(text)) return 'Structured boxy varsity fit with raglan sleeves. Pick your regular size.';
  if (/hoodie/.test(text)) return 'Relaxed drop-shoulder winter fleece silhouette. Size up for extra drape.';
  if (/sweatshirt/.test(text)) return 'Classic boxy French terry crewneck cut. True to size.';
  if (/jersey/.test(text)) return 'Athletic oversized drop-shoulder mesh cut. Breathable and structured.';
  return 'True oversized drop-shoulder silhouette. Select your regular size for relaxed studio drape.';
}

interface HangingRackHeroProps {
  products: Product[];
}

export default function HangingRackHero({ products }: HangingRackHeroProps) {
  const router = useRouter();
  const { add } = useCart();
  const { theme } = useTheme();
  const prefersReducedMotion = useReducedMotion();
  const isDark = theme === 'dark';

  // Curate full 26-drop order with flagship silhouettes first
  const orderedProducts = useMemo(() => {
    const clean = products.map(enforcePriceFloor);
    const ranked: Product[] = [];
    for (const qid of HERO_LEAD_ORDER) {
      const found = clean.find((p) => p.qikinkClientProductId === qid || p.id.includes(qid));
      if (found && !ranked.some((r) => r.id === found.id)) ranked.push(found);
    }
    for (const p of clean) {
      if (!ranked.some((r) => r.id === p.id)) ranked.push(p);
    }
    return ranked;
  }, [products]);

  const [activeFilter, setActiveFilter] = useState<HeroRackFilter>('all');
  const filtered = useMemo(
    () => orderedProducts.filter((p) => matchesHeroFilter(activeFilter, p)),
    [orderedProducts, activeFilter]
  );

  const [activeIndex, setActiveIndex] = useState(0);
  const [swingKey, setSwingKey] = useState(0);
  const [swingDir, setSwingDir] = useState(1);
  const [activeMoodId, setActiveMoodId] = useState<string>('obsidian');
  const [selectedSizes, setSelectedSizes] = useState<Record<string, string>>({});
  const [selectedColors, setSelectedColors] = useState<Record<string, string>>({});
  const [failedHangerIds, setFailedHangerIds] = useState<Record<string, boolean>>({});
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [alertOpen, setAlertOpen] = useState(false);
  const [marqueePaused, setMarqueePaused] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [liveMsg, setLiveMsg] = useState('');
  const [isMobile, setIsMobile] = useState(false);

  // GPU-composited MotionValues: ZERO React re-renders during touch/mouse swipe!
  const dragOffset = useMotionValue(0);
  const smoothDrag = useSpring(dragOffset, { stiffness: 280, damping: 32, mass: 0.5 });
  const dragTilt = useTransform(smoothDrag, [-140, 0, 140], [5.2, 0, -5.2]);
  const watermarkDrag = useTransform(smoothDrag, (v) => v * 0.25);

  // Drop alert form state (persisted to real /api/restock Supabase route)
  const [alertContact, setAlertContact] = useState('');
  const [alertStatus, setAlertStatus] = useState<'idle' | 'submitting' | 'done' | 'error'>('idle');
  const [alertError, setAlertError] = useState('');

  const pointerStartRef = useRef<{ x: number; y: number; t: number; id: number; dragged: boolean } | null>(null);
  const lastWheelNavRef = useRef(0);
  const prevIndexRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 640);
    check();
    window.addEventListener('resize', check, { passive: true });
    return () => window.removeEventListener('resize', check);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const total = filtered.length;
  const safeIdx = Math.min(activeIndex, Math.max(0, total - 1));
  const activeProduct = filtered[safeIdx];

  const activeMood = useMemo(
    () => STUDIO_MOODS.find((m) => m.id === activeMoodId) || STUDIO_MOODS[0],
    [activeMoodId]
  );

  // Reset rack smoothly on category change
  const handleFilterChange = useCallback((next: HeroRackFilter) => {
    setActiveFilter(next);
    setActiveIndex(0);
    prevIndexRef.current = 0;
    setSwingDir(1);
    setSwingKey((k) => k + 1);
  }, []);

  const goTo = useCallback(
    (nextIdx: number) => {
      if (total <= 1) return;
      const wrapped = ((nextIdx % total) + total) % total;
      const diff = wrapped - prevIndexRef.current;
      setSwingDir(diff >= 0 ? 1 : -1);
      setSwingKey((k) => k + 1);
      prevIndexRef.current = wrapped;
      setActiveIndex(wrapped);
      const item = filtered[wrapped];
      if (item) {
        setLiveMsg(`Showing ${wrapped + 1} of ${total}: ${cleanBrandTitle(item.title)}`);
      }
    },
    [filtered, total]
  );

  const goPrev = useCallback(() => goTo(safeIdx - 1), [goTo, safeIdx]);
  const goNext = useCallback(() => goTo(safeIdx + 1), [goTo, safeIdx]);

  // Keyboard navigation when focused inside/near hero (never hijack form inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /INPUT|TEXTAREA|SELECT/.test(target.tagName)) return;
      if (quickViewProduct || alertOpen) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goPrev, goNext, quickViewProduct, alertOpen]);

  // Live 120Hz GPU-only touch/pointer drag-swipe (zero React state updates per pixel!)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerStartRef.current = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, dragged: false };
    dragOffset.set(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start || start.id !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.1) {
      start.dragged = true;
      // Soft rubber-band resistance past ±90px for organic cloth feel
      const clamped = Math.tanh(dx / 170) * 125;
      dragOffset.set(clamped);
    }
  };

  const finishPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start || start.id !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const dt = Math.max(16, performance.now() - start.t);
    const velocity = dx / dt; // px/ms
    const wasDragged = start.dragged;
    pointerStartRef.current = null;
    dragOffset.set(0);
    const isHorizontal = Math.abs(dx) > Math.abs(dy) * 1.1;
    const passedDistance = Math.abs(dx) >= 40;
    const passedFlick = Math.abs(velocity) >= 0.34 && Math.abs(dx) >= 18;
    if (isHorizontal && (passedDistance || passedFlick)) {
      if (dx < 0) goNext();
      else goPrev();
      return true;
    }
    return wasDragged;
  };

  // Smooth horizontal trackpad / mouse-wheel swipe support
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaX) > 22 && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.4) {
      const now = performance.now();
      if (now - lastWheelNavRef.current < 380) return;
      lastWheelNavRef.current = now;
      if (e.deltaX > 0) goNext();
      else goPrev();
    }
  };

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  };

  const getActiveSize = (p: Product): string => {
    const avail = sortSizes(p.sizes);
    const chosen = selectedSizes[p.id];
    return pickAvailableSize(chosen, avail, 'L');
  };

  const getActiveColor = (p: Product): string => {
    const chosen = selectedColors[p.id];
    if (chosen && p.colors?.includes(chosen)) return chosen;
    return getDefaultColorForProduct(p);
  };

  const isViewingDefaultHanger = (p: Product): boolean => {
    const qid = p.qikinkClientProductId || '';
    if (!qid || failedHangerIds[qid]) return false;
    const currentColor = getActiveColor(p);
    const hangerColor = getDefaultColorForProduct(p);
    return currentColor === hangerColor;
  };

  const handleAddToCart = (p: Product, openCheckout = false) => {
    const size = getActiveSize(p);
    const color = getActiveColor(p);
    const imgUrl =
      resolveColorImage(p, color) ||
      p.image_url ||
      getHangerUrl(p) ||
      undefined;
    const floored = enforcePriceFloor(p);
    const priceVal = floored.price_inr || floored.price;

    add(floored.id, 1, {
      title: cleanBrandTitle(floored.title),
      price: priceVal,
      price_inr: priceVal,
      size,
      color,
      imageUrl: imgUrl,
    });

    if (openCheckout) {
      router.push('/checkout');
    } else {
      showToast(`Added ${getShortDisplayName(floored.title).name} (${size} · ${color}) to Bag`);
    }
  };

  const handleDropAlertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = alertContact.trim();
    if (!cleaned || cleaned.length < 5) {
      setAlertError('Enter a valid email or 10-digit mobile number.');
      return;
    }
    setAlertStatus('submitting');
    setAlertError('');
    try {
      const res = await fetch('/api/restock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_id: activeProduct?.id || 'archive-01-drop-alert',
          contact: cleaned,
        }),
      });
      if (!res.ok) throw new Error('Request failed');
      setAlertStatus('done');
    } catch {
      setAlertStatus('error');
      setAlertError('Could not save right now. Please try again in a moment.');
    }
  };

  if (!activeProduct) return null;

  const activeSpecs = getGarmentFabricSpecs(activeProduct);
  const activeBadge = getGarmentSpecBadge(activeProduct);
  const activePrice = activeProduct.price_inr || activeProduct.price;
  const activeCompare = activeProduct.compareAtPrice || activeProduct.compare_at_price;
  const activeDiscount = computeDiscount(activePrice, activeCompare, activePrice);
  const activeSizes = sortSizes(activeProduct.sizes);
  const activeSize = getActiveSize(activeProduct);
  const activeColors = activeProduct.colors || [];
  const activeColor = getActiveColor(activeProduct);
  const activeShort = getShortDisplayName(activeProduct.title);
  const activeIsOuter = activeSpecs.gsm >= 300 || /hoodie|varsity|sweatshirt/i.test(activeProduct.title);
  const activeMeasurements = activeIsOuter ? SIZE_MEASUREMENTS_OUTER : SIZE_MEASUREMENTS_TEE;
  const activePrintTech = getPrintTechnique(activeProduct);
  const activeShowingHanger = isViewingDefaultHanger(activeProduct);
  const activeProductHref = toProductHref(activeProduct);

  // Calibrated spacing & rail clasp alignment across mobile (390px) & desktop (1280px+)
  const stepX1 = isMobile ? 168 : 292;
  const stepX2 = isMobile ? 278 : 500;
  const railCenterPx = isMobile ? 15 : 20;

  return (
    <section
      id="the-rack"
      aria-roledescription="carousel"
      aria-label="Rare Ember Interactive Hanging Garment Rack"
      className={`re-studio-stage relative w-full overflow-x-clip border-b transition-colors duration-300 ${
        isDark ? 're-studio-dark border-white/10 text-[#F5F5F5]' : 're-studio-light border-black/10 text-[#141414]'
      }`}
      style={
        {
          '--re-mood-glow': isDark ? activeMood.glowDark : activeMood.glowLight,
        } as React.CSSProperties
      }
    >
      {/* Dynamic Studio Ambient Lighting Layer */}
      <div className="re-studio-mood-layer absolute inset-0 z-0" aria-hidden="true" />

      {/* Volumetric Spotlight Beam */}
      <div
        aria-hidden="true"
        className="re-studio-beam absolute -top-24 left-1/2 -translate-x-1/2 w-[56vw] max-w-[760px] h-[120%] z-0"
      />

      {/* Subtle Floating Micro-Ember Bokeh Motes */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-0" aria-hidden="true">
        {FLOATING_MOTES.map((m, i) => (
          <span
            key={i}
            className="re-studio-mote absolute"
            style={{
              left: m.left,
              bottom: m.bottom,
              width: m.size,
              height: m.size,
              backgroundColor: activeMoodId === 'obsidian' ? (isDark ? 'rgba(250,204,21,0.5)' : 'rgba(255,77,28,0.4)') : activeMood.hex,
              animationDuration: `${m.dur}s`,
              animationDelay: `${m.delay}s`,
            }}
          />
        ))}
      </div>

      {/* Top Studio Controls Row: Drop Count + Jump Selector, with full-width Category Pill Bar */}
      <div className="relative z-20 max-w-[1600px] 2xl:max-w-[1760px] mx-auto px-3 sm:px-6 lg:px-10 pt-3 sm:pt-3.5 flex flex-col gap-2">
        {/* Row 1: Flame + Drop Count on left, Jump-to Selector on right */}
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
            <img
              src="/flame-icon.png"
              alt="Rare Ember"
              width={18}
              height={18}
              className="w-[18px] h-[18px] object-contain shrink-0"
            />
            <span
              className={`font-mono text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.14em] whitespace-nowrap shrink-0 ${
                isDark ? 'text-neutral-200' : 'text-[#3f3a34]'
              }`}
            >
              <span className="sm:hidden">{total} Drops</span>
              <span className="hidden sm:inline">{total} Studio Drops</span>
            </span>
          </div>

          {/* Mobile compact Jump-to Dropdown */}
          <label htmlFor="rack-jump-mobile" className="sr-only">
            Jump to garment on rack
          </label>
          <select
            id="rack-jump-mobile"
            value={safeIdx}
            onChange={(e) => goTo(Number(e.target.value))}
            className={`lg:hidden h-8 pl-2.5 pr-6 rounded-full font-mono text-[10px] font-bold outline-none cursor-pointer max-w-[180px] min-w-0 truncate border ${
              isDark
                ? 'bg-[#18181B] border-white/20 text-[#F5F5F5]'
                : 'bg-white/80 border-black/15 text-[#141414]'
            }`}
          >
            {filtered.map((item, idx) => (
              <option key={item.id} value={idx}>
                {String(idx + 1).padStart(2, '0')} — {getShortDisplayName(item.title).name}
              </option>
            ))}
          </select>

          {/* Desktop Jump-to Selector */}
          <div className="hidden lg:flex items-center gap-2 shrink-0">
            <label htmlFor="rack-jump-desktop" className="sr-only">
              Jump to garment on rack
            </label>
            <select
              id="rack-jump-desktop"
              value={safeIdx}
              onChange={(e) => goTo(Number(e.target.value))}
              className={`h-8 px-3 rounded-full font-mono text-[11px] font-bold outline-none cursor-pointer w-[240px] truncate border transition-colors ${
                isDark
                  ? 'bg-[#18181B]/90 border-white/20 text-[#F5F5F5] hover:border-[#FACC15]'
                  : 'bg-white/80 border-black/15 text-[#141414] hover:border-black/40'
              }`}
            >
              {filtered.map((item, idx) => (
                <option key={item.id} value={idx}>
                  {String(idx + 1).padStart(2, '0')} / {String(total).padStart(2, '0')} — {getShortDisplayName(item.title).name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: Full-width Category Filter Pills (scroll left-aligned on mobile, wrap cleanly centered on desktop — zero clipping!) */}
        <div
          role="group"
          aria-label="Filter hanging rack garments"
          className="flex items-center justify-start lg:justify-center lg:flex-wrap gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
        >
          {HERO_FILTERS.map((f) => {
            const active = activeFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleFilterChange(active && f.id !== 'all' ? 'all' : f.id)}
                className={`relative min-h-[32px] px-3 py-1 rounded-full text-[10px] sm:text-[11px] font-black uppercase tracking-[0.09em] whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                  active
                    ? isDark
                      ? 'text-[#0A0A0A] border-transparent'
                      : 'text-[#FAF7F1] border-transparent'
                    : isDark
                      ? 'bg-white/6 text-neutral-300 border-white/15 hover:border-white/40 hover:text-white'
                      : 'bg-white/65 text-[#141414] border-black/12 hover:border-black/40'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="re-rack-filter-pill"
                    transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                    className={`absolute inset-0 rounded-full shadow-sm ${
                      isDark ? 'bg-[#FACC15]' : 'bg-[#141414]'
                    }`}
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{f.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive 3D Depth-of-Field Hanging Rack Stage */}
      <div className="relative w-full mt-2 sm:mt-3 select-none">
        {/* Kinetic Oversized Watermark with smooth GPU drag parallax (nested to avoid x conflict) */}
        <motion.div
          aria-hidden="true"
          animate={{ x: prefersReducedMotion ? 0 : (safeIdx - (total - 1) / 2) * -22 }}
          transition={{ type: 'spring', stiffness: 75, damping: 24 }}
          className="pointer-events-none select-none absolute inset-x-0 top-1/2 -translate-y-1/2 flex items-center justify-center overflow-hidden z-0"
        >
          <motion.span
            style={{ x: prefersReducedMotion ? 0 : watermarkDrag }}
            className={`font-black uppercase text-[18vw] sm:text-[14vw] lg:text-[185px] leading-none tracking-[-0.04em] whitespace-nowrap will-change-transform ${
              isDark ? 'text-white/[0.035]' : 'text-[#141414]/[0.04]'
            }`}
          >
            RARE EMBER
          </motion.span>
        </motion.div>

        {/* Right-Side Hanging Studio Lighting Mood Swatches (Desktop/Wide Tablet) */}
        <aside
          aria-label="Ambient studio lighting swatches"
          className="hidden md:flex flex-col items-center gap-2.5 absolute right-3 lg:right-6 top-1/2 -translate-y-1/2 z-30"
        >
          <span
            className={`text-[9px] font-bold uppercase tracking-[0.2em] [writing-mode:vertical-rl] rotate-180 select-none mb-0.5 ${
              isDark ? 'text-neutral-400' : 'text-[#57524a]'
            }`}
            aria-hidden="true"
          >
            LIGHTING
          </span>
          {STUDIO_MOODS.map((mood) => {
            const isActive = mood.id === activeMoodId;
            return (
              <button
                key={mood.id}
                type="button"
                onClick={() => setActiveMoodId(mood.id)}
                aria-label={`${mood.label} studio lighting`}
                aria-pressed={isActive}
                title={mood.label}
                className="group relative flex flex-col items-center cursor-pointer bg-transparent border-0 p-1"
              >
                <span
                  className={`block w-[1.5px] h-2.5 mb-0.5 rounded-full ${
                    isDark ? 'bg-white/35' : 'bg-[#141414]/35'
                  }`}
                  aria-hidden="true"
                />
                <span
                  className={`relative block w-6 h-9 rounded-[5px] transition-transform duration-300 shadow-lg ${
                    isActive
                      ? isDark
                        ? 'scale-110 -translate-x-0.5 ring-2 ring-[#FACC15] ring-offset-2 ring-offset-[#0A0A0A]'
                        : 'scale-110 -translate-x-0.5 ring-2 ring-[#141414] ring-offset-2 ring-offset-[#F2EDE4]'
                      : 'hover:scale-105 opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: mood.hex }}
                >
                  <span
                    className="block w-1.5 h-1.5 rounded-full bg-[#FAF7F1] mx-auto mt-1.5 opacity-90"
                    aria-hidden="true"
                  />
                </span>
              </button>
            );
          })}
        </aside>

        {/* Horizontal Brushed-Metal Rail + End Mounts */}
        <div className="relative w-full max-w-[1600px] mx-auto z-10">
          <div
            className="re-rail-mount hidden sm:block absolute left-8 w-2.5 h-5 rounded-full z-10 -translate-y-1/2"
            style={{ top: `${railCenterPx}px` }}
            aria-hidden="true"
          />
          <div
            className="re-rail-mount hidden sm:block absolute right-8 w-2.5 h-5 rounded-full z-10 -translate-y-1/2"
            style={{ top: `${railCenterPx}px` }}
            aria-hidden="true"
          />
          <div
            className="re-metal-rail absolute left-0 right-0 z-10 -translate-y-1/2 pointer-events-none"
            style={{ top: `${railCenterPx}px` }}
            aria-hidden="true"
          />

          {/* Swipeable 3D Stage */}
          <div
            ref={stageRef}
            className="relative mx-auto w-full h-[300px] sm:h-[365px] lg:h-[398px] overflow-x-clip flex items-start justify-center cursor-grab active:cursor-grabbing"
            style={{ touchAction: 'pan-y' }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishPointer}
            onPointerCancel={finishPointer}
            onWheel={handleWheel}
          >
            {/* Single GPU-accelerated drag track carries all hangers smoothly with zero re-renders */}
            <motion.div
              className="relative w-full h-full flex items-start justify-center"
              style={{ x: prefersReducedMotion ? 0 : smoothDrag }}
            >
              {filtered.map((product, idx) => {
                const offset = circularOffset(idx, safeIdx, total);
                const absOffset = Math.abs(offset);
                if (absOffset > 2) return null;

                const isCenter = offset === 0;
                const baseX =
                  offset === 0 ? 0 : Math.sign(offset) * (absOffset === 1 ? stepX1 : stepX2);
                const scale = isCenter ? 1 : absOffset === 1 ? 0.68 : 0.46;
                const opacity = isCenter ? 1 : absOffset === 1 ? 0.8 : 0.36;
                const blurPx = isCenter ? 0 : absOffset === 1 ? 2.6 : 5.8;
                const zIndex = isCenter ? 22 : absOffset === 1 ? 15 : 8;

                const hangerUrl = getHangerUrl(product);
                const showHangerCutout = isCenter
                  ? isViewingDefaultHanger(product) && Boolean(hangerUrl)
                  : Boolean(hangerUrl && !failedHangerIds[product.qikinkClientProductId || '']);
                const selectedColor = getActiveColor(product);
                const altColorImg = resolveColorImage(product, selectedColor) || product.image_url;
                const itemShort = getShortDisplayName(product.title);

                return (
                  <motion.div
                    key={product.id}
                    role="group"
                    aria-roledescription="slide"
                    aria-label={`${idx + 1} of ${total}: ${cleanBrandTitle(product.title)}`}
                    initial={false}
                    animate={{
                      x: baseX,
                      scale,
                      opacity,
                    }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0.16 }
                        : { type: 'spring', stiffness: 155, damping: 24, mass: 1.05 }
                    }
                    className="absolute will-change-transform top-0"
                    style={{
                      zIndex,
                      transformOrigin: '50% 4.6%',
                      filter: `blur(${blurPx}px)`,
                      transition: 'filter 420ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                  >
                    {/* Inertial drag-tilt wrapper pivots strictly from the chrome hook clasp */}
                    <motion.div
                      style={{
                        rotate: prefersReducedMotion ? 0 : dragTilt,
                        transformOrigin: '50% 4.6%',
                      }}
                    >
                      {/* Realistic damped pendulum swing + sympathetic neighbor rail ripple */}
                      <motion.button
                        key={isCenter || absOffset === 1 ? `${product.id}-swing-${swingKey}-${offset}` : `${product.id}-rest`}
                        type="button"
                        onClick={() => {
                          if (Math.abs(dragOffset.get()) > 10) return;
                          if (isCenter) setQuickViewProduct(product);
                          else goTo(idx);
                        }}
                        aria-label={
                          isCenter
                            ? `Inspect ${cleanBrandTitle(product.title)} details`
                            : `Rotate ${cleanBrandTitle(product.title)} to center`
                        }
                        animate={
                          !prefersReducedMotion
                            ? isCenter
                              ? {
                                  rotate: [
                                    0,
                                    2.8 * swingDir,
                                    -1.65 * swingDir,
                                    0.85 * swingDir,
                                    -0.35 * swingDir,
                                    0.12 * swingDir,
                                    0,
                                  ],
                                }
                              : absOffset === 1
                                ? {
                                    rotate: [0, 1.1 * swingDir, -0.5 * swingDir, 0.18 * swingDir, 0],
                                  }
                                : { rotate: 0 }
                            : { rotate: 0 }
                        }
                        transition={
                          !prefersReducedMotion
                            ? isCenter
                              ? { duration: 1.75, ease: [0.37, 0, 0.63, 1] }
                              : { duration: 1.3, delay: 0.07, ease: [0.37, 0, 0.63, 1] }
                            : { duration: 0.2 }
                        }
                        style={{ transformOrigin: '50% 4.6%' }}
                        className={`relative block bg-transparent border-0 p-0 group ${
                          isCenter ? 'cursor-zoom-in' : 'cursor-pointer'
                        }`}
                      >
                        <div className={isCenter ? 're-gentle-sway' : ''}>
                          <AnimatePresence mode="wait" initial={false}>
                            {showHangerCutout && hangerUrl ? (
                              <motion.img
                                key={`hanger-${product.id}`}
                                src={hangerUrl}
                                alt={`${itemShort.name} in ${getDefaultColorForProduct(product)} on wooden hanger`}
                                draggable={false}
                                loading={absOffset <= 1 ? 'eager' : 'lazy'}
                                initial={{ opacity: 0.6 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                                onError={() => {
                                  const qid = product.qikinkClientProductId;
                                  if (qid) setFailedHangerIds((prev) => ({ ...prev, [qid]: true }));
                                }}
                                className={`re-garment-cutout block object-contain pointer-events-none transition-transform duration-500 ease-out ${
                                  isMobile
                                    ? 'w-[218px] h-[291px]'
                                    : 'w-[266px] sm:w-[272px] lg:w-[296px] h-[354px] sm:h-[362px] lg:h-[394px]'
                                } ${isCenter ? 'group-hover:scale-[1.018]' : ''}`}
                              />
                            ) : (
                              /* Alternate Colorway Preview Frame (smooth crossfade!) */
                              <motion.div
                                key={`alt-${product.id}-${selectedColor}`}
                                initial={{ opacity: 0, scale: 0.97 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.97 }}
                                transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                                className={`relative mt-5 rounded-2xl overflow-hidden shadow-2xl border ${
                                  isDark
                                    ? 'bg-[#18181B] border-white/20'
                                    : 'bg-white border-black/12'
                                } ${
                                  isMobile
                                    ? 'w-[210px] h-[265px]'
                                    : 'w-[258px] sm:w-[264px] lg:w-[288px] h-[325px] sm:h-[334px] lg:h-[362px]'
                                }`}
                              >
                                {altColorImg && (
                                  <img
                                    src={altColorImg}
                                    alt={`${itemShort.name} in ${selectedColor}`}
                                    draggable={false}
                                    className="w-full h-full object-contain bg-[#F6F4EF] pointer-events-none"
                                  />
                                )}
                                <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-black/80 text-white font-mono text-[9px] font-bold uppercase tracking-wider">
                                  {selectedColor}
                                </span>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      </motion.button>
                    </motion.div>
                  </motion.div>
                );
              })}
            </motion.div>

            {/* Reset to Hanger View pill when inspecting an alternate colorway */}
            {!activeShowingHanger && getHangerUrl(activeProduct) && !failedHangerIds[activeProduct.qikinkClientProductId || ''] && (
              <button
                type="button"
                onClick={() =>
                  setSelectedColors((prev) => ({
                    ...prev,
                    [activeProduct.id]: getDefaultColorForProduct(activeProduct),
                  }))
                }
                className={`absolute top-8 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-1 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider shadow-md border cursor-pointer transition-colors ${
                  isDark
                    ? 'bg-[#18181B]/95 text-[#FACC15] border-[#FACC15]/40 hover:bg-[#27272A]'
                    : 'bg-white/95 text-[#141414] border-black/15 hover:bg-white'
                }`}
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Hanger View</span>
              </button>
            )}

            {/* Dynamic Floor Shadow syncing smoothly with damped pendulum swing */}
            <motion.div
              key={`shadow-${swingKey}`}
              animate={
                prefersReducedMotion
                  ? { x: 0, scaleX: 1, opacity: 1 }
                  : {
                      x: [0, -13 * swingDir, 8 * swingDir, -4 * swingDir, 1.5 * swingDir, 0],
                      scaleX: [1, 1.06, 0.96, 1.02, 0.99, 1],
                    }
              }
              transition={{ duration: 1.75, ease: [0.37, 0, 0.63, 1] }}
              className="re-floor-shadow absolute bottom-0 left-1/2 -translate-x-1/2 w-[180px] sm:w-[250px] h-5 rounded-full pointer-events-none z-0"
              aria-hidden="true"
            />

            {/* Floating Circular Left / Right Arrows */}
            {total > 1 && (
              <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 max-w-[1040px] mx-auto pl-2.5 pr-2.5 md:pl-6 md:pr-20 xl:px-6 flex items-center justify-between z-30">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  onClick={goPrev}
                  aria-label="Previous garment"
                  className={`pointer-events-auto w-10 h-10 sm:w-11 sm:h-11 rounded-full backdrop-blur-md border flex items-center justify-center cursor-pointer transition-colors shadow-lg ${
                    isDark
                      ? 'bg-[#18181B]/85 hover:bg-[#FACC15] hover:text-[#0A0A0A] text-[#F5F5F5] border-white/20'
                      : 'bg-white/80 hover:bg-white text-[#141414] border-black/15'
                  }`}
                >
                  <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  onClick={goNext}
                  aria-label="Next garment"
                  className={`pointer-events-auto w-10 h-10 sm:w-11 sm:h-11 rounded-full backdrop-blur-md border flex items-center justify-center cursor-pointer transition-colors shadow-lg ${
                    isDark
                      ? 'bg-[#18181B]/85 hover:bg-[#FACC15] hover:text-[#0A0A0A] text-[#F5F5F5] border-white/20'
                      : 'bg-white/80 hover:bg-white text-[#141414] border-black/15'
                  }`}
                >
                  <ChevronRight className="w-5 h-5" aria-hidden="true" />
                </motion.button>
              </div>
            )}
          </div>
        </div>

        {/* Carousel Progress / Swipe Hint Row */}
        <div className="relative z-20 flex items-center justify-center gap-3 mt-1 px-4">
          <span
            className={`font-mono text-[10px] font-bold uppercase tracking-[0.16em] ${
              isDark ? 'text-neutral-400' : 'text-[#57524a]'
            }`}
          >
            {String(safeIdx + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
          </span>
          <div className="flex items-center gap-1 max-w-[200px] sm:max-w-[320px] overflow-x-auto no-scrollbar py-1">
            {filtered.map((item, idx) => {
              const isAct = idx === safeIdx;
              // On large catalogs keep dots ultra-compact
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => goTo(idx)}
                  aria-label={`Show ${getShortDisplayName(item.title).name}`}
                  aria-current={isAct ? 'true' : undefined}
                  className="h-4 flex items-center justify-center bg-transparent border-0 cursor-pointer p-0 shrink-0"
                >
                  <span
                    className={`block rounded-full transition-all duration-300 ${
                      isAct
                        ? isDark
                          ? 'w-5 h-1.5 bg-[#FACC15]'
                          : 'w-5 h-1.5 bg-[#141414]'
                        : isDark
                          ? 'w-1.5 h-1.5 bg-white/25 hover:bg-white/60'
                          : 'w-1.5 h-1.5 bg-black/22 hover:bg-black/55'
                    }`}
                  />
                </button>
              );
            })}
          </div>
          <span
            className={`hidden sm:inline font-mono text-[10px] uppercase tracking-[0.14em] ${
              isDark ? 'text-neutral-400' : 'text-[#57524a]'
            }`}
          >
            ← Swipe Rack →
          </span>
        </div>
      </div>

      {/* Rich Full-Info Glassmorphic Product Dock */}
      <div className="relative z-20 w-full max-w-[880px] mx-auto px-3 sm:px-5 pt-2 pb-5">
        <div
          className={`rounded-3xl border backdrop-blur-xl px-4 sm:px-6 py-4 shadow-2xl transition-colors ${
            isDark
              ? 'bg-[#121215]/84 border-white/12 text-[#F5F5F5]'
              : 'bg-white/80 border-black/10 text-[#141414]'
          }`}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={activeProduct.id}
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 7 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -5 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              {/* Meta Line: Spec Badge + Print Method + Stock */}
              <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black uppercase tracking-[0.12em] ${
                      isDark
                        ? 'bg-[#FACC15] text-[#0A0A0A]'
                        : 'bg-[#141414] text-[#FAF7F1]'
                    }`}
                  >
                    {activeBadge}
                  </span>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.08em] border ${
                      isDark
                        ? 'bg-white/6 border-white/15 text-neutral-200'
                        : 'bg-black/[0.04] border-black/10 text-[#3f3a34]'
                    }`}
                  >
                    {activePrintTech}
                  </span>
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] ${
                    isDark ? 'text-emerald-400' : 'text-[#166534]'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
                  In Stock • Ready to Ship
                </span>
              </div>

              {/* Title + Description + Price */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <div className="min-w-0">
                  <span
                    className={`font-mono text-[10px] font-bold uppercase tracking-[0.16em] block ${
                      isDark ? 'text-neutral-400' : 'text-[#57524a]'
                    }`}
                  >
                    {activeShort.collection}
                  </span>
                  <h1 className="font-black uppercase text-xl sm:text-2xl lg:text-[26px] tracking-[-0.03em] leading-tight mt-0.5 mb-0">
                    {activeShort.name}
                  </h1>
                  <p
                    className={`text-xs sm:text-[13px] mt-1 mb-0 line-clamp-2 ${
                      isDark ? 'text-neutral-300' : 'text-[#57524a]'
                    }`}
                  >
                    {activeProduct.short}
                  </p>
                </div>

                <div className="shrink-0 sm:text-right flex sm:flex-col items-baseline sm:items-end gap-2 sm:gap-0.5">
                  <div className="flex items-baseline gap-2">
                    <span className="font-black text-2xl sm:text-[28px] tracking-tight leading-none">
                      {formatPrice(activePrice)}
                    </span>
                    {activeCompare && activeCompare > activePrice && (
                      <span
                        className={`text-xs line-through font-medium ${
                          isDark ? 'text-neutral-400' : 'text-[#71717A]'
                        }`}
                      >
                        {formatPrice(activeCompare)}
                      </span>
                    )}
                    {activeDiscount && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-black uppercase tracking-wider">
                        -{activeDiscount}%
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-[10px] font-semibold tracking-wide ${
                      isDark ? 'text-neutral-400' : 'text-[#57524a]'
                    }`}
                  >
                    All-inclusive price • ₹0 shipping
                  </span>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Selectors Row: Colorway Swatches + ALL Dynamic Sizes */}
          <div className="mt-3.5 pt-3.5 border-t border-current/10 grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Colorways */}
            {activeColors.length > 0 && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span
                    className={`text-[10px] font-black uppercase tracking-[0.14em] ${
                      isDark ? 'text-neutral-300' : 'text-[#57524a]'
                    }`}
                  >
                    Color: <strong className={isDark ? 'text-white' : 'text-[#141414]'}>{activeColor}</strong>
                  </span>
                  <span
                    className={`font-mono text-[10px] ${
                      isDark ? 'text-neutral-400' : 'text-[#71717A]'
                    }`}
                  >
                    {activeColors.length} {activeColors.length === 1 ? 'shade' : 'shades'}
                  </span>
                </div>
                <div role="radiogroup" aria-label={`Select color for ${activeShort.name}`} className="flex items-center gap-2 flex-wrap">
                  {activeColors.map((col) => {
                    const hex = getColorHex(col);
                    const light = isColorLight(hex);
                    const isSel = col === activeColor;
                    return (
                      <button
                        key={col}
                        type="button"
                        role="radio"
                        aria-checked={isSel}
                        aria-label={col}
                        title={col}
                        onClick={() =>
                          setSelectedColors((prev) => ({
                            ...prev,
                            [activeProduct.id]: col,
                          }))
                        }
                        className={`relative w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-transform border ${
                          isSel
                            ? isDark
                              ? 'scale-110 ring-2 ring-[#FACC15] ring-offset-2 ring-offset-[#121215] border-white/40'
                              : 'scale-110 ring-2 ring-[#141414] ring-offset-2 ring-offset-white border-black/30'
                            : 'hover:scale-105 border-black/25 dark:border-white/25'
                        }`}
                        style={{ backgroundColor: hex }}
                      >
                        {isSel && (
                          <Check
                            className={`w-3.5 h-3.5 stroke-[3] ${light ? 'text-[#0A0A0A]' : 'text-white'}`}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ALL Actual Sizes for Active Garment */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span
                  className={`text-[10px] font-black uppercase tracking-[0.14em] ${
                    isDark ? 'text-neutral-300' : 'text-[#57524a]'
                  }`}
                >
                  Size: <strong className={isDark ? 'text-white' : 'text-[#141414]'}>{activeSize}</strong>
                </span>
                <span
                  className={`font-mono text-[10px] ${
                    isDark ? 'text-neutral-400' : 'text-[#57524a]'
                  }`}
                >
                  {activeMeasurements[activeSize] || 'True Oversized Fit'}
                </span>
              </div>
              <div
                role="radiogroup"
                aria-label={`Select size for ${activeShort.name}`}
                className="flex items-center gap-1.5 flex-wrap"
              >
                {activeSizes.map((sz) => {
                  const isSel = sz === activeSize;
                  return (
                    <button
                      key={sz}
                      type="button"
                      role="radio"
                      aria-checked={isSel}
                      onClick={() =>
                        setSelectedSizes((prev) => ({
                          ...prev,
                          [activeProduct.id]: sz,
                        }))
                      }
                      className={`relative min-w-[38px] h-8 px-2.5 rounded-full text-[11px] font-black uppercase tracking-wider cursor-pointer border transition-colors ${
                        isSel
                          ? isDark
                            ? 'text-[#0A0A0A] border-transparent'
                            : 'text-[#FAF7F1] border-transparent'
                          : isDark
                            ? 'bg-white/6 text-[#F5F5F5] border-white/18 hover:border-[#FACC15]'
                            : 'bg-white/85 text-[#141414] border-black/15 hover:border-black/50'
                      }`}
                    >
                      {isSel && (
                        <motion.span
                          layoutId="re-rack-size-pill"
                          transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                          className={`absolute inset-0 rounded-full shadow-sm ${
                            isDark ? 'bg-[#FACC15]' : 'bg-[#141414]'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{sz}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Primary Actions Row: Add to Bag · Order Now · Quick Details / Full PDP */}
          <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => handleAddToCart(activeProduct, false)}
              className={`re-btn-sheen w-full sm:w-auto sm:flex-1 min-h-[44px] h-11 shrink-0 px-5 rounded-full text-[11px] sm:text-xs font-black uppercase tracking-[0.14em] inline-flex items-center justify-center gap-1.5 cursor-pointer border-0 shadow-lg transition-colors ${
                isDark
                  ? 'bg-[#FACC15] text-[#0A0A0A] hover:bg-[#fde047]'
                  : 'bg-[#141414] text-[#FAF7F1] hover:bg-[#262624]'
              }`}
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Add to Bag — {formatPrice(activePrice)}</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => handleAddToCart(activeProduct, true)}
              className={`h-11 px-5 rounded-full text-[11px] sm:text-xs font-black uppercase tracking-[0.12em] inline-flex items-center justify-center gap-1.5 cursor-pointer border transition-colors ${
                isDark
                  ? 'bg-white text-[#0A0A0A] border-white hover:bg-neutral-200'
                  : 'bg-[#FF4D1C] text-white border-[#FF4D1C] hover:bg-[#e33f14]'
              }`}
            >
              <Zap className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Order Now</span>
            </motion.button>

            <div className="flex items-center gap-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={() => setQuickViewProduct(activeProduct)}
                className={`flex-1 sm:flex-none h-11 px-4 rounded-full text-[11px] font-black uppercase tracking-[0.1em] inline-flex items-center justify-center gap-1 cursor-pointer border transition-colors ${
                  isDark
                    ? 'bg-white/8 text-[#F5F5F5] border-white/20 hover:border-[#FACC15]'
                    : 'bg-white/90 text-[#141414] border-black/18 hover:border-black/50'
                }`}
              >
                <span>Specs</span>
              </motion.button>
              <Link
                href={activeProductHref}
                aria-label={`Open full product page for ${activeShort.name}`}
                className={`h-11 px-3.5 rounded-full text-[11px] font-black uppercase tracking-[0.1em] inline-flex items-center justify-center gap-1 no-underline border transition-colors ${
                  isDark
                    ? 'bg-transparent text-[#FACC15] border-[#FACC15]/45 hover:bg-[#FACC15]/10'
                    : 'bg-transparent text-[#141414] border-black/20 hover:bg-black/5'
                }`}
              >
                <span>Full Page</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Trust & Shipping Micro-Strip */}
          <div
            className={`mt-3 pt-2.5 border-t border-current/10 flex flex-wrap items-center justify-center sm:justify-between gap-x-4 gap-y-1 text-[10px] font-bold uppercase tracking-[0.06em] ${
              isDark ? 'text-neutral-300' : 'text-[#57524a]'
            }`}
          >
            <span className="inline-flex items-center gap-1">
              <Truck className="w-3 h-3 text-emerald-500" aria-hidden="true" />
              Free Express Air (5–8 days)
            </span>
            <span className="inline-flex items-center gap-1">
              <Zap className="w-3 h-3 text-amber-500" aria-hidden="true" />
              ₹100 COD Advance • All-Inclusive
            </span>
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-sky-500" aria-hidden="true" />
              7-Day 360° Replacement
            </span>
          </div>
        </div>
      </div>

      {/* Inline Signature Marquee Bar (zero collision with fixed MobileBottomNav!) */}
      <div
        className="re-marquee-wrapper relative z-20 w-full bg-[#FACC15] text-[#0A0A0A] border-t border-black/15 flex items-center overflow-hidden"
        data-paused={marqueePaused ? 'true' : 'false'}
      >
        <button
          type="button"
          onClick={() => {
            setAlertStatus('idle');
            setAlertError('');
            setAlertOpen(true);
          }}
          aria-label="Open Drop Alert signup"
          className="flex-1 overflow-hidden bg-transparent border-0 py-2.5 cursor-pointer text-left"
        >
          <div className="re-marquee-track flex items-center whitespace-nowrap">
            {[0, 1].map((dup) => (
              <span
                key={dup}
                className="inline-flex items-center gap-6 pr-6 text-[10px] sm:text-[11px] font-black uppercase tracking-[0.18em]"
                aria-hidden={dup === 1 ? 'true' : undefined}
              >
                <span>RARE EMBER STUDIO</span>
                <span>✦</span>
                <span>240–400 GSM VERIFIED FABRICS</span>
                <span>✦</span>
                <span>ALL-INCLUSIVE PRICING • ₹0 SHIPPING</span>
                <span>✦</span>
                <span>FREE PAN-INDIA AIR DELIVERY</span>
                <span>✦</span>
                <span>TAP FOR EARLY DROP ALERTS</span>
                <span>✦</span>
              </span>
            ))}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMarqueePaused((p) => !p)}
          aria-pressed={marqueePaused}
          aria-label={marqueePaused ? 'Resume announcement ticker' : 'Pause announcement ticker'}
          className="shrink-0 w-9 h-9 mr-1.5 rounded-full bg-black/10 hover:bg-black/20 text-[#0A0A0A] flex items-center justify-center border-0 cursor-pointer transition-colors"
        >
          {marqueePaused ? <Play className="w-3.5 h-3.5" aria-hidden="true" /> : <Pause className="w-3.5 h-3.5" aria-hidden="true" />}
        </button>
      </div>

      {/* Live Toast Feedback */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            role="status"
            className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[150] px-4 py-2.5 rounded-full bg-[#141414] text-[#FAF7F1] border border-[#FACC15]/60 text-xs font-bold shadow-2xl whitespace-nowrap"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Polite screen-reader live region */}
      <p className="sr-only" role="status" aria-live="polite">
        {liveMsg}
      </p>

      {/* Quick View Specs Modal (Native <dialog> with light-dismiss & zero scroll lock bugs) */}
      <NativeModalDialog
        open={Boolean(quickViewProduct)}
        onClose={() => setQuickViewProduct(null)}
        ariaLabelledBy={quickViewProduct ? 're-rack-qv-title' : undefined}
        ariaLabel="Garment specifications"
        className="re-rack-modal"
      >
        {quickViewProduct && (() => {
          const qvSpecs = getGarmentFabricSpecs(quickViewProduct);
          const qvBadge = getGarmentSpecBadge(quickViewProduct);
          const qvPrice = quickViewProduct.price_inr || quickViewProduct.price;
          const qvCompare = quickViewProduct.compareAtPrice || quickViewProduct.compare_at_price;
          const qvShort = getShortDisplayName(quickViewProduct.title);
          const qvSizes = sortSizes(quickViewProduct.sizes);
          const qvSize = getActiveSize(quickViewProduct);
          const qvColors = quickViewProduct.colors || [];
          const qvColor = getActiveColor(quickViewProduct);
          const qvIsOuter = qvSpecs.gsm >= 300 || /hoodie|varsity|sweatshirt/i.test(quickViewProduct.title);
          const qvChart = qvIsOuter ? SIZE_MEASUREMENTS_OUTER : SIZE_MEASUREMENTS_TEE;
          const qvShowHanger = isViewingDefaultHanger(quickViewProduct) && Boolean(getHangerUrl(quickViewProduct));
          const qvPreview = qvShowHanger
            ? getHangerUrl(quickViewProduct)!
            : resolveColorImage(quickViewProduct, qvColor) || quickViewProduct.image_url || '';

          return (
            <div
              className={`w-full rounded-3xl overflow-hidden grid grid-cols-1 md:grid-cols-2 max-h-[92dvh] border shadow-2xl ${
                isDark
                  ? 'bg-[#121215] text-[#F5F5F5] border-white/15'
                  : 'bg-[#FAF7F1] text-[#141414] border-black/12'
              }`}
            >
              {/* Left Preview */}
              <div
                className={`relative flex items-center justify-center p-6 sm:p-8 min-h-[240px] ${
                  isDark
                    ? 'bg-gradient-to-b from-[#1A1A1E] to-[#0D0D10]'
                    : 'bg-gradient-to-b from-[#FAF7F1] to-[#E9E2D4]'
                }`}
              >
                <span
                  className={`absolute top-4 left-4 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-[0.12em] ${
                    isDark ? 'bg-[#FACC15] text-[#0A0A0A]' : 'bg-[#141414] text-[#FAF7F1]'
                  }`}
                >
                  {qvBadge}
                </span>
                {qvPreview && (
                  <img
                    src={qvPreview}
                    alt={`${qvShort.name} in ${qvColor}`}
                    className={`${qvShowHanger ? 're-garment-cutout' : 'rounded-xl shadow-lg'} w-full max-w-[300px] max-h-[380px] object-contain`}
                  />
                )}
              </div>

              {/* Right Details */}
              <div className="relative flex flex-col p-6 sm:p-7 overflow-y-auto">
                <button
                  type="button"
                  onClick={() => setQuickViewProduct(null)}
                  aria-label="Close specifications modal"
                  className={`absolute top-4 right-4 w-9 h-9 rounded-full flex items-center justify-center border-0 cursor-pointer transition-colors ${
                    isDark ? 'bg-white/10 hover:bg-white/20 text-white' : 'bg-black/8 hover:bg-black/15 text-[#141414]'
                  }`}
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>

                <div className="flex items-center gap-2 pr-10">
                  <img src="/flame-icon.png" alt="Rare Ember" width={16} height={16} className="w-4 h-4 object-contain" />
                  <span className={`text-[10px] font-bold uppercase tracking-[0.14em] ${isDark ? 'text-neutral-400' : 'text-[#57524a]'}`}>
                    {qvShort.collection} · {qvColor}
                  </span>
                </div>

                <h2 id="re-rack-qv-title" className="font-black uppercase text-2xl tracking-[-0.03em] mt-1 mb-0 pr-8">
                  {qvShort.name}
                </h2>
                <p className={`text-xs sm:text-sm mt-2 mb-0 ${isDark ? 'text-neutral-300' : 'text-[#57524a]'}`}>
                  {quickViewProduct.story || quickViewProduct.short}
                </p>

                <div className="flex items-baseline gap-2.5 mt-3">
                  <span className="font-black text-2xl">{formatPrice(qvPrice)}</span>
                  {qvCompare && qvCompare > qvPrice && (
                    <span className="text-xs line-through opacity-60">{formatPrice(qvCompare)}</span>
                  )}
                  <span className={`text-[10px] font-semibold ${isDark ? 'text-neutral-400' : 'text-[#57524a]'}`}>
                    All-inclusive • ₹0 shipping
                  </span>
                </div>

                {/* Primary Modal Actions — Promoted to Top for Instant Access */}
                <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <Link
                    href={toProductHref(quickViewProduct)}
                    onClick={() => setQuickViewProduct(null)}
                    className={`w-full sm:w-auto sm:flex-1 min-h-[44px] h-11 shrink-0 px-4 rounded-full text-xs font-black uppercase tracking-[0.1em] inline-flex items-center justify-center gap-1.5 no-underline border transition-colors ${
                      isDark
                        ? 'bg-transparent text-[#FACC15] border-[#FACC15]/55 hover:bg-[#FACC15]/12'
                        : 'bg-white text-[#141414] border-black/25 hover:border-[#141414] hover:bg-black/[0.04]'
                    }`}
                  >
                    <span>Full Product Page</span>
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      handleAddToCart(quickViewProduct, false);
                      setQuickViewProduct(null);
                    }}
                    className={`w-full sm:w-auto sm:flex-1 min-h-[44px] h-11 shrink-0 px-5 rounded-full text-xs font-black uppercase tracking-[0.12em] inline-flex items-center justify-center gap-1.5 cursor-pointer border-0 transition-opacity hover:opacity-90 ${
                      isDark ? 'bg-[#FACC15] text-[#0A0A0A]' : 'bg-[#141414] text-[#FAF7F1]'
                    }`}
                  >
                    <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Add to Bag</span>
                  </button>
                </div>

                {/* Full Fabric / Fit / Care Details */}
                <div className="mt-4 space-y-3 text-xs border-t border-b border-current/10 py-3.5">
                  <div className="flex items-start gap-2.5">
                    <Shirt className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <strong className="uppercase tracking-[0.12em] text-[10px] block">Composition & Print</strong>
                      <span className="opacity-85">
                        {qvSpecs.composition} • {getPrintTechnique(quickViewProduct)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <Ruler className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="w-full">
                      <strong className="uppercase tracking-[0.12em] text-[10px] block">Fit & Full Size Chart</strong>
                      <span className="opacity-85 block mb-1.5">{getFitNote(quickViewProduct)}</span>
                      <div className="grid grid-cols-2 gap-1 font-mono text-[10px]">
                        {qvSizes.map((s) => (
                          <div
                            key={s}
                            className={`px-2 py-1 rounded border ${
                              s === qvSize
                                ? isDark
                                  ? 'border-[#FACC15] bg-[#FACC15]/15 text-[#FACC15] font-bold'
                                  : 'border-[#141414] bg-[#141414]/8 font-bold'
                                : isDark
                                  ? 'border-white/10 opacity-80'
                                  : 'border-black/10 opacity-85'
                            }`}
                          >
                            {s}: {qvChart[s] || 'Oversized Fit'}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <Sparkles className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <strong className="uppercase tracking-[0.12em] text-[10px] block">Wash Care</strong>
                      <span className="opacity-85">{getWashCare(quickViewProduct)}</span>
                    </div>
                  </div>
                </div>

                {/* Color & Size Pickers */}
                {qvColors.length > 0 && (
                  <div className="mt-3.5">
                    <span className="text-[10px] font-black uppercase tracking-[0.12em] opacity-75 block mb-1.5">
                      Colorway: {qvColor}
                    </span>
                    <div className="flex items-center gap-2 flex-wrap">
                      {qvColors.map((col) => {
                        const hex = getColorHex(col);
                        const light = isColorLight(hex);
                        const sel = col === qvColor;
                        return (
                          <button
                            key={col}
                            type="button"
                            onClick={() =>
                              setSelectedColors((prev) => ({
                                ...prev,
                                [quickViewProduct.id]: col,
                              }))
                            }
                            aria-label={col}
                            className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer border ${
                              sel
                                ? isDark
                                  ? 'ring-2 ring-[#FACC15] ring-offset-1 ring-offset-[#121215]'
                                  : 'ring-2 ring-[#141414] ring-offset-1 ring-offset-[#FAF7F1]'
                                : 'border-black/25'
                            }`}
                            style={{ backgroundColor: hex }}
                          >
                            {sel && <Check className={`w-3 h-3 stroke-[3] ${light ? 'text-black' : 'text-white'}`} aria-hidden="true" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="mt-3.5">
                  <span className="text-[10px] font-black uppercase tracking-[0.12em] opacity-75 block mb-1.5">
                    Select Size ({qvSizes.join(' · ')})
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {qvSizes.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() =>
                          setSelectedSizes((prev) => ({
                            ...prev,
                            [quickViewProduct.id]: sz,
                          }))
                        }
                        className={`min-w-[40px] h-9 px-3 rounded-full text-xs font-black uppercase cursor-pointer border transition-colors ${
                          sz === qvSize
                            ? isDark
                              ? 'bg-[#FACC15] text-[#0A0A0A] border-[#FACC15]'
                              : 'bg-[#141414] text-[#FAF7F1] border-[#141414]'
                            : isDark
                              ? 'bg-white/6 text-white border-white/15 hover:border-white/40'
                              : 'bg-white text-[#141414] border-black/15 hover:border-black/50'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </NativeModalDialog>

      {/* Early Access / Drop Alert Modal (Real Supabase /api/restock integration) */}
      <NativeModalDialog
        open={alertOpen}
        onClose={() => setAlertOpen(false)}
        ariaLabelledBy="re-drop-alert-title"
        className="re-alert-modal"
      >
        <div
          className={`w-full rounded-3xl p-6 sm:p-7 border shadow-2xl relative ${
            isDark ? 'bg-[#121215] text-[#F5F5F5] border-white/15' : 'bg-[#FAF7F1] text-[#141414] border-black/12'
          }`}
        >
          <button
            type="button"
            onClick={() => setAlertOpen(false)}
            aria-label="Close drop alert modal"
            className={`absolute top-4 right-4 w-9 h-9 rounded-full flex items-center justify-center border-0 cursor-pointer ${
              isDark ? 'bg-white/10 text-white' : 'bg-black/8 text-[#141414]'
            }`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FACC15] text-[#0A0A0A] text-[10px] font-black uppercase tracking-[0.14em] mb-3">
            <Bell className="w-3 h-3" aria-hidden="true" />
            <span>Early Access</span>
          </div>
          <h2 id="re-drop-alert-title" className="text-2xl font-black uppercase tracking-tight m-0">
            Get Next Drop Alerts
          </h2>
          <p className={`text-xs sm:text-sm mt-1.5 mb-4 ${isDark ? 'text-neutral-300' : 'text-[#57524a]'}`}>
            First ping whenever new 240–400 GSM small-batch prints drop on Rare Ember. No spam.
          </p>

          {alertStatus === 'done' ? (
            <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/35 p-4 text-sm font-bold text-emerald-700 dark:text-emerald-300">
              You are on the drop list. We will notify you first when our next small-batch drop releases.
            </div>
          ) : (
            <form onSubmit={handleDropAlertSubmit} className="space-y-3">
              <div>
                <label htmlFor="re-alert-contact" className="sr-only">
                  Email or phone number
                </label>
                <input
                  id="re-alert-contact"
                  type="text"
                  required
                  value={alertContact}
                  onChange={(e) => setAlertContact(e.target.value)}
                  placeholder="Email or WhatsApp number"
                  className={`w-full h-11 px-4 rounded-xl border text-sm outline-none ${
                    isDark
                      ? 'bg-[#1C1C20] border-white/20 text-white focus:border-[#FACC15]'
                      : 'bg-white border-black/20 text-[#141414] focus:border-[#141414]'
                  }`}
                />
              </div>
              {alertError && (
                <p className="text-xs font-bold text-rose-500 m-0">{alertError}</p>
              )}
              <button
                type="submit"
                disabled={alertStatus === 'submitting'}
                className={`w-full h-11 rounded-full text-xs font-black uppercase tracking-[0.14em] border-0 cursor-pointer transition-opacity disabled:opacity-60 ${
                  isDark ? 'bg-[#FACC15] text-[#0A0A0A]' : 'bg-[#141414] text-[#FAF7F1]'
                }`}
              >
                {alertStatus === 'submitting' ? 'Saving...' : 'Notify Me First'}
              </button>
            </form>
          )}
        </div>
      </NativeModalDialog>
    </section>
  );
}

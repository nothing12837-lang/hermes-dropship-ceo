'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  cleanBrandTitle,
  enforcePriceFloor,
  formatPrice,
  getGarmentFabricSpecs,
  getGarmentSpecBadge,
  type Product,
} from '@/lib/data/products';
import { resolveProductImage } from '@/lib/data/fallback-images';

export type RackFilterKey = 'all' | '240' | '260' | 'hoodies';

const RACK_FILTERS: Array<{ id: RackFilterKey; label: string }> = [
  { id: 'all', label: 'All' },
  { id: '240', label: '240 GSM Boxy' },
  { id: '260', label: '260 GSM Terry' },
  { id: 'hoodies', label: 'Hoodies' },
];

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

export function matchesRackFilter(filter: RackFilterKey, p: Product): boolean {
  if (filter === 'all') return true;
  const gsm = getGarmentFabricSpecs(p).gsm;
  const text = `${p.title || ''} ${p.id || ''}`.toLowerCase();
  if (filter === '240') return gsm === 240;
  if (filter === '260') return gsm === 260;
  if (filter === 'hoodies') return gsm >= 300 || /hoodie|varsity|sweatshirt/i.test(text);
  return true;
}

interface Props {
  products: Product[];
  activeFilter: RackFilterKey;
  onFilterChange: (next: RackFilterKey) => void;
}

export default function TheRackCarousel({
  products,
  activeFilter,
  onFilterChange,
}: Props) {
  const filtered = useMemo(() => {
    const matching = products
      .filter((p) => matchesRackFilter(activeFilter, p))
      .map(enforcePriceFloor);
    return matching;
  }, [products, activeFilter]);

  const [activeIndex, setActiveIndex] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLDivElement | null>>([]);
  const programmaticScrollRef = useRef(false);

  const safeIdx = Math.min(activeIndex, Math.max(0, filtered.length - 1));
  const activeGarment = filtered[safeIdx];

  const scrollToSlide = useCallback((idx: number, instant = false) => {
    const el = itemRefs.current[idx];
    const track = trackRef.current;
    if (!el || !track) return;
    programmaticScrollRef.current = true;
    const targetLeft = el.offsetLeft - (track.clientWidth - el.clientWidth) / 2;
    track.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: instant ? 'auto' : 'smooth',
    });
    setActiveIndex(idx);
    window.setTimeout(() => {
      programmaticScrollRef.current = false;
    }, instant ? 60 : 380);
  }, []);

  // Reset to first garment cleanly when filter changes
  useEffect(() => {
    setActiveIndex(0);
    if (trackRef.current) {
      trackRef.current.scrollTo({ left: 0, behavior: 'auto' });
    }
    requestAnimationFrame(() => scrollToSlide(0, true));
  }, [activeFilter, scrollToSlide]);

  // Sync active index from scroll center & native scrollsnapchange (when supported)
  useEffect(() => {
    const track = trackRef.current;
    if (!track || filtered.length === 0) return;

    let rafId = 0;
    const computeNearest = () => {
      if (programmaticScrollRef.current) return;
      const trackCenter = track.scrollLeft + track.clientWidth / 2;
      let bestIdx = 0;
      let bestDist = Infinity;
      itemRefs.current.forEach((node, i) => {
        if (!node || i >= filtered.length) return;
        const center = node.offsetLeft + node.clientWidth / 2;
        const dist = Math.abs(center - trackCenter);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      });
      setActiveIndex(bestIdx);
    };

    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(computeNearest);
    };

    const onSnapChange = (ev: Event) => {
      const snapTarget = (ev as any).snapTargetInline as HTMLElement | null;
      if (!snapTarget) return;
      const found = itemRefs.current.findIndex((node) => node === snapTarget);
      if (found >= 0) setActiveIndex(found);
    };

    track.addEventListener('scroll', onScroll, { passive: true });
    track.addEventListener('scrollsnapchange', onSnapChange);
    return () => {
      cancelAnimationFrame(rafId);
      track.removeEventListener('scroll', onScroll);
      track.removeEventListener('scrollsnapchange', onSnapChange);
    };
  }, [filtered.length]);

  if (products.length === 0) return null;

  const activePrice = activeGarment
    ? activeGarment.price_inr || activeGarment.price
    : 0;

  return (
    <section
      id="the-rack"
      aria-roledescription="carousel"
      aria-label="THE RACK Clothing Carousel"
      className="dark-studio-surface scroll-mt-24 rounded-2xl sm:rounded-3xl bg-[#111111] text-[#F5F5F5] border border-white/10 overflow-hidden py-6 sm:py-8 shadow-2xl"
    >
      {/* Rack Header Controls */}
      <div className="px-4 sm:px-6 lg:px-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="font-mono text-[10px] sm:text-xs uppercase tracking-[0.22em] text-[#FACC15] font-bold block">
              STUDIO SHOWROOM • {filtered.length} GARMENTS
            </span>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-[#F5F5F5] mt-0.5">
              THE RACK
            </h2>
          </div>

          {/* Right Jump-To Dropdown (1 / N, 2 / N...) */}
          <div className="flex items-center gap-2">
            <label htmlFor="rack-jump-select" className="sr-only">
              Jump to garment in The Rack
            </label>
            <select
              id="rack-jump-select"
              value={safeIdx}
              onChange={(e) => scrollToSlide(Number(e.target.value))}
              className="h-[44px] px-3 rounded-xl bg-[#18181B] border border-white/20 text-[#F5F5F5] font-mono text-xs font-bold outline-none focus:border-[#FACC15] cursor-pointer w-[200px] sm:w-[250px] truncate"
            >
              {filtered.map((item, idx) => {
                const clean = cleanBrandTitle(item.title);
                const shortName = clean.includes('—')
                  ? clean.split('—').slice(1).join('—').trim()
                  : clean;
                return (
                  <option key={item.id} value={idx}>
                    {idx + 1} / {filtered.length} — {shortName}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {/* Horizontal Scrollable Category Filter Pills */}
        <div
          role="group"
          aria-label="Filter rack garments"
          className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
        >
          {RACK_FILTERS.map((f) => {
            const active = activeFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => onFilterChange(f.id)}
                className={`min-h-[40px] px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#FACC15] text-[#0A0A0A] border border-[#FACC15]'
                    : 'bg-white/5 text-[#F5F5F5]/80 border border-white/15 hover:border-white/40 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Physical Clothing Rack Horizontal Snap Stage */}
      <div className="relative mt-6 pt-3">
        {/* Sleek Brushed-Chrome Clothing Rail */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-transparent via-neutral-400/50 to-transparent"
        />
        {/* Desktop Previous / Next Stepper Buttons */}
        {filtered.length > 1 && (
          <div className="hidden sm:flex pointer-events-none absolute inset-y-0 inset-x-3 z-20 items-center justify-between">
            <button
              type="button"
              onClick={() =>
                scrollToSlide((safeIdx - 1 + filtered.length) % filtered.length)
              }
              aria-label="Previous garment on rack"
              className="pointer-events-auto w-11 h-11 rounded-full bg-black/80 hover:bg-[#FACC15] hover:text-[#0A0A0A] text-[#F5F5F5] border border-white/20 flex items-center justify-center cursor-pointer transition-colors shadow-lg"
            >
              <ChevronLeft className="w-5 h-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollToSlide((safeIdx + 1) % filtered.length)}
              aria-label="Next garment on rack"
              className="pointer-events-auto w-11 h-11 rounded-full bg-black/80 hover:bg-[#FACC15] hover:text-[#0A0A0A] text-[#F5F5F5] border border-white/20 flex items-center justify-center cursor-pointer transition-colors shadow-lg"
            >
              <ChevronRight className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Native Scroll-Snap Track with Center-Peek Layout */}
        <div
          ref={trackRef}
          role="region"
          aria-label="Garments on rack"
          tabIndex={0}
          className="rack-scroll-track gap-3 sm:gap-5 px-[14vw] sm:px-[calc(50%-175px)] py-3 items-center"
        >
          {filtered.map((rawItem, idx) => {
            const item = enforcePriceFloor(rawItem);
            const itemPrice = item.price_inr || item.price;
            const img = resolveProductImage(item.id, item.image_url);
            const isActive = idx === safeIdx;
            const title = cleanBrandTitle(item.title);
            const specBadge = getGarmentSpecBadge(item);
            const href = toProductHref(item);

            return (
              <div
                key={item.id}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                role="group"
                aria-roledescription="slide"
                aria-label={`${idx + 1} of ${filtered.length}: ${title}`}
                className="snap-center shrink-0 w-[68vw] max-w-[330px] sm:w-[350px] transition-transform duration-300 motion-reduce:transition-none"
                style={{
                  transform: isActive ? 'scale(1)' : 'scale(0.88)',
                  opacity: isActive ? 1 : 0.58,
                }}
              >
                <div
                  className={`relative aspect-[4/5] rounded-2xl overflow-hidden bg-[#18181B] border transition-colors ${
                    isActive ? 'border-[#FACC15]/70 shadow-[0_20px_50px_rgba(0,0,0,0.65)]' : 'border-white/10'
                  }`}
                >
                  {img && (
                    <Image
                      src={img}
                      alt={title}
                      fill
                      loading={idx <= 2 ? 'eager' : 'lazy'}
                      sizes="(max-width: 640px) 70vw, 350px"
                      className="object-cover object-center"
                    />
                  )}

                  {/* Top-center subtle hanger hook notch */}
                  <span
                    aria-hidden="true"
                    className={`absolute top-2.5 left-1/2 -translate-x-1/2 w-5 h-1.5 rounded-full z-10 ${
                      isActive ? 'bg-[#FACC15]' : 'bg-white/25'
                    }`}
                  />

                  {/* Top-left concise GSM badge */}
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-black/80 text-[10px] font-mono font-bold uppercase tracking-wider text-[#F5F5F5] border border-white/15">
                    {specBadge}
                  </span>

                  {/* Active card: sharp studio hang-tag yellow price badge anchored at bottom-right; inactive card: click to focus */}
                  {isActive ? (
                    <Link
                      href={href}
                      aria-label={`View ${title} for ${formatPrice(itemPrice)}`}
                      className="absolute inset-0 z-10 no-underline"
                    >
                      <span className="absolute bottom-3 right-3 px-3.5 py-1.5 rounded-lg bg-[#FACC15] text-[#0A0A0A] font-mono font-black text-sm tracking-tight shadow-lg inline-flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#0A0A0A]/45" aria-hidden="true" />
                        <span>{formatPrice(itemPrice)}</span>
                      </span>
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => scrollToSlide(idx)}
                      aria-label={`Center ${title} on rack`}
                      className="absolute inset-0 z-10 bg-transparent border-none cursor-pointer"
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Screen-reader live region */}
      {activeGarment && (
        <p className="sr-only" role="status" aria-live="polite">
          Showing {safeIdx + 1} of {filtered.length}: {cleanBrandTitle(activeGarment.title)},{' '}
          {formatPrice(activePrice)}
        </p>
      )}

      {/* Below Rack: Full-Width Underlined Link with Active Title, GSM Spec & Arrow */}
      {activeGarment && (
        <div className="px-4 sm:px-6 lg:px-8 mt-4">
          <Link
            href={toProductHref(activeGarment)}
            className="w-full min-h-[48px] py-3 border-b-2 border-[#FACC15] flex items-center justify-between gap-3 text-[#F5F5F5] hover:text-[#FACC15] no-underline transition-colors group"
          >
            <div className="min-w-0 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3">
              <span className="font-black text-sm sm:text-lg tracking-tight truncate">
                {cleanBrandTitle(activeGarment.title)}
              </span>
              <span className="font-mono text-[11px] sm:text-xs text-neutral-400 uppercase tracking-wider shrink-0">
                {getGarmentSpecBadge(activeGarment)} • {formatPrice(activePrice)}
              </span>
            </div>
            <ArrowUpRight
              className="w-5 h-5 shrink-0 text-[#FACC15] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
              aria-hidden="true"
            />
          </Link>
        </div>
      )}
    </section>
  );
}

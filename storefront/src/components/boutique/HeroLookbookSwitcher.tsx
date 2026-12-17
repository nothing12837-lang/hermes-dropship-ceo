'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, ArrowUpRight } from 'lucide-react';
import {
  cleanBrandTitle,
  enforcePriceFloor,
  formatPrice,
  getGarmentSpecBadge,
  type Product,
} from '@/lib/data/products';
import { resolveProductImage } from '@/lib/data/fallback-images';
import type { RackFilterKey } from './TheRackCarousel';

interface Props {
  looks: Product[];
  activeIndex: number;
  onSelectLook: (index: number) => void;
  onQuickFilter: (target: RackFilterKey | 'collections' | 'rack') => void;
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

export default function HeroLookbookSwitcher({
  looks,
  activeIndex,
  onSelectLook,
  onQuickFilter,
}: Props) {
  if (!looks || looks.length === 0) return null;

  const currentRaw = looks[activeIndex] || looks[0];
  const activeProduct = enforcePriceFloor(currentRaw);
  const activePrice = activeProduct.price_inr || activeProduct.price;
  const activeTitle = cleanBrandTitle(activeProduct.title);
  const activeSpec = getGarmentSpecBadge(activeProduct);
  const activeImg = resolveProductImage(activeProduct.id, activeProduct.image_url);
  const lookLabel = `LOOK ${String(activeIndex + 1).padStart(2, '0')}`;
  const productHref = toProductHref(activeProduct);

  const stepLook = (delta: number) => {
    const next = (activeIndex + delta + looks.length) % looks.length;
    onSelectLook(next);
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Streetwear Lookbook Hero"
      className="w-full"
    >
      {/* Full-Bleed Dark Studio Boutique Hero Frame (Always-Dark Contrast Stage) */}
      <div className="dark-studio-surface relative overflow-hidden rounded-2xl sm:rounded-3xl bg-[#0B0B0D] text-[#F5F5F5] border border-white/10 shadow-2xl">
        {/* Faint Oversized RARE EMBER Background Watermark */}
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden"
        >
          <span className="font-black uppercase tracking-[-0.06em] text-[20vw] sm:text-[15vw] lg:text-[13rem] leading-none text-white/[0.045] whitespace-nowrap">
            RARE EMBER
          </span>
        </div>

        {/* Hero Visual Grid (Editorial Framed Look + Info) */}
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 items-end min-h-[430px] sm:min-h-[500px] lg:min-h-[560px]">
          {/* Top-Left Badge: LOOK XX + Edition Spec */}
          <div className="absolute top-3.5 left-3.5 sm:top-6 sm:left-6 z-20 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FACC15] text-[#0A0A0A] font-mono text-[11px] font-black tracking-widest uppercase shadow-md">
              {lookLabel}
            </span>
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-black/75 backdrop-blur-md text-[#F5F5F5] border border-white/15 font-mono text-[10px] sm:text-[11px] font-bold tracking-wider uppercase">
              {activeSpec}
            </span>
          </div>

          {/* Left Typography Overlay (Desktop) */}
          <div className="lg:col-span-6 p-5 sm:p-8 lg:p-10 pb-20 sm:pb-8 lg:pb-10 space-y-3 z-20 order-2 lg:order-1">
            <span className="font-mono text-[10px] sm:text-xs uppercase tracking-[0.26em] text-[#FACC15] font-bold block">
              STREETWEAR / LOOKBOOK
            </span>
            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight text-[#F5F5F5] leading-[1.04] text-balance max-w-[16ch]">
              {activeTitle}
            </h1>
            <p className="text-xs sm:text-sm text-neutral-300 max-w-[46ch] leading-relaxed text-pretty hidden sm:block">
              Drop-shoulder architectural silhouette. Custom-printed in small batches across verified 240–400 GSM textiles with express Pan-India delivery included.
            </p>
          </div>

          {/* Featured Drop Visual */}
          <div className="lg:col-span-6 relative h-[320px] sm:h-[420px] lg:h-[560px] w-full order-1 lg:order-2 flex items-center justify-center">
            {activeImg ? (
              <Image
                key={activeProduct.id + activeImg}
                src={activeImg}
                alt={`${activeTitle} (${lookLabel})`}
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover object-center transition-opacity duration-300"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-white/30 font-mono text-sm">
                RARE EMBER
              </div>
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#0F0F10] via-transparent to-[#0F0F10]/40 lg:bg-gradient-to-r lg:from-[#0F0F10] lg:via-[#0F0F10]/20 lg:to-transparent"
            />
          </div>

          {/* Bottom-Right Floating Pill CTA */}
          <Link
            href={productHref}
            className="absolute bottom-3.5 right-3.5 sm:bottom-6 sm:right-6 z-30 min-h-[44px] px-5 py-2.5 rounded-full bg-[#FACC15] hover:bg-[#eab308] text-[#0A0A0A] font-black text-xs sm:text-sm tracking-wide uppercase no-underline inline-flex items-center gap-1.5 shadow-[0_12px_30px_rgba(250,204,21,0.35)] transition-transform hover:scale-[1.03] active:scale-95"
          >
            <span>Shop {formatPrice(activePrice)}</span>
            <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Live region announcing active look for screen readers */}
      <p className="sr-only" role="status" aria-live="polite">
        {lookLabel}: {activeTitle}, {formatPrice(activePrice)}
      </p>

      {/* Below Hero: Horizontal Thumbnail Selector Strip with ← and → Arrows */}
      <div className="mt-3 sm:mt-4 flex items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={() => stepLook(-1)}
          aria-label="Previous hero look"
          className="w-11 h-11 rounded-xl border border-[var(--re-border)] bg-[var(--re-surface)] text-[var(--re-text)] hover:border-[#FACC15] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        </button>

        <div
          role="group"
          aria-label="Select hero look"
          className="flex-1 flex items-center gap-2 overflow-x-auto no-scrollbar py-1"
        >
          {looks.map((item, idx) => {
            const thumbImg = resolveProductImage(item.id, item.image_url);
            const isSelected = idx === activeIndex;
            const thumbTitle = cleanBrandTitle(item.title);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectLook(idx)}
                aria-current={isSelected ? 'true' : undefined}
                aria-label={`Look ${String(idx + 1).padStart(2, '0')}: ${thumbTitle}`}
                className={`relative w-14 h-16 sm:w-16 sm:h-20 rounded-xl overflow-hidden shrink-0 cursor-pointer transition-all bg-[#18181B] border-2 ${
                  isSelected
                    ? 'border-[#FACC15] ring-2 ring-[#FACC15]/40 scale-[1.03]'
                    : 'border-white/10 opacity-65 hover:opacity-100 hover:border-white/35'
                }`}
              >
                {thumbImg && (
                  <Image
                    src={thumbImg}
                    alt=""
                    fill
                    sizes="64px"
                    className="object-cover"
                  />
                )}
                <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded bg-black/80 text-[9px] font-mono font-bold text-[#F5F5F5] leading-none">
                  {String(idx + 1).padStart(2, '0')}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => stepLook(1)}
          aria-label="Next hero look"
          className="w-11 h-11 rounded-xl border border-[var(--re-border)] bg-[var(--re-surface)] text-[var(--re-text)] hover:border-[#FACC15] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Directly Underneath Thumbnail Strip: Single Horizontal Row of Quick-Filter Pills */}
      <nav
        aria-label="Quick drop filters"
        className="mt-3 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
      >
        <button
          type="button"
          onClick={() => onQuickFilter('all')}
          className="min-h-[40px] px-4 py-1.5 rounded-full bg-[#FACC15] text-[#0A0A0A] text-xs font-black uppercase tracking-wider whitespace-nowrap shrink-0 cursor-pointer border-none transition-transform active:scale-95"
        >
          All Drops
        </button>
        <button
          type="button"
          onClick={() => onQuickFilter('240')}
          className="min-h-[40px] px-4 py-1.5 rounded-full border border-[var(--re-border)] bg-[var(--re-surface)] text-[var(--re-text)] hover:border-[#FACC15] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          240 GSM Oversized
        </button>
        <button
          type="button"
          onClick={() => onQuickFilter('260')}
          className="min-h-[40px] px-4 py-1.5 rounded-full border border-[var(--re-border)] bg-[var(--re-surface)] text-[var(--re-text)] hover:border-[#FACC15] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          260 GSM Terry
        </button>
        <button
          type="button"
          onClick={() => onQuickFilter('rack')}
          className="min-h-[40px] px-4 py-1.5 rounded-full border border-[var(--re-border)] bg-[var(--re-surface)] text-[var(--re-text)] hover:border-[#FACC15] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          THE RACK
        </button>
        <button
          type="button"
          onClick={() => onQuickFilter('collections')}
          className="min-h-[40px] px-4 py-1.5 rounded-full border border-[var(--re-border)] bg-[var(--re-surface)] text-[var(--re-text)] hover:border-[#FACC15] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          Collections
        </button>
      </nav>
    </section>
  );
}

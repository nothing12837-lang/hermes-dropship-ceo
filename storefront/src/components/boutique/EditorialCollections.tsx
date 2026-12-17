'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, ArrowUpRight } from 'lucide-react';

const EDITORIAL_SERIES = [
  {
    id: 'apex-motorsport',
    tabLabel: 'Apex Motorsport',
    tagline: 'Track-spec archive.',
    title: 'APEX MOTORSPORT',
    meta: '240–260 GSM Structured Tees & Aeroknit Jerseys',
    image: '/images/lookbook/apex-motorsport-model.jpg',
    href: '/shop?cat=tees',
  },
  {
    id: 'monolith-ember',
    tabLabel: 'Monolith & Ember',
    tagline: 'Heavyweight mythology.',
    title: 'MONOLITH & EMBER',
    meta: '320–400 GSM Winter Fleece Hoodies & Acid Wash',
    image: '/images/lookbook/chrome-lotus-model.jpg',
    href: '/shop?cat=hoodies',
  },
  {
    id: 'crimson-archive',
    tabLabel: 'Crimson Archive',
    tagline: 'Obsidian & crimson.',
    title: 'CRIMSON ONI',
    meta: '320 GSM Acid Wash Fleece & Varsity Craft',
    image: '/images/lookbook/chrome-lotus-model.jpg',
    href: '/shop?cat=premium',
  },
  {
    id: 'tokyo-street',
    tabLabel: 'Tokyo Street',
    tagline: 'Gallery graphics.',
    title: 'TOKYO STREET',
    meta: '240 GSM Combed Cotton Architectural Drops',
    image: '/images/lookbook/apex-motorsport-model.jpg',
    href: '/shop?cat=tees',
  },
] as const;

export default function EditorialCollections() {
  const [activeSlide, setActiveSlide] = useState(0);
  const current = EDITORIAL_SERIES[activeSlide] || EDITORIAL_SERIES[0];

  const step = (delta: number) => {
    setActiveSlide((prev) => (prev + delta + EDITORIAL_SERIES.length) % EDITORIAL_SERIES.length);
  };

  return (
    <section
      id="collections"
      aria-labelledby="collections-heading"
      className="scroll-mt-24 space-y-5"
    >
      {/* Header + Clean Single-Row Reel Counter & Arrows */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-mono text-[10px] sm:text-xs uppercase tracking-[0.22em] text-[var(--re-muted)] font-bold block mb-1">
            EDIT / SERIES
          </span>
          <h2
            id="collections-heading"
            className="text-xl sm:text-3xl font-black tracking-tight text-[var(--re-text)]"
          >
            Shop by Collection
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-bold text-[var(--re-muted)] mr-1">
            {activeSlide + 1} / {EDITORIAL_SERIES.length}
          </span>
          <button
            type="button"
            onClick={() => step(-1)}
            aria-label="Previous collection"
            className="w-10 h-10 rounded-full border border-[var(--re-border)] bg-[var(--re-surface)] text-[var(--re-text)] hover:border-[#0D0D0F] dark:hover:border-[#FACC15] flex items-center justify-center cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => step(1)}
            aria-label="Next collection"
            className="w-10 h-10 rounded-full border border-[var(--re-border)] bg-[var(--re-surface)] text-[var(--re-text)] hover:border-[#0D0D0F] dark:hover:border-[#FACC15] flex items-center justify-center cursor-pointer transition-colors"
          >
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Interactive Feature Reel Banner */}
      <div className="dark-studio-surface relative overflow-hidden rounded-2xl sm:rounded-3xl bg-[#101012] border border-white/10 min-h-[260px] sm:min-h-[320px] flex flex-col justify-end p-6 sm:p-10 text-[#F5F5F5] shadow-2xl">
        <Image
          key={current.id}
          src={current.image}
          alt={current.title}
          fill
          loading="lazy"
          sizes="(max-width: 1024px) 100vw, 1400px"
          className="object-cover object-center transition-opacity duration-500"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/55 to-black/20 sm:bg-gradient-to-r sm:from-black/90 sm:via-black/55 sm:to-transparent"
        />
        <div className="relative z-10 max-w-xl space-y-2">
          <span className="font-editorial text-lg sm:text-2xl text-[#FACC15] block leading-none">
            {current.tagline}
          </span>
          <h3 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
            {current.title}
          </h3>
          <p className="font-mono text-[11px] sm:text-xs text-neutral-300 tracking-wider uppercase pb-1">
            {current.meta}
          </p>
          <Link
            href={current.href}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-5 py-2 rounded-full bg-[#FACC15] hover:bg-[#eab308] text-[#0A0A0A] font-black text-xs uppercase tracking-wider no-underline transition-transform hover:scale-[1.03]"
          >
            <span>Shop collection</span>
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Single-Row Scrollable Collection Selector Pills (Zero Multi-Line Orphan Wrap) */}
      <div
        role="tablist"
        aria-label="Collection series"
        className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
      >
        {EDITORIAL_SERIES.map((series, idx) => {
          const isSelected = idx === activeSlide;
          return (
            <button
              key={series.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveSlide(idx)}
              className={`min-h-[40px] px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isSelected
                  ? 'bg-[#0D0D0F] text-white border border-[#0D0D0F] dark:bg-[#FACC15] dark:text-[#0A0A0A] dark:border-[#FACC15]'
                  : 'bg-[var(--re-surface)] text-[var(--re-muted)] border border-[var(--re-border)] hover:text-[var(--re-text)]'
              }`}
            >
              {series.tabLabel}
            </button>
          );
        })}
      </div>

      {/* Permanent Two-Up Flagship Editorial Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
        {EDITORIAL_SERIES.slice(0, 2).map((card) => (
          <Link
            key={card.id}
            href={card.href}
            className="dark-studio-surface group relative overflow-hidden rounded-2xl sm:rounded-3xl bg-[#111111] border border-white/10 min-h-[280px] sm:min-h-[340px] flex flex-col justify-end p-6 sm:p-8 no-underline text-[#F5F5F5] shadow-xl"
          >
            <Image
              src={card.image}
              alt={card.title}
              fill
              loading="lazy"
              sizes="(max-width: 768px) 100vw, 50vw"
              className="object-cover object-center transition-transform duration-500 group-hover:scale-[1.04]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-black/15"
            />
            <div className="relative z-10 space-y-1.5">
              <p className="font-editorial text-base sm:text-lg text-neutral-300">
                {card.tagline}
              </p>
              <h3 className="text-2xl sm:text-3xl font-black tracking-tight text-[#F5F5F5]">
                {card.title}
              </h3>
              <p className="font-mono text-[11px] text-neutral-300 pb-2">{card.meta}</p>
              <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FACC15] text-[#0A0A0A] font-black text-xs uppercase tracking-wider transition-transform group-hover:scale-[1.03]">
                <span>Shop collection</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

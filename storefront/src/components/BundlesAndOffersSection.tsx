'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useCart } from '@/lib/store/cart';
import { ACTIVE_OFFERS, resolveCuratedBundles, type ResolvedBundleProduct } from '@/lib/data/bundles';
import { resolveProductImage } from '@/lib/data/fallback-images';
import { Check, Copy, Layers, Sparkles } from 'lucide-react';

export default function BundlesAndOffersSection({ compact = false }: { compact?: boolean }) {
  const { add, openCart } = useCart();
  const bundles = useMemo(() => resolveCuratedBundles(), []);
  const [selectedSizes, setSelectedSizes] = useState<Record<string, [string, string]>>(() => {
    const init: Record<string, [string, string]> = {};
    for (const b of bundles) {
      const s1 = b.resolvedItems[0]?.availableSizes.includes('L')
        ? 'L'
        : b.resolvedItems[0]?.availableSizes[0] || 'L';
      const s2 = b.resolvedItems[1]?.availableSizes.includes('L')
        ? 'L'
        : b.resolvedItems[1]?.availableSizes[0] || 'L';
      init[b.id] = [s1, s2];
    }
    return init;
  });
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [addedBundleId, setAddedBundleId] = useState<string | null>(null);

  if (bundles.length === 0) return null;

  const handleCopyCode = async (code: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(code);
      }
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {}
  };

  const handleAddBundle = (bundle: ResolvedBundleProduct) => {
    const pair = selectedSizes[bundle.id] || ['L', 'L'];
    bundle.resolvedItems.forEach((item, idx) => {
      const p = item.product;
      const chosenSize = pair[idx] || item.availableSizes[0] || 'L';
      const chosenColor = p.colors?.[0];
      const imgUrl = resolveProductImage(p.id, p.image_url);
      add(p.id, 1, {
        title: p.title,
        price: Number((item.priceInr / 85).toFixed(2)),
        price_inr: item.priceInr,
        size: chosenSize,
        color: chosenColor,
        emoji: p.emoji,
        imageUrl: imgUrl,
        gradient: p.gradient,
      });
    });
    setAddedBundleId(bundle.id);
    setTimeout(() => setAddedBundleId(null), 2000);
    openCart();
  };

  const updateSize = (bundleId: string, idx: 0 | 1, sz: string) => {
    setSelectedSizes((prev) => {
      const curr = prev[bundleId] || ['L', 'L'];
      const next: [string, string] = idx === 0 ? [sz, curr[1]] : [curr[0], sz];
      return { ...prev, [bundleId]: next };
    });
  };

  return (
    <section
      id="bundles-and-offers"
      className={`scroll-mt-24 ${compact ? 'mb-10' : ''} bg-white border border-black/[0.08] rounded-3xl p-5 sm:p-7 shadow-sm space-y-6`}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="text-[10px] sm:text-xs uppercase tracking-[0.2em] text-[#E04F33] font-bold mb-1 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" />
            <span>Curated Drop Duos &amp; Privilege Offers</span>
          </div>
          <h2 className="text-xl sm:text-3xl font-black tracking-tight text-zinc-950">
            Save More When You Pair Heavyweight Drops
          </h2>
          <p className="text-xs sm:text-sm text-neutral-600 mt-1 max-w-2xl">
            Pick sizes for both pieces in 1 tap—every duo unlocks instant Bag Tier Savings (₹69–₹149 OFF) plus promo code privilege at checkout.
          </p>
        </div>
        <Link
          href="/checkout"
          className="text-xs font-bold text-[#E04F33] hover:underline whitespace-nowrap"
        >
          Apply Codes in Checkout →
        </Link>
      </div>

      {/* Active Offers Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {ACTIVE_OFFERS.map((offer) => {
          const isCopied = copiedCode === offer.code;
          return (
            <div
              key={offer.code}
              className="rounded-2xl bg-[#12100E] text-white p-4 border border-white/10 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[10px] font-mono font-black uppercase tracking-wider px-2 py-0.5 rounded bg-[#FF4D24]/20 text-[#FF6B4A] border border-[#FF4D24]/40">
                    {offer.badge}
                  </span>
                  <span className="text-[10px] font-mono text-neutral-400">Min ₹{offer.minOrderInr}</span>
                </div>
                <p className="text-sm sm:text-base font-black text-white flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#FF6B4A] shrink-0" />
                  <span>{offer.title}</span>
                </p>
                <p className="text-[11px] text-neutral-300 mt-1 leading-relaxed">{offer.detail}</p>
              </div>
              <button
                type="button"
                onClick={() => handleCopyCode(offer.code)}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-mono font-bold text-white flex items-center justify-between gap-2 cursor-pointer transition-colors"
              >
                <span>CODE: {offer.code}</span>
                <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300 font-sans">
                  {isCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </>
                  )}
                </span>
              </button>
            </div>
          );
        })}
      </div>

      {/* 3 Curated 2-Piece Printed Bundles */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        {bundles.map((bundle) => {
          const pair = selectedSizes[bundle.id] || ['L', 'L'];
          const isAdded = addedBundleId === bundle.id;
          return (
            <div
              key={bundle.id}
              className="rounded-2xl bg-[#FAF8F5] border border-black/[0.08] p-4 sm:p-5 flex flex-col justify-between gap-4 hover:border-[#E04F33]/40 transition-colors"
            >
              <div className="space-y-3">
                <span className="inline-block text-[10px] font-mono font-black uppercase tracking-wider px-2.5 py-1 rounded bg-neutral-900 text-white">
                  {bundle.badge}
                </span>

                {/* Dual Product Preview */}
                <div className="grid grid-cols-2 gap-2">
                  {bundle.resolvedItems.map((item, idx) => {
                    const img =
                      resolveProductImage(item.product.id, item.product.image_url) ||
                      (Array.isArray(item.product.images) && item.product.images[0]) ||
                      'https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32585570/images/Front_1_c_9.jpg';
                    return (
                      <Link
                        key={item.product.id + idx}
                        href={`/product/${item.product.slug || item.product.id}`}
                        className="relative aspect-[4/5] rounded-xl overflow-hidden bg-white border border-black/[0.08] block group"
                      >
                        <Image
                          src={img}
                          alt={item.spec.label}
                          fill
                          sizes="(max-width: 1024px) 45vw, 15vw"
                          className="object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <span className="absolute bottom-1.5 inset-x-1.5 text-[9px] font-bold bg-black/80 text-white px-2 py-0.5 rounded text-center truncate">
                          {item.spec.label}
                        </span>
                      </Link>
                    );
                  })}
                </div>

                <div>
                  <h3 className="text-base sm:text-lg font-black text-zinc-950 leading-snug">
                    {bundle.title}
                  </h3>
                  <p className="text-xs text-neutral-600 mt-1 leading-relaxed">{bundle.subtitle}</p>
                </div>

                {/* Per-Garment Size Selectors */}
                <div className="space-y-2 pt-1">
                  {bundle.resolvedItems.map((item, idx) => (
                    <div key={item.spec.qikinkClientProductId + idx} className="bg-white p-2.5 rounded-xl border border-black/[0.06]">
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1.5">
                        <span>{item.spec.roleLabel}</span>
                        <span className="text-neutral-900 font-mono">Selected: {pair[idx]}</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {item.availableSizes.map((sz) => {
                          const active = pair[idx] === sz;
                          return (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => updateSize(bundle.id, idx as 0 | 1, sz)}
                              className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer border transition-colors ${
                                active
                                  ? 'bg-neutral-900 text-white border-neutral-900'
                                  : 'bg-neutral-50 text-neutral-700 border-black/10 hover:border-black/30'
                              }`}
                            >
                              {sz}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Price Summary + 1-Tap Add Both */}
              <div className="pt-3 border-t border-black/[0.08] space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-lg sm:text-xl font-black text-zinc-950">
                        ₹{bundle.withAutoTierInr.toLocaleString('en-IN')}
                      </span>
                      <span className="text-xs text-neutral-400 line-through font-medium">
                        ₹{bundle.regularTotalInr.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <p className="text-[11px] font-bold text-emerald-700">
                      Or ₹{bundle.withCouponInr.toLocaleString('en-IN')} with code {bundle.couponHint} (−₹{bundle.autoTierSavingsInr + bundle.couponSavings} total)
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleAddBundle(bundle)}
                  className="w-full min-h-[44px] py-3 px-4 rounded-xl font-bold text-xs sm:text-sm tracking-wide cursor-pointer btn-ember shadow-xs active:scale-[0.98] transition-all flex items-center justify-center gap-2 border-none"
                >
                  <span>{isAdded ? '✓ Added Both Pieces to Bag' : `Add Duo to Bag • ₹${bundle.withAutoTierInr.toLocaleString('en-IN')}`}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

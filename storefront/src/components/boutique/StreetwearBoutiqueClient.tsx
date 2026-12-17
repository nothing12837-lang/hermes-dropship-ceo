'use client';

import { useState } from 'react';
import type { Product } from '@/lib/data/products';
import HeroLookbookSwitcher from './HeroLookbookSwitcher';
import TheRackCarousel, { type RackFilterKey } from './TheRackCarousel';
import EditorialCollections from './EditorialCollections';

interface Props {
  heroLooks: Product[];
  rackProducts: Product[];
}

export default function StreetwearBoutiqueClient({
  heroLooks,
  rackProducts,
}: Props) {
  const [heroIndex, setHeroIndex] = useState(0);
  const [rackFilter, setRackFilter] = useState<RackFilterKey>('all');

  const handleQuickFilter = (target: RackFilterKey | 'collections' | 'rack') => {
    if (target === 'collections') {
      document.getElementById('collections')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (target === 'rack') {
      document.getElementById('the-rack')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    setRackFilter(target);
    document.getElementById('the-rack')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="max-w-[1600px] 2xl:max-w-[1760px] mx-auto px-3 sm:px-6 lg:px-10 pt-3 sm:pt-5 pb-24 md:pb-16 flex flex-col gap-10 sm:gap-14">
      <HeroLookbookSwitcher
        looks={heroLooks}
        activeIndex={heroIndex}
        onSelectLook={setHeroIndex}
        onQuickFilter={handleQuickFilter}
      />

      <TheRackCarousel
        products={rackProducts}
        activeFilter={rackFilter}
        onFilterChange={setRackFilter}
      />

      <EditorialCollections />

      {/* Minimal Storefront Assurance Strip */}
      <section className="rounded-2xl border border-[var(--re-border)] bg-[var(--re-surface)] px-4 sm:px-6 py-4 grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div>
          <span className="font-mono text-[10px] font-bold uppercase text-[#FACC15] block">
            01 / SHIPPING
          </span>
          <span className="font-bold text-[var(--re-text)]">
            Free Express Air Delivery
          </span>
        </div>
        <div>
          <span className="font-mono text-[10px] font-bold uppercase text-[#FACC15] block">
            02 / PREPAID PERK
          </span>
          <span className="font-bold text-[var(--re-text)]">
            Extra ₹50 Off (PREPAID50)
          </span>
        </div>
        <div>
          <span className="font-mono text-[10px] font-bold uppercase text-[#FACC15] block">
            03 / COD BOOKING
          </span>
          <span className="font-bold text-[var(--re-text)]">
            ₹100 Advance UPI Verified
          </span>
        </div>
        <div>
          <span className="font-mono text-[10px] font-bold uppercase text-[#FACC15] block">
            04 / GUARANTEE
          </span>
          <span className="font-bold text-[var(--re-text)]">
            7-Day 360° Unboxing Shield
          </span>
        </div>
      </section>
    </div>
  );
}

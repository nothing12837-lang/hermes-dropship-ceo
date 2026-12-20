'use client';

import type { Product } from '@/lib/data/products';
import {
  EditorialSplitShowcase,
  MinimalPickGridSection,
} from './EditorialPickGrids';
import HangingRackHero from './HangingRackHero';
import SilhouetteCategories from './SilhouetteCategories';

interface Props {
  signatureOriginals: Product[];
  freshDrops: Product[];
  rackProducts: Product[];
}

export default function StreetwearBoutiqueClient({
  signatureOriginals,
  freshDrops,
  rackProducts,
}: Props) {
  const teesLead =
    signatureOriginals.find((p) => /motorsport|monolith|tee|t-shirt/i.test(p.title)) ||
    signatureOriginals[0] ||
    rackProducts[0];
  const hoodiesLead =
    rackProducts.find((p) => /hoodie/i.test(p.title)) || signatureOriginals[2] || rackProducts[0];

  return (
    <div className="w-full pb-24 md:pb-16">
      {/* Flagship Full-Bleed Interactive 3D Hanging Garment Rack */}
      <HangingRackHero products={rackProducts} />

      <div className="max-w-[1600px] 2xl:max-w-[1760px] mx-auto px-3 sm:px-6 lg:px-10 pt-10 sm:pt-14 flex flex-col gap-10 sm:gap-16">
        <MinimalPickGridSection
          eyebrow="CURATED ARCHIVE"
          heading="Signature Originals"
          ctaLabel="Explore All"
          ctaHref="/shop"
          items={signatureOriginals}
          asHeading="h2"
        />

        <EditorialSplitShowcase teesLead={teesLead} hoodiesLead={hoodiesLead} />

        <MinimalPickGridSection
          eyebrow="NEW DROPS"
          heading="Fresh Arrivals"
          ctaLabel="Shop All Drops"
          ctaHref="/shop"
          items={freshDrops}
        />

        <SilhouetteCategories products={rackProducts} />

        {/* Minimal Storefront Assurance Strip */}
        <section className="rounded-2xl border border-[var(--re-border)] bg-[var(--re-surface)] px-4 sm:px-6 py-4 grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs shadow-xs">
          <div>
            <span className="font-mono text-[10px] font-bold uppercase text-[#B45309] dark:text-[#FACC15] block">
              01 / SHIPPING
            </span>
            <span className="font-bold text-[var(--re-text)]">
              Free Express Air Delivery
            </span>
          </div>
          <div>
            <span className="font-mono text-[10px] font-bold uppercase text-[#B45309] dark:text-[#FACC15] block">
              02 / PREPAID PERK
            </span>
            <span className="font-bold text-[var(--re-text)]">
              Extra ₹50 Off (PREPAID50)
            </span>
          </div>
          <div>
            <span className="font-mono text-[10px] font-bold uppercase text-[#B45309] dark:text-[#FACC15] block">
              03 / COD BOOKING
            </span>
            <span className="font-bold text-[var(--re-text)]">
              ₹100 Advance UPI Verified
            </span>
          </div>
          <div>
            <span className="font-mono text-[10px] font-bold uppercase text-[#B45309] dark:text-[#FACC15] block">
              04 / GUARANTEE
            </span>
            <span className="font-bold text-[var(--re-text)]">
              7-Day 360° Unboxing Shield
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}

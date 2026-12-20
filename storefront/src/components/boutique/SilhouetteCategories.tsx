'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import type { Product } from '@/lib/data/products';
import { resolveProductImage } from '@/lib/data/fallback-images';

interface Props {
  products: Product[];
}

export default function SilhouetteCategories({ products }: Props) {
  const findLead = (qid: string, fallbackMatcher: RegExp) => {
    const found =
      products.find((p) => p.qikinkClientProductId === qid || p.id.includes(qid)) ||
      products.find((p) => fallbackMatcher.test(`${p.title} ${p.id}`));
    return found ? resolveProductImage(found.id, found.image_url) : undefined;
  };

  const tiles = [
    {
      id: 'oversized-240',
      label: '240 GSM Oversized',
      sub: 'Structured Cotton Tees',
      href: '/shop?cat=tees',
      image: findLead('32585584', /monolith|tokyo|chrome\s*bengaluru/i) || 'https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32585584/images/Front_1_c_53.jpg',
    },
    {
      id: 'terry-260',
      label: '260 GSM Terry',
      sub: 'Dense French Terry',
      href: '/shop?cat=premium',
      image: findLead('32585577', /260\s*gsm|terry|apex\s*motorsport/i) || 'https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32585577/images/Front_1_c_25.jpg',
    },
    {
      id: 'hoodies-heavy',
      label: 'Heavyweight Hoodies',
      sub: '320–400 GSM Fleece',
      href: '/shop?cat=hoodies',
      image: findLead('32493938', /hoodie|chrome\s*lotus|tiger/i) || 'https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32493938/images/Front_1_c_43.jpg',
    },
    {
      id: 'varsity-outerwear',
      label: 'Varsity & Acid Wash',
      sub: 'Outerwear & Embroidery',
      href: '/shop?cat=jackets',
      image: findLead('32611694', /varsity|embroider|lion\s*heraldry/i) || 'https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32585570/images/Front_1_c_9.jpg',
    },
  ];

  return (
    <section id="silhouettes" aria-labelledby="silhouettes-heading" className="scroll-mt-24 space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <span className="font-mono text-[10px] sm:text-xs uppercase tracking-[0.22em] text-[var(--re-muted)] font-bold block mb-1">
            ARCHITECTURE
          </span>
          <h2
            id="silhouettes-heading"
            className="text-xl sm:text-3xl font-black tracking-tight text-[var(--re-text)]"
          >
            Shop by Silhouette
          </h2>
        </div>
        <Link
          href="/shop"
          className="text-xs font-bold text-[var(--re-text)] hover:opacity-70 underline underline-offset-4 whitespace-nowrap shrink-0 inline-flex items-center gap-1"
        >
          <span>View all drops</span>
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        {tiles.map((tile) => (
          <Link
            key={tile.id}
            href={tile.href}
            className="group relative aspect-[4/5] overflow-hidden rounded-2xl bg-[var(--re-studio-well)] border border-[var(--re-border)] shadow-xs no-underline transition-all duration-300 hover:shadow-xl hover:border-[#FACC15]/70"
          >
            <Image
              src={tile.image}
              alt={tile.label}
              fill
              loading="lazy"
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 360px"
              className="object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.05]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 via-black/20 to-transparent"
            />
            {/* Consistently floating crisp pill inside bottom-left across all screen widths */}
            <div className="absolute inset-x-2.5 bottom-2.5 sm:inset-x-3.5 sm:bottom-3.5 flex items-end justify-between gap-2">
              <div className="px-3 py-1.5 rounded-full bg-white text-[#0D0D0F] shadow-md flex items-center gap-1.5 max-w-full group-hover:bg-[#FACC15] transition-colors">
                <span className="text-[11px] sm:text-xs font-black tracking-tight truncate">
                  {tile.label}
                </span>
                <ArrowUpRight className="w-3 h-3 shrink-0" aria-hidden="true" />
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import {
  cleanBrandTitle,
  enforcePriceFloor,
  formatPrice,
  getGarmentSpecBadge,
  type Product,
} from '@/lib/data/products';
import { getColorHex } from '@/lib/data/colors';
import { resolveProductImage } from '@/lib/data/fallback-images';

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

function StudioPickCard({ product, priority = false }: { product: Product; priority?: boolean }) {
  const item = enforcePriceFloor(product);
  const title = cleanBrandTitle(item.title);
  const price = item.price_inr || item.price;
  const img = resolveProductImage(item.id, item.image_url);
  const hoverImg =
    Array.isArray(item.images) &&
    item.images.find((u) => u && u !== img && !/Back_/i.test(u));
  const [hovered, setHovered] = useState(false);

  const compactGsm = getGarmentSpecBadge(item)
    .replace('380 GSM BRUSHED FLEECE', '380 GSM')
    .replace('400 GSM HEAVYWEIGHT FLEECE', '400 GSM')
    .replace('320 GSM ACID WASH FLEECE', '320 GSM')
    .replace('320 GSM FRENCH TERRY', '320 GSM')
    .replace('300 GSM FRENCH TERRY', '300 GSM')
    .replace('300 GSM VARSITY FLEECE', '300 GSM')
    .replace('240 GSM ACID WASH COTTON', '240 GSM')
    .replace('240 GSM STRUCTURED COTTON', '240 GSM')
    .replace('240 GSM AEROKNIT MESH', '240 GSM')
    .replace('260 GSM FRENCH TERRY', '260 GSM');

  return (
    <Link
      href={toProductHref(item)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="group flex flex-col no-underline text-[var(--re-text)]"
    >
      <div className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl bg-[var(--re-studio-well)] border border-[var(--re-border)] shadow-xs transition-all duration-300 group-hover:shadow-lg group-hover:border-[#FACC15]/60">
        {img && (
            <Image
              src={img}
              alt={title}
              fill
              priority={priority}
              loading={priority ? undefined : 'lazy'}
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 360px"
            className={`object-cover object-center transition-all duration-500 ease-out ${
              hovered && hoverImg ? 'opacity-0 scale-[1.03]' : 'group-hover:scale-[1.04]'
            }`}
          />
        )}
        {hovered && hoverImg && (
          <Image
            src={hoverImg}
            alt={`${title} studio detail`}
            fill
            sizes="(max-width: 1024px) 25vw, 360px"
            className="object-cover object-center scale-[1.04] transition-all duration-500 ease-out"
          />
        )}
      </div>

      <div className="pt-2.5 sm:pt-3 px-0.5 flex flex-col gap-1">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-xs sm:text-sm font-bold tracking-tight text-[var(--re-text)] line-clamp-1 group-hover:opacity-75 transition-opacity">
            {title}
          </h3>
          <span className="font-mono text-[10px] text-[var(--re-muted)] shrink-0 hidden sm:inline">
            {compactGsm}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs sm:text-sm font-black text-[var(--re-text)] tracking-tight">
            {formatPrice(price)}
          </span>
          {item.colors && item.colors.length > 0 && (
            <div className="flex items-center gap-1" aria-hidden="true">
              {item.colors.slice(0, 4).map((c) => (
                <span
                  key={c}
                  className="w-2 h-2 rounded-full border border-black/20 dark:border-white/25 inline-block"
                  style={{ backgroundColor: getColorHex(c) }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}

interface PickGridSectionProps {
  eyebrow: string;
  heading: string;
  ctaLabel: string;
  ctaHref: string;
  items: Product[];
  asHeading?: 'h1' | 'h2';
}

export function MinimalPickGridSection({
  eyebrow,
  heading,
  ctaLabel,
  ctaHref,
  items,
  asHeading = 'h2',
}: PickGridSectionProps) {
  if (!items || items.length === 0) return null;

  const HeadingTag = asHeading;

  return (
    <section aria-label={heading} className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <span className="font-mono text-[10px] sm:text-xs uppercase tracking-[0.22em] text-[var(--re-muted)] font-bold block mb-1">
            {eyebrow}
          </span>
          <HeadingTag
            className={`${
              asHeading === 'h1' ? 'text-2xl sm:text-4xl' : 'text-xl sm:text-3xl'
            } font-black tracking-tight text-[var(--re-text)]`}
          >
            {heading}
          </HeadingTag>
        </div>
        <Link
          href={ctaHref}
          className="text-xs font-bold text-[var(--re-text)] hover:opacity-70 underline underline-offset-4 whitespace-nowrap shrink-0 inline-flex items-center gap-1"
        >
          <span>{ctaLabel}</span>
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        {items.slice(0, 4).map((item, idx) => (
          <StudioPickCard key={item.id} product={item} priority={asHeading === 'h1' && idx < 2} />
        ))}
      </div>
    </section>
  );
}

interface EditorialSplitShowcaseProps {
  teesLead?: Product;
  hoodiesLead?: Product;
}

export function EditorialSplitShowcase({
  teesLead,
  hoodiesLead,
}: EditorialSplitShowcaseProps) {
  const teesImg = teesLead
    ? resolveProductImage(teesLead.id, teesLead.image_url)
    : 'https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32585577/images/Front_1_c_25.jpg';
  const hoodiesImg = hoodiesLead
    ? resolveProductImage(hoodiesLead.id, hoodiesLead.image_url)
    : 'https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32585570/images/Front_1_c_9.jpg';

  const panels = [
    {
      id: 'oversized-tees',
      tagline: 'Street Architecture.',
      title: 'Oversized Studio Tees',
      spec: '240–260 GSM Structured Cotton & Terry',
      cta: 'Shop Tees',
      href: '/shop?cat=tees',
      image: teesImg || 'https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32585577/images/Front_1_c_25.jpg',
    },
    {
      id: 'heavyweight-fleece',
      tagline: 'Winter Weight.',
      title: '320–400 GSM Fleece',
      spec: 'Brushed Cotton & Acid-Wash Hoodies',
      cta: 'Shop Hoodies',
      href: '/shop?cat=hoodies',
      image: hoodiesImg || 'https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32585570/images/Front_1_c_9.jpg',
    },
  ];

  return (
    <section aria-label="Featured Apparel Divisions" className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-5">
      {panels.map((panel) => (
        <Link
          key={panel.id}
          href={panel.href}
          className="dark-studio-surface group relative overflow-hidden rounded-2xl sm:rounded-3xl bg-[#111111] border border-white/10 min-h-[340px] sm:min-h-[430px] flex flex-col justify-end p-5 sm:p-8 no-underline text-[#F5F5F5] shadow-xl"
        >
          <Image
            src={panel.image}
            alt={panel.title}
            fill
            loading="lazy"
            sizes="(max-width: 768px) 100vw, 50vw"
            className="object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.04]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-black/10"
          />
          <div className="relative z-10 flex flex-col items-start gap-2">
            <span className="font-editorial text-lg sm:text-2xl text-[#F5F5F5]/90 leading-none">
              {panel.tagline}
            </span>
            <h3 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              {panel.title}
            </h3>
            <p className="font-mono text-[10px] sm:text-xs text-neutral-300 tracking-wider uppercase mb-1">
              {panel.spec}
            </p>
            <span className="min-h-[40px] px-5 py-2 rounded-full bg-white text-[#0A0A0A] group-hover:bg-[#FACC15] font-black text-xs uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors shadow-lg">
              <span>{panel.cta}</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </div>
        </Link>
      ))}
    </section>
  );
}

'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useWishlist } from '@/lib/store/wishlist';
import { resolveProductImage } from '@/lib/data/fallback-images';
import { cleanBrandTitle, formatSizeRange, getGarmentSpecBadge } from '@/lib/data/products';
import { getColorHex } from '@/lib/data/colors';
import { useGeo } from '@/context/GeoContext';

interface ProductCardProps {
  id: string;
  slug?: string;
  emoji?: string;
  tag?: string;
  tagColor?: string;
  tagBg?: string;
  title: string;
  desc?: string;
  price: string;
  oldPrice?: string;
  rawPrice?: number;
  rawComparePrice?: number;
  gradient?: string;
  imageUrl?: string;
  chapter?: string;
  pet?: 'dog' | 'cat' | 'both';
  rating?: number;
  reviews?: number;
  discount?: number;
  rank?: number;
  inStock?: boolean;
  stock?: number;
  priority?: boolean;
  images?: string[];
  isPrebuilt?: boolean;
  lockedSvgMotif?: string;
  lockedGraphicTitle?: string;
  lockedGraphicPlacement?: string;
  lockedAccentHex?: string;
  sizes?: string[];
  colors?: string[];
}

export default function ProductCard({
  id,
  slug,
  tag,
  title,
  price,
  rawPrice,
  imageUrl,
  chapter,
  rank,
  inStock = true,
  stock,
  priority = false,
  images,
  isPrebuilt,
  lockedSvgMotif,
  lockedGraphicTitle,
  lockedGraphicPlacement,
  lockedAccentHex,
  sizes,
  colors,
}: ProductCardProps) {
  const { has, toggle } = useWishlist();
  const { formatPrice: geoFormatPrice } = useGeo();
  const wished = has(id);
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedSrc = resolveProductImage(id, imageUrl);
  const showImage = Boolean(resolvedSrc) && !imgFailed;
  const hoverSrc = (() => {
    if (!Array.isArray(images) || images.length === 0) return null;
    return images.find((u) => u && u !== resolvedSrc && !/Back_/i.test(u)) || null;
  })();
  const [hoverImgFailed, setHoverImgFailed] = useState(false);
  const [canHover, setCanHover] = useState(false);
  const [hovered, setHovered] = useState(false);
  useEffect(() => {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      setCanHover(window.matchMedia('(hover: hover) and (min-width: 768px)').matches);
    }
  }, []);
  const isInStock = inStock !== false && (stock == null || stock > 0);

  const cleanSlug = (slug || id)
    .replace(/^qikink-(?:t-shirts-|tops-|hoodies-|accessories-|bottomwear-|bags-|drinkware-|home-decor-|kids-clothes-|pet-products-)?/, 'rare-ember-')
    .replace(/^qikink-/, 'rare-ember-')
    .replace(/^meesho-/, '');
  const productHref = `/product/${cleanSlug}`;
  const cleanTitle = cleanBrandTitle(title);

  const inr = rawPrice ?? (parseFloat(price.replace(/[^0-9.]/g, '')) || 799);
  const displayPrice = rawPrice ? geoFormatPrice(rawPrice) : (price.startsWith('₹') ? price : geoFormatPrice(inr));

  const itemSearch = `${cleanTitle} ${id} ${tag || ''}`.toLowerCase();
  const fabricTag = getGarmentSpecBadge({ title: cleanTitle, id, tag });
  const compactFabricTag = fabricTag
    .replace('380 GSM BRUSHED FLEECE', '380 GSM FLEECE')
    .replace('400 GSM HEAVYWEIGHT FLEECE', '400 GSM FLEECE')
    .replace('320 GSM ACID WASH FLEECE', '320 GSM ACID FLEECE')
    .replace('320 GSM FRENCH TERRY', '320 GSM TERRY')
    .replace('300 GSM FRENCH TERRY', '300 GSM TERRY')
    .replace('300 GSM VARSITY FLEECE', '300 GSM VARSITY')
    .replace('240 GSM ACID WASH COTTON', '240 GSM ACID WASH')
    .replace('240 GSM STRUCTURED COTTON', '240 GSM COTTON')
    .replace('240 GSM AEROKNIT MESH', '240 GSM MESH');

  const quickViewText = (() => {
    const isApparelCard = /jersey|tee|shirt|hoodie|dress|crop|jogger|polo|sweatshirt|jacket|skirt|vest/i.test(itemSearch);
    if (!isApparelCard && (/\b(mat|pad|desk\s*mat|mouse\s*pad)\b|desk-mat/i.test(itemSearch))) return '900×400mm Surface';
    if (!isApparelCard && (/\b(mug|cup|drinkware)\b/i.test(itemSearch))) return '330ml Ceramic';
    if (!isApparelCard && (/\b(case|phone|iphone|samsung)\b/i.test(itemSearch))) return 'Drop Protection';
    if (sizes && sizes.length > 0) return formatSizeRange(sizes);
    return 'Sizes XS–3XL';
  })();

  const handleWishlist = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    toggle(id);
  };

  const isLcpCandidate = priority || (typeof rank === 'number' && rank <= 2);

  return (
    <article
      onMouseEnter={() => canHover && setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="group relative flex flex-col h-full rounded-2xl bg-[var(--re-surface)] text-[var(--re-text)] border border-[var(--re-border)] hover:border-[#FACC15]/70 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-[#0D0D0F] dark:has-[a:focus-visible]:outline-[#FACC15] shadow-xs card-luxury-hover overflow-hidden transition-colors"
    >
      {/* Garment Image Region (Consistent 4:5 Aspect Ratio) */}
      <div className="relative aspect-[4/5] bg-[var(--re-studio-well)] overflow-hidden">
        {showImage ? (
          <>
            <Image
              src={resolvedSrc as string}
              alt={cleanTitle}
              fill
              priority={isLcpCandidate}
              loading={isLcpCandidate ? undefined : 'lazy'}
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              quality={85}
              className={`block object-cover object-center transition-all duration-500 ease-out ${
                canHover && hovered && hoverSrc && !hoverImgFailed
                  ? 'opacity-0 scale-[1.03]'
                  : 'group-hover:scale-[1.04]'
              }`}
              onError={() => setImgFailed(true)}
            />
            {canHover && hovered && hoverSrc && hoverSrc.trim().length > 0 && !hoverImgFailed && (
              <Image
                src={hoverSrc}
                alt={`${cleanTitle} alternate view`}
                fill
                sizes="(max-width: 1024px) 33vw, 25vw"
                quality={85}
                className="block object-cover object-center scale-[1.04] transition-all duration-500 ease-out"
                onError={() => setHoverImgFailed(true)}
              />
            )}
          </>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-[#F7F4EF] text-neutral-400">
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-500">Rare Ember</span>
            <span className="text-[11px] text-neutral-400 mt-1">{cleanTitle}</span>
          </div>
        )}

        {/* Minimalist Top Bar: Concise GSM Pill & Independent Wishlist Toggle */}
        <div className="absolute top-2 inset-x-2 sm:top-2.5 sm:inset-x-2.5 flex items-start justify-between gap-1.5 pointer-events-none">
          <span className="text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-1 rounded-md bg-black/80 text-white tracking-wider uppercase backdrop-blur-xs leading-none">
            {compactFabricTag}
          </span>

          <button
            type="button"
            onClick={handleWishlist}
            aria-label={wished ? 'Remove from wishlist' : 'Add to wishlist'}
            className="relative z-10 pointer-events-auto shrink-0 w-8 h-8 rounded-full border border-black/10 cursor-pointer flex items-center justify-center bg-white/95 shadow-xs hover:border-[#0D0D0F] active:scale-95 transition-all after:content-[''] after:absolute after:-inset-1.5"
            style={{ color: wished ? '#B91C1C' : '#0D0D0F' }}
          >
            <span className="text-sm font-bold leading-none" aria-hidden="true">{wished ? '♥' : '♡'}</span>
          </button>
        </div>

        {/* Desktop Slide-Up Fit Indicator */}
        <div className="absolute inset-x-0 bottom-0 translate-y-full group-hover:translate-y-0 transition-transform duration-300 ease-out bg-white/90 backdrop-blur-sm px-3 py-1.5 flex items-center justify-center text-[10px] font-semibold tracking-wider uppercase text-neutral-800 pointer-events-none hidden sm:flex border-t border-black/[0.06]">
          <span>{quickViewText}</span>
        </div>

        {!isInStock && (
          <div className="absolute inset-0 bg-white/75 backdrop-blur-xs flex items-center justify-center z-20">
            <span className="text-[11px] font-black uppercase tracking-wider px-3 py-1 bg-[#0D0D0F] text-white rounded">
              Restocking Soon
            </span>
          </div>
        )}
      </div>

      {/* Minimal Luxury Details: Stretched Title Link, Clean Price & Swatch Dots */}
      <div className="p-2.5 sm:p-4 flex flex-col flex-1 gap-1.5 sm:gap-2.5">
        <h3 className="text-[13px] sm:text-sm font-semibold text-[var(--re-text)] line-clamp-2 min-h-[2.25rem] leading-snug tracking-tight">
          <Link
            href={productHref}
            className="no-underline text-inherit group-hover:opacity-75 transition-opacity focus-visible:outline-none after:content-[''] after:absolute after:inset-0"
          >
            {cleanTitle}
          </Link>
        </h3>

        <div className="mt-auto flex items-center justify-between gap-2 pt-0.5">
          <span className="text-sm sm:text-base font-black text-[var(--re-text)] tracking-tight">
            {displayPrice}
          </span>

          {colors && colors.length > 0 && (
            <div
              className="relative z-10 flex items-center gap-1 shrink-0"
              title={`Available in: ${colors.join(', ')}`}
            >
              {colors.slice(0, 5).map((c) => (
                <span
                  key={c}
                  title={c}
                  className="w-2.5 h-2.5 rounded-full border border-black/20 inline-block"
                  style={{ backgroundColor: getColorHex(c), forcedColorAdjust: 'none' }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

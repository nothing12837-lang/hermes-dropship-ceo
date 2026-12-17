'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Search, X } from 'lucide-react';
import {
  cleanBrandTitle,
  enforcePriceFloor,
  formatPrice,
  getGarmentSpecBadge,
  isDisallowed180GsmOrThin,
  isKidsProduct,
  products,
} from '@/lib/data/products';
import { resolveProductImage } from '@/lib/data/fallback-images';
import { useTheme } from '@/context/ThemeContext';

const TRENDING_SEARCHES = [
  '240 GSM Oversized',
  '260 GSM Terry',
  '380 GSM Hoodie',
  'Monolith Wings',
  'Apex Motorsport',
  'Acid Wash',
  'Varsity Jacket',
];

function toProductHref(id: string, slug?: string): string {
  const cleanSlug = (slug || id)
    .replace(
      /^qikink-(?:t-shirts-|tops-|hoodies-|accessories-|bottomwear-|bags-|drinkware-|home-decor-|kids-clothes-|pet-products-)?/,
      'rare-ember-'
    )
    .replace(/^qikink-/, 'rare-ember-')
    .replace(/^meesho-/, '');
  return `/product/${cleanSlug}`;
}

interface SmartSearchProps {
  autoFocus?: boolean;
  onNavigate?: () => void;
}

/**
 * Product-first instant boutique search: filters verified printed streetwear drops
 * live in the client dropdown without blog noise or static clutter.
 */
export default function SmartSearch({ autoFocus = false, onNavigate }: SmartSearchProps) {
  const [focused, setFocused] = useState(false);
  const [value, setValue] = useState('');
  const router = useRouter();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) {
      const id = requestAnimationFrame(() => {
        inputRef.current?.focus();
        setFocused(true);
      });
      return () => cancelAnimationFrame(id);
    }
  }, [autoFocus]);

  useEffect(() => {
    if (!focused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFocused(false);
        onNavigate?.();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [focused, onNavigate]);

  const searchableDrops = useMemo(
    () =>
      products
        .filter(
          (p) =>
            (p.is_printed === true || (p as any).isPrinted === true) &&
            !p.id.startsWith('bundle-') &&
            !isKidsProduct(p) &&
            !isDisallowed180GsmOrThin(p) &&
            p.active !== false
        )
        .map(enforcePriceFloor),
    []
  );

  const liveMatches = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    return searchableDrops.filter((p) => {
      const haystack = `${cleanBrandTitle(p.title)} ${p.category || ''} ${p.short || ''} ${p.tag || ''} ${p.chapter || ''} ${(p.colors || []).join(' ')} ${getGarmentSpecBadge(p)}`.toLowerCase();
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [value, searchableDrops]);

  const go = (q: string) => {
    const query = q.trim();
    if (!query) return;
    setFocused(false);
    onNavigate?.();
    router.push(`/shop?q=${encodeURIComponent(query)}`);
  };

  return (
    <>
      <AnimatePresence>
        {focused && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setFocused(false)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 150,
              background: 'rgba(10,10,12,0.48)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
            }}
          />
        )}
      </AnimatePresence>

      <form
        role="search"
        data-tool-name="siteSearch"
        data-tool-description="Search Rare Ember streetwear catalog for 240 GSM oversized tees, 260 GSM terry drops, acid wash hoodies, and varsity outerwear"
        onSubmit={(e) => {
          e.preventDefault();
          go(value);
        }}
        style={{
          position: 'relative',
          zIndex: focused ? 151 : 1,
          flex: '1 1 0%',
          width: '100%',
          minWidth: 0,
          maxWidth: focused ? '640px' : '100%',
          transition: 'max-width 0.3s cubic-bezier(0.16,1,0.3,1)',
        }}
      >
        <div
          className={`flex items-center gap-2 w-full min-w-0 overflow-hidden transition-all ${
            focused
              ? isDark
                ? 'rounded-2xl border-2 border-[#FACC15] bg-[#141416] px-4 py-3 shadow-2xl'
                : 'rounded-2xl border-2 border-[#0D0D0F] bg-white px-4 py-3 shadow-2xl'
              : isDark
                ? 'rounded-full border border-white/15 bg-white/5 px-3.5 py-2'
                : 'rounded-full border border-black/10 bg-black/[0.04] px-3.5 py-2'
          }`}
        >
          <Search
            className={`w-4 h-4 shrink-0 ${isDark ? 'text-neutral-400' : 'text-neutral-500'}`}
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            name="q"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (!focused) setFocused(true);
            }}
            onFocus={() => setFocused(true)}
            placeholder="Search tees, hoodies…"
            aria-label="Search products"
            autoComplete="off"
            className={`flex-1 w-full min-w-0 border-none outline-none bg-transparent text-sm font-semibold ${
              isDark
                ? 'text-[#F5F5F5] placeholder:text-neutral-500'
                : 'text-[#0D0D0F] placeholder:text-neutral-400'
            }`}
          />
          {value && (
            <button
              type="button"
              onClick={() => {
                setValue('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 cursor-pointer border-none ${
                isDark ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-black/[0.06] text-black hover:bg-black/10'
              }`}
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          {focused && value.trim() && (
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-full bg-[#FACC15] hover:bg-[#eab308] text-[#0A0A0A] font-black text-xs uppercase tracking-wider cursor-pointer border-none shrink-0 flex items-center gap-1"
            >
              <span>Shop</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <AnimatePresence>
          {focused && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className={`absolute top-[calc(100%+0.55rem)] left-0 right-0 rounded-2xl border shadow-2xl p-4 max-h-[min(70vh,460px)] overflow-y-auto ${
                isDark
                  ? 'bg-[#121214] border-white/15 text-[#F5F5F5]'
                  : 'bg-white border-black/10 text-[#0D0D0F]'
              }`}
            >
              {value.trim() ? (
                liveMatches.length > 0 ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-[10px] font-mono font-bold uppercase tracking-[0.2em] text-neutral-500">
                      <span>Matching Garments ({liveMatches.length})</span>
                      <button
                        type="button"
                        onClick={() => go(value)}
                        className={`font-bold hover:underline bg-transparent border-none cursor-pointer p-0 ${
                          isDark ? 'text-[#FACC15]' : 'text-[#0D0D0F]'
                        }`}
                      >
                        View all →
                      </button>
                    </div>
                    <ul className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                      {liveMatches.slice(0, 6).map((item) => {
                        const title = cleanBrandTitle(item.title);
                        const img = resolveProductImage(item.id, item.image_url);
                        const itemPrice = item.price_inr || item.price;
                        const spec = getGarmentSpecBadge(item);
                        const href = toProductHref(item.id, (item as any).slug);
                        return (
                          <li key={item.id}>
                            <Link
                              href={href}
                              onClick={() => {
                                setFocused(false);
                                onNavigate?.();
                              }}
                              className={`flex items-center gap-3 py-2.5 px-2 -mx-2 rounded-xl no-underline transition-colors ${
                                isDark ? 'hover:bg-white/5 text-[#F5F5F5]' : 'hover:bg-[#FAF8F5] text-[#0D0D0F]'
                              }`}
                            >
                              <div className="relative w-11 h-14 rounded-lg overflow-hidden bg-[#F4F1EA] shrink-0 border border-black/[0.06]">
                                {img && (
                                  <Image
                                    src={img}
                                    alt={title}
                                    fill
                                    sizes="44px"
                                    className="object-cover"
                                  />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs sm:text-sm font-bold truncate">{title}</p>
                                <p className="font-mono text-[10px] uppercase tracking-wider text-neutral-500 mt-0.5">
                                  {spec}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="text-xs sm:text-sm font-black block">
                                  {formatPrice(itemPrice)}
                                </span>
                                <span className="text-[10px] font-bold text-neutral-400">↗</span>
                              </div>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : (
                  <div className="py-6 text-center space-y-2">
                    <p className="text-sm font-bold">No drops matched “{value}”</p>
                    <p className="text-xs text-neutral-500">
                      Try 240 GSM Oversized, 260 GSM Terry, Acid Wash, or Hoodie.
                    </p>
                  </div>
                )
              ) : (
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-neutral-500">
                    Popular Architectural Drops
                  </div>
                  <div className="flex flex-wrap gap-2 mt-3">
                    {TRENDING_SEARCHES.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => go(t)}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-bold cursor-pointer transition-colors border ${
                          isDark
                            ? 'bg-white/5 border-white/15 text-[#F5F5F5] hover:border-[#FACC15] hover:text-[#FACC15]'
                            : 'bg-[#FAF8F5] border-black/10 text-[#0D0D0F] hover:border-[#0D0D0F] hover:bg-white'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </form>
    </>
  );
}

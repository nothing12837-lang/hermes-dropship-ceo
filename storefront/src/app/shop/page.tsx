'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import ProductCard from '@/components/ui/ProductCard';
import { COPY } from '@/lib/data/copy';
import { formatPrice, computeDiscount, getDropThemes, getGarmentSpecBadge, enforcePriceFloor, isKidsProduct, isDisallowed180GsmOrThin, SHOP_CATEGORIES, products as localProducts } from '@/lib/data/products';
import { resolveProductImage } from '@/lib/data/fallback-images';
import { type ProductRow } from '@/lib/supabase';

const TABS = [
  { id: 'all', label: 'All Drops', count: localProducts.length, hint: 'Archival Streetwear Drops' },
  ...SHOP_CATEGORIES,
];

function isDisallowedRow(p: ProductRow): boolean {
  if (isKidsProduct(p as any)) return true;
  if (isDisallowed180GsmOrThin(p as any)) return true;
  if ((p as any).is_printed !== true && (p as any).isPrinted !== true) return true;
  const targetId = `${p.id || ''} ${p.slug || ''} ${p.title || ''}`.toLowerCase();
  return /calmcloud|ember-glow|warm-paw|lickmat|pawtrack|cozy-nest|aesthetic-scratch|smart-fetch|button-badge|button_badge|button badge|temporary-tattoo|temporary tattoo|tattoo|scrunchies|bow scrunchie|bookmark|balaclava|arm sleeves|arm sleeve|basic t-shirt pc|^bundle-|bundle|gateway|test[-_ ]?pass|test[-_ ]?sku|sandbox|verification|64953488|64953664|32476832|32476744/i.test(targetId);
}

export function matchesCategory(cat: string, p: any): boolean {
  if (isDisallowedRow(p)) return false;
  if (cat === 'all') return true;
  if (cat === 'new') return Boolean(p.is_new === true);
  if (cat === 'mens-printed' || cat === 'printed' || cat === 'mens') return true;
  if (cat === 'animals' || cat === 'riders' || cat === 'nature' || cat === 'memes' || cat === 'dark') {
    return getDropThemes(p).includes(cat);
  }
  if (cat === 'hoodies') {
    const str = `${p.title || ''} ${p.id || ''}`.toLowerCase();
    return str.includes('hoodie');
  }
  if (cat === 'jackets' || cat === 'outerwear') {
    const str = `${p.title || ''} ${p.id || ''}`.toLowerCase();
    return str.includes('varsity') || str.includes('jacket') || str.includes('sweatshirt');
  }
  if (cat === 'tees') {
    const str = `${p.title || ''} ${p.id || ''}`.toLowerCase();
    return str.includes('tee') || str.includes('t-shirt') || str.includes('shirt') || str.includes('jersey');
  }
  if (cat === 'premium') {
    const str = `${p.title || ''} ${p.id || ''}`.toLowerCase();
    return /acid|embroidered|varsity|terry|tie[- ]?dye|32476629|32607990|32608032|32611694/.test(str);
  }
  if (cat === 'womens') return false;
  if (cat === 'blanks') return false;
  if (cat.startsWith('gsm-')) {
    const targetGsm = Number(cat.replace('gsm-', ''));
    const str = `${p.title || ''} ${p.id || ''} ${p.badge || ''}`.toLowerCase();
    if (targetGsm === 380 || targetGsm === 400) return /32493938|32585561|32585570|32637815|32643060|32643123|32643147|uoshd|cyber\s*ronin|chrome\s*lotus|quiet\s*power|metamorphosis|midnight\s*tiger|quiet\s*discipline|uh32|uh24/i.test(str);
    if (targetGsm === 320 || targetGsm === 300) return /32607990|32608032|32608139|32608150|32608173|32611552|32611694|uh62|uh83|uh26|uj31|varsity|sweatshirt|acid.*hoodie|300\s*gsm|320\s*gsm/i.test(str);
    if (targetGsm === 260) return /32585577|32608216|32608231|32611148|32611173|32635746|32637344|32637834|32637895|32643072|32646714|32646792|32646920|32646981|ut27|ut58|terry|tie[- ]?dye|apex\s*motorsport|overthinking|still\s*becoming|sound\s*over|silent\s*battles|monsoon\s*flora|above\s*the\s*tide|borrowed\s*time|sacred\s*banyan|marwari\s*stallion/i.test(str) && !/sweatshirt/i.test(str);
    if (targetGsm === 240) return /32585584|uc22|monolith\s*wings|32476629|uc28|32608180|32608189|32611509|32611555|32635708|32635761|32637532|32637609|32637781|32637919|32637969|32643014|32646760|32646817|32646933|32646973|uj35|uc61|acid\s*wash.*tee|jersey|dirt\s*&\s*glory|internally\s*screaming|ladakh|slow\s*mornings|social\s*battery|no\s*destination|chasing\s*sunlight|silence\s*sumi|true\s*north|still\s*water|kintsugi\s*wings|himalayan\s*peaks/i.test(str);
    return false;
  }
  return (p.category ?? 'mens') === cat;
}


const shopCollectionSchema = {
  '@context': 'https://schema.org',
  '@type': 'CollectionPage',
  name: 'Rare Ember — Architectural Streetwear Collection',
  description: 'Independent Indian streetwear crafted on 240 GSM structured cotton, 260 GSM French Terry, 300 GSM varsity & crewneck fleece, 320 GSM acid wash hoodies, and 380–400 GSM heavyweight winter fleece.',
  url: 'https://www.rareember.shop/shop',
  brand: {
    '@type': 'Brand',
    name: 'Rare Ember',
  },
  isPartOf: {
    '@type': 'WebSite',
    name: 'Rare Ember',
    url: 'https://www.rareember.shop',
  },
};

const shopFaqSchema = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: [
    {
      '@type': 'Question',
      name: 'How do Rare Ember streetwear silhouettes fit compared to standard retail?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'All Rare Ember pieces feature an architectural drop-shoulder cut with relaxed chest and sleeve volume engineered to drape cleanly without clinging. Choose your regular size for a balanced oversized fit, or check exact Chest and Length specs on each product page before ordering.',
      },
    },
    {
      '@type': 'Question',
      name: 'How should I care for Rare Ember 240–260 GSM tees and 320–400 GSM fleece garments?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Turn garments inside-out before laundering. Machine wash cold on a gentle cycle with mild liquid detergent. Dry flat in the shade to preserve cotton fiber density and wash tones. Never iron directly on studio prints or embroidery.',
      },
    },
    {
      '@type': 'Question',
      name: 'What are your delivery timelines across India?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'All-inclusive Pan-India tracked air shipping (₹0 extra at checkout) covers 28,000+ PIN codes via BlueDart Air and Delhivery. Pieces are custom-printed to order in 2–3 business days and delivered within 5–8 business days total.',
      },
    },
    {
      '@type': 'Question',
      name: 'What is the Rare Ember 7-Day Defect Replacement Policy?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'We provide a free 7-day replacement or refund for verified print/stitching defects, transit damage, or wrong items sent (with unboxing photo/video) via our /returns portal. Because garments are custom-printed per order, please review the Chest & Length chart carefully before checkout.',
      },
    },
  ],
};

function ShopInner() {
  const search = useSearchParams();
  const param = search.get('cat') || 'all';
  const normalizeParam = (v: string) =>
    v === 'mens-printed' || v === 'printed' || v === 'mens' ? 'all' : v;
  const initial = normalizeParam(param);
  const [cat, setCat] = useState<string>(initial);
  const [sizeFilter, setSizeFilter] = useState<string>('ALL');
  const [query, setQuery] = useState(search.get('q') || '');
  const [sort, setSort] = useState('featured');
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'out_of_stock'>('all');
  const [products, setProducts] = useState<ProductRow[]>(localProducts as unknown as ProductRow[]);

  useEffect(() => {
    setCat(normalizeParam(param));
    const q = search.get('q') || '';
    if (q) setQuery(q);
  }, [param, search]);

  useEffect(() => {
    setProducts(localProducts as unknown as ProductRow[]);
    let mounted = true;
    fetch('/api/products')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (mounted && data?.products && Array.isArray(data.products) && data.products.length > 0) {
          setProducts(data.products as unknown as ProductRow[]);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [cat]);

  const inStockCount = useMemo(() => {
    return products.filter((p) => matchesCategory(cat, p) && p.active !== false && (p.stock == null || Number(p.stock) > 0)).length;
  }, [products, cat]);

  const outOfStockCount = useMemo(() => {
    return products.filter((p) => matchesCategory(cat, p) && (p.active === false || (p.stock != null && Number(p.stock) <= 0))).length;
  }, [products, cat]);

  const list = useMemo(() => {
    let l = products.filter((p) => matchesCategory(cat, p));

    if (stockFilter === 'in_stock') {
      l = l.filter((p) => p.active !== false && (p.stock == null || Number(p.stock) > 0));
    } else if (stockFilter === 'out_of_stock') {
      l = l.filter((p) => p.active === false || (p.stock != null && Number(p.stock) <= 0));
    }

    if (sizeFilter !== 'ALL') {
      l = l.filter((p) => {
        const sArr = Array.isArray((p as any).sizes) ? (p as any).sizes : [];
        return sArr.some((sz: string) => {
          const norm = String(sz).toUpperCase();
          if (sizeFilter === 'XXL' || sizeFilter === '2XL') return norm === 'XXL' || norm === '2XL';
          return norm === sizeFilter;
        });
      });
    }
    if (query) {
      const q = query.toLowerCase();
      l = l.filter((p) =>
        `${p.title} ${p.description ?? ''} ${p.short ?? ''}`.toLowerCase().includes(q)
      );
    }
    if (sort === 'low') l = [...l].sort((a, b) => Number(a.price) - Number(b.price));
    if (sort === 'high') l = [...l].sort((a, b) => Number(b.price) - Number(a.price));
    if (sort === 'rating')
      l = [...l].sort((a, b) => Number(b.rating ?? 5) - Number(a.rating ?? 5));
    return l;
  }, [products, cat, sizeFilter, query, sort, stockFilter]);

  const active = TABS.find((c) => c.id === cat) ?? { id: cat, label: cat === 'accessories' || cat === 'womens' || cat === 'blanks' ? 'Archived Category' : 'All Drops' };

  return (
    <main className="page-top re-theme-page min-h-screen bg-[var(--re-bg)] text-[var(--re-text)] pb-24 md:pb-20 transition-colors duration-200">
      {/* Editorial Catalog Header */}
      <section className="bg-[var(--re-elevated)] border-b border-[var(--re-border)] py-5 sm:py-10">
        <div className="max-w-[1600px] 2xl:max-w-[1760px] mx-auto px-3 sm:px-6 md:px-8 lg:px-12 text-center">
          <span className="text-xs sm:text-sm font-mono font-bold text-[#B45309] dark:text-[#FACC15] uppercase tracking-wider block mb-1.5">
            Independent Streetwear Catalog
          </span>
          <h1 className="text-2xl sm:text-4xl md:text-5xl font-black text-[var(--re-text)] tracking-tight text-balance">
            Shop Rare Ember Drops
          </h1>
          <p className="text-[var(--re-muted)] text-xs sm:text-sm md:text-base leading-relaxed max-w-xl mx-auto mt-1.5 sm:mt-2 font-medium text-pretty">
            Built for your own lane. 240–260 GSM structured cotton, embroidered shirts, acid-wash knits, and 320–400 GSM outerwear with express Pan-India shipping included.
          </p>

          

          {/* Category Tabs */}
          <div className="flex items-center justify-start sm:justify-center sm:flex-wrap gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar py-2 px-0.5 max-w-full mt-4 sm:mt-6">
            {TABS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCat(c.id)}
                className={`min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer transition-all shrink-0 ${
                  cat === c.id
                    ? 'bg-[#12100E] text-white shadow-xs'
                    : 'bg-white text-neutral-700 border border-black/10 hover:border-black/30'
                }`}
              >
                <span>{c.label}</span>
              </button>
            ))}
          </div>

          {/* Search, Sort & Availability */}
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2 sm:gap-3 justify-center items-center mt-3 sm:mt-5 max-w-xl mx-auto">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search drops, fabric, colors..."
              className="w-full sm:flex-1 sm:min-w-[200px] min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-lg border border-black/15 bg-white text-[#12100E] text-xs sm:text-sm outline-none placeholder:text-neutral-400 focus:border-[#12100E] transition-colors"
            />
            <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center w-full sm:w-auto">
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                aria-label="Sort products"
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-lg border border-black/15 bg-white text-[#12100E] text-xs sm:text-sm font-bold outline-none cursor-pointer"
              >
                <option value="featured">Featured First</option>
                <option value="low">Price: Low → High</option>
                <option value="high">Price: High → Low</option>
              </select>
              <div className="grid grid-cols-2 sm:flex rounded-lg border border-black/15 bg-white overflow-hidden p-0.5 min-h-[44px] sm:min-h-[38px]">
                <button
                  type="button"
                  onClick={() => setStockFilter('all')}
                  className={`px-3 py-1.5 rounded-md text-xs sm:text-sm font-bold cursor-pointer transition-all whitespace-nowrap ${
                    stockFilter === 'all' ? 'bg-[#12100E] text-white' : 'text-neutral-600'
                  }`}
                >
                  All ({products.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('in_stock')}
                  className={`px-3 py-1.5 rounded-md text-xs sm:text-sm font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    stockFilter === 'in_stock' ? 'bg-[#12100E] text-white' : 'text-neutral-600'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#059669] pulse-live-dot shrink-0" />
                  <span>In Stock ({inStockCount})</span>
                </button>
              </div>
            </div>
          </div>

          {/* Urban Monkey-Style Quick Size Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-3 justify-start sm:justify-center">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-500 mr-1 shrink-0">Your Size:</span>
            {['ALL', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'].map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setSizeFilter(sz)}
                  className={`min-h-[38px] px-3 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-all shrink-0 ${
                  sizeFilter === sz
                    ? 'bg-[#0D0D0F] text-white border border-[#0D0D0F] dark:bg-[#FACC15] dark:text-[#0A0A0A] dark:border-[#FACC15] shadow-xs'
                    : 'bg-white text-neutral-700 border border-black/10 hover:border-black/30'
                }`}
              >
                {sz === 'ALL' ? 'All Sizes' : sz}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Catalog Grid */}
      <div className="max-w-[1600px] 2xl:max-w-[1760px] mx-auto px-3 sm:px-6 md:px-8 lg:px-12 pt-5 sm:pt-8 overflow-x-hidden">
        <div className="flex items-center justify-between pb-3 mb-4 sm:mb-5 border-b border-[var(--re-border)]">
          <div>
            <div className="text-[10px] sm:text-xs uppercase tracking-[0.2em] text-[#B45309] dark:text-[#FACC15] font-bold mb-0.5">
              Store Catalog
            </div>
            <h2 className="text-xl sm:text-3xl font-extrabold text-[var(--re-text)] tracking-tight">
              {active.label}
            </h2>
          </div>
          <span className="text-xs sm:text-sm font-semibold text-neutral-500 bg-white px-3 py-1 rounded-full border border-black/10 shrink-0">
            {list.length} {list.length === 1 ? 'drop' : 'drops'}
          </span>
        </div>

        <motion.div layout className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5 lg:gap-6">
          <AnimatePresence mode="popLayout">
            {list.map((rawP, i) => {
              const p = enforcePriceFloor(rawP as any);
              return (
              <motion.div
                key={p.id}
                layout
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.35, delay: Math.min(i, 8) * 0.04 }}
              >
                <ProductCard
                  id={p.id}
                  slug={(p as any).slug || undefined}
                  tag={getGarmentSpecBadge(p)}
                  title={p.title}
                  desc={(p as any).short || (p as any).description || ''}
                  price={formatPrice(Number(p.price_inr || p.price))}
                  oldPrice={p.compareAtPrice ? formatPrice(Number(p.compareAtPrice)) : undefined}
                  rawPrice={Number(p.price_inr || p.price)}
                  rawComparePrice={p.compareAtPrice ? Number(p.compareAtPrice) : undefined}
                  imageUrl={resolveProductImage(p.id, p.image_url)}
                  images={(p as any).images}
                  sizes={(p as any).sizes}
                  colors={(p as any).colors}
                  chapter={p.chapter || undefined}
                  discount={computeDiscount(
                    Number(p.price),
                    p.compare_at_price ? Number(p.compare_at_price) : undefined,
                    (p as any).price_inr ? Number((p as any).price_inr) : undefined
                  )}
                  inStock={p.active !== false && (p.stock == null || Number(p.stock) > 0)}
                  stock={p.stock != null ? Number(p.stock) : undefined}
                  priority={i < 4}
                  isPrebuilt={(p as any).isPrebuilt}
                  lockedSvgMotif={(p as any).lockedSvgMotif}
                  lockedGraphicTitle={(p as any).lockedGraphicTitle}
                  lockedGraphicPlacement={(p as any).lockedGraphicPlacement}
                  lockedAccentHex={(p as any).lockedAccentHex}
                />
              </motion.div>
            );
            })}
          </AnimatePresence>
        </motion.div>

        {list.length === 0 && (
          <div className="max-w-md mx-auto text-center py-16 px-6 rounded-xl bg-white border border-black/10 my-8">
            <h3 className="text-base font-bold text-[#12100E] mb-1">No drops found</h3>
            <p className="text-xs text-neutral-500 mb-4">
              Try adjusting your search query or switching to another category.
            </p>
            <button
              onClick={() => { setQuery(''); setCat('all'); setSizeFilter('ALL'); setStockFilter('all'); }}
              className="px-4 py-2 rounded-lg bg-[#12100E] text-white text-xs font-bold cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>
    </main>
  );
}

const safeJsonLd = (obj: unknown) =>
  JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');

export default function ShopPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(shopCollectionSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(shopFaqSchema) }}
      />
      <Suspense fallback={<main className="page-top re-theme-page min-h-screen bg-[var(--re-bg)] text-[var(--re-text)] pb-24 md:pb-20" />}>
        <ShopInner />
      </Suspense>
    </>
  );
}

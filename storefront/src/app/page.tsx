import Link from 'next/link';
import Image from 'next/image';
import { Truck, ShieldCheck, Banknote, RefreshCw } from 'lucide-react';
import ProductCard from '@/components/ui/ProductCard';
import { ScrollReveal } from '@/components/ui/ScrollReveal';
import GsmCategorizerSection from '@/components/GsmCategorizerSection';
import BundlesAndOffersSection from '@/components/BundlesAndOffersSection';
import { formatPrice, computeDiscount, getGarmentSpecBadge, enforcePriceFloor, isKidsProduct, type Product } from '@/lib/data/products';
import { getProductsFromDB } from '@/lib/products-server';

export const revalidate = 60; // 60s ISR: Edge cached in Mumbai (bom1)

export const metadata = {
  title: {
    absolute: 'Rare Ember — 240 GSM Structured Cotton Tees & Acid Wash Hoodies India',
  },
  description: '240 GSM combed cotton streetwear, acid wash hoodies, and original graphic drops. Tailored in India, dispatched via express air with Cash on Delivery & 7-day returns.',
  alternates: {
    canonical: 'https://www.rareember.shop',
  },
};

function toCard(rawP: Product, rank?: number) {
  const p = enforcePriceFloor(rawP);
  return {
    id: p.id,
    slug: p.slug,
    tag: getGarmentSpecBadge(p),
    tagColor: p.tagColor,
    tagBg: p.tagBg,
    title: p.title,
    desc: p.short,
    price: formatPrice(p.price_inr || p.price),
    oldPrice: p.compareAtPrice ? formatPrice(p.compareAtPrice) : undefined,
    rawPrice: p.price_inr || p.price,
    rawComparePrice: p.compareAtPrice,
    imageUrl: p.image_url,
    images: p.images,
    isPrebuilt: (p as any).isPrebuilt,
    lockedSvgMotif: (p as any).lockedSvgMotif,
    lockedGraphicTitle: (p as any).lockedGraphicTitle,
    lockedGraphicPlacement: (p as any).lockedGraphicPlacement,
    lockedAccentHex: (p as any).lockedAccentHex,
    sizes: p.sizes,
    colors: p.colors,
    chapter: undefined,
    pet: undefined,
    rating: p.rating,
    reviews: p.reviews,
    discount: computeDiscount(p.price, p.compareAtPrice, p.price_inr),
    rank,
  };
}

const CATEGORY_TABS = [
  { id: 'all', label: 'All Drops', href: '/shop' },
  { id: 'tees', label: 'Rare Graphics', href: '/shop?cat=tees' },
  { id: 'premium', label: 'Rare Premium', href: '/shop?cat=premium' },
  { id: 'hoodies', label: 'Heavyweight Hoodies', href: '/shop?cat=hoodies' },
  { id: 'jackets', label: 'Varsity & Crewnecks', href: '/shop?cat=jackets' },
];

const COLLECTION_PILLARS = [
  {
    code: '01 / GRAPHICS',
    title: 'Rare Graphics',
    sub: '240–260 GSM Structured Tees & Jerseys',
    desc: 'Original cyber-heritage, typography, and statement back-print graphics engineered on dense drop-shoulder silhouettes.',
    href: '/shop?cat=tees',
    cta: 'Shop Rare Graphics',
  },
  {
    code: '02 / PREMIUM',
    title: 'Rare Premium',
    sub: 'Acid Wash, Embroidered & French Terry',
    desc: 'Mineral acid washes, textured chest & back embroidery, and heavyweight brushed knits built for elevated rotation.',
    href: '/shop?cat=premium',
    cta: 'Shop Rare Premium',
  },
  {
    code: '03 / OUTERWEAR',
    title: 'Heavy Outerwear',
    sub: '320–400 GSM Hoodies, Varsity & Crewnecks',
    desc: 'Double-lined winter fleece hoodies and 350 GSM varsity outerwear drafted with clean boxy drape.',
    href: '/shop?cat=hoodies',
    cta: 'Shop Outerwear',
  },
];

const FLAGSHIP_HERO_ORDER = [
  '32585570', // Chrome Lotus 380 GSM
  '32493938', // Unstoppable Tiger 380 GSM
  '32585577', // Apex Motorsport 260 GSM Terry
  '32585584', // Monolith Wings 240 GSM
  '32476431', // Chrome Bengaluru Cyber Drop 240 GSM
  '32476629', // Flame Embroidered Icon Oversized Shirt
  '32607990', // Imperial Crest Varsity Jacket
  '32608139', // Crimson Oni Demon Acid Washed Hoodie
];

const ASSURANCES = [
  {
    icon: Truck,
    title: '5–8 Day Air Delivery Included',
    desc: 'Custom crafted in 2–3 business days + 3–5 days tracked Pan-India transit. ₹0 extra shipping.',
  },
  {
    icon: ShieldCheck,
    title: '7-Day Defect Shield',
    desc: 'Free reprint replacement or full refund for verified print, stitching, or transit flaws.',
  },
  {
    icon: Banknote,
    title: '₹100 Advance COD + UPI',
    desc: 'Available across 28,000+ Indian PINs with OTP verification and ₹0 COD handling surcharge.',
  },
  {
    icon: RefreshCw,
    title: '240–400 GSM Standard',
    desc: '100% super-combed cotton & heavy winter fleece patterned in Tirupur & Bengaluru.',
  },
];

export default async function Home() {
  const allProducts = await getProductsFromDB();

  // 1. All Verified Active Custom-Printed Streetwear Drops
  const graphicDrops = allProducts.filter(
    (p) => (p.is_printed === true || (p as any).isPrinted === true) && !p.id.startsWith('bundle-') && !isKidsProduct(p)
  );

  // 2. Curated 8 Flagship Bestseller Drops for Homepage Editorial Focus
  const flagshipDrops = (() => {
    const picked: Product[] = [];
    for (const qid of FLAGSHIP_HERO_ORDER) {
      const match = graphicDrops.find(
        (p) => p.qikinkClientProductId === qid || p.id.includes(qid)
      );
      if (match && !picked.some((x) => x.id === match.id)) {
        picked.push(match);
      }
    }
    if (picked.length < 8) {
      for (const p of graphicDrops) {
        if (!picked.some((x) => x.id === p.id)) {
          picked.push(p);
        }
        if (picked.length >= 8) break;
      }
    }
    return picked.slice(0, 8);
  })();

  return (
    <main id="main-content" className="page-top min-h-screen text-[#0D0D0F] pb-20">
      {/* 1. BREADCRUMBS FOR AGENTS & SEARCH ENGINES */}
      <nav aria-label="Breadcrumb" className="bg-[#FAF8F5] border-b border-black/[0.05] py-2 px-4 sm:px-6 md:px-8 lg:px-12">
        <div className="max-w-[1600px] 2xl:max-w-[1760px] mx-auto flex items-center gap-2 text-[11px] font-mono text-neutral-500">
          <Link href="/" className="hover:text-black transition-colors">Home</Link>
          <span>/</span>
          <Link href="/shop" className="hover:text-black transition-colors">Streetwear Catalog</Link>
          <span>/</span>
          <span className="text-neutral-900 font-bold">2026 Heavyweight Drops</span>
        </div>
      </nav>

      {/* 2. RESTRAINED ANNOUNCEMENT & CATEGORY STRIP */}
      <section className="bg-[#F3F0EA] border-b border-black/[0.08] relative z-20">
        <div className="max-w-[1600px] 2xl:max-w-[1760px] mx-auto px-4 sm:px-6 md:px-8 lg:px-12 py-2.5 flex items-center justify-between gap-4 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 shrink-0">
            {CATEGORY_TABS.map((tab) => (
              <Link
                key={tab.id}
                href={tab.href}
                className="no-underline px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-bold text-[#0D0D0F]/80 hover:text-[#0D0D0F] hover:bg-black/[0.06] transition-colors whitespace-nowrap"
              >
                {tab.label}
              </Link>
            ))}
          </div>

          <div className="hidden lg:flex items-center gap-3 text-xs sm:text-sm font-semibold text-neutral-600 shrink-0">
            <span className="flex items-center gap-1.5 text-emerald-800">
              <span className="w-1.5 h-1.5 rounded-full bg-[#059669] pulse-live-dot" />
              Pan-India Express Active
            </span>
            <span className="text-black/15">•</span>
            <span>Free Delivery</span>
            <span className="text-black/15">•</span>
            <span>COD Available</span>
          </div>
        </div>
      </section>

      

      <div className="max-w-[1600px] 2xl:max-w-[1760px] mx-auto px-3 sm:px-6 md:px-8 lg:px-12 pt-3.5 sm:pt-7 flex flex-col gap-7 sm:gap-14">

        {/* 0. EDITORIAL LOOKBOOK HERO BANNER */}
        <section className="rounded-2xl sm:rounded-3xl bg-[#12100E] text-white overflow-hidden border border-black/15 shadow-lg">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 p-5 sm:p-8 lg:p-10 space-y-3.5 sm:space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[10px] sm:text-[11px] font-mono uppercase tracking-wider text-amber-300">
                <span className="w-1.5 h-1.5 rounded-full bg-[#FF4D24] pulse-live-dot" />
                <span>Independent Indian Streetwear</span>
              </div>
              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-[1.03] text-balance">
                NOT MADE TO BLEND IN.
              </h1>
              <p className="text-xs sm:text-sm md:text-base text-neutral-300 max-w-[54ch] leading-relaxed text-pretty">
                Heavyweight essentials and original graphic culture engineered across <strong>240–260 GSM structured cotton</strong> &amp; <strong>320–400 GSM heavyweight fleece</strong>. Crafted in small Indian batches with tracked air delivery included.
              </p>
              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 pt-1">
                <Link
                  href="/shop"
                  className="min-h-[44px] px-6 py-3 rounded-xl bg-[#FF4D24] hover:bg-[#e84018] text-white font-bold text-xs sm:text-sm tracking-wide no-underline inline-flex items-center justify-center transition-colors shadow-md"
                >
                  Shop the Latest Drop →
                </Link>
                <Link
                  href="/about"
                  className="min-h-[44px] px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 font-bold text-xs sm:text-sm no-underline inline-flex items-center justify-center transition-colors"
                >
                  Our Brand Story
                </Link>
              </div>
            </div>
            <div className="lg:col-span-5 grid grid-cols-3 gap-2 p-3 sm:p-5 lg:p-6 bg-black/25">
              <Link href="/product/unisex-heavyweight-hoodie-chrome-lotus-32585570" className="relative aspect-[3/4] rounded-xl overflow-hidden group border border-white/10">
                <Image src="/images/lookbook/chrome-lotus-model.jpg" alt="Chrome Lotus 380 GSM Hoodie" fill sizes="(max-width: 1024px) 33vw, 18vw" className="object-cover group-hover:scale-105 transition-transform duration-500" priority />
                <span className="absolute bottom-2 inset-x-2 text-[9px] font-bold bg-black/75 text-white px-2 py-0.5 rounded text-center truncate">Chrome Lotus</span>
              </Link>
              <Link href="/product/unisex-heavyweight-hoodie-32493938" className="relative aspect-[3/4] rounded-xl overflow-hidden group border border-white/10">
                <Image src="/images/lookbook/unstoppable-tiger-model.jpg" alt="Unstoppable Tiger 380 GSM Hoodie" fill sizes="(max-width: 1024px) 33vw, 18vw" className="object-cover group-hover:scale-105 transition-transform duration-500" priority />
                <span className="absolute bottom-2 inset-x-2 text-[9px] font-bold bg-black/75 text-white px-2 py-0.5 rounded text-center truncate">Tiger 380 GSM</span>
              </Link>
              <Link href="/product/unisex-terry-oversized-tee-apex-motorsport-32585577" className="relative aspect-[3/4] rounded-xl overflow-hidden group border border-white/10">
                <Image src="/images/lookbook/apex-motorsport-model.jpg" alt="Apex Motorsport 260 GSM French Terry Tee" fill sizes="(max-width: 1024px) 33vw, 18vw" className="object-cover group-hover:scale-105 transition-transform duration-500" />
                <span className="absolute bottom-2 inset-x-2 text-[9px] font-bold bg-black/75 text-white px-2 py-0.5 rounded text-center truncate">Apex 260 GSM</span>
              </Link>
            </div>
          </div>
        </section>

        {/* 0.5 SHOP BY COLLECTION (3 BRAND PILLARS) */}
        <section aria-labelledby="shop-by-collection" className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <span className="text-[10px] sm:text-xs uppercase tracking-[0.2em] text-[#E04F33] font-bold block mb-1">
                Curated Architecture
              </span>
              <h2 id="shop-by-collection" className="text-xl sm:text-2xl font-black tracking-tight text-zinc-950 text-balance">
                Shop by Collection
              </h2>
            </div>
            <Link href="/shop" className="text-xs font-bold text-[#E04F33] hover:underline whitespace-nowrap">
              Full Catalog ({graphicDrops.length}) →
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {COLLECTION_PILLARS.map((col) => (
              <Link
                key={col.code}
                href={col.href}
                className="group bg-white border border-black/[0.08] rounded-2xl p-5 flex flex-col justify-between gap-4 no-underline text-inherit transition-all duration-300 hover:border-black/25 hover:shadow-md hover:-translate-y-0.5"
              >
                <div className="space-y-1.5">
                  <span className="font-mono text-[10px] font-bold text-[#E04F33] uppercase tracking-widest block">
                    {col.code}
                  </span>
                  <h3 className="text-lg font-black text-zinc-950 tracking-tight group-hover:text-[#E04F33] transition-colors">
                    {col.title}
                  </h3>
                  <p className="text-xs font-bold text-neutral-800">{col.sub}</p>
                  <p className="text-xs text-neutral-600 leading-relaxed text-pretty">{col.desc}</p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-950 group-hover:text-[#E04F33]">
                  <span>{col.cta}</span>
                  <span>→</span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* 1. SECTION: FLAGSHIP BESTSELLERS — FOCUSED HERO DROPS */}
        {flagshipDrops.length > 0 && (
          <section id="mens-printed" className="scroll-mt-24 overflow-x-hidden">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 mb-4">
              <div>
                <div className="text-[10px] sm:text-xs uppercase tracking-[0.2em] text-[#E04F33] font-bold mb-1 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E04F33] pulse-live-dot" />
                  Featured Studio Bestsellers • 2026 Edit
                </div>
                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-zinc-950 text-balance">
                  Signature Bestsellers &amp; Hero Drops
                </h2>
              </div>
              <Link
                href="/shop"
                className="min-h-[40px] px-5 py-2 rounded-xl bg-[#12100E] hover:bg-black text-white text-xs font-bold no-underline inline-flex items-center justify-center transition-colors shrink-0"
              >
                Explore All {graphicDrops.length} Drops →
              </Link>
            </div>
            <div className="w-full h-px bg-zinc-200/80 mb-5" />

            {/* Focused 8-Drop Product Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5 lg:gap-6">
              {flagshipDrops.map((p, i) => (
                <ScrollReveal key={p.id} delay={Math.min(i * 30, 240)}>
                  <ProductCard {...toCard(p)} priority={i < 4} />
                </ScrollReveal>
              ))}
            </div>
          </section>
        )}

        {/* 1.2 CURATED DROP BUNDLES & PRIVILEGE OFFERS */}
        <BundlesAndOffersSection />

        {/* 1.5 DEDICATED GSM CATEGORIZER SECTION */}
        <GsmCategorizerSection products={allProducts} />

        {/* 4. COMPACT FABRIC ENGINEERING & QUICK FAQ */}
        <section id="streetwear-craftsmanship" className="scroll-mt-24 bg-white border border-black/[0.08] rounded-3xl p-5 sm:p-7 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <span className="text-[10px] uppercase tracking-[0.2em] text-[#E04F33] font-bold block mb-1">
                Why Rare Ember • Fabric &amp; Fit
              </span>
              <h2 id="fabric-guide" className="text-lg sm:text-2xl font-black text-zinc-950 text-balance">
                Built Above Fast Fashion
              </h2>
            </div>
            <Link
              href="/gsm"
              className="text-xs font-bold text-[#E04F33] hover:underline whitespace-nowrap"
            >
              Read Full GSM Guide →
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="bg-[#FAF8F5] p-4 rounded-2xl border border-black/[0.05] space-y-1">
              <h3 id="what-is-240-gsm" className="text-xs sm:text-sm font-bold text-zinc-950">
                240 GSM Structured Tees
              </h3>
              <p className="speakable-lead text-xs text-neutral-700 leading-relaxed">
                Super-combed bio-washed cotton with a thick 2×1 Lycra neck rib—zero transparency, zero collar sag, crisp boxy drape.
              </p>
              <Link href="/journal/best-240-gsm-oversized-t-shirts-india-structured-cotton" className="inline-block text-[11px] font-bold text-[#E04F33] hover:underline pt-1">
                240 GSM Tees Buyer Guide →
              </Link>
            </div>

            <div className="bg-[#FAF8F5] p-4 rounded-2xl border border-black/[0.05] space-y-1">
              <h3 id="what-is-acid-wash-hoodie" className="text-xs sm:text-sm font-bold text-zinc-950">
                320–400 GSM Hoodies
              </h3>
              <p className="text-xs text-neutral-700 leading-relaxed">
                French terry, brushed fleece &amp; mineral acid-wash with deep double-lined hoods built for Indian winters.
              </p>
              <Link href="/journal/380-gsm-heavyweight-hoodies-india-winter-guide" className="inline-block text-[11px] font-bold text-[#E04F33] hover:underline pt-1">
                380 GSM Winter Hoodie Guide →
              </Link>
            </div>

            <div className="bg-[#FAF8F5] p-4 rounded-2xl border border-black/[0.05] space-y-1">
              <h3 id="how-to-size-streetwear" className="text-xs sm:text-sm font-bold text-zinc-950">
                Drop-Shoulder Sizing
              </h3>
              <p className="text-xs text-neutral-700 leading-relaxed">
                Pick your regular size for an authentic relaxed fit (+2&quot; built-in chest ease), or size up once for an oversized drape.
              </p>
            </div>
          </div>

          {/* Collapsible FAQs */}
          <div id="faq-section" className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-2 border-t border-black/[0.06]">
            <details className="group bg-[#FAF8F5] rounded-xl border border-black/[0.05] px-4 py-3 text-xs">
              <summary className="font-bold text-zinc-950 cursor-pointer list-none flex items-center justify-between gap-2">
                <span>Cash on Delivery (COD) across India?</span>
                <span className="text-neutral-400 group-open:rotate-45 transition-transform text-sm">+</span>
              </summary>
              <p className="faq-answer text-neutral-700 mt-2 leading-relaxed">
                Supported on 28,000+ PIN codes. Pay ₹100 online UPI advance to confirm dispatch and settle the exact balance at your doorstep (₹0 COD fee).
              </p>
            </details>

            <details className="group bg-[#FAF8F5] rounded-xl border border-black/[0.05] px-4 py-3 text-xs">
              <summary className="font-bold text-zinc-950 cursor-pointer list-none flex items-center justify-between gap-2">
                <span>Delivery &amp; dispatch timeline?</span>
                <span className="text-neutral-400 group-open:rotate-45 transition-transform text-sm">+</span>
              </summary>
              <p className="faq-answer text-neutral-700 mt-2 leading-relaxed">
                Small-batch crafted in 2–3 business days and dispatched via BlueDart/Delhivery Air (5–8 business days total).
              </p>
            </details>

            <details className="group bg-[#FAF8F5] rounded-xl border border-black/[0.05] px-4 py-3 text-xs">
              <summary className="font-bold text-zinc-950 cursor-pointer list-none flex items-center justify-between gap-2">
                <span>7-Day return &amp; replacement policy?</span>
                <span className="text-neutral-400 group-open:rotate-45 transition-transform text-sm">+</span>
              </summary>
              <p className="faq-answer text-neutral-700 mt-2 leading-relaxed">
                Free replacement or full refund within 7 days of delivery for verified print/stitching defects or transit damage.
              </p>
            </details>

            <details className="group bg-[#FAF8F5] rounded-xl border border-black/[0.05] px-4 py-3 text-xs">
              <summary className="font-bold text-zinc-950 cursor-pointer list-none flex items-center justify-between gap-2">
                <span>Wash &amp; print care?</span>
                <span className="text-neutral-400 group-open:rotate-45 transition-transform text-sm">+</span>
              </summary>
              <p className="faq-answer text-neutral-700 mt-2 leading-relaxed">
                Wash inside-out in cold water, line dry in shade, and never iron directly on prints.
              </p>
            </details>
          </div>
        </section>

        {/* 4.5 BRAND STORY BANNER */}
        <section className="rounded-2xl bg-[#12100E] text-white p-6 sm:p-8 border border-white/10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-[60ch]">
            <span className="font-mono text-[10px] uppercase tracking-widest text-[#FF4D24] font-bold block">
              Our Label &amp; Standard
            </span>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-balance">
              Independent Indian Streetwear. Small-Batch Craft.
            </h2>
            <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed text-pretty">
              Every silhouette is printed to order in Tirupur &amp; Bengaluru on 240–400 GSM combed cotton and winter fleece—zero fast-fashion 180 GSM compromises, backed by tracked 5–8 day Pan-India air delivery and our 7-Day Defect Shield.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              href="/about"
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white text-[#12100E] hover:bg-neutral-100 text-xs font-black no-underline inline-flex items-center justify-center transition-colors"
            >
              Read Our Brand Story →
            </Link>
            <Link
              href="/shipping"
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-bold no-underline inline-flex items-center justify-center transition-colors"
            >
              Shipping &amp; Returns
            </Link>
          </div>
        </section>

        {/* 5. PURCHASE ASSURANCES & TRANSPARENCY */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-black/[0.08]">
          {ASSURANCES.map((a, i) => (
            <ScrollReveal key={a.title} delay={i * 60}>
              <div className="p-5 rounded-xl bg-white border border-black/[0.08] flex flex-col justify-between h-full transition-all duration-300 hover:shadow-md hover:-translate-y-0.5">
                <div>
                  <a.icon className="w-5 h-5 text-[#FF4D24] mb-3 transition-transform duration-300 hover:scale-110" />
                  <h3 className="text-sm font-bold text-[#12100E]">{a.title}</h3>
                  <p className="text-xs text-neutral-600 mt-1 leading-relaxed">{a.desc}</p>
                </div>
              </div>
            </ScrollReveal>
          ))}
        </section>

      </div>
    </main>
  );
}

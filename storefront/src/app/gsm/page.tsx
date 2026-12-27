import Link from 'next/link';
import GsmCategorizerSection from '@/components/GsmCategorizerSection';
import { getProductsFromDB } from '@/lib/products-server';
import { isKidsProduct } from '@/lib/data/products';

export const revalidate = 60;

export const metadata = {
  title: '240–400 GSM Fabric & Fleece Architecture Guide',
  description:
    'Explore Rare Ember fabric weights: 240 GSM Structured Cotton & Aeroknit Mesh tees, 260 GSM French Terry, 320 GSM Acid Wash Fleece, and 380–400 GSM Heavyweight Brushed Fleece hoodies.',
  alternates: {
    canonical: 'https://www.rareember.shop/gsm',
  },
};

const TIER_BREAKDOWN = [
  {
    id: 'gsm-380',
    gsm: '380–400 GSM',
    label: 'Heavyweight Brushed Thermal & TriLayer Fleece',
    usage: 'Peak Winter Hoodies & Streetwear Flagships',
    feel: 'Rigid double-lined hood drape, ultra-plush interior warmth, zero slouch.',
  },
  {
    id: 'gsm-320',
    gsm: '320 GSM',
    label: 'Acid Wash & French Terry Fleece',
    usage: 'Acid Wash & Graphic Pullover Hoodies',
    feel: 'Heavy fleece density with breathable cotton handfeel and archival vintage wash.',
  },
  {
    id: 'gsm-260',
    gsm: '260 GSM',
    label: 'Heavy Loopback French Terry Cotton',
    usage: 'Elevated All-Season Oversized Tees',
    feel: 'Noticeable horizontal boxy structure and high sweat absorption via micro-loops.',
  },
  {
    id: 'gsm-240',
    gsm: '240 GSM',
    label: 'Structured Cotton & Aeroknit Mesh',
    usage: 'Architectural Graphic Tees & Oversized Jerseys',
    feel: 'Opaque, non-clinging daily streetwear weight with reinforced ribbed collar.',
  },
];

const GSM_FAQ_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: [
    {
      '@type': 'Question',
      name: 'What is the difference between 240 GSM and 260 GSM oversized t-shirts?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: '240 GSM Structured Cotton gives a crisp, opaque, breathable daily streetwear drape suited to warm Indian summers. 260 GSM French Terry adds internal loopback knit density for a slightly boxier, stiffer silhouette and higher moisture absorption.',
      },
    },
    {
      '@type': 'Question',
      name: 'Which GSM hoodie is best for Indian winters: 320 GSM, 380 GSM, or 400 GSM?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: '320 GSM Acid Wash Fleece works best for mild winters and year-round layering with vintage enzyme-washed texture. 380 GSM Brushed Fleece and 400 GSM TriLayer Fleece deliver true heavyweight warmth, structured double-lined hoods, and zero slouch for North Indian winters.',
      },
    },
    {
      '@type': 'Question',
      name: 'Why does Rare Ember ban 180 GSM blanks?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: '180 GSM tees are lightweight everyday blanks that lose collar tension, turn semi-sheer, and cling after a few washes. Starting at 240 GSM ensures opaque structured drape and long-term print durability.',
      },
    },
  ],
};

const GSM_ARTICLE_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'TechArticle',
  headline: '240–400 GSM Fabric & Fleece Architecture Guide — Rare Ember',
  description:
    'Complete technical breakdown comparing 240 GSM Structured Cotton, 260 GSM French Terry, 300 GSM Varsity & Crewneck Fleece, 320 GSM Acid Wash Fleece, and 380–400 GSM Heavyweight Brushed Fleece.',
  url: 'https://www.rareember.shop/gsm',
  author: {
    '@type': 'Organization',
    '@id': 'https://www.rareember.shop/#organization',
    name: 'Rare Ember',
  },
  publisher: {
    '@type': 'Organization',
    '@id': 'https://www.rareember.shop/#organization',
    name: 'Rare Ember',
  },
};

export default async function GsmPage() {
  const allProducts = await getProductsFromDB();
  const printedDrops = allProducts.filter(
    (p) => (p.is_printed === true || (p as any).isPrinted === true) && Boolean(p.qikinkClientProductId) && !p.id.startsWith('bundle-') && !isKidsProduct(p)
  );

  const safeJsonLd = (data: unknown) =>
    JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

  return (
    <main id="main-content" className="page-top re-theme-page min-h-screen bg-[#FAF8F5] dark:bg-[#0A0A0A] text-[#0D0D0F] dark:text-[#F5F5F5] pb-20 transition-colors duration-200">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(GSM_ARTICLE_SCHEMA) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(GSM_FAQ_SCHEMA) }}
      />
      <div className="max-w-[1600px] 2xl:max-w-[1760px] mx-auto px-4 sm:px-6 md:px-8 lg:px-12 pt-8 sm:pt-12">
        <div className="max-w-3xl space-y-3 mb-10">
          <div className="text-[11px] font-black uppercase tracking-widest text-[#FF4D24]">
            Textile Architecture • 240–400 GSM
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-zinc-950 dark:text-white">
            Every Gram Engineered for Structure.
          </h1>
          <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-300 leading-relaxed">
            Rare Ember builds exclusively on substantial knit weights—never flimsy everyday jersey. Compare our 240 GSM Structured Cotton, 260 GSM French Terry, and 320–400 GSM Heavyweight Fleece tiers below and shop directly by weight.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
          {TIER_BREAKDOWN.map((tier) => (
            <section
              key={tier.id}
              id={tier.id}
              className="scroll-mt-24 rounded-2xl bg-white border border-black/[0.08] p-5 shadow-xs space-y-2"
            >
              <span className="inline-block px-2.5 py-0.5 rounded bg-[#0D0D0F] text-white text-[10px] font-black tracking-wider uppercase">
                {tier.gsm}
              </span>
              <h2 className="text-base font-black text-zinc-950 leading-snug">{tier.label}</h2>
              <p className="text-xs font-bold text-[#FF4D24]">{tier.usage}</p>
              <p className="text-xs text-neutral-600 leading-relaxed">{tier.feel}</p>
            </section>
          ))}
        </div>

        <GsmCategorizerSection products={printedDrops} />

        <div className="mt-10 text-center">
          <Link
            href="/shop"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#0D0D0F] hover:bg-neutral-800 text-white text-xs font-black uppercase tracking-wider no-underline transition-all"
          >
            <span>Explore All Custom Drops</span>
            <span>→</span>
          </Link>
        </div>
      </div>
    </main>
  );
}

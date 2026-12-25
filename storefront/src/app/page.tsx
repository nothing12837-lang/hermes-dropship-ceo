import StreetwearBoutiqueClient from '@/components/boutique/StreetwearBoutiqueClient';
import { enforcePriceFloor, getGarmentFabricSpecs, isKidsProduct } from '@/lib/data/products';
import { getProductsFromDB } from '@/lib/products-server';

export const revalidate = 60; // 60s ISR: Edge cached in Mumbai (bom1)

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://www.rareember.shop';

export const metadata = {
  title: {
    absolute: 'Rare Ember — 240–260 GSM Structured Tees, 320–400 GSM Hoodies & The Rack',
  },
  description:
    'Bengaluru-based independent Indian streetwear label. Explore 35 custom-printed drops on our interactive garment rack — 240 GSM structured cotton tees (dark & summer pastel), 260 GSM French Terry, 300 GSM varsity & crewneck fleece, 320 GSM acid wash hoodies, and 380–400 GSM heavyweight brushed fleece hoodies with Pan-India air delivery included.',
  alternates: {
    canonical: 'https://www.rareember.shop',
  },
};

export default async function Home() {
  const allProducts = await getProductsFromDB();

  const activeDrops = allProducts
    .filter(
      (p) =>
        (p.is_printed === true || (p as any).isPrinted === true) &&
        !p.id.startsWith('bundle-') &&
        !isKidsProduct(p) &&
        p.active !== false
    )
    .map(enforcePriceFloor);

  const safeJsonLd = (data: unknown) =>
    JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

  const homeCatalogSchema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Rare Ember — Active Custom-Printed Streetwear Drops',
    url: siteUrl,
    description:
      'Verified catalog of Rare Ember architectural Indian streetwear drops across 240 GSM Structured Cotton, 260 GSM French Terry, 300 GSM Varsity & Crewneck Fleece, 320 GSM Acid Wash Fleece, and 380–400 GSM Heavyweight Brushed Fleece.',
    isPartOf: {
      '@type': 'WebSite',
      name: 'Rare Ember',
      url: siteUrl,
    },
    publisher: {
      '@type': 'Organization',
      '@id': `${siteUrl}/#organization`,
      name: 'Rare Ember',
    },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: activeDrops.length,
      itemListElement: activeDrops.map((p, idx) => {
        const slug = (p.slug || p.id).replace(/^meesho-/, '');
        const spec = getGarmentFabricSpecs(p);
        return {
          '@type': 'ListItem',
          position: idx + 1,
          name: `${p.title} (${spec.badge})`,
          url: `${siteUrl}/product/${slug}`,
        };
      }),
    },
  };

  return (
    <main id="main-content" className="page-top min-h-screen bg-[var(--re-bg)] text-[var(--re-text)] transition-colors duration-200">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(homeCatalogSchema) }}
      />
      <StreetwearBoutiqueClient rackProducts={activeDrops} />
    </main>
  );
}

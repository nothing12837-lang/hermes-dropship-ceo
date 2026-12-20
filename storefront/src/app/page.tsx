import StreetwearBoutiqueClient from '@/components/boutique/StreetwearBoutiqueClient';
import { enforcePriceFloor, isKidsProduct } from '@/lib/data/products';
import { getProductsFromDB } from '@/lib/products-server';

export const revalidate = 60; // 60s ISR: Edge cached in Mumbai (bom1)

export const metadata = {
  title: {
    absolute: 'Rare Ember — 240 GSM Structured Cotton Tees, Heavyweight Hoodies & The Rack',
  },
  description:
    'Independent Indian streetwear studio. Explore our interactive hanging garment rack featuring 240–260 GSM structured cotton tees and 320–400 GSM winter fleece hoodies with free Pan-India air delivery.',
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

  return (
    <main id="main-content" className="page-top min-h-screen bg-[var(--re-bg)] text-[var(--re-text)] transition-colors duration-200">
      <StreetwearBoutiqueClient rackProducts={activeDrops} />
    </main>
  );
}

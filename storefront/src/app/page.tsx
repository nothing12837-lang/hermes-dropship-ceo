import StreetwearBoutiqueClient from '@/components/boutique/StreetwearBoutiqueClient';
import { enforcePriceFloor, isKidsProduct, type Product } from '@/lib/data/products';
import { getProductsFromDB } from '@/lib/products-server';

export const revalidate = 60; // 60s ISR: Edge cached in Mumbai (bom1)

export const metadata = {
  title: {
    absolute: 'Rare Ember — 240 GSM Structured Cotton Tees, Heavyweight Hoodies & The Rack',
  },
  description:
    'Independent Indian streetwear boutique. Shop Signature Originals, Fresh Arrivals & The Rack: 240–260 GSM structured cotton tees and 320–400 GSM winter fleece hoodies with free Pan-India air delivery.',
  alternates: {
    canonical: 'https://www.rareember.shop',
  },
};

const SIGNATURE_ORIGINALS_ORDER = [
  '32585584', // Monolith Wings 240 GSM
  '32585577', // Apex Motorsport 260 GSM Terry
  '32493938', // Unstoppable Tiger 380 GSM Hoodie
  '32611694', // Lion Heraldry 300 GSM Varsity Jacket
];

const FRESH_DROPS_ORDER = [
  '32476280', // Cyber Sublimation Jersey
  '32476629', // Flame Embroidered Icon Shirt
  '32585570', // Chrome Lotus 380 GSM Hoodie
  '32476332', // Tokyo Street Graphic 240 GSM
];

function pickOrderedDrops(pool: Product[], orderIds: string[], count: number, excludeIds?: Set<string>): Product[] {
  const picked: Product[] = [];
  for (const qid of orderIds) {
    const match = pool.find(
      (p) =>
        (!excludeIds || !excludeIds.has(p.id)) &&
        !picked.some((x) => x.id === p.id) &&
        (p.qikinkClientProductId === qid || p.id.includes(qid))
    );
    if (match) picked.push(match);
  }
  for (const p of pool) {
    if (picked.length >= count) break;
    if ((!excludeIds || !excludeIds.has(p.id)) && !picked.some((x) => x.id === p.id)) {
      picked.push(p);
    }
  }
  return picked.slice(0, count);
}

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

  const signatureOriginals = pickOrderedDrops(activeDrops, SIGNATURE_ORIGINALS_ORDER, 4);
  const sigIds = new Set(signatureOriginals.map((p) => p.id));
  const freshDrops = pickOrderedDrops(activeDrops, FRESH_DROPS_ORDER, 4, sigIds);

  return (
    <main id="main-content" className="page-top min-h-screen bg-[var(--re-bg)] text-[var(--re-text)] transition-colors duration-200">
      <StreetwearBoutiqueClient
        signatureOriginals={signatureOriginals}
        freshDrops={freshDrops}
        rackProducts={activeDrops}
      />
    </main>
  );
}

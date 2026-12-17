import StreetwearBoutiqueClient from '@/components/boutique/StreetwearBoutiqueClient';
import { enforcePriceFloor, isKidsProduct, type Product } from '@/lib/data/products';
import { getProductsFromDB } from '@/lib/products-server';

export const revalidate = 60; // 60s ISR: Edge cached in Mumbai (bom1)

export const metadata = {
  title: {
    absolute: 'Rare Ember — Streetwear Lookbook, 240 GSM Structured Cotton & 380 GSM Hoodies',
  },
  description:
    'Independent Indian streetwear boutique. Explore the Lookbook & The Rack: 240–260 GSM structured cotton tees and 320–400 GSM winter fleece hoodies with free Pan-India air delivery.',
  alternates: {
    canonical: 'https://www.rareember.shop',
  },
};

const HERO_LOOKBOOK_ORDER = [
  '32585584', // Monolith Wings Edition (Look 01)
  '32585577', // Apex Motorsport 260 GSM Terry (Look 02)
  '32493938', // Unstoppable Tiger Edition (Look 03)
  '32585570', // Chrome Lotus Edition (Look 04)
  '32611148', // Dragon Slayer Archive (Look 05)
  '32476431', // Chrome Bengaluru Cyber Drop (Look 06)
];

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

  // Curate exact 6 Hero Lookbook Looks with priority lookbook order
  const heroLooks: Product[] = [];
  for (const qid of HERO_LOOKBOOK_ORDER) {
    const match = activeDrops.find(
      (p) => p.qikinkClientProductId === qid || p.id.includes(qid)
    );
    if (match && !heroLooks.some((x) => x.id === match.id)) {
      heroLooks.push(match);
    }
  }
  if (heroLooks.length < 6) {
    for (const p of activeDrops) {
      if (!heroLooks.some((x) => x.id === p.id)) heroLooks.push(p);
      if (heroLooks.length >= 6) break;
    }
  }

  return (
    <main id="main-content" className="page-top min-h-screen bg-[var(--re-bg)] text-[var(--re-text)]">
      <StreetwearBoutiqueClient heroLooks={heroLooks} rackProducts={activeDrops} />
    </main>
  );
}

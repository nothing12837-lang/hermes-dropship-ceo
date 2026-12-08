import { enforcePriceFloor, products, type Product } from './products';

export interface CuratedBundleItemSpec {
  qikinkClientProductId: string;
  label: string;
  roleLabel: string;
}

export interface CuratedDropBundle {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  couponHint: 'FIRST50' | 'DUO99';
  couponSavings: number;
  items: [CuratedBundleItemSpec, CuratedBundleItemSpec];
}

export const CURATED_DROP_BUNDLES: CuratedDropBundle[] = [
  {
    id: 'bundle-tees-rotation-duo',
    badge: 'MOST POPULAR FIRST ORDER',
    title: 'The Heavy Cotton 2-Tee Duo',
    subtitle: 'One 240 GSM Structured Cotton tee + one 260 GSM French Terry tee. Shipped together Pan-India.',
    couponHint: 'FIRST50',
    couponSavings: 50,
    items: [
      { qikinkClientProductId: '32585584', label: 'Monolith Wings (240 GSM)', roleLabel: 'Piece 1 Size' },
      { qikinkClientProductId: '32585577', label: 'Apex Motorsport (260 GSM)', roleLabel: 'Piece 2 Size' },
    ],
  },
  {
    id: 'bundle-winter-street-kit',
    badge: 'BEST VALUE • TIER-2 AUTO OFF',
    title: 'Hoodie + Tee Architectural Fit Kit',
    subtitle: '380 GSM Brushed Fleece hoodie layered with a 240 GSM drop-shoulder tee for ₹2,000+ auto-tier savings.',
    couponHint: 'DUO99',
    couponSavings: 99,
    items: [
      { qikinkClientProductId: '32585570', label: 'Chrome Lotus Hoodie (380 GSM)', roleLabel: 'Hoodie Size' },
      { qikinkClientProductId: '32585584', label: 'Monolith Wings Tee (240 GSM)', roleLabel: 'Tee Size' },
    ],
  },
  {
    id: 'bundle-double-hoodie-vault',
    badge: 'COLLECTOR ARCHIVE • SAVE ₹248',
    title: 'Double Heavyweight Fleece Vault',
    subtitle: 'Two 380 GSM winter hoodies with automatic ₹149 tier reduction plus stackable DUO99 privilege.',
    couponHint: 'DUO99',
    couponSavings: 99,
    items: [
      { qikinkClientProductId: '32585570', label: 'Chrome Lotus Hoodie (380 GSM)', roleLabel: 'Hoodie 1 Size' },
      { qikinkClientProductId: '32493938', label: 'Unstoppable Tiger Hoodie (380 GSM)', roleLabel: 'Hoodie 2 Size' },
    ],
  },
];

export interface ResolvedBundleProduct extends CuratedDropBundle {
  resolvedItems: Array<{
    spec: CuratedBundleItemSpec;
    product: Product;
    priceInr: number;
    availableSizes: string[];
  }>;
  regularTotalInr: number;
  autoTierSavingsInr: number;
  withAutoTierInr: number;
  withCouponInr: number;
}

export function resolveCuratedBundles(): ResolvedBundleProduct[] {
  return CURATED_DROP_BUNDLES.map((bundle) => {
    const resolvedItems = bundle.items
      .map((spec) => {
        const found = products.find(
          (p) => p.qikinkClientProductId === spec.qikinkClientProductId || p.id.includes(spec.qikinkClientProductId)
        );
        if (!found) return null;
        const floored = enforcePriceFloor(found);
        const priceInr = Number(floored.price_inr || floored.price);
        const availableSizes = Array.isArray(floored.sizes) && floored.sizes.length > 0 ? floored.sizes : ['M', 'L', 'XL'];
        return { spec, product: floored, priceInr, availableSizes };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const regularTotalInr = resolvedItems.reduce((sum, item) => sum + item.priceInr, 0);
    const autoTierSavingsInr = regularTotalInr >= 2000 ? 149 : regularTotalInr >= 1000 ? 69 : 0;
    const withAutoTierInr = Math.max(0, regularTotalInr - autoTierSavingsInr);
    const withCouponInr = Math.max(0, withAutoTierInr - bundle.couponSavings);

    return {
      ...bundle,
      resolvedItems,
      regularTotalInr,
      autoTierSavingsInr,
      withAutoTierInr,
      withCouponInr,
    };
  }).filter((b) => b.resolvedItems.length === 2);
}

export const ACTIVE_OFFERS = [
  {
    code: 'FIRST50',
    badge: 'FIRST ORDER',
    title: 'Flat ₹50 OFF ₹669+',
    detail: 'Drops 240 GSM tees from ₹699 to ₹649 and jerseys from ₹669 to ₹619. Tap at checkout.',
    minOrderInr: 669,
  },
  {
    code: 'DUO99',
    badge: 'MULTI-PIECE',
    title: 'Flat ₹99 OFF ₹1,499+',
    detail: 'Stacks automatically with our ₹69 / ₹149 Cart Tier reduction on Hoodie + Tee duos.',
    minOrderInr: 1499,
  },
  {
    code: 'EMBERARCHIVE',
    badge: '2+ ITEMS',
    title: 'Flat ₹100 OFF ₹1,349+',
    detail: 'Stacks cleanly up to 14% with our ₹69 / ₹149 Cart Tier savings on multi-piece orders.',
    minOrderInr: 1349,
  },
] as const;

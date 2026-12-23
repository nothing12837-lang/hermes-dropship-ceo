import { type Product } from './products';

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
  couponHint: string;
  couponSavings: number;
  items: [CuratedBundleItemSpec, CuratedBundleItemSpec];
}

export const CURATED_DROP_BUNDLES: CuratedDropBundle[] = [];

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
  return [];
}

export const ACTIVE_OFFERS: ReadonlyArray<{
  code: string;
  badge: string;
  title: string;
  detail: string;
  minOrderInr: number;
}> = [];

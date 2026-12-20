'use client';

import type { Product } from '@/lib/data/products';
import HangingRackHero from './HangingRackHero';

interface Props {
  rackProducts: Product[];
}

export default function StreetwearBoutiqueClient({ rackProducts }: Props) {
  return (
    <div className="w-full pb-16 md:pb-0">
      {/* Flagship Full-Bleed Interactive 3D Hanging Garment Rack */}
      <HangingRackHero products={rackProducts} />
    </div>
  );
}

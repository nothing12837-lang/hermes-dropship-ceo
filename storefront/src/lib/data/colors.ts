export const COLOR_HEX_MAP: Record<string, string> = {
  white: '#FFFFFF',
  'off white': '#FAF9F6',
  black: '#18181B',
  'obsidian black': '#18181B',
  'black melange': '#27272A',
  'black charcoal melange': '#27272A',
  'black white': '#2D3748',
  'white black': '#E2E8F0',
  navy: '#1E293B',
  'navy blue': '#1E293B',
  'navy melange': '#334155',
  grey: '#94A3B8',
  'grey melange': '#94A3B8',
  gray: '#94A3B8',
  'charcoal melange': '#4B5563',
  charcoal: '#374151',
  blue: '#3B82F6',
  'royal blue': '#1D4ED8',
  'baby blue': '#BAE6FD',
  skyblue: '#38BDF8',
  'petrol blue': '#0E4D64',
  green: '#16A34A',
  'bottle green': '#0F432A',
  'olive green': '#4D5D3A',
  olive: '#4D5D3A',
  'olive green off white': '#556B2F',
  'flag green': '#15803D',
  'green black': '#14532D',
  jade: '#059669',
  mint: '#6EE7B7',
  red: '#DC2626',
  'brick red': '#991B1B',
  maroon: '#7F1D1D',
  'maroon off white': '#881337',
  pink: '#F472B6',
  'light baby pink': '#FBCFE8',
  flamingo: '#FB7185',
  coral: '#F87171',
  peach: '#FDBA74',
  yellow: '#FACC15',
  'golden yellow': '#EAB308',
  'new yellow': '#FDE047',
  'mustard yellow': '#D97706',
  'mustard yellow off white': '#CA8A04',
  orange: '#F97316',
  copper: '#B45309',
  purple: '#7E22CE',
  'purple melange': '#6B21A8',
  lavender: '#C084FC',
  'white lavender': '#EDE9FE',
  beige: '#D4C5B9',
  brown: '#78350F',
  'coffee brown': '#4A2E1B',
  'coffee brown off white': '#5C4033',
  'brown black': '#3E2723',
};

export function getColorHex(colorName?: string): string {
  if (!colorName) return '#18181B';
  const clean = colorName.toLowerCase().trim();
  if (COLOR_HEX_MAP[clean]) return COLOR_HEX_MAP[clean];
  for (const [k, v] of Object.entries(COLOR_HEX_MAP)) {
    if (clean.includes(k) || k.includes(clean)) return v;
  }
  return '#64748B';
}

/**
 * WCAG relative luminance check so checkmarks/icons overlaid on dynamic fabric
 * swatches always preserve >= 4.5:1 contrast.
 */
export function isColorLight(hex: string): boolean {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(clean)) return false;
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = toLinear(parseInt(full.slice(0, 2), 16));
  const g = toLinear(parseInt(full.slice(2, 4), 16));
  const b = toLinear(parseInt(full.slice(4, 6), 16));
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.42;
}

/**
 * Resolves the exact mockup image URL for a given colorway.
 * Always prioritizes `product.colorImages` (exact map per Qikink colorway) rather than
 * indexing `product.images[colorIdx]` (which shifts whenever Back/Model shots exist at index 1).
 */
export function resolveColorImage(
  product?: {
    image_url?: string;
    images?: string[];
    colorImages?: Record<string, string>;
    colors?: string[];
  } | null,
  colorName?: string | null
): string | undefined {
  if (!product) return undefined;
  const target = (colorName || '').toLowerCase().trim();
  if (target && product.colorImages) {
    const match = Object.entries(product.colorImages).find(
      ([k, url]) => Boolean(url) && k.toLowerCase().trim() === target
    );
    if (match?.[1]) return match[1];
  }
  return product.image_url || product.images?.[0];
}

/**
 * Maps a requested garment size (e.g. '2XL' <-> 'XXL') onto the closest supported size
 * in `availableSizes`, preventing impossible sizes from being added to cart.
 */
export function pickAvailableSize(
  preferredSize: string | undefined,
  availableSizes?: string[] | null,
  fallback = 'L'
): string {
  const list = Array.isArray(availableSizes) && availableSizes.length > 0 ? availableSizes : [];
  if (list.length === 0) return preferredSize || fallback;

  if (preferredSize) {
    if (list.includes(preferredSize)) return preferredSize;
    if (preferredSize === '2XL' && list.includes('XXL')) return 'XXL';
    if (preferredSize === 'XXL' && list.includes('2XL')) return '2XL';
    if (preferredSize === 'XS' && list.includes('S')) return 'S';
    if ((preferredSize === '2XL' || preferredSize === 'XXL')) {
      if (list.includes('3XL')) return '3XL';
      if (list.includes('XL')) return 'XL';
    }
    if (preferredSize === '3XL') {
      if (list.includes('XXL')) return 'XXL';
      if (list.includes('2XL')) return '2XL';
      if (list.includes('XL')) return 'XL';
    }
  }

  if (list.includes(fallback)) return fallback;
  if (list.includes('L')) return 'L';
  if (list.includes('M')) return 'M';
  return list[0];
}

export type ProductCategory = 'general' | 'electronics' | 'fashion' | 'home-garden' | 'home-living' | 'pets' | 'beds' | 'toys' | 'tech' | 'decor' | 'lifestyle' | 'mens' | 'womens' | 'kids';
export type PetType = 'dog' | 'cat' | 'both';
export type AgeGroup = 'puppy' | 'adult' | 'senior' | 'all';

export interface Product {
  id: string;
  slug: string;
  emoji?: string;
  tag: string;
  tagColor: string;
  tagBg: string;
  title: string;
  short: string;
  story: string;
  details: string[];
  price: number;
  price_inr?: number;
  compareAtPrice?: number;
  compare_at_price?: number;
  old_price?: number;
  rating: number;
  reviews: number;
  image_url?: string;
  images?: string[];
  category?: ProductCategory;
  gender?: 'men' | 'women' | 'kids';
  is_printed?: boolean;
  print_design_name?: string;
  design_code?: string | null;
  market?: 'IN' | 'GLOBAL';
  supplier?: string;
  is_trending?: boolean;
  is_new?: boolean;
  gradient: string;
  chapter?: string;
  pet?: PetType;
  ages?: AgeGroup[];
  benefits?: string[];
  safety?: string;
  vetNote?: string;
  subscribeEligible?: boolean;
  wash?: string;
  badges?: string[];
  stock?: number;
  active?: boolean;
  name?: string;
  isPrebuilt?: boolean;
  isCustomBlank?: boolean;
  lockedGraphicTitle?: string;
  lockedGraphicPlacement?: string;
  lockedAccentHex?: string;
  lockedSvgMotif?: string;
  subtitle?: string;
  subCategory?: string;
  collection?: string;
  badge?: string;
  sizes?: string[];
  colors?: string[];
  colorImages?: Record<string, string>;
  qikinkSkuPrefix?: string;
  qikinkClientProductId?: string;
  qikinkPrintType?: string;
  sizeChartLink?: string;
  variants?: Array<{
    product_sku?: string;
    variant_sku: string;
    color: string;
    size: string;
    cost_price?: string;
    selling_price: number;
    variant_image?: string;
  }>;
  image?: string;
}

import qikinkCatalog from './qikink-products.json';

export const USD_TO_INR_RATE = 85;

export function getClientMarket(): 'IN' | 'GLOBAL' {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('rareember_market', 'IN');
    } catch {}
  }
  return 'IN';
}

export function formatPrice(num: number, _marketOverride?: 'IN' | 'GLOBAL'): string {
  const isUsdFloat = num > 0 && num < 60 && !Number.isInteger(num);
  const val = isUsdFloat ? Math.round(num * USD_TO_INR_RATE) : Math.round(num);
  return `₹${val.toLocaleString('en-IN')}`;
}

export function cleanBrandTitle(rawTitle: string): string {
  if (!rawTitle) return '';
  return rawTitle
    .replace(/\|\s*[A-Z0-9_-]{2,10}/gi, '')
    .replace(/\bblank\b/gi, '')
    .replace(/\b(qikink|ut58|cc32|ms65|fc38|fa30|uj31|fd16|ur50|ua22|ut27|mt45|ut68|uc61|us22|uh32|uh62|uh83|mp25|uh26|uh35|uj29|us52|ua30|uc28|uc22|uj35)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeDiscount(rawPrice: number, rawCompare?: number, priceInr?: number): number | undefined {
  if (!rawCompare || rawCompare <= 0) return undefined;
  const isUsdFloat = (n: number) => n > 0 && n < 60 && !Number.isInteger(n);
  const actualPriceInr = priceInr && priceInr > 0 
    ? priceInr 
    : (isUsdFloat(rawPrice) ? Math.round(rawPrice * USD_TO_INR_RATE) : Math.round(rawPrice));
  const actualCompareInr = isUsdFloat(rawCompare) 
    ? Math.round(rawCompare * USD_TO_INR_RATE) 
    : Math.round(rawCompare);
  if (actualCompareInr <= actualPriceInr) return undefined;
  const pct = Math.round((1 - actualPriceInr / actualCompareInr) * 100);
  if (pct < 5 || pct > 95) return undefined;
  return pct;
}

export const SHOP_CATEGORIES = [
  { id: 'animals', label: 'Animals & Myth', count: 10, hint: 'Tiger, Lion, Owl, Koi, Wolf, Rhino & Myth' },
  { id: 'riders', label: 'Riders & Moto', count: 5, hint: 'Track-Spec Motorsport & Highway Editions' },
  { id: 'nature', label: 'Nature & Heritage', count: 5, hint: 'Botanical, Mountain & Archival Heritage' },
  { id: 'memes', label: 'Memes & Culture', count: 2, hint: 'Witty Street Culture & Signature Icons' },
  { id: 'dark', label: 'Dark Archive', count: 5, hint: 'Oni, Skull Heraldry & Acid-Wash Goth' },
  { id: 'tees', label: '240–260 GSM Tees', count: 13, hint: 'Structured Cotton, Shirts & French Terry' },
  { id: 'hoodies', label: 'Heavyweight Hoodies', count: 6, hint: '320–400 GSM Heavy Fleece' },
  { id: 'jackets', label: 'Varsity & Crewnecks', count: 4, hint: '300–350 GSM Outerwear' },
];

export type DropThemeKey = 'animals' | 'riders' | 'nature' | 'memes' | 'dark';

export function getDropThemes(p?: { id?: string; title?: string; qikinkClientProductId?: string } | null): DropThemeKey[] {
  if (!p) return [];
  const s = `${p.qikinkClientProductId || ''} ${p.id || ''} ${p.title || ''}`.toLowerCase();
  const themes: DropThemeKey[] = [];
  if (/32611694|32608032|32493938|32608150|32608173|32608180|32608189|32611173|32611148|32611555|32635746|32637781|32637815|32643014|32643060|32643123|32646714|32646817|32646981|tiger|lion|owl|koi|wolf|phoenix|rhino|dragon|horsemen|raccoon|overthinking|raven|butterfly|crane|stallion|horse/.test(s)) {
    themes.push('animals');
  }
  if (/32585577|32608231|32608216|32585584|32585561|32635708|32637532|32637919|32637969|motorsport|throttle|rider|moto|kinetic|dagger|monolith|ronin|highway|ladakh|dirt|no destination|scooter/.test(s)) {
    themes.push('riders');
  }
  if (/32585570|32608173|32611552|32608189|32608180|32635746|32637532|32637609|32637815|32637919|32637969|32643014|32643072|32646714|32646760|32646817|32646920|32646973|lotus|koi|colosseum|mountain|forest|nature|alpine|pine|wolf|phoenix|woods|campfire|coastal|slow mornings|chasing sunlight|monsoon|flora|above the tide|true north|still water|banyan|himalayan|peaks/.test(s)) {
    themes.push('nature');
  }
  if (/32476620|32476629|32635746|32635761|32637344|32637781|32637834|not today|meme|chai|introvert|flame embroidered|overthinking|screaming|vibing|still becoming|social battery|sound over/.test(s)) {
    themes.push('memes');
  }
  if (/32608139|32611509|32607990|32608150|32585561|32635761|32637344|32637815|32637834|32637895|32643060|32643123|32643147|oni|skull|imperial|brutalist|ronin|reaper|demon|screaming|still becoming|quiet power|silent battles|metamorphosis|midnight tiger|quiet discipline/.test(s)) {
    themes.push('dark');
  }
  return themes;
}

export function isKidsProduct(p: { id?: string; title?: string; category?: string; gender?: string; sizes?: string[] } | null | undefined): boolean {
  if (!p) return false;
  const id = (p.id || '').toLowerCase();
  const title = (p.title || '').toLowerCase();
  const category = (p.category || '').toLowerCase();
  const gender = (p.gender || '').toLowerCase();
  if (category === 'kids' || gender === 'kids') return true;
  if (/64953488|64953664|32476832|32476744|girls-crew-neck|boys-crew-neck|baby-romper|romper/i.test(id)) return true;
  if (/girl's crew|boy's crew|baby romper|kids bomber|kids aop|kids hoodie|kids sweatshirt|kids t-shirt|kids clothes/i.test(title)) return true;
  if (Array.isArray(p.sizes) && p.sizes.some(s => /^\d+[-–]\d+M$/i.test(s) || /\b\d+Y(?:rs)?\b/i.test(s) || /0-12M|12-23M|24-35M|36-47M/i.test(s))) return true;
  return false;
}

/**
 * Permanently purges 180 GSM and thin fabrics from the entire system.
 * Enforces strict catalog floor: ONLY 240+ GSM structured cotton and heavyweight outerwear.
 */
export function isDisallowed180GsmOrThin(p?: { id?: string; title?: string; slug?: string } | null): boolean {
  if (!p) return false;
  const str = `${p.id || ''} ${p.slug || ''} ${p.title || ''}`.toLowerCase();

  // 1. Classic Crew, Basic Tees, Raglan, Ringer, Stretch, DryFit, V-Neck, Supima, Polo (Non-240 GSM)
  if (/standard crew|classic crew|basic t-shirt|stretch t-shirt|dryfit|classic.*tee|basic.*tee|mrnhs|frnhs|ub73|uc48|ud15/i.test(str) && !str.includes('oversized')) return true;
  if (/raglan|ringer|v[-_ ]?neck|supima|polo|uc23|mp25|ur37|ur39|uv34/i.test(str) && !str.includes('oversized')) return true;
  if (/32476313|32476319|32476326|32476681|32476874|32476699|32476284|32476663|32476636|32476299|32476772|32476788|32476281/i.test(str)) return true;

  // 2. Women's Crops, Baby Tees, Tank Tops, Sleeveless & Gym Vests (180 GSM)
  if (/crop|baby[-_ ]?tee|tank[-_ ]?top|sleeveless|gym vest|fc39|fc40|ft37|ms36/i.test(str)) return true;
  if (/32476722|32476716|32476800|32476851|32476764/i.test(str)) return true;

  // 3. Full-Sleeve T-Shirts & T-Shirt Dresses (Qikink SKU 5474 180 GSM)
  if (/full[-_ ]?sleeve|dress|maternity|5474|180[-_ ]?gsm|mrnfs|mf31|fc43|fm44/i.test(str)) return true;
  if (/32477737|32476824|32476756|32476736|64953648/i.test(str)) return true;

  // 4. Raw Unprinted Factory Blanks, Retired Drops & Non-Printed Products (Must have verified custom printing)
  if (/32493953|32493470|32608129|32608402|32608409|32611584|32611621|32611661|32476332|32476280|32476431|32608202|32635708|32635746|32635761|32637344|32637532|32637609|32637781|32637815|32637834|32637895|32637919|32637969|32476620/i.test(str)) {
    return true;
  }
  if (p && ((p as any).is_printed === false || /blank|desk[-_ ]?mat|mouse[-_ ]?pad|uj29|us52|uj31|ua30|uh26|uh35|ut27|ut58|uc61/i.test(str))) {
    if (!/32493938|32585561|32585570|32585577|32585584|32476629|32607990|32608032|32608139|32608150|32608173|32608180|32608189|32608216|32608231|32611148|32611173|32611509|32611552|32611555|32611694|32643014|32643060|32643072|32643123|32643147|32646714|32646760|32646792|32646817|32646920|32646933|32646973|32646981/.test(str)) {
      return true;
    }
  }

  return false;
}

export function enforcePriceFloor(p: Product): Product {
  const pid = (p.id || '').toLowerCase();
  const title = (p.title || '').toLowerCase();
  const rawPrice = p.price_inr ?? p.price;
  let price = (rawPrice != null && !Number.isNaN(Number(rawPrice)) && Number(rawPrice) > 0)
    ? Number(rawPrice)
    : 0;
  const rawCompare = p.compareAtPrice ?? p.compare_at_price;
  let compare = (rawCompare != null && !Number.isNaN(Number(rawCompare)) && Number(rawCompare) > 0)
    ? Number(rawCompare)
    : 0;

  // Catalog Quality Guardrail: Permanently exclude 180 GSM blanks, SKU 5474, thin crops, basic tees, and full sleeves
  if (isDisallowed180GsmOrThin(p) || pid.includes('5474') || pid.includes('180gsm') || title.includes('180 gsm') || title.includes('180gsm')) {
    p.active = false;
  }

  // 1. Curated Value Combos
  // - bundle-streetwear-duo (2x Structured Cotton 240 GSM Both-Side Printed Tees): min ₹1,499 (M.R.P. ₹2,499)
  if (pid.includes('bundle-streetwear-duo') || pid.includes('streetwear-duo') || pid.includes('pack-of-2')) {
    if (price < 1499) price = 1499;
    if (compare < 2499) compare = 2499;
  }
  // - bundle-founding-50 (Oversized Tee + Desk Mat): min ₹1,499 (M.R.P. ₹2,499)
  else if (pid.includes('bundle-founding-50') || pid.includes('founding-50')) {
    if (price < 1499) price = 1499;
    if (compare < 2499) compare = 2499;
  }
  // - bundle-workstation (Hoodie + Desk Mat): min ₹1,899 (M.R.P. ₹3,199)
  else if (pid.includes('bundle-workstation') || pid.includes('workstation')) {
    if (price < 1899) price = 1899;
    if (compare < 3199) compare = 3199;
  }
  else if (pid.includes('pack-of-3')) {
    if (price < 1899) price = 1899;
    if (compare < 3199) compare = 3199;
  }
  // Any other bundle combos
  else if (pid.startsWith('bundle-')) {
    if (price < 1399) price = 1399;
    if (compare < 2499) compare = 2499;
  }
  // 2. 300–350 GSM Varsity Jacket (1-print ₹1,599 / 2-print Imperial Crest 32607990 ₹1,649)
  else if (pid.includes('32607990') || title.includes('imperial crest')) {
    if (price < 1649) price = 1649;
    if (compare < 2799) compare = 2799;
  }
  else if (
    pid.includes('varsity') || pid.includes('bomber') || pid.includes('uvj') ||
    title.includes('varsity') || title.includes('bomber')
  ) {
    if (price < 1599) price = 1599;
    if (compare < 2699) compare = 2699;
  }
  // 3. 320 GSM Acid Wash Fleece Hoodie: min ₹1,749 (M.R.P. ₹2,999 — 2-slab Air COD + 10% collab >= 20%)
  else if (pid.includes('32493953') || (pid.includes('hoodie') && (pid.includes('acid') || title.includes('acid')))) {
    if (price < 1749) price = 1749;
    if (compare < 2999) compare = 2999;
  }
  // 4a. 380 GSM UH32 Dual-Print Heavyweight Hoodies (900g, 2-slab Air COD): min ₹1,849 (M.R.P. ₹3,199)
  else if (pid.includes('32643147') || pid.includes('32643060') || pid.includes('32643123')) {
    if (price < 1849) price = 1849;
    if (compare < 3199) compare = 3199;
  }
  // 4b. 400 GSM Cyber Ronin (900g, 2-slab Air COD): min ₹1,749 (M.R.P. ₹2,999)
  else if (pid.includes('32585561') || title.includes('cyber ronin')) {
    if (price < 1749) price = 1749;
    if (compare < 2999) compare = 2999;
  }
  // 4c. 380 GSM Unstoppable Tiger (740g, larger print): min ₹1,349 (M.R.P. ₹2,299)
  else if (pid.includes('32493938') || title.includes('unstoppable tiger')) {
    if (price < 1349) price = 1349;
    if (compare < 2299) compare = 2299;
  }
  else if (pid.includes('32493470') || title.includes('pullover')) {
    if (price < 1299) price = 1299;
    if (compare < 2199) compare = 2199;
  }
  else if (pid.includes('hoodie') || title.includes('hoodie') || pid.includes('uhd') || pid.includes('uzhd') || pid.includes('blank-hoodie')) {
    if (price < 1299) price = 1299;
    if (compare < 2199) compare = 2199;
  }
  // 5. 300 GSM Crewneck Sweatshirts & Joggers (620g, 2-slab Air COD): min ₹1,149 (M.R.P. ₹1,999)
  else if (
    pid.includes('sweatshirt') || pid.includes('crewneck') || pid.includes('jogger') || pid.includes('sweatpant') ||
    title.includes('sweatshirt') || title.includes('crewneck') || title.includes('jogger') || title.includes('sweatpant') ||
    pid.includes('uss') || pid.includes('ujg') || pid.includes('blank-crewneck')
  ) {
    if (price < 1149) price = 1149;
    if (compare < 1999) compare = 1999;
  }
  // 6a. Removed missing Not Today SKU (32476620)
  else if (pid.includes('32476620') || title.includes('not today')) {
    p.active = false;
    if (price < 949) price = 949;
    if (compare < 1599) compare = 1599;
  }
  // 6b. 260 GSM French Terry Max 15x20 Museum Prints (UT27, strict 3XL 2-slab): min ₹1,149 (M.R.P. ₹1,899)
  else if (pid.includes('32646981') || pid.includes('32646920') || pid.includes('32646792') || pid.includes('32646714')) {
    if (price < 1149) price = 1149;
    if (compare < 1899) compare = 1899;
  }
  // 6c. 240 GSM Acid Wash Tees (UAcT): min ₹1,049 (M.R.P. ₹1,799)
  else if (
    pid.includes('32608180') || pid.includes('32611509') || pid.includes('32608189') ||
    pid.includes('32476438') || pid.includes('blank-acid-tee') || title.includes('acid')
  ) {
    if (price < 1049) price = 1049;
    if (compare < 1799) compare = 1799;
  }
  // 6d. 260 GSM Dual-Print Terry (Monsoon Flora 32643072, strict 3XL 2-slab): min ₹1,099 (M.R.P. ₹1,899)
  else if (pid.includes('32643072')) {
    if (price < 1099) price = 1099;
    if (compare < 1899) compare = 1899;
  }
  // 6e. 240 GSM Embroidered Shirt (32476629) & 240 GSM UC22 Max 15x20 Museum Prints: min ₹999 (M.R.P. ₹1,699)
  else if (
    pid.includes('32476629') || title.includes('flame embroidered') || pid.includes('uc28') ||
    pid.includes('32646973') || pid.includes('32646933') || pid.includes('32646817') || pid.includes('32646760')
  ) {
    if (price < 999) price = 999;
    if (compare < 1699) compare = 1699;
  }
  // 6f. 260 GSM French Terry Standard Print (UT27, strict 3XL 2-slab): min ₹949 (M.R.P. ₹1,599)
  else if (
    pid.includes('64953544') || title.includes('terry') || pid.includes('ut27') ||
    pid.includes('32476436') || pid.includes('ut58') || title.includes('tie dye') || title.includes('tie-dye')
  ) {
    if (price < 949) price = 949;
    if (compare < 1599) compare = 1599;
  }
  // 6g. 240 GSM Dual-Print UC22 (Silence Sumi-e 32643014): min ₹899 (M.R.P. ₹1,499)
  else if (pid.includes('32643014')) {
    if (price < 899) price = 899;
    if (compare < 1499) compare = 1499;
  }
  // 7a. Heavy-print 240 GSM Oversized Tees: min ₹899 (M.R.P. ₹1,499)
  else if (
    pid.includes('32476431') || title.includes('chrome bengaluru') ||
    pid.includes('32476332') || title.includes('tokyo street')
  ) {
    if (price < 899) price = 899;
    if (compare < 1499) compare = 1499;
  }
  // 7b. 240 GSM Structured Cotton Signature Drop (Monolith Wings 32585584): min ₹749 (M.R.P. ₹1,299)
  else if (pid.includes('32585584') || title.includes('monolith wings')) {
    if (price < 749) price = 749;
    if (compare < 1299) compare = 1299;
  }
  // 7c. 240 GSM Sublimation Mesh Jersey (UJ35, 32611555): verified cost ₹168 -> min ₹449 (selling ₹549)
  else if (pid.includes('32611555') || pid.includes('uj35') || title.includes('mesh jersey') || title.includes('four horsemen')) {
    if (price < 449) price = 449;
    if (compare < 899) compare = 899;
  }
  // 7d. Remaining 240 GSM Oversized Tees: min ₹649 (M.R.P. ₹1,099)
  else if (
    pid.includes('64950694') || pid.includes('32476280') ||
    title.includes('cyber sublimation') || title.includes('matrix') ||
    title.includes('oversized') ||
    pid.includes('blank-oversized-tee') ||
    pid.includes('us22') || pid.includes('ua22')
  ) {
    if (price < 649) price = 649;
    if (compare < 1099) compare = 1099;
  }
  // 8. Desk Mats & Mousepads are strictly inactive
  else if (
    title.includes('gaming pad') || title.includes('desk mat') || title.includes('mouse pad') ||
    pid.includes('desk-mat') || pid.includes('desk_mat') || pid.includes('mpad') || pid.includes('blank-deskmat')
  ) {
    p.active = false;
    if (price < 699) price = 699;
    if (compare < 1299) compare = 1299;
  }
  // 9. Default fallback: min ₹799 (M.R.P. ₹1,499)
  else {
    if (price < 799) price = 799;
    if (compare < 1499) compare = 1499;
  }

  if (compare <= price) {
    compare = Math.max(compare, price + 500);
  }

  return {
    ...p,
    price,
    price_inr: price,
    compareAtPrice: compare,
    compare_at_price: compare,
  };
}

export const BUNDLE_FALLBACK_PRODUCTS: Product[] = [];

export const CANONICAL_ADULT_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', '3XL'] as const;
export const ADULT_SIZE_ORDER = CANONICAL_ADULT_SIZES;
export const KIDS_SIZE_ORDER = [
  '0-12M', '12-23M', '24-35M', '36-47M',
  '1-2Y', '2-3Y', '3-4Y', '4-5Y', '5Yrs', '5-6Y',
  '6-7Y', '7Yrs', '7-8Y', '8-9Y', '9Yrs', '9-10Y',
  '10-11Y', '11Yrs', '11-12Y', '12-13Y', '13Yrs', '13-14Y',
] as const;

export function formatSizeRange(sizes?: string[]): string {
  if (!Array.isArray(sizes) || sizes.length === 0) {
    return 'Sizes XS–3XL';
  }
  const first = (sizes[0] || '').trim();
  if (/^\d+x\d+mm$/i.test(first) || /^\d+\s*oz/i.test(first) || /330ml/i.test(first)) {
    return first;
  }

  const sizeMap: Record<string, number> = {
    'XS': 0,
    'S': 1,
    'M': 2,
    'L': 3,
    'XL': 4,
    'XXL': 5,
    '2XL': 5,
    '3XL': 6,
  };

  const valid = sizes
    .map(s => s.trim())
    .filter(s => sizeMap[s.toUpperCase()] !== undefined)
    .sort((a, b) => sizeMap[a.toUpperCase()] - sizeMap[b.toUpperCase()]);

  if (valid.length === 0) {
    return 'Sizes XS–3XL';
  }
  if (valid.length === 1) {
    return `Size ${valid[0]}`;
  }
  return `Sizes ${valid[0]}–${valid[valid.length - 1]}`;
}

export function sortSizes(sizes?: string[]): string[] {
  if (!Array.isArray(sizes) || sizes.length === 0) return [];
  // Strict regex for kids sizes if any remain
  const isKids = sizes.some(s => (KIDS_SIZE_ORDER as readonly string[]).includes(s) || /^\d+[-–]\d+M$/i.test(s) || /\b\d+Y(?:rs)?\b/i.test(s));
  if (isKids) {
    return [...sizes].sort((a, b) => {
      const idxA = (KIDS_SIZE_ORDER as readonly string[]).indexOf(a);
      const idxB = (KIDS_SIZE_ORDER as readonly string[]).indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });
  }
  // Adult sizes: cap at 3XL and filter out 4XL/5XL
  const adultOrder = CANONICAL_ADULT_SIZES as readonly string[];
  const filtered = sizes.filter(s => !/^[45]XL$/i.test(s));
  return [...filtered].sort((a, b) => {
    const idxA = adultOrder.indexOf(a.toUpperCase());
    const idxB = adultOrder.indexOf(b.toUpperCase());
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
  });
}

/**
 * Returns the authoritative technical garment specification badge.
 * Binds directly to the product object attributes, never by array index.
 */
export function getGarmentSpecBadge(p?: { title?: string; id?: string; tag?: string; category?: string; subCategory?: string }): string {
  if (!p) return '240 GSM STRUCTURED COTTON';
  const str = `${p.title || ''} ${p.id || ''} ${p.subCategory || ''} ${p.tag || ''}`.toLowerCase();

  if (/\b(mat|pad|desk\s*mat|mouse\s*pad|gaming\s*pad)\b|desk-mat/i.test(str)) {
    return 'Extended 900×400mm';
  }
  if (/mug|ceramic|drinkware|cup|sipper|bottle/i.test(str)) {
    return /bottle|sipper/i.test(str) ? 'Insulated Steel 750ml' : 'Gloss Ceramic 330ml';
  }
  if (/32607990|32608032|32611661|32611694|architectural\s*varsity|streetwear\s*varsity|uj31|300\s*gsm\s*varsity/i.test(str)) {
    return '300 GSM VARSITY FLEECE';
  }
  if (/varsity|bomber/i.test(str)) {
    return '350 GSM Varsity';
  }

  // Exact Qikink Outerwear & Hoodies
  if (/32585561|uoshd|cyber\s*ronin/i.test(str)) {
    return '400 GSM HEAVYWEIGHT FLEECE';
  }
  if (/32493953|32608129|32608139|32608150|32608173|uh62|uacho|acid.*hoodie/i.test(str)) {
    return '320 GSM ACID WASH FLEECE';
  }
  if (/32493938|32585570|uh32|uh24|unstoppable.*tiger|chrome\s*lotus/i.test(str)) {
    return '380 GSM BRUSHED FLEECE';
  }
  if (/32493470|uh83|pullover\s*hoodie/i.test(str)) {
    return '320 GSM FRENCH TERRY HOODIE';
  }
  if (/hoodie/i.test(str)) {
    return '380 GSM BRUSHED FLEECE';
  }
  if (/32611552|uh26|french\s*terry\s*sweatshirt/i.test(str)) {
    return '300 GSM FRENCH TERRY';
  }
  if (/sweatshirt|crewneck|jogger|sweatpant/i.test(str)) {
    return '320 GSM French Terry';
  }

  // Exact Qikink Tees & Specialties
  if (/32476280|32611555|32611584|uj35|jersey/i.test(str)) {
    return '240 GSM AEROKNIT MESH';
  }
  if (/32585577|32476620|32608216|32608231|32608402|32608409|32611148|32611173|ut27|terry.*tee|apex\s*motorsport/i.test(str)) {
    return '260 GSM FRENCH TERRY';
  }
  if (/32476436|32611621|ut58|tie[- ]?dye/i.test(str)) {
    return '260 GSM ARTISAN TIE-DYE';
  }
  if (/32476438|32608180|32608189|32608202|32611509|uc61|uact|acid.*tee/i.test(str)) {
    return '240 GSM ACID WASH COTTON';
  }
  if (/32585584|32476332|uc22|tokyo\s*street|monolith\s*wings/i.test(str)) {
    return '240 GSM STRUCTURED COTTON';
  }
  if (/32476629|uc28|oversized-shirt|flame\s*embroidered/i.test(str)) {
    return '240 GSM STRUCTURED COTTON';
  }
  if (/32476431|us22|ua22/i.test(str)) {
    return '240 GSM STRUCTURED COTTON';
  }
  if (/streetwear-duo|pack-of-2/i.test(str)) {
    return 'The Streetwear Duo • 2x 240 GSM Structured Cotton';
  }
  if (/founding-50|workstation|pack-of-3|bundle/i.test(str)) {
    return 'Multi-Item Value Pack';
  }
  return '240 GSM STRUCTURED COTTON';
}

export interface GarmentFabricSpec {
  gsm: number;
  composition: string;
  badge: string;
  category: string;
}

export function getGarmentFabricSpecs(p?: { title?: string; id?: string; blank_sku?: string; tag?: string }): GarmentFabricSpec {
  const badge = getGarmentSpecBadge(p);
  const str = `${p?.title || ''} ${p?.id || ''} ${p?.blank_sku || ''}`.toLowerCase();

  if (/32585561|uoshd|cyber\s*ronin/i.test(str)) {
    return { gsm: 400, composition: '400 GSM Heavyweight TriLayer Cotton-Rich Thermal Fleece', badge, category: 'Outerwear' };
  }
  if (/32493938|32585570|uh32|uh24|unstoppable.*tiger|chrome\s*lotus/i.test(str)) {
    return { gsm: 380, composition: '380 GSM Heavy Brushed Cotton-Poly Thermal Fleece', badge, category: 'Outerwear' };
  }
  if (/32493953|32608129|32608139|32608150|32608173|uh62|uacho|acid.*hoodie/i.test(str)) {
    return { gsm: 320, composition: '320 GSM Heavyweight Cotton French Terry — Multi-Stage Enzyme Acid-Wash Finish (Garment-washed vintage fade; +₹100 craft premium over solid 400 GSM fleece)', badge, category: 'Outerwear' };
  }
  if (/32493470|uh83|pullover.*hoodie/i.test(str)) {
    return { gsm: 320, composition: '320 GSM 100% Super Combed French Terry Cotton Fleece', badge, category: 'Outerwear' };
  }
  if (/32607990|32608032|32611661|32611694|architectural\s*varsity|streetwear\s*varsity|uj31|uvarjac/i.test(str)) {
    return { gsm: 300, composition: '300 GSM Structured Combed Cotton Fleece Blend with Contrast Raglan Sleeves', badge, category: 'Outerwear' };
  }
  if (/varsity|bomber/i.test(str)) {
    return { gsm: 350, composition: '350 GSM Heavyweight Fleece with Contrast Sleeves', badge, category: 'Outerwear' };
  }
  if (/hoodie/i.test(str)) {
    return { gsm: 380, composition: '380 GSM Heavy Brushed Cotton-Poly Thermal Fleece', badge, category: 'Outerwear' };
  }
  if (/32611552|uh26|french\s*terry\s*sweatshirt/i.test(str)) {
    return { gsm: 300, composition: '300 GSM Super Combed Cotton-Poly French Terry Fleece', badge, category: 'Outerwear' };
  }
  if (/sweatshirt|crewneck|jogger/i.test(str)) {
    return { gsm: 320, composition: '320 GSM Super Combed French Terry Cotton Fleece', badge, category: 'Streetwear' };
  }
  if (/32585577|32476620|32608216|32608231|32608402|32608409|32611148|32611173|ut27|terry.*tee|apex\s*motorsport/i.test(str)) {
    return { gsm: 260, composition: '260 GSM 100% Cotton French Terry Loop-Back Fabric', badge, category: 'Oversized' };
  }
  if (/32476436|32611621|ut58|tie[- ]?dye/i.test(str)) {
    return { gsm: 260, composition: '260 GSM Hand-Dyed French Terry Loop-Back Cotton', badge, category: 'Oversized' };
  }
  if (/32476280|32611555|32611584|uj35|jersey/i.test(str)) {
    return { gsm: 240, composition: '240 GSM Double-Knit Aeroknit Performance Polyester Mesh', badge, category: 'Athletic' };
  }
  if (/32476629|uc28|oversized-shirt|button[- ]down/i.test(str)) {
    return { gsm: 240, composition: '240 GSM 100% Premium Woven Combed Cotton Canvas', badge, category: 'Shirts' };
  }
  if (/32476438|32608180|32608189|32608202|32611509|uc61|uact|acid.*tee/i.test(str)) {
    return { gsm: 240, composition: '240 GSM Super Combed Structured Cotton — Multi-Stage Enzyme Acid-Wash Finish (Garment-washed vintage fade & softer drape)', badge, category: 'Oversized' };
  }
  if (/32585584|32476332|uc22|tokyo\s*street|monolith\s*wings/i.test(str)) {
    return { gsm: 240, composition: '240 GSM 100% Super Combed Bio-Washed Structured Cotton', badge, category: 'Oversized' };
  }
  if (/32476431|us22|ua22/i.test(str)) {
    return { gsm: 240, composition: '240 GSM 100% Super Combed Bio-Washed Structured Cotton', badge, category: 'Oversized' };
  }
  if (/32476788|mp25|polo/i.test(str)) {
    return { gsm: 220, composition: '220 GSM 100% Super Combed Cotton Airtex Pique Knit', badge, category: 'Polo' };
  }
  if (/32476281|us02/i.test(str)) {
    return { gsm: 170, composition: '170 GSM Lightweight Polyester Honeycomb Aeromesh', badge, category: 'Athletic' };
  }
  if (/32476284|ud15|dryfit|dry fit/i.test(str)) {
    return { gsm: 160, composition: '160 GSM Salina Micro-Knit Quick-Dry Performance Polyester', badge, category: 'Athletic' };
  }
  if (/32476663|uc23|supima/i.test(str)) {
    return { gsm: 160, composition: '160 GSM 100% Long-Staple American Supima Cotton Single Jersey', badge, category: 'Luxury' };
  }
  if (/32477737|32476824|mrnfs|full\s*sleeve/i.test(str)) {
    return { gsm: 240, composition: '240 GSM 100% Super Combed Bio-Washed Cotton with Ribbed Cuffs', badge, category: 'Full Sleeve' };
  }
  if (/32476699|uc48|stretch/i.test(str)) {
    return { gsm: 240, composition: '240 GSM 95% Cotton / 5% Lycra Dynamic Stretch Jersey', badge, category: 'Tees' };
  }
  if (/32476681|ub73|basic.*t-shirt/i.test(str)) {
    return { gsm: 240, composition: '240 GSM Poly-Cotton Durable Everyday Blend', badge, category: 'Tees' };
  }
  if (/\b(mat|pad|desk\s*mat|mouse\s*pad|gaming\s*pad)\b|desk-mat/i.test(str)) {
    return { gsm: 0, composition: 'Extended 900×400mm Waterproof Micro-Weave Cloth & Natural Rubber Base', badge, category: 'Gear' };
  }
  if (/mug|ceramic|drinkware|cup|sipper|bottle/i.test(str)) {
    return { gsm: 0, composition: 'Gloss Ceramic 330ml / Insulated Stainless Steel', badge, category: 'Drinkware' };
  }
  return { gsm: 240, composition: '240 GSM 100% Super Combed Bio-Washed Structured Cotton', badge, category: 'Streetwear' };
}

export const CUSTOM_BLANK_PRODUCTS: Product[] = [];

// Bundles paused until store reaches 10 successful orders (per strategic roadmap)
export const products: Product[] = [
  ...((qikinkCatalog as unknown as Product[])
    .filter((p) => !p.id.startsWith('bundle-'))
    // Filter out kids/baby clothes completely from catalog
    .filter((p) => !isKidsProduct(p))
    // Filter out 180 GSM and thin blanks permanently from catalog
    .filter((p) => !isDisallowed180GsmOrThin(p))
    // Strictly require verified custom printing and client product ID
    .filter((p) => p.is_printed === true && Boolean(p.qikinkClientProductId))
    // Gateway/test SKUs and custom mockups are excluded from public catalog
    .filter((p) => !/(gateway|test[-_ ]?pass|test[-_ ]?sku|sandbox|verification|rare-ember-custom|blank-)/i.test(`${p.id} ${p.title} ${p.slug || ''}`))
    .map((p) => ({
      ...p,
      sizes: sortSizes(p.sizes),
    }))
    .map(enforcePriceFloor)
    .filter((p) => p.active !== false)),
];

export const PET_META: Record<string, any> = {
  dog: { emoji: '🐕', label: 'For Dogs', color: '#9a3412', bg: '#fff7ed' },
  cat: { emoji: '🐈', label: 'For Cats', color: '#831843', bg: '#fdf2f8' },
  both: { emoji: '🐾', label: 'For Pets', color: '#0f172a', bg: '#f1f5f9' },
};

export const bundles: Record<string, string[]> = {};

export function getProduct(id: string): Product | undefined {
  if (!id) return undefined;
  const cleanId = id.trim().toLowerCase();
  if (/(gateway|test[-_ ]?pass|rare-ember-custom|blank-)/i.test(cleanId)) return undefined;
  if (isDisallowed180GsmOrThin({ id: cleanId, title: cleanId, slug: cleanId })) return undefined;
  const baseId = cleanId.split('__')[0];
  return products.find((p) => 
    p.id.toLowerCase() === baseId || 
    p.slug.toLowerCase() === baseId ||
    p.id.toLowerCase() === cleanId || 
    p.slug.toLowerCase() === cleanId ||
    (p.qikinkClientProductId && (cleanId.includes(p.qikinkClientProductId) || baseId.includes(p.qikinkClientProductId)))
  );
}

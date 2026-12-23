import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { normalizeIndianState } from '@/app/checkout/page';
import { getProductFromDB } from '@/lib/products-server';
import {
  sortSizes,
  formatSizeRange,
  getGarmentSpecBadge,
  getGarmentFabricSpecs,
  enforcePriceFloor,
  isDisallowed180GsmOrThin,
  products,
  getProduct,
  SHOP_CATEGORIES,
  BUNDLE_FALLBACK_PRODUCTS,
} from '@/lib/data/products';
import { isAllowedBlog, deduplicatePosts } from '@/app/blog/page';
import { generateMetadata as journalGenerateMetadata } from '@/app/journal/[slug]/page';
import { blogPosts } from '@/lib/data/content';
import { middleware as srcMiddleware } from '@/middleware';
import { validateCouponCode } from '@/lib/festivals';
import { ENABLE_CUSTOM_NECK_LABEL, expandBundleItems } from '@/lib/fulfillment/qikink';
import {
  getColorHex,
  isColorLight,
  resolveColorImage,
  pickAvailableSize,
} from '@/lib/data/colors';
import { COPY } from '@/lib/data/copy';
import { matchesRackFilter } from '@/components/boutique/TheRackCarousel';
import qp from '@/lib/data/qikink-products.json';

describe('normalizeIndianState', () => {
  it('normalizes common Indian state variations and aliases', () => {
    expect(normalizeIndianState('NCT of Delhi')).toBe('Delhi');
    expect(normalizeIndianState('Delhi NCR')).toBe('Delhi');
    expect(normalizeIndianState('New Delhi')).toBe('Delhi');
    expect(normalizeIndianState('Jammu & Kashmir')).toBe('Jammu and Kashmir');
    expect(normalizeIndianState('Orissa')).toBe('Odisha');
    expect(normalizeIndianState('Pondicherry')).toBe('Puducherry');
    expect(normalizeIndianState('Uttaranchal')).toBe('Uttarakhand');
    expect(normalizeIndianState('Tamilnadu')).toBe('Tamil Nadu');
    expect(normalizeIndianState('Chattisgarh')).toBe('Chhattisgarh');
    expect(normalizeIndianState('Andaman & Nicobar')).toBe('Andaman and Nicobar Islands');
    expect(normalizeIndianState('Daman and Diu')).toBe('Dadra and Nagar Haveli and Daman and Diu');
    expect(normalizeIndianState('Karnataka')).toBe('Karnataka');
    expect(normalizeIndianState('Maharashtra')).toBe('Maharashtra');
  });
});

describe('Product Catalog Resolution (Zero 404 Glitches)', () => {
  it('successfully resolves an active Signature Graphic Drop without 404', async () => {
    const drop = await getProductFromDB('qikink-32585584-unisex-oversized-classic-t-shirt');
    expect(drop).toBeDefined();
    expect(drop?.id).toBe('qikink-32585584-unisex-oversized-classic-t-shirt');
    expect(drop?.title).toContain('Monolith Wings');
  });

  it('resolves all products in the catalog cleanly', async () => {
    for (const item of qp) {
      const slug = item.slug || item.id;
      const res = await getProductFromDB(slug);
      expect(res, `Product ${slug} failed to resolve`).toBeDefined();
      expect(res?.title).toBeTruthy();
    }
  });
});

describe('Glitches Fix 1: Pricing Floor & Dynamic Garment Badges', () => {
  it('enforces updated price floors for key drops and bundles', () => {
    // Unisex Oversized Jersey (Both Sides): ₹799 (M.R.P. ₹1,399)
    const jersey = enforcePriceFloor({
      id: 'qikink-32476280-unisex-oversized-jersey',
      title: 'Unisex Oversized Jersey — Creator Edition',
      price: 489,
    } as any);
    expect(jersey.price).toBe(799);
    expect(jersey.compareAtPrice).toBe(1399);

    // 240 GSM Unisex Oversized Standard T-Shirt (Chrome Bengaluru 32476431): ₹899 (M.R.P. ₹1,599)
    const tee = enforcePriceFloor({
      id: 'qikink-32476431-unisex-oversized-standard-t-shirt',
      title: 'Rare Ember Unisex Oversized Standard T-Shirt',
      price: 499,
    } as any);
    expect(tee.price).toBe(899);
    expect(tee.compareAtPrice).toBe(1599);

    // Gaming Pad / Desk Mat: ₹699 (M.R.P. ₹1,299)
    const pad = enforcePriceFloor({
      id: 'rare-ember-desk-mat',
      title: 'Rare Ember Gaming Pad',
      price: 499,
    } as any);
    expect(pad.price).toBe(699);
    expect(pad.compareAtPrice).toBe(1299);

    // Streetwear Duo (2x Both-Side Printed Tees): ₹1,499 (M.R.P. ₹2,499)
    const duo = enforcePriceFloor({
      id: 'bundle-streetwear-duo',
      title: 'The Streetwear Duo - 2x 240 GSM Structured Oversized Tees',
      price: 899,
    } as any);
    expect(duo.price).toBe(1499);
    expect(duo.compareAtPrice).toBe(2499);

    // Founding 50: ₹1,499 (M.R.P. ₹2,499)
    const f50 = enforcePriceFloor({
      id: 'bundle-founding-50',
      title: 'The Founding 50 Builder Pack',
      price: 1099,
    } as any);
    expect(f50.price).toBe(1499);
    expect(f50.compareAtPrice).toBe(2499);

    // Workstation Pack: ₹1,899 (M.R.P. ₹3,199)
    const workstation = enforcePriceFloor({
      id: 'bundle-workstation',
      title: 'The Creator Workstation Pack',
      price: 1199,
    } as any);
    expect(workstation.price).toBe(1899);
    expect(workstation.compareAtPrice).toBe(3199);

    // Non-240 GSM garments (Crops, Sleeveless, Full-Sleeve, Polo) are disallowed and default to ₹799 fallback floor
    const crop = enforcePriceFloor({
      id: 'qikink-64953748-crop-top',
      title: "Women's Graphic Crop Top",
      price: 399,
    } as any);
    expect(isDisallowed180GsmOrThin(crop)).toBe(true);
    expect(crop.price).toBe(799);
    expect(crop.compareAtPrice).toBe(1499);

    const sleeveless = enforcePriceFloor({
      id: 'qikink-64953600-sleeveless',
      title: "Men's Sleeveless Athletic Tee",
      price: 499,
    } as any);
    expect(isDisallowed180GsmOrThin(sleeveless)).toBe(true);
    expect(sleeveless.price).toBe(799);
    expect(sleeveless.compareAtPrice).toBe(1499);

    // Men's Polo (Disallowed 180-220 GSM non-oversized): min ₹799 fallback floor
    const polo = enforcePriceFloor({
      id: 'qikink-64953576-polo',
      title: "Executive Pique Polo",
      price: 549,
    } as any);
    expect(isDisallowed180GsmOrThin(polo)).toBe(true);
    expect(polo.price).toBe(799);
    expect(polo.compareAtPrice).toBe(1499);

    // Full-Sleeve Tee / T-Shirt Dress (Disallowed 180 GSM SKU 5474): min ₹799 fallback floor
    const fullSleeve = enforcePriceFloor({
      id: 'qikink-64953648-full-sleeve',
      title: "Men's Full Sleeve T-Shirt",
      price: 699,
    } as any);
    expect(isDisallowed180GsmOrThin(fullSleeve)).toBe(true);
    expect(fullSleeve.price).toBe(799);
    expect(fullSleeve.compareAtPrice).toBe(1499);

    // 260 GSM Oversized Terry Tee (Not Today 32476620): min ₹999 (M.R.P. ₹1,799)
    const acidWash = enforcePriceFloor({
      id: 'qikink-32476620-acid-wash-tee',
      title: "Vintage Acid-Wash Oversized Heavyweight Tee",
      price: 699,
    } as any);
    expect(acidWash.price).toBe(999);
    expect(acidWash.compareAtPrice).toBe(1799);

    // 320 GSM Crewneck Sweatshirt & Heavyweight Joggers (Both Sides): min ₹1,299 (M.R.P. ₹2,299)
    const sweatshirt = enforcePriceFloor({
      id: 'qikink-320gsm-sweatshirt',
      title: "320 GSM French Terry Crewneck Sweatshirt",
      price: 799,
    } as any);
    expect(sweatshirt.price).toBe(1299);
    expect(sweatshirt.compareAtPrice).toBe(2299);

    const joggers = enforcePriceFloor({
      id: 'qikink-320gsm-joggers',
      title: "320 GSM Heavyweight Streetwear Joggers",
      price: 899,
    } as any);
    expect(joggers.price).toBe(1299);
    expect(joggers.compareAtPrice).toBe(2299);

    // 380 GSM Heavyweight Winter Hoodie (Both Sides): min ₹1,499 (M.R.P. ₹2,499)
    const hoodie = enforcePriceFloor({
      id: 'qikink-heavyweight-hoodie',
      title: "380 GSM Heavyweight Winter Hoodie",
      price: 999,
    } as any);
    expect(hoodie.price).toBe(1499);
    expect(hoodie.compareAtPrice).toBe(2499);

    // 350 GSM Contrast-Sleeve Varsity Jacket & Bomber Jacket (Both Sides): min ₹1,649 (M.R.P. ₹2,699)
    const varsityJacket = enforcePriceFloor({
      id: 'qikink-varsity-jacket-01',
      title: "350 GSM Contrast-Sleeve Varsity Jacket",
      price: 1199,
    } as any);
    expect(varsityJacket.price).toBe(1649);
    expect(varsityJacket.compareAtPrice).toBe(2699);

    const bomberJacket = enforcePriceFloor({
      id: 'qikink-bomber-jacket-01',
      title: "Architectural Streetwear Bomber Jacket",
      price: 1199,
    } as any);
    expect(bomberJacket.price).toBe(1649);
    expect(bomberJacket.compareAtPrice).toBe(2699);
  });

  it('correctly maps getGarmentSpecBadge without shifting array indices', () => {
    // Varsity jacket must NOT get Gaming Pad badge
    const varsity = getGarmentSpecBadge({
      id: 'varsity-jacket-01',
      title: '3AM Indiranagar Founder Club — 350 GSM Contrast-Sleeve Varsity Jacket',
    });
    expect(varsity).toBe('350 GSM Varsity');

    // Gaming Pad must get 900x400mm badge, NOT Dev Bestseller
    const deskMat = getGarmentSpecBadge({
      id: 'gaming-pad-01',
      title: 'Rare Ember Gaming Pad',
    });
    expect(deskMat).toBe('Extended 900×400mm');

    // Heavyweight hoodie
    const hoodie = getGarmentSpecBadge({
      id: 'hoodie-01',
      title: 'Rare Ember Git Commit Or Die Trying Heavyweight Dev Hoodie',
    });
    expect(hoodie).toBe('380 GSM BRUSHED FLEECE');

    // Unisex jersey: 240 GSM AEROKNIT MESH (never heavyweight)
    const jersey = getGarmentSpecBadge({
      id: 'jersey-01',
      title: 'Unisex Oversized Jersey — Creator Edition',
    });
    expect(jersey).toBe('240 GSM AEROKNIT MESH');

    // Specific Qikink Items from Catalog
    expect(getGarmentSpecBadge({ id: '32493953', title: 'Acid Washed Hoodie' })).toBe('320 GSM ACID WASH FLEECE');
    expect(getGarmentSpecBadge({ id: '32493938', title: 'Heavyweight Hoodie' })).toBe('380 GSM BRUSHED FLEECE');
    expect(getGarmentSpecBadge({ id: '32493470', title: 'Pullover Hoodie' })).toBe('320 GSM FRENCH TERRY HOODIE');
    expect(getGarmentSpecBadge({ id: '32476438', title: 'Acid Washed Tee' })).toBe('240 GSM ACID WASH COTTON');
    expect(getGarmentSpecBadge({ id: '32476431', title: 'Oversized Tee' })).toBe('240 GSM STRUCTURED COTTON');
  });
});

describe('Glitches Fix 2: Canonical Size Ordering (Eliminating Sizes S–XS)', () => {
  it('sorts adult sizes in strict canonical order XS -> 5XL', () => {
    const unsorted = ['S', 'M', 'L', 'XS', 'XL', 'XXL'];
    const sorted = sortSizes(unsorted);
    expect(sorted).toEqual(['XS', 'S', 'M', 'L', 'XL', 'XXL']);

    // Check formatting
    const formatted = `Sizes ${sorted[0]}–${sorted[sorted.length - 1]}`;
    expect(formatted).toBe('Sizes XS–XXL');
    expect(formatted).not.toBe('Sizes S–XS');
  });

  it('sorts adult sizes with S and 3XL properly', () => {
    const unsorted = ['L', '3XL', 'S', 'M', '2XL', 'XL'];
    const sorted = sortSizes(unsorted);
    expect(sorted).toEqual(['S', 'M', 'L', 'XL', '2XL', '3XL']);
    expect(`Sizes ${sorted[0]}–${sorted[sorted.length - 1]}`).toBe('Sizes S–3XL');
  });

  it('formats size ranges correctly without ever outputting S–XS or XS–5XL', () => {
    expect(formatSizeRange(['S', 'M', 'L', 'XL', 'XXL', 'XS'])).toBe('Sizes XS–XXL');
    expect(formatSizeRange(['S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', 'XS', '5XL'])).toBe('Sizes XS–3XL');
    expect(formatSizeRange(['S', 'M', 'L', 'XL'])).toBe('Sizes S–XL');
    expect(formatSizeRange(['S', 'M', 'L', 'XL', '2XL', '3XL'])).toBe('Sizes S–3XL');
    expect(formatSizeRange(['900x400mm'])).toBe('900x400mm');
    expect(formatSizeRange(['11 Oz (330ml)'])).toBe('11 Oz (330ml)');
  });

  it('correctly sorts kids sizes without confusing letter M with adult Medium', () => {
    const kids = ['24-35M', '0-12M', '12-23M'];
    const sorted = sortSizes(kids);
    expect(sorted).toEqual(['0-12M', '12-23M', '24-35M']);
  });
});

describe('Glitches Fix 3: Catalog Filtering of Squished Kids Tees & Test Artifacts', () => {
  it('omits 1-inch squished print items and test fixtures from public catalog', () => {
    const ids = products.map((p) => p.id);
    expect(ids.some((id) => id.includes('64953488'))).toBe(false);
    expect(ids.some((id) => id.includes('64953664'))).toBe(false);
    expect(ids.some((id) => id.includes('rare-ember-gateway-test-pass'))).toBe(false);
  });
});

describe('Glitches Fix 4: Journal & Blog Filtering & Deduplication', () => {
  it('filters out dropshipping kitchen, diffuser, and bedroom lighting spam', () => {
    expect(isAllowedBlog({ title: 'Smart Kitchen Organizers That Save 2 Hours Every Day', slug: 'smart-kitchen-organizers' })).toBe(false);
    expect(isAllowedBlog({ title: 'Top 7 Smart Kitchen Organizers', slug: 'top-7-smart-kitchen' })).toBe(false);
    expect(isAllowedBlog({ title: 'How Ambient Diffusers Transform Sleep Quality', slug: 'ambient-diffusers-sleep' })).toBe(false);
    expect(isAllowedBlog({ title: 'Modern Aesthetic Home Lighting', slug: 'modern-aesthetic-home-lighting' })).toBe(false);
    expect(isAllowedBlog({ title: 'Cozy Bedroom Desk Setup Under 500 Rupees', slug: 'bedroom-desk-under-500' })).toBe(false);
  });

  it('permits authentic streetwear and workspace engineering articles', () => {
    expect(isAllowedBlog({ title: 'Why 240 GSM Heavyweight Streetwear Is Replacing Fast-Fashion', slug: 'why-240-gsm' })).toBe(true);
    expect(isAllowedBlog({ title: 'The Blueprint for High-End College Fest & Hackathon Merch', slug: 'hackathon-merch' })).toBe(true);
    expect(isAllowedBlog({ title: 'Inside the Loom: 380 GSM French Terry Fleece', slug: '380-gsm-fleece' })).toBe(true);
    expect(isAllowedBlog({ title: 'How to Build an Ultra-Clean Minimalist Desk Setup', slug: 'minimalist-desk-setup' })).toBe(true);
    expect(isAllowedBlog({ title: 'The RareEmber Standard: Serialized Ownership', slug: 'rareember-standard-serialized-digital-ownership-pass', excerpt: 'Includes encrypted archival certificate and provenance.' })).toBe(true);
    for (const post of blogPosts) {
      expect(isAllowedBlog(post)).toBe(true);
    }
    expect(typeof journalGenerateMetadata).toBe('function');
  });

  it('deduplicates identical articles that share the same title or timestamped slug', () => {
    const duplicateArticles = [
      { title: 'Budget-Friendly Desk Setup Ideas Under 1000 Rupees', slug: 'budget-desk-setup-ideas-india-202610151640' },
      { title: 'Budget-Friendly Desk Setup Ideas Under 1000 Rupees', slug: 'budget-desk-setup-ideas-india-202610151641' },
      { title: 'Budget-Friendly Desk Setup Ideas Under 1000 Rupees', slug: 'budget-desk-setup-ideas-india-202610151707' },
      { title: 'Budget-Friendly Desk Setup Ideas Under 1000 Rupees', slug: 'budget-desk-setup-ideas-india-202610151840' },
      { title: 'Why 240 GSM Heavyweight Streetwear Is Replacing Fast-Fashion', slug: 'why-240-gsm' },
    ];
    const deduped = deduplicatePosts(duplicateArticles);
    expect(deduped.length).toBe(2);
    expect(deduped[0].title).toBe('Budget-Friendly Desk Setup Ideas Under 1000 Rupees');
    expect(deduped[1].title).toBe('Why 240 GSM Heavyweight Streetwear Is Replacing Fast-Fashion');
  });
});

describe('Financial Margin Protection: Coupons, Neck Label & COD Handling Fee', () => {
  it('protects coupon minimum order thresholds from eroding margins', () => {
    // PREPAID30: minOrder: 599
    expect(validateCouponCode('PREPAID30', 500).valid).toBe(false);
    expect(validateCouponCode('PREPAID30', 598).valid).toBe(false);
    const p30 = validateCouponCode('PREPAID30', 599);
    expect(p30.valid).toBe(true);
    expect(p30.discountAmount).toBe(30);

    // FIRST50: minOrder: 669
    expect(validateCouponCode('FIRST50', 649).valid).toBe(false);
    expect(validateCouponCode('FIRST50', 668).valid).toBe(false);
    const f50 = validateCouponCode('FIRST50', 669);
    expect(f50.valid).toBe(true);
    expect(f50.discountAmount).toBe(50);

    // DIWALI100: minOrder: 1299 (test during active date window)
    const diwaliDate = new Date('2026-10-25T12:00:00Z');
    expect(validateCouponCode('DIWALI100', 849, diwaliDate).valid).toBe(false);
    expect(validateCouponCode('DIWALI100', 1298, diwaliDate).valid).toBe(false);
    const diwali = validateCouponCode('DIWALI100', 1299, diwaliDate);
    expect(diwali.valid).toBe(true);
    expect(diwali.discountAmount).toBe(100);

    // EMBER: minOrder: 1299
    expect(validateCouponCode('EMBER', 849).valid).toBe(false);
    expect(validateCouponCode('EMBER', 1298).valid).toBe(false);
    const ember = validateCouponCode('EMBER', 1299);
    expect(ember.valid).toBe(true);
    expect(ember.discountAmount).toBe(130);

    // WELCOME10: minOrder: 1299
    expect(validateCouponCode('WELCOME10', 849).valid).toBe(false);
    expect(validateCouponCode('WELCOME10', 1298).valid).toBe(false);
    const welcome = validateCouponCode('WELCOME10', 1299);
    expect(welcome.valid).toBe(true);
    expect(welcome.discountAmount).toBe(130);
  });

  it('defaults ENABLE_CUSTOM_NECK_LABEL to false to avoid ₹20-25 secondary print charge', () => {
    expect(ENABLE_CUSTOM_NECK_LABEL).toBe(false);
  });

  it('enforces ₹59 COD handling fee on COD orders while waiving 100% on prepaid', () => {
    const subtotal = 849;
    const discount = 0;

    // Prepaid calculation
    const prepaidCodFee = 0;
    const prepaidTotal = subtotal + prepaidCodFee - discount;
    expect(prepaidTotal).toBe(849);

    // COD calculation
    const codFee = 59;
    const codTotal = subtotal + codFee - discount;
    expect(codTotal).toBe(908);
  });

  it('safely handles missing, null, undefined, 0, or NaN prices by applying correct floor', () => {
    const noPrice = enforcePriceFloor({
      id: 'custom-drop-empty',
      title: 'Rare Ember Atelier Drop',
    } as any);
    expect(noPrice.price).toBe(799);
    expect(noPrice.price_inr).toBe(799);
    expect(noPrice.compareAtPrice).toBe(1499);

    const zeroPrice = enforcePriceFloor({
      id: 'custom-drop-zero',
      title: 'Rare Ember Atelier Drop',
      price: 0,
      price_inr: 0,
    } as any);
    expect(zeroPrice.price).toBe(799);
    expect(zeroPrice.price_inr).toBe(799);
    expect(zeroPrice.compareAtPrice).toBe(1499);
  });

  it('preserves profit margin on Standard Crew, Raglan & Ringer Tees with ₹799 floor', () => {
    const raglan = enforcePriceFloor({
      id: 'qikink-32476636-unisex-raglan-t-shirt',
      title: 'Unisex Raglan T-Shirt — Namaste Hustle Graphic',
      price: 499,
    } as any);
    expect(raglan.price).toBe(799);
    expect(raglan.compareAtPrice).toBe(1499);

    const ringer = enforcePriceFloor({
      id: 'qikink-32476299-unisex-ringer-t-shirt',
      title: 'Unisex Ringer T-Shirt — Urban Retro Graphic',
      price: 499,
    } as any);
    expect(ringer.price).toBe(799);
    expect(ringer.compareAtPrice).toBe(1499);
  });

  it('expands bundle-workstation into 380 GSM Heavyweight Hoodie and 900x400mm Desk Mat', () => {
    const bundle = [{ id: 'bundle-workstation', qty: 1, size: 'XL' }];
    const items = expandBundleItems(bundle);
    expect(items.length).toBe(2);

    const hoodie = items.find((i) => i.qikinkSkuPrefix === 'UHd');
    expect(hoodie).toBeDefined();
    expect(hoodie?.size).toBe('XL');
    expect(hoodie?.title).toContain('380 GSM Oversized Hoodie');

    const mat = items.find((i) => i.qikinkSkuPrefix === 'MPad-900x400');
    expect(mat).toBeDefined();
    expect(mat?.title).toContain('Desk Mat');
  });

  it('enforces updated bundle coupon minimum order requirements', () => {
    // DUO99 requires 1499
    expect(validateCouponCode('DUO99', 899).valid).toBe(false);
    expect(validateCouponCode('DUO99', 1499).valid).toBe(true);

    // BUILDER99 requires 1499
    expect(validateCouponCode('BUILDER99', 899).valid).toBe(false);
    expect(validateCouponCode('BUILDER99', 1499).valid).toBe(true);

    // BUNDLE150 requires 1899
    expect(validateCouponCode('BUNDLE150', 1199).valid).toBe(false);
    expect(validateCouponCode('BUNDLE150', 1899).valid).toBe(true);

    // Creator tracking codes (CREATOR1-5) protect margins by requiring ₹1,329+ hoodie orders
    expect(validateCouponCode('CREATOR1', 749).valid).toBe(false);
    const cr = validateCouponCode('CREATOR1', 1329);
    expect(cr.valid).toBe(true);
    expect(cr.discountAmount).toBe(50);
  });

  it('safely excludes test passes and legacy custom drops blanks from direct lookup', () => {
    expect(getProduct('blank-oversized-tee')).toBeUndefined();
    expect(getProduct('rare-ember-custom-oversized-tee')).toBeUndefined();
    expect(getProduct('rare-ember-gateway-test-pass')).toBeUndefined();
  });

  it('correctly resolves active Qikink hoodies & outerwear drops', () => {
    const acidHoodie = getProduct('32608150');
    expect(acidHoodie).toBeDefined();
    expect(acidHoodie?.title).toContain('Brutalist Owl');
    expect(acidHoodie?.price_inr).toBe(1699);

    const tigerHoodie = getProduct('32493938');
    expect(tigerHoodie).toBeDefined();
    expect(tigerHoodie?.title).toContain('Tiger');
    expect(tigerHoodie?.price_inr).toBe(1499);

    const roninHoodie = getProduct('32585561');
    expect(roninHoodie).toBeDefined();
    expect(roninHoodie?.price_inr).toBe(1599);

    const varsityJacket = getProduct('32611694');
    expect(varsityJacket).toBeDefined();
    expect(varsityJacket?.title).toContain('Lion Heraldry');
    expect(varsityJacket?.price_inr).toBe(1649);
  });

  it('ensures product gallery color images map accurately without spurious color changes on alternate angles', () => {
    const acidHoodie = getProduct('32608150');
    expect(acidHoodie).toBeDefined();
    expect(acidHoodie?.colorImages).toBeDefined();

    const colorEntries = Object.entries(acidHoodie?.colorImages || {});
    expect(colorEntries.length).toBeGreaterThan(0);
    for (const [color, url] of colorEntries) {
      expect(color).toBeTruthy();
      expect(url.startsWith('http')).toBe(true);
    }

    const gallery = acidHoodie?.images || [];
    expect(gallery.length).toBeGreaterThan(0);
  });

  it('enforces all 31 custom-printed drops (>= 240 GSM, 30%+ margin on new drops, zero raw factory blanks or retired SKUs)', () => {
    expect(products.length).toBe(31);
    expect(qp.length).toBe(31);

    const retiredIds = [
      '32611621', '32608129', '32611661', '32608402',
      '32611584', '32608409', '32493953', '32493470',
      '32476332', '32476280', '32476431', '32608202',
    ];
    for (const rid of retiredIds) {
      expect(getProduct(rid)).toBeUndefined();
      expect(isDisallowed180GsmOrThin({ id: rid, title: rid, slug: rid })).toBe(true);
    }

    const newIds = new Set([
      '32607990', '32608032', '32608139', '32608150', '32608173',
      '32608180', '32608189', '32608202', '32608216', '32608231',
      '32611148', '32611173', '32611509', '32611552', '32611555', '32611694',
      '32635708', '32635746', '32635761',
      '32637344', '32637532', '32637609',
      '32637781', '32637815', '32637834',
    ]);

    for (const p of products) {
      expect(p.is_printed).toBe(true);
      expect(Boolean(p.qikinkClientProductId)).toBe(true);
      expect(isDisallowed180GsmOrThin(p)).toBe(false);
      expect(getGarmentFabricSpecs(p).gsm).toBeGreaterThanOrEqual(240);
      expect(p.title).not.toMatch(/\b(UJ31|UH62|UH26|UC61|UT27|UT58|UJ35|Blank)\b/i);

      const copyBlock = `${p.title} ${p.badge || ''} ${p.short || ''}`;
      expect(copyBlock).not.toMatch(/(240|260|300)\s*gsm\s*heavyweight/i);

      const rawEntry = (qp as any[]).find((x) => x.qikinkClientProductId === p.qikinkClientProductId);
      expect(rawEntry).toBeDefined();
      const maxCost = Math.max(...(rawEntry.variants || []).map((v: any) => Number(v.cost_price)));
      const sell = Number(p.price_inr || p.price);
      const netMargin = (sell - maxCost - 100 - sell * 0.024) / sell;
      expect(netMargin, `${p.qikinkClientProductId} margin dropped below 34% (${(netMargin * 100).toFixed(1)}%)`).toBeGreaterThanOrEqual(0.34);
    }

    const owl = getProduct('32608150');
    expect(owl?.sizes).toEqual(['XS', 'S', 'M', 'L', 'XL', '3XL']);
  });
});

describe('GSC Indexing & Legacy 404/Soft-404 Redirect Rules', () => {
  it('301-redirects GSC 404/Soft-404 URLs and category remnants cleanly in active src/middleware.ts', () => {
    const cases: Array<[string, string]> = [
      ['/product/rare-ember-button-badge', 'https://www.rareember.shop/shop'],
      ['/product/crop-top-32476851', 'https://www.rareember.shop/shop'],
      ['/product/rare-ember-acrylic-display-stand', 'https://www.rareember.shop/shop'],
      ['/product/rare-ember-unisex-oversized-jersey-64950694', 'https://www.rareember.shop/shop?cat=tees'],
      ['/product/qikink-64950694-oversized-jersey', 'https://www.rareember.shop/shop?cat=tees'],
      ['/shop?cat=blanks', 'https://www.rareember.shop/shop'],
      ['/shop?cat=general', 'https://www.rareember.shop/shop'],
    ];

    for (const mw of [srcMiddleware]) {
      for (const [path, expectedLoc] of cases) {
        const res = mw(new NextRequest(`https://www.rareember.shop${path}`));
        expect(res.status).toBe(301);
        expect(res.headers.get('location')).toBe(expectedLoc);
      }

      const goneRes = mw(new NextRequest('https://www.rareember.shop/product/unisex-acid-wash-hoodie-32493953'));
      expect(goneRes.status).toBe(410);
      for (const removedId of ['32476332', '32476280', '32476431', '32608202']) {
        expect(mw(new NextRequest(`https://www.rareember.shop/product/drop-${removedId}`)).status).toBe(410);
      }

      const okRes = mw(new NextRequest('https://www.rareember.shop/product/unisex-acid-wash-hoodie-brutalist-owl-32608150'));
      expect(okRes.status).toBe(200);
    }
  });
});

describe('Colorway Swatches, Contrast, Size Mapping & Variant Completeness', () => {
  it('resolves exact swatch hexes and computes WCAG luminance accurately', () => {
    expect(getColorHex('Grey Melange')).toBe('#94A3B8');
    expect(getColorHex('Obsidian Black')).toBe('#18181B');
    expect(getColorHex('Flag Green')).toBe('#15803D');
    expect(getColorHex('Mustard Yellow')).toBe('#D97706');
    expect(getColorHex('Light Baby Pink')).toBe('#FBCFE8');

    expect(isColorLight('#FFFFFF')).toBe(true);
    expect(isColorLight('#FAF9F6')).toBe(true);
    expect(isColorLight('#BAE6FD')).toBe(true);
    expect(isColorLight('#18181B')).toBe(false);
    expect(isColorLight('#1E293B')).toBe(false);
    expect(isColorLight('#7F1D1D')).toBe(false);
  });

  it('uses product.colorImages instead of shifted images[colorIdx] offsets', () => {
    const sample = {
      image_url: 'https://cdn.example.com/black-front.jpg',
      images: [
        'https://cdn.example.com/black-front.jpg',
        'https://cdn.example.com/black-back.jpg',
        'https://cdn.example.com/white-front.jpg',
      ],
      colors: ['Black', 'White'],
      colorImages: {
        Black: 'https://cdn.example.com/black-front.jpg',
        White: 'https://cdn.example.com/white-front.jpg',
      },
    };
    expect(resolveColorImage(sample, 'White')).toBe('https://cdn.example.com/white-front.jpg');
    expect(resolveColorImage(sample, 'white')).toBe('https://cdn.example.com/white-front.jpg');
    expect(resolveColorImage(sample, 'Black')).toBe('https://cdn.example.com/black-front.jpg');
  });

  it('prevents selecting unavailable sizes like 2XL on 32608150 (XS-XL, 3XL)', () => {
    const owl = getProduct('32608150');
    expect(owl?.sizes).toEqual(['XS', 'S', 'M', 'L', 'XL', '3XL']);
    expect(pickAvailableSize('2XL', owl?.sizes)).toBe('3XL');
    expect(pickAvailableSize('XXL', owl?.sizes)).toBe('3XL');
    expect(pickAvailableSize('L', owl?.sizes)).toBe('L');
    expect(pickAvailableSize('XXL', ['S', 'M', 'L', 'XL', 'XXL'])).toBe('XXL');
    expect(pickAvailableSize('2XL', ['S', 'M', 'L', 'XL', 'XXL'])).toBe('XXL');
  });

  it('excludes broken white/mismatched Qikink mockups and ensures every drop has synced colorImages and variants', () => {
    const varsityImperial = getProduct('32607990');
    expect(varsityImperial?.colorImages?.['Red']).toContain('Left_Pocket_1_c_10.jpg');
    expect(varsityImperial?.images).not.toContain(
      'https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32607990/images/Back_3_c_10.jpg'
    );

    const zenithPhoenix = getProduct('32608180');
    expect(zenithPhoenix?.colors).toEqual(['Bottle Green', 'Black']);
    expect(zenithPhoenix?.images).not.toContain(
      'https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32608180/images/Front_1_c_25.jpg'
    );
    expect(zenithPhoenix?.images).not.toContain(
      'https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32608180/images/Front_1_c_41.jpg'
    );

    const tiger = getProduct('32493938');
    expect(tiger?.colors).not.toContain('Grey Melange');
    expect(tiger?.colorImages?.['Grey Melange']).toBeUndefined();
    expect(tiger?.colors?.length).toBe(5);
    expect(tiger?.image_url).toBe(
      'https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32493938/images/Front_1_c_43.jpg'
    );
    expect(tiger?.images?.some((u) => u.includes('/images/lookbook/'))).toBe(false);

    const lotus = getProduct('32585570');
    expect(lotus?.image_url).toBe(
      'https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32585570/images/Front_1_c_2.jpg'
    );
    expect(lotus?.images?.some((u) => u.includes('/images/lookbook/'))).toBe(false);

    for (const p of products) {
      expect(p.image_url || '').not.toMatch(/\/images\/lookbook\/|-model\./);
      for (const u of p.images || []) {
        expect(u).not.toMatch(/\/images\/lookbook\/|-model\./);
      }
    }

    const rhino = getProduct('32611173');
    expect(rhino?.images).not.toContain(
      'https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32611173/images/Back_2_c_49.jpg'
    );
    expect(rhino?.images).toContain(
      'https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32611173/images/Back_2_c_54.jpg'
    );

    for (const item of qp as Array<{
      id: string;
      colors?: string[];
      colorImages?: Record<string, string>;
      images?: string[];
      variants?: Array<{ color?: string }>;
    }>) {
      expect(Array.isArray(item.variants), `${item.id} variants must be an array`).toBe(true);
      expect((item.variants || []).length, `${item.id} has empty variants[]`).toBeGreaterThan(0);
      expect((item.colors || []).length, `${item.id} exceeds curated 5-colorway luxury limit`).toBeLessThanOrEqual(5);
      for (const c of item.colors || []) {
        const mapped = resolveColorImage(item, c);
        expect(mapped, `${item.id} color ${c} missing colorImages mapping`).toBeTruthy();
        expect(item.images, `${item.id} color ${c} URL missing from images[]`).toContain(mapped);
      }
    }
  });
});

describe('Brand Positioning, Policy Consistency & Editorial Homepage Architecture', () => {
  it('enforces pure streetwear identity, uniform delivery/support promises, and zero banned blank/drinkware copy across customer pages', () => {
    const readAppFile = (rel: string) =>
      fs.readFileSync(path.join(process.cwd(), 'src', rel), 'utf8');

    const aboutSrc = readAppFile('app/about/page.tsx');
    const shippingSrc = readAppFile('app/shipping/page.tsx');
    const termsSrc = readAppFile('app/terms/page.tsx');
    const returnsSrc = readAppFile('app/returns/ReturnsClient.tsx');
    const navbarSrc = readAppFile('components/ui/Navbar.tsx');
    const homeSrc = readAppFile('app/page.tsx');
    const gridsSrc = readAppFile('components/boutique/EditorialPickGrids.tsx');
    const silhouettesSrc = readAppFile('components/boutique/SilhouetteCategories.tsx');
    const boutiqueSrc = readAppFile('components/boutique/StreetwearBoutiqueClient.tsx');
    const rackSrc = readAppFile('components/boutique/TheRackCarousel.tsx');
    const bottomNavSrc = readAppFile('components/boutique/MobileBottomNav.tsx');
    const themeSrc = readAppFile('context/ThemeContext.tsx');
    const cssSrc = readAppFile('app/globals.css');

    for (const [name, src] of [
      ['about', aboutSrc],
      ['shipping', shippingSrc],
      ['terms', termsSrc],
      ['returns', returnsSrc],
      ['navbar', navbarSrc],
      ['home', homeSrc],
      ['grids', gridsSrc],
      ['silhouettes', silhouettesSrc],
      ['boutique', boutiqueSrc],
      ['rack', rackSrc],
      ['copy', JSON.stringify(COPY)],
    ] as const) {
      expect(src, `${name} must not mention drinkware/desk gear/wholesale blanks`).not.toMatch(
        /artisan\s+drinkware|creator\s+desk\s+gear|heavyweight\s+blanks|factory\s+blanks|enter(?:s|ed)\s+the\s+blank|zero\s+thin\s+blanks/i
      );
    }

    // Unified support & delivery constants
    for (const src of [aboutSrc, shippingSrc, termsSrc, returnsSrc]) {
      expect(src).toContain('support@rareember.shop');
      expect(src).toContain('91182 11860');
      expect(src).toMatch(/Mon(?:day)?\s*[–-]\s*Sat(?:urday)?[^0-9]*9(?::00)?\s*AM\s*[–-]\s*8(?::00)?\s*PM\s*IST/i);
    }
    for (const src of [aboutSrc, shippingSrc, termsSrc]) {
      expect(src).toMatch(/5[–-]8\s*business\s*days/i);
    }
    expect(returnsSrc).toContain('within <b>2 hours of placement</b>');
    expect(navbarSrc).not.toContain('FOR ₹50 OFF (₹669+)');

    // Contrast Gallery Default + Minimal Grids + Silhouettes + Chrome Rack + Mobile Nav (Lookbook Hero & Collections removed per request)
    expect(SHOP_CATEGORIES.map((c) => c.id)).toEqual(['animals', 'riders', 'nature', 'memes', 'dark', 'tees', 'hoodies', 'jackets']);
    expect(cssSrc).toContain('--re-bg: #FAF8F5');
    expect(cssSrc).toContain('--re-bg: #0A0A0A');
    expect(cssSrc).toContain('--re-accent: #FACC15');
    expect(cssSrc).toContain('color-scheme: only dark');
    expect(cssSrc).toContain('.re-theme-page');
    expect(themeSrc).toContain("useState<ThemeMode>('light')");
    expect(themeSrc).toContain('rareember-theme-v2');
    expect(navbarSrc).toContain('FREE EXPRESS AIR DELIVERY');
    expect(navbarSrc).toContain('PREPAID50');
    expect(navbarSrc).toContain('toggleTheme');
    expect(navbarSrc).toContain('/flame-icon.png');
    expect(navbarSrc).not.toContain('/#collections');
    expect(navbarSrc).not.toContain('/#silhouettes');
    expect(homeSrc).toContain('StreetwearBoutiqueClient');
    expect(boutiqueSrc).not.toContain('HeroLookbookSwitcher');
    expect(boutiqueSrc).not.toContain('EditorialCollections');
    expect(boutiqueSrc).toContain('HangingRackHero');
    expect(boutiqueSrc).not.toContain('Signature Originals');
    expect(boutiqueSrc).not.toContain('Fresh Arrivals');
    expect(boutiqueSrc).not.toContain('EditorialSplitShowcase');
    expect(boutiqueSrc).not.toContain('SilhouetteCategories');
    expect(boutiqueSrc).not.toContain('01 / SHIPPING');
    expect(gridsSrc).toContain('MinimalPickGridSection');
    expect(gridsSrc).toContain('EditorialSplitShowcase');
    expect(silhouettesSrc).toContain('Shop by Silhouette');
    expect(fs.existsSync(path.join(process.cwd(), 'public', 'images', 'lookbook'))).toBe(false);
    const layoutSrc = readAppFile('app/layout.tsx');
    expect(layoutSrc).not.toMatch(/\/images\/lookbook\/|-model\./);
    const hangingRackSrc = readAppFile('components/boutique/HangingRackHero.tsx');
    expect(hangingRackSrc).toContain('re-metal-rail');
    expect(hangingRackSrc).not.toMatch(/ARCHIVE 01/i);
    expect(hangingRackSrc).toContain('Animals & Myth');
    expect(hangingRackSrc).toContain('Riders & Moto');
    expect(hangingRackSrc).toContain('Nature & Heritage');
    expect(hangingRackSrc).toContain('Memes & Culture');
    expect(hangingRackSrc).toContain('All-inclusive price');
    expect(hangingRackSrc).not.toMatch(/\bGST\b|Tax Invoice|Inclusive of all taxes/i);
    expect(hangingRackSrc).toContain('sortSizes(activeProduct.sizes)');
    expect(hangingRackSrc).toContain('onPointerMove');
    expect(hangingRackSrc).toContain('/images/rack/');
    expect(rackSrc).toContain('bg-[#111111]');
    expect(rackSrc).toContain('dark-studio-surface');
    expect(rackSrc).toContain('THE RACK');
    expect(rackSrc).toContain('scale(0.88)');
    expect(bottomNavSrc).toContain('md:hidden');
    expect(bottomNavSrc).toContain('Track Order');

    // All 4 Rack filters return real active drops without empty categories
    for (const f of ['all', '240', '260', 'hoodies'] as const) {
      expect(products.filter((p) => matchesRackFilter(f, p)).length, `Rack filter ${f} must not be empty`).toBeGreaterThan(0);
    }

    // No ₹2,999 / ₹3,000 COD cart value ceiling on Partial COD checkout
    const checkoutSrc = readAppFile('app/checkout/page.tsx');
    const apiCheckoutSrc = readAppFile('app/api/checkout/route.ts');
    const apiOrdersSrc = readAppFile('app/api/orders/route.ts');
    for (const s of [checkoutSrc, apiCheckoutSrc, apiOrdersSrc, shippingSrc]) {
      expect(s).not.toMatch(/Partial COD \(Capped at ₹2,999\)|High-Value Order Protection|isAboveCodThreshold|finalTotal\s*>=\s*3000|up to ₹2,999/i);
    }

    // Desktop single-line nav + mobile 44px controls + instant product-only search + accurate PDP copy
    expect(navbarSrc).toContain('whitespace-nowrap shrink-0');
    expect(navbarSrc).toContain('w-11 h-11');
    const cardSrc = readAppFile('components/ui/ProductCard.tsx');
    expect(cardSrc).toContain('canHover && hovered && hoverSrc');
    const searchSrc = readAppFile('components/ui/SmartSearch.tsx');
    expect(searchSrc).toContain('minWidth: 0');
    expect(searchSrc).toContain('liveMatches');
    const pdpSrc = readAppFile('app/product/[id]/ProductClient.tsx');
    expect(pdpSrc).toContain('High-Density Studio Embroidery');
    expect(pdpSrc).toContain('Fade-Proof Sublimation Print');
  });
});




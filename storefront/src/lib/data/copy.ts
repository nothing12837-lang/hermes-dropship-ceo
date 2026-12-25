// ─── Rare Ember — Authoritative Brand Copy ───
// Voice: Direct, confident, editorial, independent Indian streetwear label.
// Unified logistics, support windows, and fabric specifications across every page.

export const COPY = {
  brand: 'Rare Ember',
  slogan: 'Independent Indian streetwear. Architectural silhouettes & studio graphics.',
  tagline: '240 GSM structured cotton tees, 260 GSM French Terry, and 320–400 GSM heavyweight fleece.',
  promise: 'Crafted in 2–3 business days • 5–8 business days Pan-India express air delivery • 7-day defect protection',

  trustBar: [
    {
      title: 'Pan-India Air Delivery Included',
      sub: 'Small-batch crafted in 2–3 business days + 3–5 days air transit via BlueDart & Delhivery',
    },
    {
      title: 'Archival Fabric Weights',
      sub: '240–260 GSM super-combed cotton & 320–400 GSM heavyweight fleece',
    },
    {
      title: 'All-Inclusive Transparent Pricing',
      sub: 'Express domestic shipping included in every piece — ₹0 extra at checkout',
    },
    {
      title: '7-Day Defect Shield',
      sub: 'Free replacement or full refund for verified print, stitching, or transit damage',
    },
  ],

  announcement:
    'NEW ARCHIVAL DROPS LIVE • FREE PAN-INDIA EXPRESS AIR SHIPPING (5–8 BUSINESS DAYS) • UPI & COD AVAILABLE',

  footer: {
    blurb:
      'Independent Indian streetwear. Heavyweight essentials and original graphic drops printed in small batches across 240–400 GSM fabrics with all-inclusive Pan-India shipping.',
    cols: [
      {
        title: 'Collections',
        links: [
          { label: 'All Drops', href: '/shop' },
          { label: 'Rare Graphics (240–260 GSM Tees & Jerseys)', href: '/shop?cat=tees' },
          { label: 'Rare Premium (Acid Wash & Embroidered)', href: '/shop?cat=premium' },
          { label: 'Heavy Outerwear (320–400 GSM Hoodies)', href: '/shop?cat=hoodies' },
          { label: 'Varsity & Crewnecks', href: '/shop?cat=jackets' },
        ],
      },
      {
        title: 'Brand & Fit',
        links: [
          { label: 'Brand Story & Standards', href: '/about' },
          { label: 'Fabric & GSM Guide', href: '/gsm' },
          { label: 'Style Journal', href: '/journal' },
          { label: 'Instagram (@rareember)', href: 'https://www.instagram.com/rareember/' },
        ],
      },
      {
        title: 'Customer Care',
        links: [
          { label: 'Track Your Order', href: '/track' },
          { label: '7-Day Defect & Return Portal', href: '/returns' },
          { label: 'Support Ticket Desk (12h SLA)', href: '/support' },
          { label: 'Contact & Wholesale', href: '/contact' },
          { label: 'Helpline: +91 91182 11860', href: 'tel:+919118211860' },
          { label: 'support@rareember.shop', href: 'mailto:support@rareember.shop' },
        ],
      },
      {
        title: 'Policies',
        links: [
          { label: 'Shipping & Delivery Policy', href: '/shipping' },
          { label: '7-Day Defect & Return Policy', href: '/returns' },
          { label: 'Terms of Service', href: '/terms' },
          { label: 'Privacy Policy', href: '/privacy' },
        ],
      },
    ],
    bottom: '© 2026 Rare Ember. All rights reserved.',
    signoff: 'Independent Indian Streetwear • Bengaluru-Based • Custom-Printed to Order in India.',
  },

  quiz: {
    title: 'Find your silhouette.',
    subtitle: 'Answer 3 quick fit questions to find your ideal drop-shoulder size.',
  },

  emptyCart: {
    title: 'Your bag is empty.',
    sub: 'Explore our custom-printed 240 GSM structured cotton and 320–400 GSM heavyweight fleece drops.',
  },
} as const;

// ─── Rare Ember — Authoritative Brand Copy ───
// Voice: Direct, confident, editorial, human streetwear voice.
// Zero AI slogans. Concrete product details, fabric weights, and genuine policies.

export const COPY = {
  brand: 'Rare Ember',
  slogan: 'Architectural streetwear and heavyweight winter fleece. Crafted in India.',
  tagline: '240 GSM structured cotton tees, 260 GSM French Terry, and 320–400 GSM heavyweight fleece drops.',
  promise: 'Made-to-order in 2–3 business days • Pan-India tracked air delivery included • 7-day defect protection',

  trustBar: [
    { title: 'Tracked Air Delivery Included', sub: '2–3 days custom printing + 3–5 days air transit via BlueDart & Delhivery' },
    { title: 'Verified Maker Sourcing', sub: '240–260 GSM combed cotton & 320–400 GSM heavyweight fleece' },
    { title: 'Transparent All-Inclusive Pricing', sub: 'All GST & ₹100 domestic courier dispatch baked in — ₹0 extra at checkout' },
    { title: '7-Day Defect Guarantee', sub: 'Free reprint or full refund for print, stitching, or transit damage' },
  ],

  announcement: 'Pan-India tracked delivery included (₹0 extra shipping) • Est. 5–8 business days • ₹100 advance COD available',

  footer: {
    blurb: 'Independent Indian streetwear. Engineered from heavyweight combed cotton and architectural cuts. Dispatched direct from verified makers with zero middleman markup.',
    cols: [
      {
        title: 'Collection',
        links: [
          { label: 'All Catalog', href: '/shop' },
          { label: 'Graphic Drops', href: '/shop?cat=mens-printed' },
          { label: 'Heavyweight Hoodies', href: '/shop?cat=hoodies' },
          { label: 'Varsity & Sweatshirts', href: '/shop?cat=jackets' },
          { label: '240 GSM Oversized Tees', href: '/shop?cat=tees' },
        ],
      },
      {
        title: 'About Rare Ember',
        links: [
          { label: 'Brand Story', href: '/about' },
          { label: 'Contact Us', href: '/contact' },
          { label: 'All Catalog Drops', href: '/shop' },
          { label: 'Instagram (@rareember)', href: 'https://www.instagram.com/rareember/' },
        ],
      },
      {
        title: 'Customer Support',
        links: [
          { label: 'Live Order Tracking', href: '/track' },
          { label: '7-Day Returns Portal', href: '/returns' },
          { label: 'Help Desk & Support Ticket', href: '/support' },
          { label: 'Contact Us & Wholesale', href: '/contact' },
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
    signoff: 'Crafted & Dispatched from Verified Domestic Makers in India.',
  },

  quiz: {
    title: 'Find your silhouette.',
    subtitle: 'Answer 3 quick fit questions to find your size and cut.',
  },

  emptyCart: {
    title: 'Your shopping bag is empty.',
    sub: 'Explore our custom-printed 240 GSM structured cotton and 320–400 GSM heavyweight fleece drops.',
  },
} as const;

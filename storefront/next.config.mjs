/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), browsing-topics=(), payment=(self "https://api.razorpay.com")',
  },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://cdn.razorpay.com https://checkout.razorpay.com https://www.googletagmanager.com https://connect.facebook.net https://www.google-analytics.com https://*.google-analytics.com https://apis.google.com https://www.gstatic.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob: https://qikink-stores.s3.ap-south-1.amazonaws.com https://qikink-assets.s3.ap-south-1.amazonaws.com https://*.supabase.co https://images.unsplash.com https://www.googletagmanager.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://connect.facebook.net https://www.facebook.com https://www.gstatic.com https://*.googleusercontent.com",
      "connect-src 'self' https://*.supabase.co https://api.razorpay.com https://lumberjack.razorpay.com https://api.postalpincode.in https://www.googletagmanager.com https://www.google-analytics.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://www.google.com https://*.google.com https://*.google.co.in https://connect.facebook.net https://graph.facebook.com https://www.facebook.com https://apis.google.com",
      "frame-src https://api.razorpay.com https://cdn.razorpay.com https://checkout.razorpay.com https://www.googletagmanager.com https://www.facebook.com https://apis.google.com https://www.google.com",
      "media-src 'self' https://videos.pexels.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self' https://www.facebook.com",
      "frame-ancestors 'none'",
      "upgrade-insecure-requests",
    ].join('; '),
  },
];

const nextConfig = {
  compress: true,
  poweredByHeader: false,
  images: {
    unoptimized: true, // Prevents hitting Vercel 5,000 free-tier Image Transformation limits; loads directly from S3 & fast CDNs
    remotePatterns: [
      { protocol: 'https', hostname: 'qikink-stores.s3.ap-south-1.amazonaws.com' },
      { protocol: 'https', hostname: 'qikink-assets.s3.ap-south-1.amazonaws.com' },
      { protocol: 'https', hostname: '*.supabase.co' },
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'videos.pexels.com' },
    ],
  },
  experimental: {
    agentUpgrade: 'security',
    optimizePackageImports: ['framer-motion', 'lucide-react', 'date-fns'],
  },
  async rewrites() {
    return [
      {
        source: '/feed.xml',
        destination: '/api/feed/google',
      },
      {
        source: '/feeds/google-shopping.xml',
        destination: '/api/feed/google',
      },
      {
        source: '/feeds/google.xml',
        destination: '/api/feed/google',
      },
      {
        source: '/google-merchant-feed.xml',
        destination: '/api/feed/google',
      },
    ];
  },
  async redirects() {
    return [
      {
        source: '/index',
        destination: '/',
        permanent: true,
      },
      {
        source: '/home',
        destination: '/',
        permanent: true,
      },

      {
        source: '/:path*',
        has: [
          {
            type: 'host',
            value: '(?<domain>.*\\.vercel\\.app)',
          },
        ],
        destination: 'https://www.rareember.shop/:path*',
        permanent: true,
      },
      {
        source: '/:path*',
        has: [
          {
            type: 'host',
            value: 'rareember.shop',
          },
        ],
        destination: 'https://www.rareember.shop/:path*',
        permanent: true,
      },
      {
        source: '/custom-drops',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/bulk-orders',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/quiz',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/cart',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/privacy-policy',
        destination: '/privacy',
        permanent: true,
      },
      {
        source: '/terms-of-service',
        destination: '/terms',
        permanent: true,
      },
      {
        source: '/terms-and-conditions',
        destination: '/terms',
        permanent: true,
      },
      {
        source: '/return-policy',
        destination: '/returns',
        permanent: true,
      },
      {
        source: '/shipping-policy',
        destination: '/shipping',
        permanent: true,
      },
      {
        source: '/product/rare-ember-button-badge',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product/rare-ember-acrylic-display-stand',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product/crop-top-32476851',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product/rare-ember-unisex-oversized-jersey-64950694',
        destination: '/shop?cat=tees',
        permanent: true,
      },
      {
        source: '/product/qikink-64950694-oversized-jersey',
        destination: '/shop?cat=tees',
        permanent: true,
      },
      {
        source: '/product/rare-ember-custom-oversized-jersey',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product/rare-ember-custom-heavyweight-winter-hoodie',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product/rare-ember-custom-winter-crewneck-sweatshirt',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product/rare-ember-custom-varsity-jacket',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product/rare-ember-custom-oversized-tee',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product/rare-ember-custom-acid-wash-tee',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product/rare-ember-custom-desk-mat',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product/rare-ember-custom-coffee-mug',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product/rare-ember-gateway-test-pass',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product/64953488',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product/64953664',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product/fashion-leather-jacket',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product/home-espresso-maker',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product/pets-ortho-bed',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/blog/anxious-dog-sleep-guide',
        destination: '/blog',
        permanent: true,
      },
      {
        source: '/blog/cat-scratching-sofa-fix',
        destination: '/blog',
        permanent: true,
      },
      {
        source: '/blog/slow-feeder-anxiety',
        destination: '/blog',
        permanent: true,
      },
      {
        source: '/blog/minimalist-desk-setup-guide',
        destination: '/journal',
        permanent: true,
      },
      {
        source: '/journal/minimalist-desk-setup-guide',
        destination: '/journal',
        permanent: true,
      },
      {
        source: '/blog/hackathon-college-fest-custom-merch-guide',
        destination: '/journal',
        permanent: true,
      },
      {
        source: '/journal/hackathon-college-fest-custom-merch-guide',
        destination: '/journal',
        permanent: true,
      },
      {
        source: '/blog/380-gsm-french-terry-hoodie-craftsmanship',
        destination: '/journal/autumn-winter-layering-varsity-jackets-heavyweight-hoodies',
        permanent: true,
      },
      {
        source: '/journal/380-gsm-french-terry-hoodie-craftsmanship',
        destination: '/journal/autumn-winter-layering-varsity-jackets-heavyweight-hoodies',
        permanent: true,
      },
      {
        source: '/blog/why-240-gsm-heavyweight-tees-dominate-indian-streetwear',
        destination: '/journal/the-architecture-of-the-drop-shoulder-silhouette',
        permanent: true,
      },
      {
        source: '/journal/why-240-gsm-heavyweight-tees-dominate-indian-streetwear',
        destination: '/journal/the-architecture-of-the-drop-shoulder-silhouette',
        permanent: true,
      },
      {
        source: '/blog/how-to-style-oversized-full-sleeve-tees',
        destination: '/journal/inside-collection-01-statement-graphics-acid-wash-textures',
        permanent: true,
      },
      {
        source: '/journal/how-to-style-oversized-full-sleeve-tees',
        destination: '/journal/inside-collection-01-statement-graphics-acid-wash-textures',
        permanent: true,
      },
    ];
  },
  async headers() {
    // NOTE: no long-lived Cache-Control on /_next/static — Next.js sets its
    // own hashed-asset caching in production. In dev we force revalidation
    // so browsers never mix stale + fresh hot-reload chunks (blank page).
    const routes = [{ source: '/:path*', headers: securityHeaders }];
    if (process.env.NODE_ENV !== 'production') {
      routes.push({
        source: '/_next/static/:path*',
        headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }],
      });
    }
    return routes;
  },
};

export default nextConfig;

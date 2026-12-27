import type { Metadata, Viewport } from "next";
import { Inter, Instrument_Serif } from "next/font/google";
import "./globals.css";
import { CartProvider } from "@/lib/store/cart";
import { WishlistProvider } from "@/lib/store/wishlist";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/ui/Footer";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { GeoProvider } from "@/context/GeoContext";
import { ThemeProvider } from "@/context/ThemeContext";
import ClientOverlays from "@/components/ui/ClientOverlays";
import { TelemetryProvider } from "@/components/telemetry/TelemetryProvider";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-serif",
});

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://www.rareember.shop';

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#FAF8F5",
};

export const metadata: Metadata = {
  metadataBase: new URL('https://www.rareember.shop'),
  title: {
    default: "Rare Ember — 240 GSM Structured Cotton Tees & Acid Wash Hoodies India",
    template: "%s | Rare Ember",
  },
  description: "Independent Indian streetwear engineered from 240–260 GSM structured cotton and 320–400 GSM heavyweight fleece. Custom-printed to order with Pan-India tracked air delivery included.",
  keywords: [
    "Rare Ember",
    "Rare Ember store",
    "streetwear India",
    "oversized t-shirts online India",
    "240 gsm structured cotton tshirt",
    "acid wash hoodie india",
    "380 gsm brushed fleece hoodie india",
    "luxury streetwear india",
    "aesthetic lifestyle brand India",
    "cash on delivery streetwear"
  ],
  authors: [{ name: "Rare Ember" }],
  creator: "Rare Ember",
  publisher: "Rare Ember",
  alternates: {
    canonical: 'https://www.rareember.shop',
    languages: {
      'en-IN': 'https://www.rareember.shop',
      'x-default': 'https://www.rareember.shop',
    },
  },
  other: {
    'geo.region': 'IN',
    'geo.placename': 'Bangalore, India',
    ICBM: '12.9716, 77.5946',
  },
  verification: {
    google: ['iLDXfXOQJgdWVHjp6RKhahF3-lbLS_frVYkqxeXsA44', 'Iv2WSIz7SyvJ2zs7ZqGrhyQC8-d5CSY8qjTBlgiQTOg'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    url: siteUrl,
    siteName: 'Rare Ember',
    title: 'Rare Ember — 240 GSM Structured Cotton Tees & Acid Wash Hoodies India',
    description: '240 GSM combed cotton oversized streetwear, acid wash hoodies, and original graphic drops with Pan-India air delivery included.',
    images: [
      {
        url: 'https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32585570/images/Front_1_c_2.jpg',
        width: 1200,
        height: 1500,
        alt: 'Rare Ember — Chrome Lotus 380 GSM Brushed Fleece Hoodie in Black',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Rare Ember — 320–400 GSM Heavyweight Hoodies & 240–260 GSM Tees',
    description: '240–260 GSM structured cotton oversized streetwear, 320 GSM acid wash hoodies, and 380–400 GSM brushed fleece drops with Pan-India air delivery included.',
    images: ['https://qikink-assets.s3.ap-south-1.amazonaws.com/clients/658581/clientProducts/32585570/images/Front_1_c_2.jpg'],
    creator: '@rareember',
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
  manifest: '/manifest.json',
};

const safeJsonLd = (obj: unknown) =>
  JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en-IN" data-theme="light" className={`${inter.variable} ${instrumentSerif.variable}`} suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{localStorage.removeItem('rareember-theme');var t=localStorage.getItem('rareember-theme-v2');var m=(t==='light'||t==='dark')?t:'light';document.documentElement.dataset.theme=m;document.documentElement.style.colorScheme=m;var el=document.querySelector('meta[name="color-scheme"]');if(el)el.setAttribute('content',m);}catch(e){}})();`,
          }}
        />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png" />
        <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png" />
        <link rel="icon" type="image/png" sizes="144x144" href="/favicon-144x144.png" />
        <link rel="icon" type="image/png" sizes="192x192" href="/icon.png" />
        <link rel="icon" type="image/png" sizes="512x512" href="/icon-512.png" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="sitemap" type="application/xml" title="Sitemap" href="/sitemap.xml" />
        <link rel="preconnect" href="https://qdkkxpfhwrwyoardlceo.supabase.co" />
        <link rel="dns-prefetch" href="https://qdkkxpfhwrwyoardlceo.supabase.co" />
        <link rel="preconnect" href="https://qikink-stores.s3.ap-south-1.amazonaws.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://qikink-stores.s3.ap-south-1.amazonaws.com" />
      </head>
      <body className="font-sans antialiased bg-[var(--re-bg)] text-[var(--re-text)] transition-colors duration-200">
        {/* Agent & Accessibility Skip-to-Content Link */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#FACC15] focus:text-[#0A0A0A] focus:font-bold focus:rounded-xl focus:shadow-xl focus:outline-none focus:ring-2 focus:ring-white"
        >
          Skip to main content
        </a>

        <TelemetryProvider />

        <ErrorBoundary>
          <ThemeProvider>
            <GeoProvider>
              <CartProvider>
                <WishlistProvider>
                  <Navbar />
                  {children}
                  <Footer />
                  <ClientOverlays />
                </WishlistProvider>
              </CartProvider>
            </GeoProvider>
          </ThemeProvider>
        </ErrorBoundary>

        {/* Global Structured Data (JSON-LD) for Search Engines & AI Recommendation Engines */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: safeJsonLd({
              '@context': 'https://schema.org',
              '@type': ['Organization', 'OnlineStore'],
              '@id': `${siteUrl}/#organization`,
              name: 'Rare Ember',
              alternateName: ['RareEmber', 'Rare Ember Shop'],
              url: siteUrl,
              logo: 'https://www.rareember.shop/icon-512.png',
              image: `${siteUrl}/icon-512.png`,
              description:
                'Rare Ember is an Indian direct-to-consumer streetwear label crafting 240 GSM structured cotton tees, 260 GSM French Terry oversized tees, 300 GSM varsity & crewneck fleece, 320 GSM acid wash hoodies, and 380–400 GSM heavyweight brushed fleece hoodies with all-inclusive pricing, Pan-India tracked air delivery, and Cash on Delivery.',
              priceRange: '₹549 - ₹1,849',
              currenciesAccepted: 'INR',
              areaServed: {
                '@type': 'Country',
                name: 'India',
              },
              paymentAccepted: 'Cash on Delivery, UPI, Credit Card, Debit Card, NetBanking',
              founder: {
                '@type': 'Person',
                name: 'Ajay Kumar',
              },
              knowsAbout: [
                'Indian Streetwear',
                'Heavyweight Oversized T-Shirts',
                '240 GSM Structured Cotton',
                '260 GSM French Terry',
                '320 GSM Acid Wash Hoodies',
                '380–400 GSM Heavyweight Brushed Fleece',
                'Drop Shoulder Streetwear Silhouettes',
              ],
              sameAs: [
                'https://www.instagram.com/rareember/',
                'https://twitter.com/rareember',
              ],
              telephone: '+919118211860',
              address: {
                '@type': 'PostalAddress',
                streetAddress: "Near Ayyappa Swami Temple, Yadavnahalli (Landmark: Near St Antony's Church)",
                addressLocality: 'Bangalore',
                addressRegion: 'Karnataka',
                postalCode: '562107',
                addressCountry: 'IN',
              },
              contactPoint: {
                '@type': 'ContactPoint',
                telephone: '+919118211860',
                email: 'support@rareember.shop',
                contactType: 'customer service',
                availableLanguage: ['English', 'Hindi'],
                areaServed: ['IN'],
              },
              hasMerchantReturnPolicy: {
                '@type': 'MerchantReturnPolicy',
                applicableCountry: 'IN',
                returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
                merchantReturnDays: 7,
                returnMethod: 'https://schema.org/ReturnByMail',
                returnFees: 'https://schema.org/FreeReturn',
                returnShippingFeesAmount: {
                  '@type': 'MonetaryAmount',
                  value: '0',
                  currency: 'INR',
                },
                merchantReturnLink: `${siteUrl}/returns`,
              },
              speakable: {
                '@type': 'SpeakableSpecification',
                cssSelector: ['h1', '.speakable-lead', '.faq-answer'],
              },
            }),
          }}
        />

        {/* BreadcrumbList Schema */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: safeJsonLd({
              '@context': 'https://schema.org',
              '@type': 'BreadcrumbList',
              itemListElement: [
                {
                  '@type': 'ListItem',
                  position: 1,
                  name: 'Home',
                  item: siteUrl,
                },
                {
                  '@type': 'ListItem',
                  position: 2,
                  name: 'Streetwear Catalog',
                  item: `${siteUrl}/shop`,
                },
                {
                  '@type': 'ListItem',
                  position: 3,
                  name: 'Oversized Tees & Graphic Drops',
                  item: `${siteUrl}/shop?cat=tees`,
                },
              ],
            }),
          }}
        />

        {/* FAQPage Schema for Voice Search & GEO Citations */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: safeJsonLd({
              '@context': 'https://schema.org',
              '@type': 'FAQPage',
              mainEntity: [
                {
                  '@type': 'Question',
                  name: 'What is a 240 GSM oversized t-shirt?',
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: 'A 240 GSM oversized t-shirt is a structured cotton streetwear garment made from dense, super-combed bio-washed cotton that delivers an architectural drop-shoulder drape, durable non-sagging ribbed collar, and substantial opaque structure suited for Indian weather.',
                  },
                },
                {
                  '@type': 'Question',
                  name: 'What makes Rare Ember acid wash and heavyweight hoodies unique?',
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: 'Our acid wash hoodies use 320 GSM enzyme-washed cotton fleece for one-of-a-kind vintage marble textures, while our heavyweight winter hoodies are built with 380–400 GSM brushed fleece for structured double-lined hoods and warmth.',
                  },
                },
                {
                  '@type': 'Question',
                  name: 'Does Rare Ember offer Cash on Delivery (COD) in India?',
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: 'Yes, Cash on Delivery is available across 28,000+ PIN codes in India. Book with a ₹100 online booking advance via UPI, and pay the remaining balance at your doorstep upon delivery (₹0 COD surcharge).',
                  },
                },
                {
                  '@type': 'Question',
                  name: 'How fast is delivery across India?',
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: 'Every piece is custom-printed to order in 2–3 business days and dispatched via BlueDart and Delhivery Air, reaching customers within 5 to 8 business days total across India.',
                  },
                },
                {
                  '@type': 'Question',
                  name: "What is Rare Ember's return and exchange policy?",
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: 'We provide a 100% free replacement or full refund within 7 days of delivery for verified print/stitching defects, transit damage, or wrong items sent. Because pieces are printed to order, please check the Chest & Length size chart before ordering.',
                  },
                },
                {
                  '@type': 'Question',
                  name: 'How should I wash and care for heavyweight streetwear garments?',
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: 'Machine wash cold inside-out on a gentle cycle with mild detergent. Do not bleach or iron directly on high-density DTF prints. Tumble dry low or line dry in the shade.',
                  },
                },
              ],
            }),
          }}
        />

        {/* WebSite & SearchAction Schema */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: safeJsonLd({
              '@context': 'https://schema.org',
              '@type': 'WebSite',
              name: 'Rare Ember',
              url: siteUrl,
              potentialAction: {
                '@type': 'SearchAction',
                target: `${siteUrl}/shop?q={search_term_string}`,
                'query-input': 'required name=search_term_string',
              },
            }),
          }}
        />
      </body>
    </html>
  );
}

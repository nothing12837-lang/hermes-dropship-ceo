import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'About Rare Ember — Independent Indian Streetwear',
  description:
    'Learn why Rare Ember exists: independent Indian streetwear crafted on 240–260 GSM structured cotton and 320–400 GSM heavyweight fleece, dispatched Pan-India in 5–8 business days.',
  alternates: {
    canonical: 'https://www.rareember.shop/about',
  },
};

export default function AboutLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

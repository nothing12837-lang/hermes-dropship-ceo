import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Saved Drops & Wishlist | Rare Ember',
  description: 'View and manage your saved Rare Ember architectural streetwear drops.',
  robots: {
    index: false,
    follow: true,
  },
  alternates: {
    canonical: 'https://www.rareember.shop/wishlist',
  },
};

export default function WishlistLayout({ children }: { children: React.ReactNode }) {
  return children;
}

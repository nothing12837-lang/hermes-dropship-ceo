import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: {
    absolute: 'Style Matcher & Aesthetic Finder | Rare Ember',
  },
  description: 'Find your perfect architectural streetwear silhouette and 240–380 GSM cut in 60 seconds.',
  alternates: {
    canonical: 'https://www.rareember.shop/quiz',
  },
};

export default function QuizLayout({ children }: { children: React.ReactNode }) {
  return children;
}

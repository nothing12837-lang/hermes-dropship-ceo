import { Metadata } from 'next';
import SupportClient from '../support/SupportClient';

export const metadata: Metadata  = {
  title: 'Contact Us & Priority Support Desk',
  description: 'Official customer care desk, 12-hour support tickets, instant phone callbacks, Instagram DM, and direct email contact for Rare Ember.',
  alternates: {
    canonical: 'https://www.rareember.shop/contact',
  },
};

export default function ContactPage() {
  return (
    <main className="page-top re-theme-page min-h-screen bg-[#FFF9F1] dark:bg-[#0A0A0A] text-neutral-900 dark:text-[#F5F5F5] pb-20 px-4 sm:px-6 lg:px-8 transition-colors duration-200">
      <SupportClient />
    </main>
  );
}

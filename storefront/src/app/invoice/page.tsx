import { Metadata } from 'next';
import { Suspense } from 'react';
import InvoiceClient from './InvoiceClient';

export const metadata: Metadata  = {
  title: 'Order Receipt & Bill of Supply',
  description: 'Download, print, or email your official Rare Ember retail bill of supply and order receipt.',
  robots: {
    index: false,
    follow: false,
  },
  alternates: {
    canonical: 'https://www.rareember.shop/invoice',
  },
};

export default function InvoicePage() {
  return (
    <Suspense
      fallback={
        <main className="page-top re-theme-page min-h-screen bg-[#FAF8F5] flex items-center justify-center p-8">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 rounded-full border-2 border-stone-300 border-t-stone-900 animate-spin" />
            <p className="font-semibold text-stone-600 text-xs">Generating order receipt…</p>
          </div>
        </main>
      }
    >
      <InvoiceClient />
    </Suspense>
  );
}

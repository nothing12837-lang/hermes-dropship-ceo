import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Shipping & Delivery Policy — Express Pan-India Logistics',
  description:
    'Rare Ember official shipping policy. Custom-printed to order in 2–3 business days and delivered across India in 5–8 business days total via BlueDart Air and Delhivery. Tracked shipping included in product pricing (₹0 extra at checkout).',
  alternates: {
    canonical: 'https://www.rareember.shop/shipping',
  },
};

export default function ShippingPage() {
  return (
    <main className="re-theme-page min-h-screen bg-[#FFF9F1] pt-32 pb-24 px-6 md:px-12 transition-colors duration-200">
      <div className="max-w-4xl mx-auto bg-white/95 backdrop-blur-2xl rounded-3xl p-8 md:p-12 border border-black/[0.06] shadow-xl text-neutral-900">
        <div className="inline-block px-3 py-1 rounded-full bg-[#E04F33]/10 text-[#E04F33] text-xs font-bold uppercase tracking-wider mb-4">
          Logistics & Fulfillment
        </div>
        <h1 className="font-display text-3xl md:text-5xl font-black tracking-tight text-neutral-950 mb-4">
          Shipping &amp; Delivery Policy
        </h1>
        <p className="text-xs text-neutral-400 mb-8 font-mono">
          Last Updated: December 2026 • Compliant with Indian Consumer Protection (E-Commerce) Rules
        </p>

        <div className="space-y-8 text-sm leading-relaxed text-neutral-700">
          {/* Quick Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-5 rounded-2xl bg-neutral-50 border border-black/[0.06] text-center">
            <div className="p-3">
              <span className="text-2xl block mb-1">⚡</span>
              <strong className="block text-neutral-950 text-xs uppercase tracking-wider">Crafting &amp; Print Time</strong>
              <span className="text-xs text-neutral-600">2–3 Business Days</span>
            </div>
            <div className="p-3 border-y sm:border-y-0 sm:border-x border-black/[0.08]">
              <span className="text-2xl block mb-1">✈️</span>
              <strong className="block text-neutral-950 text-xs uppercase tracking-wider">Air Transit Time</strong>
              <span className="text-xs text-neutral-600">3–5 Business Days</span>
            </div>
            <div className="p-3">
              <span className="text-2xl block mb-1">📦</span>
              <strong className="block text-neutral-950 text-xs uppercase tracking-wider">Courier Shipping</strong>
              <span className="text-xs text-emerald-700 font-bold">Included (₹0 Extra)</span>
            </div>
          </div>

          {/* Section 1: Order Processing & Dispatch */}
          <section>
            <h2 className="text-lg font-bold text-neutral-950 mb-2">1. Order Processing &amp; Handling Times</h2>
            <p>
              Every Rare Ember piece is custom-printed in small batches across 240 GSM structured cotton, 240 GSM Aeroknit mesh, 260 GSM French Terry, and 320–400 GSM heavyweight fleece.
            </p>
            <ul className="list-disc pl-5 mt-2 space-y-1.5 text-xs text-neutral-600">
              <li><strong>Order Cut-Off Time:</strong> 5:00 PM IST (Monday through Saturday). Orders received after 5:00 PM are queued the following business day.</li>
              <li><strong>Made-to-Order Printing Window:</strong> 2 to 3 business days for custom DTF/sublimation printing and QC inspection.</li>
              <li><strong>Production Hubs:</strong> Custom-printed to order and dispatched via verified Indian print-on-demand fulfillment partners.</li>
            </ul>
          </section>

          {/* Section 2: Domestic Shipping & Delivery Times */}
          <section>
            <h2 className="text-lg font-bold text-neutral-950 mb-2">2. Pan-India Delivery Timelines &amp; Rates</h2>
            <p className="mb-3">
              We ship across 28,000+ PIN codes across India using tracked air and surface couriers (express Pan-India courier delivery is included in the listed price — ₹0 extra shipping at checkout):
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border border-black/[0.08] rounded-xl overflow-hidden">
                <thead className="bg-neutral-100 dark:bg-[#1E1E22] text-neutral-900 dark:text-[#F5F5F5] font-bold uppercase tracking-wider">
                  <tr>
                    <th className="p-3">Destination Region</th>
                    <th className="p-3">Courier Service</th>
                    <th className="p-3">Est. Total (Print + Transit)</th>
                    <th className="p-3">Checkout Shipping</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06] dark:divide-white/10 text-neutral-700 dark:text-neutral-300">
                  <tr>
                    <td className="p-3 font-semibold">Tier-1 Metros (Bangalore, Mumbai, Delhi-NCR, Hyderabad, Chennai, Kolkata)</td>
                    <td className="p-3">BlueDart Express Air / Delhivery Air</td>
                    <td className="p-3">5–6 Business Days</td>
                    <td className="p-3 text-emerald-700 dark:text-emerald-400 font-bold">Included (₹0 Extra)</td>
                  </tr>
                  <tr>
                    <td className="p-3 font-semibold">Tier-2 &amp; Tier-3 Cities (State Capitals &amp; Major Towns)</td>
                    <td className="p-3">Delhivery Express / BlueDart Surface</td>
                    <td className="p-3">6–8 Business Days</td>
                    <td className="p-3 text-emerald-700 dark:text-emerald-400 font-bold">Included (₹0 Extra)</td>
                  </tr>
                  <tr>
                    <td className="p-3 font-semibold">North-East, J&amp;K, Islands &amp; Remote PIN Codes</td>
                    <td className="p-3">Delhivery / India Post Speed Post</td>
                    <td className="p-3">7–10 Business Days</td>
                    <td className="p-3 text-emerald-700 dark:text-emerald-400 font-bold">Included (₹0 Extra)</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Section 3: Payment Methods & Cash on Delivery (COD) */}
          <section>
            <h2 className="text-lg font-bold text-neutral-950 mb-2">3. Payment Methods &amp; Cash on Delivery (COD)</h2>
            <p className="mb-2">
              We support transparent payment options with zero hidden checkout fees:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs text-neutral-600">
              <li><strong>Prepaid Orders:</strong> Processed securely via Razorpay (UPI: Google Pay, PhonePe, Paytm, BHIM; Cards: Visa, MasterCard, RuPay; NetBanking: All major Indian banks). Prepaid orders enter priority small-batch print queuing with ₹0 hidden fees.</li>
              <li><strong>Cash on Delivery (COD):</strong> Available across eligible Pan-India PIN codes with ₹0 extra COD surcharge. To verify delivery intent and confirm custom printing, an advance of ₹100 is paid online via UPI and deducted directly from your total bill.</li>
            </ul>
          </section>

          {/* Section 4: Real-Time Order Tracking */}
          <section>
            <h2 className="text-lg font-bold text-neutral-950 mb-2">4. Live Package Tracking</h2>
            <p>
              Once your order dispatches from our Bangalore hub, an automated notification containing your Air Waybill (AWB) number and direct courier tracking link is dispatched via Email and WhatsApp.
            </p>
            <p className="mt-2 text-xs">
              You can also track your shipment status at any time on our{' '}
              <Link href="/track" className="text-[#E04F33] font-bold underline">
                Live Order Tracking Desk
              </Link>{' '}
              by entering your Order ID and mobile number.
            </p>
          </section>

          {/* Section 5: Damage in Transit & 7-Day Returns */}
          <section>
            <h2 className="text-lg font-bold text-neutral-950 mb-2">5. Transit Damage &amp; Doorstep Sizing Exchanges</h2>
            <p>
              All shipments are packed in weather-resistant, tamper-evident protective packaging. In the rare event of damage in transit or a size mismatch:
            </p>
            <ul className="list-disc pl-5 mt-2 space-y-1 text-xs text-neutral-600">
              <li>Submit a claim on our <Link href="/returns" className="text-[#E04F33] font-bold underline">7-Day Defect &amp; Return Portal</Link> within 7 days of delivery with a quick 360° unboxing video.</li>
              <li>Verified print defects, stitching flaws, transit damage, or wrong items sent receive an immediate 100% free reprint/replacement or full refund.</li>
              <li>Because pieces are printed custom to order, verify Chest &amp; Length measurements before ordering; customer-selected size swaps are assisted at subsidized reprint cost.</li>
            </ul>
          </section>

          {/* Section 6: Verified Merchant Business Information */}
          <section className="bg-neutral-950 text-white rounded-2xl p-6 space-y-3">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <span>📍</span> Verified Merchant Entity &amp; Operating Headquarters
            </h2>
            <div className="text-xs space-y-1 text-neutral-300 font-mono">
              <p><strong className="text-white">Legal Entity / Brand:</strong> Rare Ember</p>
              <p><strong className="text-white">Registered Address:</strong> Near Ayyappa Swami Temple, Yadavnahalli (Landmark: Near St Antony's Church), Bangalore, Karnataka — 562107, India</p>
              <p><strong className="text-white">Customer Support Helpline:</strong> <a href="tel:+919118211860" className="text-[#FF6B4A] underline">+91 91182 11860</a></p>
              <p><strong className="text-white">Customer Support Email:</strong> <a href="mailto:support@rareember.shop" className="text-[#FF6B4A] underline">support@rareember.shop</a></p>
              <p><strong className="text-white">Operating Hours:</strong> Monday – Saturday: 9:00 AM – 8:00 PM IST</p>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

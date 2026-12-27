'use client';

import Link from 'next/link';
import { ScrollReveal } from '@/components/ui/ScrollReveal';

export default function AboutPage() {
  return (
    <main className="page-top re-theme-page min-h-screen bg-[#FBF8F3] text-[#12100E] py-16 md:py-24 transition-colors duration-200">
      <div className="max-w-5xl mx-auto px-4 md:px-8 flex flex-col gap-16 md:gap-20">
        {/* HERO BRAND STORY SECTION */}
        <section className="max-w-3xl">
          <div className="hero-rise hero-rise-1 inline-flex items-center gap-2 px-3 py-1 bg-white border border-black/[0.08] text-[11px] font-mono tracking-wider uppercase text-neutral-600 mb-6">
            <span className="w-1.5 h-1.5 rounded-full bg-[#FF4D24]" />
            <span>01 — Independent Indian Streetwear</span>
          </div>

          <h1 className="hero-rise hero-rise-2 text-4xl md:text-6xl font-black tracking-tight text-[#12100E] dark:text-white leading-[1.05]">
            NOT MADE <br />
            TO BLEND IN.
          </h1>

          <p className="speakable-lead hero-rise hero-rise-3 text-neutral-700 dark:text-neutral-300 text-base md:text-lg mt-6 leading-relaxed font-normal max-w-2xl">
            Rare Ember is an independent Indian streetwear label built for people tired of disposable thin tees and copy-paste mall prints. We pair heavyweight fabric engineering with original studio graphics, proportioned with true drop shoulders, structured boxy volume, and dense ribbed neckbands designed to keep their silhouette wash after wash.
          </p>
        </section>

        {/* 3 BRAND PILLARS: QUALITY, IDENTITY, EXCLUSIVITY */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              num: '01',
              tag: 'QUALITY',
              title: '240–400 GSM Fabric Discipline',
              desc: 'We strictly refuse flimsy 180 GSM fabrics. Our drops run on 240 GSM super-combed structured cotton, 260 GSM French Terry, and 320–400 GSM heavyweight winter fleece engineered for crisp drape.',
            },
            {
              num: '02',
              tag: 'IDENTITY',
              title: 'Original Graphic Culture',
              desc: 'Cyber-heritage emblems, dark surrealist illustration, mineral acid-wash finishes, and embroidery designed specifically for each garment silhouette so Rare Ember feels unmistakable up close.',
            },
            {
              num: '03',
              tag: 'EXCLUSIVITY',
              title: 'Focused Small-Batch Drops',
              desc: 'Rare Ember is a Bengaluru-based label. Every piece is custom-printed to order through verified Indian fulfillment partners in tight 2–3 business day runs—avoiding deadstock waste while keeping every drop focused.',
            },
          ].map((c, idx) => (
            <ScrollReveal key={c.num} delay={idx * 80}>
              <div className="bg-white border border-black/[0.08] p-7 flex flex-col justify-between h-full transition-all duration-300 hover:shadow-md hover:-translate-y-1">
                <div>
                  <span className="font-mono text-xs font-bold text-[#FF4D24] tracking-widest block mb-3">
                    {c.num} // {c.tag}
                  </span>
                  <h2 className="font-bold text-lg text-[#12100E] mb-2">{c.title}</h2>
                  <p className="text-sm text-neutral-600 leading-relaxed">{c.desc}</p>
                </div>
              </div>
            </ScrollReveal>
          ))}
        </section>

        {/* THREE-STAGE STUDIO STANDARD */}
        <ScrollReveal>
          <section className="bg-white border border-black/[0.08] p-8 md:p-12">
            <div className="max-w-xl mb-10">
              <span className="text-[11px] font-mono uppercase tracking-widest text-[#FF4D24] block mb-2">
                Craft &amp; Logistics Standard
              </span>
              <h2 className="text-2xl md:text-3xl font-black tracking-tight text-[#12100E]">
                How Every Rare Ember Drop Gets Made
              </h2>
              <p className="text-sm text-neutral-500 mt-2">
                One clear standard across every garment: architectural pattern cutting, cured high-density prints, and transparent tracked delivery.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {[
                {
                  step: 'Stage 01',
                  title: 'Drop-Shoulder Architecture',
                  desc: 'Widened chest proportions (+2" architectural ease), clean boxy length, twin-needle hem seams, and resilient 1×1 / 2×1 ribbed collars that resist waves or sag.',
                },
                {
                  step: 'Stage 02',
                  title: 'Studio Print & QC Check',
                  desc: 'High-definition DTF, sublimation, and textured embroidery cured in 2–3 business days with seam inspection and stitch consistency checks before packing.',
                },
                {
                  step: 'Stage 03',
                  title: '5–8 Day Express Air Dispatch',
                  desc: 'Shipped Pan-India across 28,000+ PIN codes via BlueDart Air and Delhivery Express (5–8 business days total) with ₹0 extra shipping fees and live AWB tracking.',
                },
              ].map((s) => (
                <div
                  key={s.step}
                  className="border-t border-black/[0.08] pt-6 transition-all duration-300 hover:-translate-y-1"
                >
                  <span className="font-mono text-xs text-[#FF4D24] uppercase tracking-wider block mb-2">
                    {s.step}
                  </span>
                  <h3 className="font-bold text-base text-[#12100E] mb-2">{s.title}</h3>
                  <p className="text-xs text-neutral-600 leading-relaxed">{s.desc}</p>
                </div>
              ))}
            </div>
          </section>
        </ScrollReveal>

        {/* UNIFIED TRUST, DELIVERY & SUPPORT PROMISES */}
        <section className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          <ScrollReveal delay={0}>
            <div className="p-6 bg-white border border-black/[0.08] h-full">
              <span className="font-mono text-[10px] text-neutral-400 uppercase tracking-widest block mb-2">
                Delivery Promise
              </span>
              <span className="font-bold text-sm text-[#12100E] block mb-1">
                5–8 Business Days
              </span>
              <span className="text-xs text-neutral-600 leading-relaxed block">
                2–3 days custom craft + 3–5 days tracked Pan-India air transit (₹0 shipping fee).
              </span>
            </div>
          </ScrollReveal>

          <ScrollReveal delay={60}>
            <div className="p-6 bg-white border border-black/[0.08] h-full">
              <span className="font-mono text-[10px] text-neutral-400 uppercase tracking-widest block mb-2">
                Guarantee
              </span>
              <span className="font-bold text-sm text-[#12100E] block mb-1">
                7-Day Defect Shield
              </span>
              <span className="text-xs text-neutral-600 leading-relaxed block">
                100% free replacement or full refund for verified print, stitching, or transit damage.
              </span>
            </div>
          </ScrollReveal>

          <ScrollReveal delay={120}>
            <div className="p-6 bg-white border border-black/[0.08] h-full">
              <span className="font-mono text-[10px] text-neutral-400 uppercase tracking-widest block mb-2">
                Care Desk (12h SLA)
              </span>
              <span className="font-bold text-sm text-[#12100E] block mb-1">
                Mon–Sat, 9 AM – 8 PM IST
              </span>
              <span className="text-xs text-neutral-600 leading-relaxed block">
                support@rareember.shop • +91 91182 11860 (WhatsApp &amp; Voice).
              </span>
            </div>
          </ScrollReveal>

          <ScrollReveal delay={180}>
            <div className="p-6 bg-white border border-black/[0.08] h-full">
              <span className="font-mono text-[10px] text-neutral-400 uppercase tracking-widest block mb-2">
                Checkout &amp; Payment
              </span>
              <span className="font-bold text-sm text-[#12100E] block mb-1">
                Razorpay Encrypted + COD
              </span>
              <span className="text-xs text-neutral-600 leading-relaxed block">
                UPI, Cards, NetBanking, plus verified ₹100 advance COD with OTP security.
              </span>
            </div>
          </ScrollReveal>
        </section>

        {/* CALL TO ACTION */}
        <ScrollReveal>
          <section className="bg-[#12100E] text-white p-10 md:p-16 flex flex-col md:flex-row items-start md:items-center justify-between gap-8 rounded-2xl border border-white/10">
            <div className="max-w-xl">
              <span className="font-mono text-[11px] uppercase tracking-widest text-[#FF4D24] block mb-3">
                Explore the Label
              </span>
              <h2 className="text-3xl md:text-4xl font-black tracking-tight text-white">
                Built for Your Own Lane
              </h2>
              <p className="text-neutral-400 text-sm mt-3 leading-relaxed">
                Explore Rare Graphics (240–260 GSM tees &amp; jerseys), Rare Premium (acid wash &amp; embroidered pieces), and 320–400 GSM Heavy Outerwear.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/shop"
                className="inline-flex items-center gap-3 px-7 py-4 bg-[#FF4D24] hover:bg-[#e03d15] text-white font-bold text-sm tracking-wide no-underline transition-all hover:scale-105 active:scale-95 shadow-lg shadow-[#FF4D24]/20"
              >
                <span>Shop All Drops</span>
                <span>→</span>
              </Link>
              <Link
                href="/contact"
                className="inline-flex items-center gap-2 px-6 py-4 bg-white/10 hover:bg-white/20 text-white font-bold text-sm no-underline transition-colors border border-white/15"
              >
                <span>Contact Care Desk</span>
              </Link>
            </div>
          </section>
        </ScrollReveal>
      </div>
    </main>
  );
}

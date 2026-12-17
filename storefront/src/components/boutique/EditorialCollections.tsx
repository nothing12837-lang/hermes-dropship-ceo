import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

const EDITORIAL_CARDS = [
  {
    id: 'apex-motorsport',
    tagline: 'Track-spec archive.',
    title: 'APEX MOTORSPORT',
    meta: '240–260 GSM Structured Tees & Aeroknit Jerseys',
    image: '/images/lookbook/apex-motorsport-model.jpg',
    href: '/shop?cat=tees',
  },
  {
    id: 'monolith-ember',
    tagline: 'Heavyweight mythology.',
    title: 'MONOLITH & EMBER',
    meta: '320–400 GSM Winter Fleece Hoodies & Acid Wash',
    image: '/images/lookbook/chrome-lotus-model.jpg',
    href: '/shop?cat=hoodies',
  },
] as const;

export default function EditorialCollections() {
  return (
    <section
      id="collections"
      aria-labelledby="collections-heading"
      className="scroll-mt-24 space-y-4"
    >
      <div className="flex items-end justify-between gap-4">
        <div>
          <span className="font-mono text-[10px] sm:text-xs uppercase tracking-[0.2em] text-[#FACC15] font-bold block mb-1">
            EDIT / SERIES
          </span>
          <h2
            id="collections-heading"
            className="text-xl sm:text-3xl font-black tracking-tight text-[var(--re-text)]"
          >
            Shop by Collection
          </h2>
        </div>
        <Link
          href="/shop"
          className="text-xs font-bold text-[var(--re-text)] hover:text-[#FACC15] underline underline-offset-4 whitespace-nowrap"
        >
          View All Drops ↗
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
        {EDITORIAL_CARDS.map((card) => (
          <Link
            key={card.id}
            href={card.href}
            className="group relative overflow-hidden rounded-2xl sm:rounded-3xl bg-[#111111] border border-white/10 min-h-[300px] sm:min-h-[360px] flex flex-col justify-end p-6 sm:p-8 no-underline text-[#F5F5F5] shadow-xl"
          >
            <Image
              src={card.image}
              alt={card.title}
              fill
              sizes="(max-width: 768px) 100vw, 50vw"
              className="object-cover object-center transition-transform duration-500 group-hover:scale-[1.04]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-black/15"
            />
            <div className="relative z-10 space-y-1.5">
              <p className="text-xs sm:text-sm italic text-neutral-300 font-medium">
                {card.tagline}
              </p>
              <h3 className="text-2xl sm:text-3xl font-black tracking-tight text-[#F5F5F5]">
                {card.title}
              </h3>
              <p className="font-mono text-[11px] text-neutral-300 pb-2">{card.meta}</p>
              <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FACC15] text-[#0A0A0A] font-black text-xs uppercase tracking-wider transition-transform group-hover:scale-[1.03]">
                <span>Shop collection</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import ProductCard from '@/components/ui/ProductCard';
import { ChapterHeading } from '@/components/ui/Story';
import { formatPrice, enforcePriceFloor, products } from '@/lib/data/products';

const steps = [
  {
    q: 'What weight and silhouette are you looking for?',
    key: 'space',
    options: [
      { id: 'hoodies', label: '🧥 Heavyweight Winter Hoodies (320–380 GSM)', desc: 'Acid-wash charcoal, brushed thermal fleece, and boxy pullovers' },
      { id: 'tees', label: '👕 240–260 GSM Structured Tees', desc: 'Drop-shoulder 240 GSM structured cotton and 260 GSM French terry' },
      { id: 'jersey', label: '⚡ Oversized Jerseys & Minimal Icons', desc: '240 GSM Aeroknit mesh jersey and everyday architectural drops' },
    ],
  },
  {
    q: 'What is your primary design aesthetic?',
    key: 'priority',
    options: [
      { id: 'cyber', label: '⚡ Cyberpunk & Tech Noir', desc: 'Cyber Bengaluru, Tokyo street graphics, and monochrome geometry' },
      { id: 'vintage', label: '🔥 Acid Wash & Bold Graphics', desc: 'Skull & Dragon acid wash, Unstoppable Tiger, and textured fleece' },
      { id: 'minimal', label: '🖤 Clean Architecture & Terry', desc: '260 GSM French Terry minimalist cut and Flame Icon drops' },
    ],
  },
  {
    q: 'What is your budget for this drop?',
    key: 'budget',
    options: [
      { id: 'budget1', label: '🏷️ Under ₹800', desc: '240 GSM structured tees, 260 GSM terry tee, or oversized jersey' },
      { id: 'budget2', label: '⚡ ₹1,200 – ₹1,550', desc: '320–380 GSM heavyweight winter & acid-wash hoodies' },
      { id: 'budget3', label: '💎 Collector Duo (₹1,500+)', desc: 'Pair any hoodie + structured tee for first-order tier savings' },
    ],
  },
];

export default function QuizPage() {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [name, setName] = useState('');

  const done = step >= steps.length;

  const results = useMemo(() => {
    if (!done) return [];
    let list = [...products];
    const space = answers.space;
    if (space === 'hoodies') {
      list = list.filter((p) => p.title && /hoodie/i.test(p.title));
    } else if (space === 'tees') {
      list = list.filter((p) => p.title && /t-shirt|tee|shirt/i.test(p.title) && !/jersey/i.test(p.title));
    } else if (space === 'jersey') {
      list = list.filter((p) => p.title && /jersey|flame|terry/i.test(p.title));
    }
    if (list.length === 0) list = [...products];
    return list.slice(0, 3);
  }, [done, answers]);

  const pick = (key: string, id: string) => {
    setAnswers((a) => ({ ...a, [key]: id }));
    setStep((s) => s + 1);
  };

  return (
    <main className="page-top" style={{ background: '#fffbf5', minHeight: '100vh' }}>
      <div style={{ maxWidth: '720px', margin: '0 auto', padding: '2rem' }}>
        <ChapterHeading index="✨" label="60-second style match" title={done ? `Curated for ${name || 'your space'}` : 'Discover your'} accent={done ? 'perfect items.' : 'aesthetic match.'} />

        {!done && (
          <div style={{ marginBottom: '1.5rem' }}>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name or space title (e.g. Studio Room) — optional"
              style={{ width: '100%', padding: '0.9rem 1.3rem', borderRadius: '9999px', border: '1px solid #ebebeb', background: 'white', outline: 'none' }}
            />
          </div>
        )}

        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '2rem' }}>
          {steps.map((_, i) => (
            <div key={i} style={{ flex: 1, height: '6px', borderRadius: '9999px', background: i <= step ? '#ff4d24' : '#ebebeb' }} />
          ))}
        </div>

        <AnimatePresence mode="wait">
          {!done ? (
            <motion.div key={step} initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 }}>
              <h2 style={{ fontSize: '1.6rem', fontWeight: 900, marginBottom: '1.5rem', color: '#161311' }}>{steps[step].q}</h2>
              <div style={{ display: 'grid', gap: '0.8rem' }}>
                {steps[step].options.map((o) => (
                  <button
                    key={o.id}
                    onClick={() => pick(steps[step].key, o.id)}
                    style={{ textAlign: 'left', background: 'white', border: '1px solid #ebebeb', borderRadius: '1.2rem', padding: '1.3rem 1.5rem', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', transition: 'all 0.2s' }}
                  >
                    <div>
                      <div style={{ fontWeight: 900, fontSize: '1.1rem', color: '#161311' }}>{o.label}</div>
                      <div style={{ color: '#8a7b6b', fontSize: '0.9rem', marginTop: '0.2rem' }}>{o.desc}</div>
                    </div>
                    <span style={{ fontSize: '1.3rem', color: '#ff4d24' }}>→</span>
                  </button>
                ))}
              </div>
              {step > 0 && (
                <button onClick={() => setStep(step - 1)} style={{ marginTop: '1.2rem', background: 'none', border: 'none', color: '#8a7b6b', cursor: 'pointer', fontWeight: 700 }}>
                  ← Back
                </button>
              )}
            </motion.div>
          ) : (
            <motion.div key="results" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
              <p style={{ color: '#52453e', marginBottom: '1.5rem', fontWeight: 600 }}>
                Based on your aesthetic preferences — here are the top factory-direct recommendations{name ? ` for ${name}` : ''}:
              </p>
              <div style={{ display: 'grid', gap: '1.2rem' }}>
                {results.map((rawP) => {
                  const p = enforcePriceFloor(rawP);
                  return (
                    <ProductCard
                      key={p.id}
                      id={p.id}
                      slug={p.slug}
                      imageUrl={p.image_url}
                      sizes={p.sizes}
                      tag="Aesthetic Match"
                      tagColor="#ff4d24"
                      tagBg="rgba(255,77,36,0.12)"
                      title={p.title}
                      desc={p.short}
                      price={formatPrice(p.price_inr || p.price)}
                      oldPrice={p.compareAtPrice ? formatPrice(p.compareAtPrice) : undefined}
                      rawPrice={p.price_inr || p.price}
                      rawComparePrice={p.compareAtPrice}
                    />
                  );
                })}
              </div>
              <div style={{ display: 'flex', gap: '1rem', marginTop: '2rem', flexWrap: 'wrap' }}>
                <button onClick={() => { setStep(0); setAnswers({}); }} style={{ padding: '0.9rem 1.8rem', borderRadius: '9999px', border: '1px solid #ebebeb', background: 'white', fontWeight: 800, cursor: 'pointer' }}>
                  Retake quiz
                </button>
                <Link href="/shop" style={{ padding: '0.9rem 1.8rem', borderRadius: '9999px', background: '#161311', color: 'white', fontWeight: 800, textDecoration: 'none' }}>
                  Explore All Catalog →
                </Link>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </main>
  );
}

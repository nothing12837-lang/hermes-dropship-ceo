import Link from 'next/link';
import { blogPosts } from '@/lib/data/content';
import { ChapterHeading } from '@/components/ui/Story';

export const metadata = {
  title: 'RareEmber™ Journal • High-Fashion Streetwear & Architectural Craftsmanship',
  description: 'Editorial essays and lookbook archives on 240 GSM combed cotton, 380 GSM fleece architecture, mineral acid washes, and digital ownership provenance.',
  alternates: {
    canonical: 'https://www.rareember.shop/journal',
  },
};

export const DISALLOWED_BLOG_TERMS = [
  'mandir', 'diya', 'diyas', 'pooja', 'puja', 'temple', 'festive-lighting', 'pet', 'dog', 'cat',
  'kitchen', 'organizer', 'organizers', 'diffuser', 'diffusers', 'sleep-wellness', 'lighting',
  'dining-decor', 'under-500', '500-rupees', '500 rupees', 'ambient-living', 'home-lighting',
  'smart-kitchen', 'save-2-hours', 'bedroom-desk', 'cozy-bedroom', 'transform-sleep', 'wabi-sabi',
  'wireless', 'tech-accessories', 'tech accessories', 'work-from-home', 'work from home', 'wfh',
  'gadget', 'gadgets', 'laptop', 'keyboard', 'productivity', 'charger', 'cable',
  'mousepad', 'desk-mat', 'mug', 'drinkware', 'budget-friendly', 'under-1000', 'under 1000',
  '1000 rupees', '1000-rupees',
];

const DISALLOWED_BLOG_CATEGORIES = new Set(['tech', 'home-living', 'decor', 'lifestyle', 'kitchen']);

const DISALLOWED_BLOG_REGEX = new RegExp(
  `(?:^|[^a-z0-9])(?:${DISALLOWED_BLOG_TERMS.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?:$|[^a-z0-9])`,
  'i'
);

export function isAllowedBlog(p: { slug?: string; title?: string; category?: string; excerpt?: string }) {
  const cat = (p.category || '').trim().toLowerCase();
  if (cat && DISALLOWED_BLOG_CATEGORIES.has(cat)) return false;
  const combined = `${p.slug || ''} ${p.title || ''} ${p.category || ''} ${p.excerpt || ''}`;
  return !DISALLOWED_BLOG_REGEX.test(combined);
}

export function deduplicatePosts<T extends { title?: string; slug?: string }>(items: T[]): T[] {
  const seenTitles = new Set<string>();
  const seenSlugs = new Set<string>();
  const result: T[] = [];

  for (const item of items) {
    const baseSlug = (item.slug || '').toLowerCase().replace(/-\d{10,}$/, '');
    const normTitle = (item.title || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

    if (seenTitles.has(normTitle) || seenSlugs.has(baseSlug)) {
      continue;
    }
    seenTitles.add(normTitle);
    seenSlugs.add(baseSlug);
    result.push(item);
  }
  return result;
}

export default async function BlogPage() {
  let posts = blogPosts.filter(isAllowedBlog);
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (supabaseUrl && supabaseKey) {
      const res = await fetch(`${supabaseUrl}/rest/v1/blog_posts?published=eq.true&select=*&order=created_at.desc&limit=50`, {
        headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` },
        next: { revalidate: 3600 }
      });
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
          const dbPosts = rows
            .filter((r: any) => isAllowedBlog(r))
            .map((r: any) => ({
              slug: r.slug,
              title: r.title,
              category: r.category || 'High-Fashion Editorial',
              readTime: '4 min',
              emoji: '⚡',
              wash: '#fff3e0',
              excerpt: r.excerpt || (r.content ? r.content.slice(0, 120) + '...' : ''),
              body: []
            }));
          const existingSlugs = new Set(posts.map(p => p.slug));
          for (const dp of dbPosts) {
            if (!existingSlugs.has(dp.slug)) {
              posts.unshift(dp);
            }
          }
        }
      }
    }
  } catch {}

  posts = deduplicatePosts(posts.filter(isAllowedBlog));

  return (
    <main className="page-top re-theme-page min-h-screen bg-[var(--re-bg)] text-[var(--re-text)] transition-colors duration-200 pb-20">
      <div className="max-w-[76rem] mx-auto px-4 sm:px-8 py-8">
        <ChapterHeading as="h1" index="⚡" label="RareEmber™ Editorial Archive" title="Modern Streetwear &" accent="Architectural Cuts." />
        <p className="text-[var(--re-muted)] -mt-4 mb-10 max-w-2xl text-[0.95rem] leading-relaxed">
          Editorial essays and styling lookbooks on 240 GSM structured cotton, 260 GSM French Terry, 320–400 GSM fleece architecture, enzyme acid washes, and garment care.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {posts.map((b) => (
            <Link key={b.slug} href={`/journal/${b.slug}`} className="no-underline text-inherit group">
              <div className="bg-white dark:bg-[#141416] border border-black/[0.08] dark:border-white/12 rounded-3xl p-7 min-h-[290px] flex flex-col transition-all duration-200 hover:-translate-y-1 hover:shadow-lg">
                <div className="text-4xl">{b.emoji}</div>
                <div className="text-[11px] font-extrabold tracking-[0.14em] uppercase mt-5 text-[var(--re-muted)]">
                  {b.category} • {b.readTime}
                </div>
                <h2 className="font-black text-xl leading-snug mt-2.5 text-[var(--re-text)] group-hover:text-[#FF4D24] transition-colors">
                  {b.title}
                </h2>
                <p className="text-[var(--re-muted)] text-sm mt-3 leading-relaxed">
                  {b.excerpt}
                </p>
                <div className="mt-auto pt-5 font-extrabold text-sm text-[#FF4D24]">
                  Read article →
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}

'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { Moon, Search, ShoppingBag, Sun, X, Menu } from 'lucide-react';
import { useCart } from '@/lib/store/cart';
import { useWishlist } from '@/lib/store/wishlist';
import { useTheme } from '@/context/ThemeContext';
import SmartSearch from './SmartSearch';
import { supabase } from '@/lib/supabase-client';

const navLinks = [
  { href: '/shop', label: 'All Drops' },
  { href: '/#the-rack', label: 'The Rack' },
  { href: '/#silhouettes', label: 'Silhouettes' },
  { href: '/track', label: 'Track Order' },
  { href: '/about', label: 'Brand Story' },
];

const drawerLinks = [
  { href: '/', label: 'Home' },
  { href: '/shop', label: 'All Drops' },
  { href: '/#the-rack', label: 'The Rack Carousel' },
  { href: '/shop?cat=tees', label: '240 GSM Oversized' },
  { href: '/shop?cat=premium', label: 'Rare Premium' },
  { href: '/shop?cat=hoodies', label: 'Heavyweight Hoodies' },
  { href: '/track', label: 'Track Order' },
  { href: '/returns', label: '7-Day Defect Shield' },
  { href: '/support', label: 'Care Desk' },
  { href: '/wishlist', label: 'Saved Items' },
];

export default function Navbar() {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const { count, openCart } = useCart();
  const { count: wishCount } = useWishlist();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [session, setSession] = useState<any>(null);

  useEffect(() => {
    setMenuOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }: any) => {
      setSession(data?.session ?? null);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event: any, nextSession: any) => {
      setSession(nextSession);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setSearchOpen(false);
      }
    };
    if (menuOpen || searchOpen) {
      document.addEventListener('keydown', onKey);
    }
    if (menuOpen) {
      document.body.style.overflow = 'hidden';
    }
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [menuOpen, searchOpen]);

  const accountLink = session ? '/profile' : '/login';
  const isDark = theme === 'dark';

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-[100]">
        {/* Slim High-Contrast Announcement Bar */}
        <div className="bg-[#050505] text-[#F5F5F5] text-[8.5px] sm:text-[11px] py-1.5 px-2 sm:px-3 text-center tracking-[0.03em] sm:tracking-[0.12em] uppercase font-bold border-b border-white/10 truncate whitespace-nowrap">
          FREE EXPRESS AIR DELIVERY • EXTRA ₹50 OFF PREPAID{' '}
          <span className="text-[#FACC15]">(CODE: PREPAID50)</span>
        </div>

        {/* Unified Minimal Sticky Header */}
        <div
          className="glass-strong h-14 sm:h-16 transition-all duration-200"
          style={{
            boxShadow: scrolled ? '0 8px 28px rgba(0, 0, 0, 0.28)' : 'none',
          }}
        >
          <div className="max-w-[1600px] 2xl:max-w-[1760px] mx-auto h-full px-2.5 sm:px-6 lg:px-10 flex items-center justify-between gap-1.5 sm:gap-3">
            {/* Left: Mobile Drawer Button + RARE EMBER Wordmark */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                className={`lg:hidden w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
                  isDark
                    ? 'border-white/15 bg-white/5 text-[#F5F5F5] hover:bg-white/10'
                    : 'border-black/15 bg-black/[0.04] text-[#0A0A0A] hover:bg-black/10'
                }`}
                aria-label="Open navigation menu"
              >
                <Menu className="w-5 h-5" aria-hidden="true" />
              </button>

              <Link
                href="/"
                className="no-underline flex items-center gap-1.5 sm:gap-2 shrink-0 whitespace-nowrap group min-h-[40px] sm:min-h-[44px]"
              >
                <Image
                  src="/flame-icon.png"
                  alt="Rare Ember"
                  width={26}
                  height={26}
                  className="w-6 h-6 sm:w-[26px] sm:h-[26px] object-contain shrink-0 transition-transform duration-300 group-hover:scale-105"
                  priority
                />
                <span
                  className={`font-black text-[13px] sm:text-xl tracking-[0.09em] sm:tracking-[0.2em] uppercase transition-colors ${
                    isDark ? 'text-[#F5F5F5]' : 'text-[#0A0A0A]'
                  }`}
                >
                  RARE EMBER
                </span>
              </Link>
            </div>

            {/* Center: Single-Line Desktop Navigation */}
            <nav aria-label="Primary" className="hidden lg:flex items-center gap-6 text-xs xl:text-[13px] font-bold tracking-wide uppercase">
              {navLinks.map((l) => {
                const isActive = pathname === l.href;
                return (
                  <Link
                    key={l.href + l.label}
                    href={l.href}
                    aria-current={isActive ? 'page' : undefined}
                    className={`no-underline whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                      isActive
                        ? isDark
                          ? 'text-[#FACC15] border-[#FACC15]'
                          : 'text-[#0D0D0F] border-[#0D0D0F]'
                        : isDark
                          ? 'text-[#F5F5F5]/80 border-transparent hover:text-[#FACC15]'
                          : 'text-[#0D0D0F]/70 border-transparent hover:text-[#0D0D0F]'
                    }`}
                  >
                    {l.label}
                  </Link>
                );
              })}
            </nav>

            {/* Right: Theme Toggle, Search Trigger & Cart Bag */}
            <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                aria-pressed={isDark}
                title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
                  isDark
                    ? 'border-white/15 bg-white/5 text-[#FACC15] hover:bg-white/10'
                    : 'border-black/15 bg-white text-[#0A0A0A] hover:border-black/40'
                }`}
              >
                {isDark ? (
                  <Sun className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Moon className="w-4 h-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setSearchOpen((prev) => !prev)}
                aria-label={searchOpen ? 'Close search' : 'Search drops'}
                aria-expanded={searchOpen}
                className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
                  searchOpen
                    ? 'border-[#FACC15] bg-[#FACC15] text-[#0A0A0A]'
                    : isDark
                      ? 'border-white/15 bg-white/5 text-[#F5F5F5] hover:bg-white/10'
                      : 'border-black/15 bg-white text-[#0A0A0A] hover:border-black/40'
                }`}
              >
                {searchOpen ? (
                  <X className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Search className="w-4 h-4" aria-hidden="true" />
                )}
              </button>

              <Link
                href={accountLink}
                aria-label={session ? 'Account' : 'Sign In'}
                className={`hidden sm:inline-flex min-h-[44px] items-center px-3 rounded-xl border text-xs font-bold no-underline transition-colors whitespace-nowrap ${
                  isDark
                    ? 'border-white/15 bg-white/5 text-[#F5F5F5] hover:border-white/35'
                    : 'border-black/15 bg-white text-[#0A0A0A] hover:border-black/35'
                }`}
              >
                {session ? 'Account' : 'Sign In'}
              </Link>

              <button
                type="button"
                onClick={openCart}
                aria-label="Open shopping bag"
                className="min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-4 rounded-xl bg-[#FACC15] hover:bg-[#eab308] text-[#0A0A0A] font-black text-xs uppercase tracking-wider flex items-center gap-1 sm:gap-1.5 cursor-pointer border-none transition-transform active:scale-95 shrink-0"
              >
                <ShoppingBag className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Bag</span>
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#0A0A0A] text-[#FACC15] text-[10px] font-black flex items-center justify-center">
                  {count}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Expandable Quick Search Drawer */}
        <AnimatePresence>
          {searchOpen && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className={`border-b px-3 sm:px-6 py-3 backdrop-blur-xl ${
                isDark
                  ? 'bg-[#0A0A0A]/95 border-white/10'
                  : 'bg-[#FAF8F5]/95 border-black/10'
              }`}
            >
              <div className="max-w-xl mx-auto">
                <SmartSearch autoFocus onNavigate={() => setSearchOpen(false)} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {menuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-[199] bg-black/70 backdrop-blur-xs"
              onClick={() => setMenuOpen(false)}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              aria-label="Mobile menu"
              className={`fixed top-0 left-0 bottom-0 w-[min(320px,85vw)] z-[200] shadow-2xl flex flex-col border-r ${
                isDark
                  ? 'bg-[#0A0A0A] text-[#F5F5F5] border-white/10'
                  : 'bg-[#FFFFFF] text-[#0D0D0F] border-black/10'
              }`}
            >
              <div
                className={`p-4 flex justify-between items-center border-b ${
                  isDark ? 'border-white/10' : 'border-black/10'
                }`}
              >
                <span className="font-black text-base tracking-[0.2em] uppercase flex items-center gap-2">
                  <Image
                    src="/flame-icon.png"
                    alt="Rare Ember"
                    width={22}
                    height={22}
                    className="object-contain shrink-0"
                  />
                  <span>RARE EMBER</span>
                </span>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  className={`w-11 h-11 rounded-xl border cursor-pointer flex items-center justify-center ${
                    isDark
                      ? 'border-white/15 bg-white/5 text-white'
                      : 'border-black/15 bg-black/[0.04] text-[#0D0D0F]'
                  }`}
                  aria-label="Close menu"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <nav className="flex flex-col p-4 gap-1 overflow-y-auto flex-1">
                {drawerLinks.map((item) => (
                  <Link
                    key={item.href + item.label}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className={`min-h-[44px] flex items-center no-underline px-3 rounded-xl text-sm font-bold transition-colors ${
                      isDark
                        ? 'text-white/85 hover:text-[#FACC15] hover:bg-white/5'
                        : 'text-[#0D0D0F]/85 hover:text-[#0D0D0F] hover:bg-black/[0.04]'
                    }`}
                  >
                    {item.label}
                    {item.href === '/wishlist' && wishCount > 0 ? ` (${wishCount})` : ''}
                  </Link>
                ))}
                <div className={`my-2 border-t ${isDark ? 'border-white/10' : 'border-black/10'}`} />
                <Link
                  href={accountLink}
                  onClick={() => setMenuOpen(false)}
                  className={`min-h-[44px] flex items-center no-underline px-3 rounded-xl text-sm font-black transition-colors ${
                    isDark
                      ? 'text-[#FACC15] hover:bg-white/5'
                      : 'text-[#0D0D0F] hover:bg-black/[0.04]'
                  }`}
                >
                  {session ? 'My Account' : 'Sign In / Join'}
                </Link>
              </nav>

              <div
                className={`p-4 border-t text-[11px] font-mono ${
                  isDark ? 'border-white/10 text-neutral-400' : 'border-black/10 text-neutral-500'
                }`}
              >
                240–400 GSM Streetwear • Pan-India Express
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

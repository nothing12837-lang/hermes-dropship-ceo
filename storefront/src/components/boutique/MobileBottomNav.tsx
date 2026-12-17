'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, Layers, PackageSearch, ShoppingBag } from 'lucide-react';
import { useCart } from '@/lib/store/cart';
import { useTheme } from '@/context/ThemeContext';

export default function MobileBottomNav() {
  const pathname = usePathname();
  const { count, openCart } = useCart();
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  // Avoid overlapping focused bottom buy/submit bars on Product & Checkout pages
  if (pathname?.startsWith('/product/') || pathname?.startsWith('/checkout')) {
    return null;
  }

  return (
    <nav
      aria-label="Mobile quick navigation"
      className={`md:hidden fixed bottom-0 left-0 right-0 z-[90] backdrop-blur-md border-t pb-[max(0.45rem,env(safe-area-inset-bottom,0px))] transition-colors ${
        isDark
          ? 'bg-[#0A0A0A]/95 border-white/15 text-[#F5F5F5]'
          : 'bg-[#FFFFFF]/95 border-black/10 text-[#0D0D0F] shadow-[0_-4px_20px_rgba(13,13,15,0.06)]'
      }`}
    >
      <div className="grid grid-cols-4 items-center px-1 pt-1">
        <Link
          href="/"
          aria-current={pathname === '/' ? 'page' : undefined}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold no-underline transition-colors ${
            pathname === '/'
              ? isDark
                ? 'text-[#FACC15]'
                : 'text-[#0D0D0F] font-black'
              : isDark
                ? 'text-neutral-400 hover:text-white'
                : 'text-neutral-500 hover:text-[#0D0D0F]'
          }`}
        >
          <Home className="w-4 h-4" aria-hidden="true" />
          <span>Home</span>
        </Link>

        <Link
          href="/#the-rack"
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold no-underline transition-colors ${
            isDark
              ? 'text-neutral-400 hover:text-[#FACC15]'
              : 'text-neutral-500 hover:text-[#0D0D0F]'
          }`}
        >
          <Layers className="w-4 h-4" aria-hidden="true" />
          <span>The Rack</span>
        </Link>

        <button
          type="button"
          onClick={openCart}
          aria-label={`Cart (${count} items)`}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-black bg-transparent border-none cursor-pointer ${
            isDark ? 'text-[#FACC15]' : 'text-[#0D0D0F]'
          }`}
        >
          <ShoppingBag className="w-4 h-4" aria-hidden="true" />
          <span>Cart ({count})</span>
        </button>

        <Link
          href="/track"
          aria-current={pathname === '/track' ? 'page' : undefined}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold no-underline transition-colors ${
            pathname === '/track'
              ? isDark
                ? 'text-[#FACC15]'
                : 'text-[#0D0D0F] font-black'
              : isDark
                ? 'text-neutral-400 hover:text-white'
                : 'text-neutral-500 hover:text-[#0D0D0F]'
          }`}
        >
          <PackageSearch className="w-4 h-4" aria-hidden="true" />
          <span>Track Order</span>
        </Link>
      </div>
    </nav>
  );
}

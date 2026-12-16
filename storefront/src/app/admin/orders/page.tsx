'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { products as catalogProducts } from '@/lib/data/products';

interface AdminOrderItem {
  id?: string;
  product_id?: string;
  title?: string;
  name?: string;
  color?: string;
  size?: string;
  qty?: number;
  price?: number;
  price_inr?: number;
  imageUrl?: string;
  image?: string;
  selectedStyle?: string;
}

interface AdminOrder {
  id: string;
  user_email: string;
  total_amount: number;
  subtotal?: number;
  shipping?: number;
  status: string;
  cj_order_id: string | null;
  meesho_order_id?: string | null;
  meesho_url?: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  payment_method?: string | null;
  shipping_name?: string | null;
  shipping_address?: Record<string, any> | null;
  items?: AdminOrderItem[] | null;
  fulfillment_error?: string | null;
  created_at: string;
  advance_paid?: number;
  cod_balance?: number;
  courier?: string | null;
  qikink_status?: string | null;
  qikink_synced_at?: string | null;
  estimated_base_cost?: number;
  estimated_shipping_cost?: number;
  estimated_landed_cost?: number;
  is_test_order?: boolean;
}

interface AdminTicket {
  id: string;
  name: string;
  phone: string;
  email: string;
  order_id?: string | null;
  category: string;
  subject: string;
  message: string;
  priority: string;
  status: string;
  created_at: string;
}

interface ReturnClaim {
  id?: string;
  claim_id?: string;
  order_id: string;
  contact?: string;
  reason?: string;
  preference?: string;
  status?: string;
  voucher_code?: string | null;
  credit_amount?: number | null;
  notes?: string | null;
  created_at?: string;
}

interface LiveProductRow {
  id: string;
  slug?: string;
  title: string;
  price: number;
  compareAtPrice?: number;
  image_url: string;
  category?: string;
  tag?: string;
  qikinkClientProductId?: string;
  qikinkSkuPrefix?: string;
  active: boolean;
  baseCost: number;
  maxBaseCost?: number;
  shippingCost?: number;
  paymentGatewayFee?: number;
  landedCost?: number;
  outputGstAmount?: number;
  netProfitPreGst?: number;
  netMarginPreGstPct?: number;
  netProfitPostGst?: number;
  netMarginPostGstPct?: number;
  margin: number;
  marginPct: number;
  totalVariants: number;
}

interface LiveSystemHealth {
  checkedAt: string;
  supabase: { ok: boolean };
  qikink: { ok: boolean; apiUrl: string; clientId: string; reason?: string | null };
  razorpay: { ok: boolean; webhookConfigured: boolean };
  resend: { ok: boolean; fromEmail: string; domainVerified: boolean };
  telegram: { ok: boolean; enabled: boolean };
}

const KEY_STORAGE = 'rareember_admin_vault_key';

function resolveItemDetails(item: AdminOrderItem, totalAmount = 0) {
  const cleanId = String(item.product_id || item.id || '').split('__')[0].trim();
  const matched = catalogProducts.find(
    (p) => p.id === cleanId || p.slug === cleanId || p.qikinkClientProductId === cleanId
  );

  const title =
    item.title && item.title !== 'Drop Item' && item.title !== 'Product'
      ? item.title
      : item.name && item.name !== 'Drop Item'
      ? item.name
      : matched?.title || 'Rare Ember Architectural Drop';

  const imageUrl = item.imageUrl || item.image || matched?.image_url || matched?.images?.[0] || '';
  const rawPrice = Number(item.price_inr || item.price || 0);
  const price = rawPrice > 0 ? rawPrice : matched?.price_inr || matched?.price || totalAmount || 0;

  return {
    title,
    imageUrl,
    price,
    color: item.color || 'Standard',
    size: item.size || 'L',
    qty: Number(item.qty || 1),
  };
}

function getStatusBadgeClass(status: string): string {
  switch (status.toLowerCase()) {
    case 'delivered':
      return 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300';
    case 'shipped':
      return 'bg-sky-500/15 border-sky-500/40 text-sky-300';
    case 'processing':
      return 'bg-violet-500/15 border-violet-500/40 text-violet-300';
    case 'paid':
      return 'bg-blue-500/15 border-blue-500/40 text-blue-300';
    case 'pending_cod':
      return 'bg-amber-500/15 border-amber-500/40 text-amber-300';
    case 'return_requested':
      return 'bg-rose-500/20 border-rose-500/50 text-rose-300';
    case 'cancelled':
      return 'bg-rose-950/60 border-rose-500/30 text-rose-400';
    case 'refunded':
    case 'returned':
      return 'bg-neutral-800 border-neutral-600 text-neutral-300';
    default:
      return 'bg-amber-500/10 border-amber-500/30 text-amber-300';
  }
}

export default function AdminCommandCenter() {
  const [key, setKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [unlocked, setUnlocked] = useState(false);

  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [tickets, setTickets] = useState<AdminTicket[]>([]);
  const [claims, setClaims] = useState<ReturnClaim[]>([]);
  const [liveProducts, setLiveProducts] = useState<LiveProductRow[]>([]);
  const [health, setHealth] = useState<LiveSystemHealth | null>(null);

  const [activeTab, setActiveTab] = useState<'orders' | 'returns' | 'tickets' | 'customers' | 'drops' | 'health'>('orders');
  const [statusFilter, setStatusFilter] = useState('');
  const [hideTestOrders, setHideTestOrders] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [ticketFilter, setTicketFilter] = useState<'all' | 'open' | 'in_progress' | 'resolved' | 'callbacks'>('all');
  const [customerSearch, setCustomerSearch] = useState('');

  const [loading, setLoading] = useState(false);
  const [syncingQikink, setSyncingQikink] = useState(false);
  const [error, setError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null);
  const [syncCountdown, setSyncCountdown] = useState<number>(30);

  const [editingAwbOrderId, setEditingAwbOrderId] = useState<string | null>(null);
  const [awbInputValue, setAwbInputValue] = useState('');

  const headers = useCallback((): HeadersInit => ({ Authorization: `Bearer ${key}` }), [key]);

  const loadAll = useCallback(
    async (opts?: { syncQikink?: boolean; includeHealth?: boolean; overrideKey?: string }) => {
      const activeKey = opts?.overrideKey || key;
      if (!activeKey) return;
      const authHeaders: HeadersInit = { Authorization: `Bearer ${activeKey}` };

      if (opts?.syncQikink) setSyncingQikink(true);
      else setLoading(true);
      setError('');

      try {
        const params = new URLSearchParams({ limit: '100' });
        if (statusFilter) params.set('status', statusFilter);
        if (opts?.syncQikink) params.set('sync', '1');
        if (opts?.includeHealth || activeTab === 'health' || !health) params.set('health', '1');

        const [ordersRes, supportRes, returnsRes, productsRes] = await Promise.all([
          fetch(`/api/admin/orders?${params.toString()}`, { headers: authHeaders }),
          fetch('/api/admin/support', { headers: authHeaders }),
          fetch('/api/admin/returns/approve', { headers: authHeaders }),
          fetch('/api/admin/products', { headers: authHeaders }),
        ]);

        const ordersData = await ordersRes.json();
        if (!ordersRes.ok) throw new Error(ordersData.error || 'Failed to authenticate admin key');
        setOrders(ordersData.orders ?? []);
        if (ordersData.health) setHealth(ordersData.health);

        if (opts?.syncQikink && ordersData.syncSummary) {
          setActionSuccess(
            `Qikink live sync checked ${ordersData.syncSummary.checked} active order(s) • ${ordersData.syncSummary.updated} updated`
          );
        }

        if (supportRes.ok) {
          const sData = await supportRes.json();
          setTickets(sData.tickets ?? []);
        }
        if (returnsRes.ok) {
          const rData = await returnsRes.json();
          setClaims(rData.claims ?? []);
        }
        if (productsRes.ok) {
          const pData = await productsRes.json();
          setLiveProducts(pData.products ?? []);
        }

        setUnlocked(true);
        setLastRefreshedAt(new Date());
        setSyncCountdown(30);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Load failed';
        setError(msg);
        if (msg.includes('Unauthorized')) setUnlocked(false);
      } finally {
        setLoading(false);
        setSyncingQikink(false);
      }
    },
    [key, statusFilter, activeTab, health]
  );

  useEffect(() => {
    try {
      const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const urlKey = params?.get('key')?.trim();
      if (urlKey && typeof window !== 'undefined' && window.history?.replaceState) {
        params?.delete('key');
        const nextQs = params?.toString();
        window.history.replaceState({}, '', `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}`);
      }
      const saved = urlKey || sessionStorage.getItem(KEY_STORAGE) || localStorage.getItem(KEY_STORAGE);
      if (saved) {
        setKey(saved);
        sessionStorage.setItem(KEY_STORAGE, saved);
        localStorage.setItem(KEY_STORAGE, saved);
        void loadAll({ syncQikink: true, includeHealth: true, overrideKey: saved });
      }
    } catch {
      // ignore storage errors
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!unlocked || !autoRefresh) return;
    const interval = setInterval(() => {
      setSyncCountdown((prev) => {
        if (prev <= 1) {
          void loadAll();
          return 30;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [unlocked, autoRefresh, loadAll]);

  const handleUnlock = () => {
    if (!key.trim()) {
      setError('Please enter your ADMIN_SECRET key.');
      return;
    }
    const clean = key.trim();
    setKey(clean);
    sessionStorage.setItem(KEY_STORAGE, clean);
    localStorage.setItem(KEY_STORAGE, clean);
    void loadAll({ syncQikink: true, includeHealth: true, overrideKey: clean });
  };

  const handleLock = () => {
    sessionStorage.removeItem(KEY_STORAGE);
    localStorage.removeItem(KEY_STORAGE);
    setKey('');
    setUnlocked(false);
    setOrders([]);
    setTickets([]);
    setClaims([]);
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setActionSuccess(`Copied ${label} to clipboard.`);
    setTimeout(() => setActionSuccess(''), 3000);
  };

  const updateOrderStatus = async (orderId: string, newStatus: string) => {
    setUpdatingId(orderId);
    setError('');
    setActionSuccess('');
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o)));
    try {
      const res = await fetch('/api/admin/orders', {
        method: 'PATCH',
        headers: { ...headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, status: newStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed');
      setActionSuccess(`Order #${orderId.slice(0, 8)} marked ${newStatus.toUpperCase()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
      await loadAll();
    } finally {
      setUpdatingId(null);
    }
  };

  const handleSaveAwb = async (orderId: string, trackingNumber: string) => {
    const cleanTn = trackingNumber.trim();
    if (!cleanTn) {
      setError('Please enter a valid carrier AWB number.');
      return;
    }
    setUpdatingId(orderId);
    setError('');
    setActionSuccess('');
    setEditingAwbOrderId(null);
    try {
      const res = await fetch('/api/admin/orders', {
        method: 'PATCH',
        headers: { ...headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          tracking_number: cleanTn,
          status: 'shipped',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update AWB tracking');
      setActionSuccess(`AWB ${cleanTn} saved & order marked SHIPPED.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AWB update failed');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleOrderAction = async (
    orderId: string,
    action: 'fulfill_qikink' | 'sync_qikink' | 'send_invoice' | 'send_confirmation',
    successMessage: string
  ) => {
    setUpdatingId(orderId);
    setError('');
    setActionSuccess('');
    try {
      const res = await fetch('/api/admin/orders', {
        method: 'POST',
        headers: { ...headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, action }),
      });
      const data = await res.json();
      if (!res.ok || data.ok === false) throw new Error(data.reason || data.error || 'Action failed');
      setActionSuccess(
        action === 'sync_qikink'
          ? `Qikink synced (#${orderId.slice(0, 8)}): ${data.qikinkStatus || 'Checked'}${data.awb ? ` • AWB ${data.awb}` : ''}`
          : action === 'fulfill_qikink'
          ? `Order #${orderId.slice(0, 8)} sent to Qikink (#${data.qikinkOrderId})`
          : successMessage
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    if (!window.confirm(`Permanently delete order #${orderId.slice(0, 8)}?`)) return;
    setUpdatingId(orderId);
    setError('');
    setOrders((prev) => prev.filter((o) => o.id !== orderId));
    try {
      const res = await fetch(`/api/admin/orders?orderId=${encodeURIComponent(orderId)}`, {
        method: 'DELETE',
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      setActionSuccess(`Order #${orderId.slice(0, 8)} deleted.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
      await loadAll();
    } finally {
      setUpdatingId(null);
    }
  };

  const handleReturnAction = async (claim: ReturnClaim, action: 'release_credit' | 'approve_exchange' | 'reject') => {
    const idKey = claim.claim_id || claim.order_id;
    setUpdatingId(idKey);
    setError('');
    setActionSuccess('');
    try {
      const res = await fetch('/api/admin/returns/approve', {
        method: 'POST',
        headers: { ...headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          claimId: claim.claim_id,
          orderId: claim.order_id,
          action,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Return action failed');
      setActionSuccess(data.message || `Claim #${idKey} updated (${data.status}).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Return action failed');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleUpdateTicketStatus = async (ticketId: string, newStatus: string) => {
    setUpdatingId(ticketId);
    setTickets((prev) => prev.map((t) => (t.id === ticketId ? { ...t, status: newStatus } : t)));
    try {
      const res = await fetch('/api/admin/support', {
        method: 'PATCH',
        headers: { ...headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'ticket', id: ticketId, status: newStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update ticket');
      setActionSuccess(`Ticket #${ticketId} updated to ${newStatus.toUpperCase()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ticket update failed');
      await loadAll();
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteTicket = async (ticketId: string) => {
    if (!window.confirm(`Delete ticket #${ticketId}?`)) return;
    setUpdatingId(ticketId);
    setTickets((prev) => prev.filter((t) => t.id !== ticketId));
    try {
      const res = await fetch(`/api/admin/support?id=${encodeURIComponent(ticketId)}&type=ticket`, {
        method: 'DELETE',
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      setActionSuccess(`Ticket #${ticketId} deleted.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
      await loadAll();
    } finally {
      setUpdatingId(null);
    }
  };

  // Accurate Business Financial Metrics (separating Test/Cancelled/Refunded from Live Sales)
  const metrics = useMemo(() => {
    const excludedTestCount = orders.filter((o) => o.is_test_order).length;
    const realOrders = orders.filter((o) => !o.is_test_order);
    const activeOrders = realOrders.filter(
      (o) => !['cancelled', 'refunded', 'returned'].includes(o.status.toLowerCase())
    );
    const cancelledOrders = realOrders.filter((o) =>
      ['cancelled', 'refunded', 'returned'].includes(o.status.toLowerCase())
    );

    const grossActiveValue = activeOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
    const collectedCash = activeOrders.reduce((s, o) => s + Number(o.advance_paid || 0), 0);
    const doorstepCodPending = activeOrders
      .filter((o) => ['pending_cod', 'paid', 'processing', 'shipped'].includes(o.status.toLowerCase()))
      .reduce((s, o) => s + Number(o.cod_balance || 0), 0);

    const estLandedCost = activeOrders.reduce((s, o) => s + Number(o.estimated_landed_cost || 0), 0);
    const estNetProfit = grossActiveValue - estLandedCost;
    const estMarginPct = grossActiveValue > 0 ? Math.round((estNetProfit / grossActiveValue) * 100) : 0;

    const inProduction = activeOrders.filter((o) => o.status === 'processing').length;
    const inTransit = activeOrders.filter((o) => o.status === 'shipped').length;
    const delivered = activeOrders.filter((o) => o.status === 'delivered').length;
    const openTickets = tickets.filter((t) => !t.status || t.status === 'open').length;
    const pendingReturns = claims.filter(
      (c) => !['credit_released', 'approved', 'rejected'].includes(String(c.status || '').toLowerCase())
    ).length;

    return {
      excludedTestCount,
      realOrderCount: realOrders.length,
      activeOrderCount: activeOrders.length,
      cancelledCount: cancelledOrders.length,
      grossActiveValue,
      collectedCash,
      doorstepCodPending,
      estLandedCost,
      estNetProfit,
      estMarginPct,
      inProduction,
      inTransit,
      delivered,
      openTickets,
      pendingReturns,
    };
  }, [orders, tickets, claims]);

  // Customer CRM derived from non-test, non-cancelled orders
  const customers = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        email: string;
        phone: string;
        orderCount: number;
        totalSpend: number;
        address: Record<string, any>;
        latestOrderDate: string;
      }
    >();

    orders.forEach((o) => {
      if (o.is_test_order || ['cancelled', 'refunded'].includes(o.status.toLowerCase())) return;
      const email = (o.user_email || '').toLowerCase().trim();
      const addr = o.shipping_address || {};
      const phone = String(addr.phone || '').replace(/\D/g, '').slice(-10);
      const mapKey = email || phone || o.id;
      const spend = Number(o.total_amount) || 0;

      const existing = map.get(mapKey);
      if (!existing) {
        map.set(mapKey, {
          name: o.shipping_name || addr.name || 'Customer',
          email: o.user_email || 'No email',
          phone,
          orderCount: 1,
          totalSpend: spend,
          address: addr,
          latestOrderDate: o.created_at,
        });
      } else {
        existing.orderCount += 1;
        existing.totalSpend += spend;
        if (!existing.phone && phone) existing.phone = phone;
        if (new Date(o.created_at) > new Date(existing.latestOrderDate)) {
          existing.latestOrderDate = o.created_at;
          existing.address = addr;
          existing.name = o.shipping_name || addr.name || existing.name;
        }
      }
    });

    return Array.from(map.values()).sort((a, b) => b.totalSpend - a.totalSpend);
  }, [orders]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (hideTestOrders && o.is_test_order) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      const addr = o.shipping_address || {};
      const fields = [
        o.id,
        o.cj_order_id,
        o.tracking_number,
        o.shipping_name,
        o.user_email,
        addr.phone,
        addr.city,
        addr.zip,
      ];
      return fields.some((f) => String(f || '').toLowerCase().includes(q));
    });
  }, [orders, hideTestOrders, searchQuery]);

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (ticketFilter === 'open') return t.status === 'open' || !t.status;
      if (ticketFilter === 'in_progress') return t.status === 'in_progress';
      if (ticketFilter === 'resolved') return t.status === 'resolved';
      if (ticketFilter === 'callbacks') return t.category === 'callback_request' || t.id.startsWith('CALL-');
      return true;
    });
  }, [tickets, ticketFilter]);

  const filteredCustomers = useMemo(() => {
    if (!customerSearch.trim()) return customers;
    const q = customerSearch.toLowerCase();
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        c.email.toLowerCase().includes(q) ||
        String(c.address.city || '').toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  if (!unlocked) {
    return (
      <main className="min-h-screen bg-[#080A0F] text-white flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#10131C] border border-white/10 rounded-3xl p-8 shadow-2xl space-y-6">
          <div className="space-y-2 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FF4D24]/15 border border-[#FF4D24]/30 flex items-center justify-center text-2xl font-black text-[#FF4D24]">
              RE
            </div>
            <h1 className="text-xl font-black tracking-tight">Rare Ember Command Vault</h1>
            <p className="text-xs text-neutral-400">
              Sign in with `ADMIN_SECRET` for live Qikink fulfillment, P&amp;L analytics, and customer ops.
            </p>
          </div>

          <div className="space-y-3">
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleUnlock()}
                placeholder="Enter ADMIN_SECRET"
                className="w-full bg-[#080A0F] border border-white/15 focus:border-[#FF4D24] rounded-xl px-4 py-3 text-sm text-white placeholder-neutral-500 outline-none font-mono"
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-neutral-400 hover:text-white bg-transparent border-none cursor-pointer"
              >
                {showKey ? 'Hide' : 'Show'}
              </button>
            </div>
            <button
              onClick={handleUnlock}
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#FF4D24] hover:bg-[#e5431e] text-white font-black text-sm transition-all cursor-pointer border-none disabled:opacity-50"
            >
              {loading ? 'Unlocking…' : 'Unlock Operations'}
            </button>
          </div>

          {error && (
            <p className="text-xs font-semibold text-rose-300 bg-rose-500/15 p-3 rounded-xl border border-rose-500/30">
              {error}
            </p>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#080A0F] text-neutral-100 pt-20 pb-20 px-4 sm:px-6 lg:px-8">
      <div className="max-w-[1440px] mx-auto space-y-6">
        {/* Top Executive Bar */}
        <header className="bg-[#10131C] border border-white/10 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#FF4D24]/15 border border-[#FF4D24]/30 flex items-center justify-center font-black text-sm text-[#FF4D24] shrink-0">
              RE
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-lg sm:text-xl font-black tracking-tight text-white">
                  Founder Command Center
                </h1>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /> LIVE
                </span>
                {lastRefreshedAt && (
                  <span className="text-[11px] text-neutral-400 font-mono">
                    Synced {lastRefreshedAt.toLocaleTimeString('en-IN')}
                  </span>
                )}
              </div>
              <p className="text-xs text-neutral-400 mt-0.5">
                Live Razorpay cashflow, Qikink hub dispatch + AWB sync, Returns &amp; Support SLA
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => void loadAll({ syncQikink: true, includeHealth: true })}
              disabled={syncingQikink || loading}
              className="px-3.5 py-2 rounded-xl bg-[#FF4D24] hover:bg-[#e5431e] text-white text-xs font-black transition-all cursor-pointer border-none disabled:opacity-50"
            >
              {syncingQikink ? 'Syncing Qikink…' : '⚡ Sync Qikink Live'}
            </button>

            <button
              onClick={() => setAutoRefresh(!autoRefresh)}
              className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                autoRefresh
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-white/5 border-white/10 text-neutral-400'
              }`}
            >
              {autoRefresh ? `Auto ${syncCountdown}s` : 'Auto Paused'}
            </button>

            <Link
              href="/admin"
              className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-neutral-200 no-underline"
            >
              Catalog Studio ↗
            </Link>

            <Link
              href="/"
              target="_blank"
              className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-neutral-200 no-underline"
            >
              Storefront ↗
            </Link>

            <button
              onClick={handleLock}
              className="px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-xs font-bold text-rose-300 cursor-pointer"
            >
              Lock
            </button>
          </div>
        </header>

        {/* Live P&L KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-[#10131C] border border-white/10 rounded-2xl p-4 sm:p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
              Collected Cash (Active)
            </p>
            <p className="text-2xl sm:text-3xl font-black text-emerald-400 font-mono mt-1.5">
              ₹{metrics.collectedCash.toLocaleString('en-IN')}
            </p>
            <p className="text-[11px] text-neutral-400 mt-2">
              Order Book Value: <strong className="text-white">₹{metrics.grossActiveValue.toLocaleString('en-IN')}</strong>
            </p>
          </div>

          <div className="bg-[#10131C] border border-white/10 rounded-2xl p-4 sm:p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
              Doorstep COD Pending
            </p>
            <p className="text-2xl sm:text-3xl font-black text-amber-400 font-mono mt-1.5">
              ₹{metrics.doorstepCodPending.toLocaleString('en-IN')}
            </p>
            <p className="text-[11px] text-neutral-400 mt-2">
              Collectible upon courier delivery ({metrics.cancelledCount} cancelled excl.)
            </p>
          </div>

          <div className="bg-[#10131C] border border-white/10 rounded-2xl p-4 sm:p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
              Est. Net Margin (Active)
            </p>
            <p className="text-2xl sm:text-3xl font-black text-white font-mono mt-1.5">
              ₹{metrics.estNetProfit.toLocaleString('en-IN')}
              <span className="text-xs font-bold text-emerald-400 ml-2">({metrics.estMarginPct}%)</span>
            </p>
            <p className="text-[11px] text-neutral-400 mt-2">
              Est. Qikink Landed Cost: <strong className="text-neutral-200">₹{metrics.estLandedCost.toLocaleString('en-IN')}</strong>
            </p>
          </div>

          <div className="bg-[#10131C] border border-white/10 rounded-2xl p-4 sm:p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
              Operations Queue
            </p>
            <p className="text-2xl sm:text-3xl font-black text-sky-400 font-mono mt-1.5">
              {metrics.activeOrderCount}
              <span className="text-xs font-normal text-neutral-400 ml-1.5">active orders</span>
            </p>
            <p className="text-[11px] text-neutral-400 mt-2">
              {metrics.inProduction} printing · {metrics.inTransit} transit · {metrics.openTickets} tickets
            </p>
          </div>
        </section>

        {/* Feedback Banners */}
        {actionSuccess && (
          <div className="px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center justify-between">
            <span>✓ {actionSuccess}</span>
            <button onClick={() => setActionSuccess('')} className="text-emerald-300 bg-transparent border-none cursor-pointer">
              ✕
            </button>
          </div>
        )}
        {error && (
          <div className="px-4 py-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-300 text-xs font-bold flex items-center justify-between">
            <span>⚠ {error}</span>
            <button onClick={() => setError('')} className="text-rose-300 bg-transparent border-none cursor-pointer">
              ✕
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <nav className="flex items-center gap-2 flex-wrap border-b border-white/10 pb-3">
          {[
            { id: 'orders', label: `Orders (${filteredOrders.length})` },
            { id: 'returns', label: `Returns (${claims.length})`, badge: metrics.pendingReturns },
            { id: 'tickets', label: `Support (${tickets.length})`, badge: metrics.openTickets },
            { id: 'customers', label: `Customers (${customers.length})` },
            { id: 'drops', label: `Live Catalog (${liveProducts.length})` },
            { id: 'health', label: 'System Health' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id as any);
                if (tab.id === 'health') void loadAll({ includeHealth: true });
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-2 border ${
                activeTab === tab.id
                  ? 'bg-[#FF4D24] border-[#FF4D24] text-white'
                  : 'bg-[#10131C] border-white/10 text-neutral-300 hover:bg-white/5'
              }`}
            >
              <span>{tab.label}</span>
              {Boolean(tab.badge && tab.badge > 0) && (
                <span className="px-1.5 py-0.5 rounded-full bg-white text-black text-[10px] font-black">
                  {tab.badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        {/* TAB 1: ORDERS */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-[#10131C] border border-white/10 rounded-2xl p-3.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { id: '', label: 'All' },
                  { id: 'paid', label: 'Paid' },
                  { id: 'pending_cod', label: 'Pending COD' },
                  { id: 'processing', label: 'In Production' },
                  { id: 'shipped', label: 'In Transit' },
                  { id: 'delivered', label: 'Delivered' },
                  { id: 'cancelled', label: 'Cancelled' },
                  { id: 'return_requested', label: 'Returns' },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setStatusFilter(f.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer border ${
                      statusFilter === f.id
                        ? 'bg-white text-black border-white'
                        : 'bg-[#080A0F] text-neutral-300 border-white/10 hover:bg-white/5'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setHideTestOrders(!hideTestOrders)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                    hideTestOrders
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                  }`}
                >
                  {hideTestOrders ? `Real Only (${metrics.excludedTestCount} Test Hidden)` : 'Showing Test Orders'}
                </button>

                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search UUID, Qikink ID, AWB, Phone, City…"
                  className="w-full sm:w-64 bg-[#080A0F] border border-white/15 rounded-xl px-3 py-1.5 text-xs text-white placeholder-neutral-500 outline-none focus:border-[#FF4D24]"
                />
              </div>
            </div>

            {filteredOrders.length === 0 ? (
              <div className="bg-[#10131C] border border-white/10 rounded-2xl p-12 text-center text-xs text-neutral-400">
                No matching orders in current filter.
              </div>
            ) : (
              <div className="space-y-3.5">
                {filteredOrders.map((o) => {
                  const addr = o.shipping_address || {};
                  const customerName = o.shipping_name || addr.name || 'Customer';
                  const phone = String(addr.phone || '').replace(/\D/g, '').slice(-10);
                  const isPartialCod =
                    o.payment_method === 'partial_cod' || Number(o.advance_paid || 0) === 100;
                  const isFullCod = o.payment_method === 'cod';
                  const isCod = isPartialCod || isFullCod;
                  const advPaid = Number(o.advance_paid ?? (isPartialCod ? 100 : 0));
                  const codBal = Number(o.cod_balance ?? (isPartialCod ? Math.max(0, Number(o.total_amount) - 100) : 0));
                  const landedCost = Number(o.estimated_landed_cost || 0);
                  const estOrderProfit = Number(o.total_amount || 0) - landedCost;

                  const fullAddress = [
                    addr.flat || addr.flatHouse,
                    addr.street || addr.areaStreet || addr.line1,
                    addr.landmark ? `(Landmark: ${addr.landmark})` : '',
                    addr.city,
                    addr.state ? `${addr.state} - ${addr.zip || ''}` : addr.zip,
                  ]
                    .filter(Boolean)
                    .join(', ');

                  const courierCopy = `Name: ${customerName}\nPhone: +91 ${phone}\nAddress: ${fullAddress}\nPayment: ${
                    isPartialCod
                      ? `Partial COD (₹${advPaid} Paid Online, Collect ₹${codBal})`
                      : isFullCod
                      ? `COD ₹${o.total_amount}`
                      : 'Prepaid'
                  }`;

                  return (
                    <div
                      key={o.id}
                      className="bg-[#10131C] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-4"
                    >
                      {/* Header Row */}
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-sm font-black text-amber-400">
                            #{o.id.slice(0, 8)}
                          </span>
                          <button
                            onClick={() => copyToClipboard(o.id, 'Order ID')}
                            className="text-[10px] font-bold px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-neutral-300 border border-white/10 cursor-pointer"
                          >
                            Copy UUID
                          </button>
                          <span className="text-[11px] text-neutral-400">
                            {new Date(o.created_at).toLocaleString('en-IN', {
                              timeZone: 'Asia/Kolkata',
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          {o.is_test_order && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-black bg-neutral-700 text-neutral-200">
                              TEST ORDER
                            </span>
                          )}
                          {isPartialCod ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500/15 border border-amber-500/35 text-amber-300">
                              ₹{advPaid} PAID · ₹{codBal} DOORSTEP COD
                            </span>
                          ) : isFullCod ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500/15 border border-amber-500/35 text-amber-300">
                              COD ₹{Number(o.total_amount).toLocaleString('en-IN')}
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
                              PREPAID ONLINE
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${getStatusBadgeClass(
                              o.status
                            )}`}
                          >
                            {o.status.replace('_', ' ')}
                          </span>
                          <span className="text-lg font-black text-white font-mono">
                            ₹{Number(o.total_amount).toLocaleString('en-IN')}
                          </span>
                        </div>
                      </div>

                      {/* Error Alert if Qikink Failed */}
                      {o.fulfillment_error && (
                        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-mono">
                          Qikink Notice: {o.fulfillment_error}
                        </div>
                      )}

                      {/* 2-Column Body: Contact/Economics & Fulfillment/AWB */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                        <div className="bg-[#080A0F] border border-white/10 rounded-xl p-3.5 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] uppercase tracking-wider text-neutral-400 font-bold">
                              Customer &amp; Order Economics
                            </span>
                            <span className="text-[10px] font-mono text-neutral-400">
                              {isCod ? `Collected: ₹${advPaid}` : `Collected: ₹${o.total_amount}`}
                            </span>
                          </div>
                          <p className="text-sm font-black text-white">{customerName}</p>
                          <p className="text-neutral-300">{o.user_email || 'No email'}</p>
                          {phone && (
                            <div className="flex items-center gap-2 pt-0.5 flex-wrap">
                              <span className="font-mono text-neutral-200 font-bold">+91 {phone}</span>
                              <a
                                href={`tel:+91${phone}`}
                                className="px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 text-[10px] font-bold no-underline"
                              >
                                Call
                              </a>
                              <a
                                href={`https://wa.me/91${phone}?text=${encodeURIComponent(
                                  `Namaste ${customerName}! Rare Ember update for Order #${o.id.slice(0, 8)}.`
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold no-underline"
                              >
                                WhatsApp
                              </a>
                            </div>
                          )}
                          <div className="pt-2 border-t border-white/10 flex flex-wrap gap-3 text-[11px] font-mono">
                            <span className="text-neutral-400">
                              Est. Cost (incl. ship): <strong className="text-neutral-200">₹{landedCost}</strong>
                            </span>
                            <span className={estOrderProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                              Est. Margin: <strong>₹{estOrderProfit}</strong>
                            </span>
                          </div>
                        </div>

                        <div className="bg-[#080A0F] border border-white/10 rounded-xl p-3.5 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] uppercase tracking-wider text-neutral-400 font-bold">
                              Address &amp; Qikink Fulfillment
                            </span>
                            <button
                              onClick={() => copyToClipboard(courierCopy, 'Courier Label')}
                              className="text-[10px] font-bold text-amber-400 bg-transparent border-none cursor-pointer hover:underline"
                            >
                              Copy Label
                            </button>
                          </div>
                          <p className="text-neutral-300 leading-relaxed">{fullAddress || 'Address missing'}</p>

                          <div className="pt-2 border-t border-white/10 space-y-1.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-xs font-bold text-emerald-300">
                                Qikink: {o.cj_order_id ? `#${o.cj_order_id}` : 'Not queued'}
                              </span>
                              {o.qikink_status && (
                                <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-mono text-neutral-300">
                                  Hub: {o.qikink_status}
                                </span>
                              )}
                              {o.courier && (
                                <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-[10px] font-bold text-sky-300">
                                  {o.courier}
                                </span>
                              )}
                            </div>

                            {o.tracking_number ? (
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono text-xs text-sky-300 bg-sky-500/10 border border-sky-500/30 px-2 py-0.5 rounded">
                                  AWB: {o.tracking_number}
                                </span>
                                {o.tracking_url && (
                                  <a
                                    href={o.tracking_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[11px] font-bold text-sky-400 underline"
                                  >
                                    Live Tracker ↗
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingAwbOrderId(o.id);
                                    setAwbInputValue(o.tracking_number || '');
                                  }}
                                  className="text-[10px] text-neutral-400 hover:text-white bg-transparent border-none cursor-pointer underline"
                                >
                                  Edit AWB
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] text-neutral-400">
                                  AWB pending courier pickup
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingAwbOrderId(o.id);
                                    setAwbInputValue('');
                                  }}
                                  className="text-[10px] font-bold text-sky-300 bg-sky-500/10 border border-sky-500/30 px-2 py-0.5 rounded cursor-pointer"
                                >
                                  + Set AWB
                                </button>
                              </div>
                            )}

                            {editingAwbOrderId === o.id && (
                              <div className="flex items-center gap-2 pt-1">
                                <input
                                  type="text"
                                  value={awbInputValue}
                                  onChange={(e) => setAwbInputValue(e.target.value)}
                                  placeholder="Enter AWB number…"
                                  className="flex-1 bg-[#10131C] border border-white/20 rounded-lg px-2.5 py-1 text-xs text-white font-mono outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveAwb(o.id, awbInputValue)}
                                  className="px-2.5 py-1 rounded-lg bg-sky-500 text-black text-xs font-black border-none cursor-pointer"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingAwbOrderId(null)}
                                  className="px-2 py-1 text-xs text-neutral-400 bg-transparent border-none cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Ordered Items Strip */}
                      {Array.isArray(o.items) && o.items.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {o.items.map((raw, idx) => {
                            const resolved = resolveItemDetails(raw, Number(o.total_amount) || 0);
                            return (
                              <div
                                key={idx}
                                className="flex items-center gap-3 bg-[#080A0F] p-2.5 rounded-xl border border-white/10"
                              >
                                {resolved.imageUrl ? (
                                  <img
                                    src={resolved.imageUrl}
                                    alt={resolved.title}
                                    className="w-11 h-11 rounded-lg object-cover border border-white/10 shrink-0"
                                  />
                                ) : (
                                  <div className="w-11 h-11 rounded-lg bg-neutral-800 flex items-center justify-center text-xs font-mono text-neutral-400">
                                    RE
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-bold text-white truncate">{resolved.title}</p>
                                  <p className="text-[10px] text-neutral-400 mt-0.5">
                                    {resolved.color} · {resolved.size} · Qty {resolved.qty} · ₹{resolved.price}
                                  </p>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Bottom Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10">
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={o.status}
                            onChange={(e) => updateOrderStatus(o.id, e.target.value)}
                            disabled={updatingId === o.id}
                            className="bg-[#080A0F] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white outline-none cursor-pointer"
                          >
                            <option value="pending">Pending</option>
                            <option value="pending_cod">Pending COD</option>
                            <option value="paid">Paid</option>
                            <option value="processing">In Production</option>
                            <option value="shipped">In Transit</option>
                            <option value="delivered">Delivered</option>
                            <option value="cancelled">Cancelled</option>
                            <option value="return_requested">Return Requested</option>
                            <option value="refunded">Refunded</option>
                          </select>

                          {o.cj_order_id && /^\d{5,20}$/.test(o.cj_order_id) ? (
                            <button
                              onClick={() => handleOrderAction(o.id, 'sync_qikink', 'Qikink synced.')}
                              disabled={updatingId === o.id}
                              className="px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              ↻ Sync Qikink
                            </button>
                          ) : (
                            <button
                              onClick={() => handleOrderAction(o.id, 'fulfill_qikink', 'Dispatched to Qikink.')}
                              disabled={updatingId === o.id || o.status === 'cancelled'}
                              className="px-3 py-1.5 rounded-lg bg-[#FF4D24]/15 hover:bg-[#FF4D24]/25 border border-[#FF4D24]/35 text-[#FF7A59] text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              🏭 Dispatch Qikink
                            </button>
                          )}

                          <button
                            onClick={() =>
                              handleOrderAction(
                                o.id,
                                'send_confirmation',
                                `Confirmation email resent for #${o.id.slice(0, 8)}.`
                              )
                            }
                            disabled={updatingId === o.id}
                            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-neutral-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            ✉️ Resend Confirm
                          </button>

                          <button
                            onClick={() =>
                              handleOrderAction(
                                o.id,
                                'send_invoice',
                                `Tax Invoice emailed for #${o.id.slice(0, 8)}.`
                              )
                            }
                            disabled={updatingId === o.id}
                            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-neutral-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            🧾 Tax Invoice
                          </button>
                        </div>

                        <button
                          onClick={() => handleDeleteOrder(o.id)}
                          disabled={updatingId === o.id}
                          className="px-2.5 py-1.5 rounded-lg text-neutral-400 hover:text-rose-400 hover:bg-rose-500/10 text-xs font-bold border-none bg-transparent cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: RETURNS & CREDITS */}
        {activeTab === 'returns' && (
          <div className="space-y-3.5">
            {claims.length === 0 ? (
              <div className="bg-[#10131C] border border-white/10 rounded-2xl p-12 text-center text-xs text-neutral-400">
                No customer return or replacement claims recorded yet.
              </div>
            ) : (
              claims.map((c, idx) => {
                const claimKey = c.claim_id || c.id || String(idx);
                return (
                  <div
                    key={claimKey}
                    className="bg-[#10131C] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-sm font-black text-amber-400">
                          #{c.claim_id || claimKey}
                        </span>
                        <span className="text-xs text-neutral-400 font-mono">
                          Order #{String(c.order_id || '').slice(0, 8)}
                        </span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-white/10 text-white">
                        {c.status || 'pending'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <span className="text-[10px] text-neutral-400 uppercase block">Contact</span>
                        <span className="text-white font-semibold">{c.contact || '—'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-neutral-400 uppercase block">Reason &amp; Preference</span>
                        <span className="text-neutral-200">{c.reason || '—'} · {c.preference || '—'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-neutral-400 uppercase block">Credit / Voucher</span>
                        <span className="font-mono text-emerald-400 font-bold">
                          {c.voucher_code ? `${c.voucher_code} (₹${c.credit_amount || 0})` : `₹${c.credit_amount || 0} pending`}
                        </span>
                      </div>
                    </div>

                    {c.notes && (
                      <p className="text-xs text-neutral-300 bg-[#080A0F] border border-white/10 rounded-xl p-3">
                        {c.notes}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        onClick={() => handleReturnAction(c, 'release_credit')}
                        disabled={updatingId === (c.claim_id || c.order_id)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold border-none cursor-pointer"
                      >
                        Release 100% Store Credit
                      </button>
                      <button
                        onClick={() => handleReturnAction(c, 'approve_exchange')}
                        disabled={updatingId === (c.claim_id || c.order_id)}
                        className="px-3 py-1.5 rounded-lg bg-sky-500/20 border border-sky-500/40 text-sky-300 text-xs font-bold cursor-pointer"
                      >
                        Approve Replacement
                      </button>
                      <button
                        onClick={() => handleReturnAction(c, 'reject')}
                        disabled={updatingId === (c.claim_id || c.order_id)}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-bold cursor-pointer"
                      >
                        Reject Claim
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 3: SUPPORT */}
        {activeTab === 'tickets' && (
          <div className="space-y-4">
            <div className="flex items-center gap-1.5 flex-wrap bg-[#10131C] border border-white/10 rounded-2xl p-3">
              {[
                { id: 'all', label: `All (${tickets.length})` },
                { id: 'open', label: `Open (${tickets.filter((t) => !t.status || t.status === 'open').length})` },
                { id: 'in_progress', label: `In Progress (${tickets.filter((t) => t.status === 'in_progress').length})` },
                { id: 'resolved', label: `Resolved (${tickets.filter((t) => t.status === 'resolved').length})` },
                { id: 'callbacks', label: 'Callbacks' },
              ].map((tf) => (
                <button
                  key={tf.id}
                  onClick={() => setTicketFilter(tf.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer border ${
                    ticketFilter === tf.id
                      ? 'bg-white text-black border-white'
                      : 'bg-[#080A0F] text-neutral-300 border-white/10'
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>

            {filteredTickets.map((t) => {
              const phone = String(t.phone || '').replace(/\D/g, '').slice(-10);
              return (
                <div key={t.id} className="bg-[#10131C] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-black text-amber-400">#{t.id}</span>
                      <span className="text-xs text-neutral-400">{t.category}</span>
                      {t.order_id && <span className="text-xs text-neutral-300 font-mono">Order #{t.order_id}</span>}
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-white/10 text-white">
                      {t.status || 'open'}
                    </span>
                  </div>
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-white">{t.name} · {t.email} · {phone ? `+91 ${phone}` : ''}</p>
                    <p className="font-semibold text-neutral-200">{t.subject}</p>
                    <p className="text-neutral-300 bg-[#080A0F] border border-white/10 p-3 rounded-xl">{t.message}</p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {phone && (
                        <a
                          href={`https://wa.me/91${phone}?text=${encodeURIComponent(`Hi ${t.name}, Rare Ember support regarding #${t.id}:`)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold no-underline"
                        >
                          WhatsApp
                        </a>
                      )}
                      {t.status !== 'resolved' ? (
                        <button
                          onClick={() => handleUpdateTicketStatus(t.id, 'resolved')}
                          className="px-3 py-1.5 rounded-lg bg-white/10 text-white text-xs font-bold border-none cursor-pointer"
                        >
                          Mark Resolved
                        </button>
                      ) : (
                        <button
                          onClick={() => handleUpdateTicketStatus(t.id, 'open')}
                          className="px-3 py-1.5 rounded-lg bg-white/5 text-neutral-300 text-xs font-bold border border-white/10 cursor-pointer"
                        >
                          Reopen
                        </button>
                      )}
                    </div>
                    <button
                      onClick={() => handleDeleteTicket(t.id)}
                      className="text-xs text-neutral-500 hover:text-rose-400 bg-transparent border-none cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 4: CRM */}
        {activeTab === 'customers' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 bg-[#10131C] border border-white/10 rounded-2xl p-3.5">
              <span className="text-xs font-bold text-neutral-300">
                Active Customers ({customers.length}, excl. cancelled &amp; test)
              </span>
              <input
                type="text"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search customer, email, phone, city…"
                className="w-64 bg-[#080A0F] border border-white/15 rounded-xl px-3 py-1.5 text-xs text-white outline-none"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredCustomers.map((c, idx) => (
                <div key={idx} className="bg-[#10131C] border border-white/10 rounded-2xl p-4 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-black text-white text-sm">{c.name}</p>
                      <p className="text-neutral-400">{c.email}</p>
                    </div>
                    <div className="text-right font-mono">
                      <p className="font-black text-amber-400">₹{c.totalSpend.toLocaleString('en-IN')}</p>
                      <p className="text-[10px] text-neutral-400">{c.orderCount} order(s)</p>
                    </div>
                  </div>
                  <p className="text-neutral-300">
                    {[c.address?.city, c.address?.state, c.address?.zip].filter(Boolean).join(', ') || 'India'}
                  </p>
                  {c.phone && (
                    <a
                      href={`https://wa.me/91${c.phone}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block px-3 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold no-underline"
                    >
                      WhatsApp +91 {c.phone}
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 5: LIVE CATALOG & MARGINS */}
        {activeTab === 'drops' && (
          <div className="space-y-4">
            <div className="bg-[#10131C] border border-white/10 rounded-2xl p-4 flex items-center justify-between flex-wrap gap-2">
              <div>
                <h2 className="text-sm font-black text-white">Live Storefront Catalog ({liveProducts.length} Drops)</h2>
                <p className="text-xs text-neutral-400">
                  Real Qikink garment+print cost + ₹100 domestic shipping + 2.36% Razorpay fee (pre &amp; post 5% GST).
                </p>
              </div>
              <Link
                href="/admin"
                className="px-3.5 py-2 rounded-xl bg-[#FF4D24] text-white text-xs font-black no-underline"
              >
                Open Catalog Studio ↗
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {liveProducts.map((p) => {
                const ship = p.shippingCost ?? 100;
                const pgFee = p.paymentGatewayFee ?? Math.round(p.price * 0.0236);
                const landed = p.landedCost ?? Math.round((p.baseCost + ship) * 100) / 100;
                const preGst = p.netProfitPreGst ?? Math.round((p.price - landed - pgFee) * 100) / 100;
                const preGstPct = p.netMarginPreGstPct ?? (p.price > 0 ? Math.round((preGst / p.price) * 100) : 0);
                const postGst = p.netProfitPostGst ?? Math.round((preGst - (p.price * 5) / 105) * 100) / 100;
                const postGstPct = p.netMarginPostGstPct ?? (p.price > 0 ? Math.round((postGst / p.price) * 100) : 0);
                const hasRange = Boolean(p.maxBaseCost && p.maxBaseCost > p.baseCost + 1);

                return (
                  <div
                    key={p.id}
                    className="bg-[#10131C] border border-white/10 rounded-2xl p-4 space-y-3 flex flex-col justify-between text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={p.image_url}
                        alt={p.title}
                        className="w-14 h-14 rounded-xl object-cover border border-white/10 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="font-mono text-[10px] text-amber-400">
                          #{p.qikinkClientProductId || p.qikinkSkuPrefix}
                        </p>
                        <p className="font-bold text-white truncate" title={p.title}>
                          {p.title}
                        </p>
                        <p className="font-mono font-black text-white mt-0.5">₹{p.price}</p>
                      </div>
                    </div>
                    <div className="bg-[#080A0F] border border-white/10 rounded-xl p-2.5 space-y-1 font-mono text-[11px]">
                      <div className="flex justify-between text-neutral-400">
                        <span>Qikink Print+Blank:</span>
                        <span className="text-neutral-200">
                          ₹{Math.round(p.baseCost)}{hasRange ? `–${Math.round(p.maxBaseCost!)}` : ''}
                        </span>
                      </div>
                      <div className="flex justify-between text-neutral-400">
                        <span>+ ₹{ship} Ship + ₹{Math.round(pgFee)} PG:</span>
                        <span className="text-neutral-200">₹{Math.round(landed + pgFee)}</span>
                      </div>
                      <div className="flex justify-between font-bold text-emerald-400 pt-1 border-t border-white/10">
                        <span>Net (Pre-GST):</span>
                        <span>₹{Math.round(preGst)} ({preGstPct}%)</span>
                      </div>
                      <div className="flex justify-between text-[10px] text-neutral-400">
                        <span>After 5% Out-GST:</span>
                        <span className={postGst >= 0 ? 'text-neutral-300' : 'text-rose-400'}>
                          ₹{Math.round(postGst)} ({postGstPct}%)
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          p.active ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {p.active ? 'LIVE' : 'PAUSED'}
                      </span>
                      <Link href={`/product/${p.slug || p.id}`} target="_blank" className="text-sky-400 hover:underline">
                        View ↗
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 6: LIVE SYSTEM HEALTH */}
        {activeTab === 'health' && (
          <div className="bg-[#10131C] border border-white/10 rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h2 className="text-base font-black text-white">Live Infrastructure Probes</h2>
                <p className="text-xs text-neutral-400">
                  Real server-side status checks executed against your configured keys &amp; APIs.
                </p>
              </div>
              <button
                onClick={() => void loadAll({ includeHealth: true })}
                disabled={loading}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold border-none cursor-pointer"
              >
                {loading ? 'Probing…' : 'Run Live Check'}
              </button>
            </div>

            {health && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
                <div className="bg-[#080A0F] border border-white/10 rounded-xl p-4 space-y-1.5">
                  <p className="font-black text-white">Supabase Service Role</p>
                  <p className={health.supabase.ok ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    {health.supabase.ok ? '● Connected & Querying' : '● Disconnected'}
                  </p>
                </div>

                <div className="bg-[#080A0F] border border-white/10 rounded-xl p-4 space-y-1.5">
                  <p className="font-black text-white">Qikink Live Auth ({health.qikink.clientId})</p>
                  <p className={health.qikink.ok ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    {health.qikink.ok ? '● Authenticated (OAuth OK)' : `● Failed: ${health.qikink.reason}`}
                  </p>
                  <p className="text-neutral-400 font-mono text-[11px]">{health.qikink.apiUrl}</p>
                </div>

                <div className="bg-[#080A0F] border border-white/10 rounded-xl p-4 space-y-1.5">
                  <p className="font-black text-white">Resend Email Sender</p>
                  <p className={health.resend.ok ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                    {health.resend.ok ? '● Custom Domain Active' : '● Using Sandbox / Missing Key'}
                  </p>
                  <p className="text-neutral-400 font-mono text-[11px] truncate">{health.resend.fromEmail}</p>
                </div>

                <div className="bg-[#080A0F] border border-white/10 rounded-xl p-4 space-y-1.5">
                  <p className="font-black text-white">Razorpay Checkout &amp; Webhooks</p>
                  <p className={health.razorpay.ok ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    {health.razorpay.ok ? '● Live Keys Configured' : '● Missing Keys'}
                  </p>
                  <p className="text-neutral-400 text-[11px]">
                    Webhook Secret: {health.razorpay.webhookConfigured ? 'Armed' : 'Missing'}
                  </p>
                </div>

                <div className="bg-[#080A0F] border border-white/10 rounded-xl p-4 space-y-1.5">
                  <p className="font-black text-white">Telegram Order Alerts</p>
                  <p className={health.telegram.ok ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    {health.telegram.ok ? '● Armed & Enabled' : '● Disabled / Unconfigured'}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

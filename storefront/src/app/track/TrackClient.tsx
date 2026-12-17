'use client';

import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { ChapterHeading } from '@/components/ui/Story';
import { products, cleanBrandTitle } from '@/lib/data/products';
import { useGeo } from '@/context/GeoContext';
import { getGstDeclarationText, getReceiptDocumentTitle, isGstRegistered } from '@/lib/billing';

interface OrderItem {
  id: string;
  qty: number;
  title?: string;
  price?: number;
  imageUrl?: string;
  size?: string;
  color?: string;
  selectedStyle?: string;
}

interface Order {
  id: string;
  email: string;
  user_email?: string;
  items: OrderItem[];
  subtotal: number;
  shipping: number;
  total: number;
  advance_paid?: number | null;
  cod_balance?: number | null;
  status: string;
  payment_method?: string;
  shipping_name?: string | null;
  shipping_address?: {
    city?: string | null;
    state?: string | null;
    zip?: string | null;
    country?: string | null;
    line1?: string | null;
    advance_paid?: number | null;
    cod_balance?: number | null;
  } | null;
  cj_order_id?: string | null;
  courier?: string | null;
  qikink_status?: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  created_at: string;
}

function getStatusDetails(status: string, paymentMethod?: string, courier?: string | null) {
  const s = (status || 'pending').toLowerCase();
  const isPartialCod = paymentMethod === 'partial_cod' || s === 'partial_paid_cod_pending';
  const isCod = isPartialCod || s.includes('cod') || paymentMethod === 'cod';
  const courierLabel = courier || 'Express Air';

  if (s === 'cancelled') {
    return {
      label: 'Order Cancelled',
      badgeBg: 'bg-rose-500/10 text-rose-800 border-rose-500/30',
      stepIndex: -1,
      isTerminalClosed: true,
      stageOneTitle: 'Order Cancelled',
      stageOneDesc: 'This order has been cancelled and removed from the active production queue.',
      icon: '✕',
    };
  }
  if (s === 'refunded' || s === 'returned') {
    return {
      label: s === 'refunded' ? 'Refund / Store Credit Issued' : 'Returned to Warehouse',
      badgeBg: 'bg-neutral-500/15 text-neutral-800 border-neutral-500/30',
      stepIndex: -1,
      isTerminalClosed: true,
      stageOneTitle: s === 'refunded' ? 'Refund Processed' : 'Return Completed',
      stageOneDesc: 'Your return/refund adjustment has been processed.',
      icon: '↩',
    };
  }
  if (s === 'return_requested') {
    return {
      label: 'Return / Exchange Requested',
      badgeBg: 'bg-amber-500/15 text-amber-900 border-amber-500/30',
      stepIndex: 3,
      isTerminalClosed: false,
      stageOneTitle: isCod ? 'Order Confirmed' : 'Payment Confirmed',
      stageOneDesc: 'Order delivered; return/exchange review in progress.',
      icon: '↺',
    };
  }

  if (s === 'partial_paid_cod_pending' || (s === 'paid' && paymentMethod === 'partial_cod')) {
    return {
      label: 'Partial COD Booked (₹100 Paid)',
      badgeBg: 'bg-amber-500/15 text-amber-900 border-amber-500/30',
      stepIndex: 0,
      isTerminalClosed: false,
      stageOneTitle: '₹100 Advance Confirmed',
      stageOneDesc: 'Booking advance received via UPI. Factory queued & doorstep COD balance recorded.',
      icon: '•',
    };
  }

  if (s === 'pending_cod') {
    return {
      label: 'Cash on Delivery Confirmed',
      badgeBg: 'bg-amber-500/10 text-amber-900 border-amber-500/20',
      stepIndex: 0,
      isTerminalClosed: false,
      stageOneTitle: 'Order Confirmed',
      stageOneDesc: 'Cash on Delivery verified. Warehouse preparing dispatch.',
      icon: '•',
    };
  }
  if (s === 'paid') {
    return {
      label: 'Payment Verified',
      badgeBg: 'bg-emerald-500/10 text-emerald-800 border-emerald-500/20',
      stepIndex: 0,
      isTerminalClosed: false,
      stageOneTitle: 'Payment Confirmed',
      stageOneDesc: 'Payment secured and verified. Warehouse notified.',
      icon: '•',
    };
  }
  if (s === 'processing' || s === 'fulfilled') {
    return {
      label: 'In Production & Quality Check',
      badgeBg: 'bg-indigo-500/10 text-indigo-900 border-indigo-500/20',
      stepIndex: 1,
      isTerminalClosed: false,
      stageOneTitle: isPartialCod ? '₹100 Advance Paid' : isCod ? 'Order Confirmed' : 'Payment Confirmed',
      stageOneDesc: isPartialCod
        ? '₹100 advance secured; remaining balance payable via Cash/UPI on delivery.'
        : isCod
        ? 'COD order placed & verified.'
        : 'Prepaid transaction verified.',
      icon: '•',
    };
  }
  if (s === 'shipped' || s === 'in transit') {
    return {
      label: `Dispatched (${courierLabel})`,
      badgeBg: 'bg-purple-500/10 text-purple-900 border-purple-500/20',
      stepIndex: 2,
      isTerminalClosed: false,
      stageOneTitle: isPartialCod ? '₹100 Advance Paid' : isCod ? 'Order Confirmed' : 'Payment Confirmed',
      stageOneDesc: isPartialCod ? '₹100 advance secured via UPI.' : isCod ? 'COD order placed.' : 'Prepaid transaction verified.',
      icon: '•',
    };
  }
  if (s === 'delivered') {
    return {
      label: 'Delivered to Destination',
      badgeBg: 'bg-emerald-500/10 text-emerald-800 border-emerald-500/20',
      stepIndex: 3,
      isTerminalClosed: false,
      stageOneTitle: isPartialCod ? '₹100 Advance Paid' : isCod ? 'Order Confirmed' : 'Payment Confirmed',
      stageOneDesc: isPartialCod ? '₹100 advance + doorstep balance settled.' : isCod ? 'COD order placed.' : 'Prepaid transaction verified.',
      icon: '•',
    };
  }
  return {
    label: isCod ? 'COD Order Placed' : 'Order Registered',
    badgeBg: 'bg-neutral-500/10 text-neutral-800 border-neutral-500/20',
    stepIndex: 0,
    isTerminalClosed: false,
    stageOneTitle: isPartialCod ? 'Awaiting ₹100 Advance' : isCod ? 'Order Confirmed (COD)' : 'Order Received',
    stageOneDesc: 'Order registered in system. Preparing warehouse dispatch queue.',
    icon: '•',
  };
}

function getEstimatedDeliveryDate(createdAt: string): string {
  const d = new Date(createdAt);
  const baseTime = isNaN(d.getTime()) ? Date.now() : d.getTime();
  const minDate = new Date(baseTime + 5 * 86400000);
  const maxDate = new Date(baseTime + 8 * 86400000);
  const fmt = (dt: Date) => `${dt.getDate()}-${dt.toLocaleString('en-IN', { month: 'short' })}`;
  return `Est. Delivery: ${fmt(minDate)} – ${fmt(maxDate)}`;
}

export function TrackClient() {
  const { formatPrice: geoFormatPrice } = useGeo();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState('');
  const [orderId, setOrderId] = useState('');
  const [looked, setLooked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showSearchForm, setShowSearchForm] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedInvoiceOrder, setSelectedInvoiceOrder] = useState<Order | null>(null);
  const [emailingInvoice, setEmailingInvoice] = useState(false);
  const [emailInvoiceSuccess, setEmailInvoiceSuccess] = useState<string | null>(null);

  const handleEmailInvoice = async (targetOrder: Order) => {
    setEmailingInvoice(true);
    setEmailInvoiceSuccess(null);
    try {
      const recipientEmail = email.trim().toLowerCase() || targetOrder.email;
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'email_invoice',
          orderId: targetOrder.id,
          email: recipientEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.ok === false) throw new Error(data.error || 'Failed to email invoice');
      setEmailInvoiceSuccess(`✅ ${getReceiptDocumentTitle()} dispatched to your email!`);
      setTimeout(() => setEmailInvoiceSuccess(null), 6000);
    } catch (err: any) {
      setEmailInvoiceSuccess(err?.message || 'Invoice email dispatch failed');
      setTimeout(() => setEmailInvoiceSuccess(null), 5000);
    } finally {
      setEmailingInvoice(false);
    }
  };

  const executeLookup = async (targetEmail: string, targetOrderId: string) => {
    setErrorMessage(null);
    const cleanEmail = targetEmail.trim();
    const cleanOrderId = targetOrderId.trim();

    if (!cleanEmail && !cleanOrderId) {
      setLooked(true);
      setErrorMessage('Please enter both your Order ID and registered Email address.');
      setOrders([]);
      return;
    }

    if (!cleanOrderId || !cleanEmail.includes('@')) {
      setLooked(true);
      setErrorMessage('Security verification: Please enter BOTH your Order ID and registered Email address to view tracking milestones.');
      setOrders([]);
      return;
    }

    setLoading(true);
    setLooked(true);
    try {
      const params = new URLSearchParams();
      params.set('email', cleanEmail);
      params.set('orderId', cleanOrderId);
      const res = await fetch(`/api/orders?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setOrders([]);
        setErrorMessage(data.error || 'Unable to locate order tracking details.');
      } else {
        const found = data.orders ?? [];
        setOrders(found);
        if (found.length > 0) {
          setShowSearchForm(false);
        } else {
          setErrorMessage('No matching order found for this Order ID and Email.');
        }
      }
    } catch {
      setOrders([]);
      setErrorMessage('Network error while looking up order. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const qEmail = searchParams.get('email');
    const qOrder = searchParams.get('orderId') || searchParams.get('order_id') || searchParams.get('awb') || searchParams.get('tracking_number');
    if (qEmail || qOrder) {
      if (qEmail) setEmail(qEmail);
      if (qOrder) setOrderId(qOrder);
      executeLookup(qEmail || '', qOrder || '');
    } else {
      setShowSearchForm(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleManualLookup = () => {
    executeLookup(email, orderId);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(text);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <main className="page-top re-theme-page min-h-screen bg-[#FFFBF5] text-[#161311] py-8 md:py-12 transition-colors duration-200">
      {/* Print-only stylesheet */}
      <style jsx global>{`
        @media print {
          body {
            background: white !important;
            color: black !important;
          }
          header, footer, nav, button, .no-print {
            display: none !important;
          }
          main {
            padding: 0 !important;
            margin: 0 !important;
          }
          .tax-invoice-modal-backdrop {
            position: static !important;
            background: transparent !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          .tax-invoice-sheet {
            box-shadow: none !important;
            border: 2px solid #111 !important;
            border-radius: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            padding: 24px !important;
            margin: 0 !important;
          }
        }
      `}</style>

      <div className="max-w-3xl mx-auto px-4 md:px-6">
        <div className="mb-8 no-print">
          <span className="font-mono text-xs uppercase tracking-widest text-[#FF4D24] block mb-2">
            Logistics & Status
          </span>
          <h1 className="text-3xl md:text-5xl font-black tracking-tight text-[#12100E]">
            Real-Time Order Tracking
          </h1>
          <p className="text-neutral-500 text-sm mt-2">
            Door-to-door courier tracking with live manufacturing milestones, carrier AWB, and doorstep dispatch updates.
          </p>
        </div>

        {/* Collapsible Search Card or Compact Banner */}
        {orders.length > 0 && !showSearchForm ? (
          <div className="no-print mb-8 p-4 rounded-2xl bg-white border border-black/[0.06] flex items-center justify-between gap-3 shadow-sm">
            <div className="flex items-center gap-2.5 text-xs text-neutral-600">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>
                Tracking active order for <strong className="text-neutral-900">{email}</strong>
              </span>
            </div>
            <button
              onClick={() => setShowSearchForm(true)}
              className="text-xs font-bold text-[#FF4D24] hover:underline bg-transparent border-none cursor-pointer flex items-center gap-1"
            >
              <span>Track Another Order</span>
            </button>
          </div>
        ) : (
          <div className="no-print rounded-[1.75rem] bg-white border border-black/[0.06] p-6 shadow-[0_4px_24px_rgba(0,0,0,0.04)] mb-8">
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleManualLookup()}
                placeholder="Order ID (e.g. #2ebc9526, order_..., INV-RE-...)"
                className="flex-1 px-4 py-3.5 text-sm rounded-full border border-black/10 bg-neutral-50/50 text-neutral-900 outline-none focus:border-[#FF4D24] focus:bg-white focus:ring-2 focus:ring-[#FF4D24]/10 transition-all font-mono"
              />
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleManualLookup()}
                placeholder="Registered Email (you@email.com)"
                className="flex-1 px-4 py-3.5 text-sm rounded-full border border-black/10 bg-neutral-50/50 text-neutral-900 outline-none focus:border-[#FF4D24] focus:bg-white focus:ring-2 focus:ring-[#FF4D24]/10 transition-all"
              />
              <button
                onClick={handleManualLookup}
                disabled={loading}
                className="px-6 py-3.5 rounded-full font-black text-xs uppercase tracking-wider text-white bg-[#1d1d1f] hover:bg-black active:scale-95 transition-all cursor-pointer border-none shadow-md disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {loading ? 'Searching…' : 'Track Order →'}
              </button>
            </div>
          </div>
        )}

        {/* Results Section */}
        {loading ? (
          <div className="rounded-2xl bg-white border border-black/[0.08] p-10 text-center shadow-sm flex flex-col items-center gap-3">
            <div className="w-7 h-7 rounded-full border-2 border-neutral-200 border-t-[#FF4D24] animate-spin" />
            <p className="text-xs font-bold text-neutral-600 uppercase tracking-wider font-mono">
              Syncing live fulfillment &amp; courier status…
            </p>
          </div>
        ) : looked && (
          <div>
            {errorMessage ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold mb-6 flex items-center gap-2">
                <span>Notice:</span> {errorMessage}
              </div>
            ) : orders.length === 0 ? (
              <div className="rounded-2xl bg-white border border-black/[0.08] p-8 text-center shadow-sm">
                <span className="font-mono text-xs uppercase tracking-wider text-neutral-400 block mb-2">00 / NOT FOUND</span>
                <h3 className="font-bold text-base text-neutral-900 mb-1">No orders located</h3>
                <p className="text-xs text-neutral-500 max-w-sm mx-auto mb-5">
                  We couldn&apos;t find an order matching <span className="font-bold text-neutral-800">{orderId}</span> and <span className="font-bold text-neutral-800">{email}</span>. Double-check your confirmation receipt or try searching by email.
                </p>
                <Link
                  href="/shop"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1d1d1f] text-white text-xs font-bold no-underline hover:bg-black transition-all"
                >
                  Explore Catalog →
                </Link>
              </div>
            ) : (
              <div className="flex flex-col gap-6">
                {orders.map((o) => {
                  const meta = getStatusDetails(o.status, o.payment_method, o.courier);
                  const isPartialCod =
                    o.payment_method === 'partial_cod' ||
                    Number(o.advance_paid ?? o.shipping_address?.advance_paid ?? 0) === 100;
                  const isFullCod = o.status.toLowerCase() === 'pending_cod' || o.payment_method === 'cod';
                  const isCod = isPartialCod || isFullCod;
                  const advancePaidAmount = isPartialCod
                    ? Number(o.advance_paid ?? o.shipping_address?.advance_paid ?? 100)
                    : isFullCod
                    ? 0
                    : o.total;
                  const doorstepDueAmount = isPartialCod
                    ? Number(o.cod_balance ?? o.shipping_address?.cod_balance ?? Math.max(0, o.total - advancePaidAmount))
                    : isFullCod
                    ? o.total
                    : 0;
                  const estimatedDelivery = getEstimatedDeliveryDate(o.created_at);

                  const timeline = [
                    {
                      title: meta.stageOneTitle,
                      desc: isPartialCod
                        ? `₹${advancePaidAmount} UPI advance verified. ₹${doorstepDueAmount.toLocaleString('en-IN')} COD due on delivery.`
                        : isFullCod
                        ? 'Cash on Delivery verified & queued on factory ledger.'
                        : 'Prepaid transaction verified & confirmed.',
                      label: 'Verified',
                    },
                    {
                      title: 'In Production & Quality Check',
                      desc: 'Garment pulled at hub, custom graphic printed & dual QA inspected.',
                      label: 'Printing & QA',
                    },
                    {
                      title: 'Dispatched with Courier',
                      desc: `Packed in tamper-proof mailer. Handed to ${o.courier || 'BlueDart / Delhivery Air Express'}.`,
                      label: 'Air Transit',
                    },
                    {
                      title: 'Delivered to Doorstep',
                      desc: 'Handed over at doorstep. 7-Day Defect & Misprint Protection active.',
                      label: 'Doorstep',
                    },
                  ];

                  const totalItems = o.items && o.items.length > 0
                    ? o.items.reduce((acc, curr) => acc + (Number(curr.qty) || 1), 0)
                    : 1;

                  // Real carrier AWB resolution (ignore placeholder factory IDs & blank ?awb= URLs)
                  const trackingNum = (o.tracking_number || '').trim();
                  const cjOrderId = (o.cj_order_id || '').trim();
                  const isPlaceholderAwb =
                    !trackingNum ||
                    (cjOrderId &&
                      (trackingNum === cjOrderId || trackingNum.toUpperCase() === `BD-${cjOrderId.toUpperCase()}`));
                  const rawAwb = isPlaceholderAwb ? '' : trackingNum.replace(/^(BD|DL)-/i, '').trim();
                  const isExplicitBlueDart = trackingNum.toUpperCase().startsWith('BD-') || String(o.courier || '').toLowerCase().includes('blue');
                  const isDelhivery = !isExplicitBlueDart;

                  const destCity = o.shipping_address?.city || 'India';
                  const destZip = o.shipping_address?.zip || '';

                  const rawUrl = (o.tracking_url || '').trim();
                  const hasValidTrackingUrl = Boolean(rawUrl && !rawUrl.endsWith('?awb=') && !rawUrl.endsWith('awb='));
                  const primaryCourierUrl = rawAwb
                    ? hasValidTrackingUrl
                      ? rawUrl
                      : isExplicitBlueDart
                      ? `https://www.bluedart.com/tracking?trackRef=${encodeURIComponent(rawAwb)}`
                      : `https://courierupdates.com/?awb=${encodeURIComponent(rawAwb)}`
                    : '';

                  const carrierName = o.courier || (isDelhivery ? 'Delhivery Air' : 'Blue Dart Express');

                  return (
                    <div
                      key={o.id}
                      className="print-clean rounded-[2rem] bg-white border border-black/[0.06] p-6 md:p-8 shadow-[0_4px_30px_rgba(0,0,0,0.04)]"
                    >
                      {/* Top Header of Card */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-black/[0.06]">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="text-base md:text-lg font-black text-neutral-900 tracking-tight font-mono">
                              Order #{o.id}
                            </h2>
                            <button
                              onClick={() => copyToClipboard(o.id)}
                              className="no-print px-2.5 py-1 rounded-full bg-neutral-100 hover:bg-neutral-200 text-[11px] text-neutral-800 font-bold border border-black/10 cursor-pointer font-sans transition-all inline-flex items-center gap-1"
                              title="Copy Exact Order ID"
                            >
                              {copiedId === o.id ? '✓ Copied' : '📋 Copy Order ID'}
                            </button>
                            <span className="no-print text-neutral-300">•</span>
                            <button
                              type="button"
                              onClick={() => setSelectedInvoiceOrder(o)}
                              className="no-print px-2.5 py-1 rounded-full bg-neutral-100 hover:bg-neutral-200 text-[11px] text-neutral-800 font-bold border border-black/5 cursor-pointer inline-flex items-center gap-1 font-sans transition-all"
                              title={`View & Download ${getReceiptDocumentTitle()}`}
                            >
                              <span>{isGstRegistered() ? 'View Tax Invoice' : 'View Receipt'}</span>
                            </button>
                          </div>
                          <p className="text-xs text-neutral-400 mt-1">
                            Placed on {new Date(o.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })} • {totalItems} item{totalItems === 1 ? '' : 's'} • {geoFormatPrice(o.total)}
                          </p>
                        </div>

                        {/* Status Badge */}
                        <div className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold border ${meta.badgeBg}`}>
                          <span className="w-2 h-2 rounded-full bg-current animate-pulse" />
                          <span>{meta.label}</span>
                        </div>
                      </div>

                      {/* Estimated Delivery Highlight Banner or Cancellation Notice */}
                      {meta.isTerminalClosed ? (
                        <div className="mt-5 p-4 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-[10px] font-bold text-rose-700 uppercase tracking-wider font-mono">
                              {meta.label}
                            </p>
                            <p className="text-sm font-bold text-rose-950 mt-0.5">
                              {o.status.toLowerCase() === 'cancelled'
                                ? 'This order has been cancelled in our fulfillment system. Any paid advance/amount eligible for refund is processed per policy or reach out to support.'
                                : 'Return/refund finalized for this order.'}
                            </p>
                          </div>
                          {cjOrderId && (
                            <span className="text-[11px] font-mono font-bold text-rose-800 bg-white border border-rose-200 px-3 py-1 rounded-full">
                              Hub Ref: #{cjOrderId}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="mt-5 p-4 rounded-xl bg-neutral-50 border border-black/[0.08] flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-[#12100E] text-white flex items-center justify-center text-[10px] font-mono font-bold shrink-0">
                              ETA
                            </div>
                            <div>
                              <p className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider font-mono">
                                Estimated Doorstep Delivery
                              </p>
                              <p className="text-sm font-extrabold text-neutral-900">
                                {estimatedDelivery}{' '}
                                <span className="text-xs font-normal text-neutral-500">(Domestic Express)</span>
                              </p>
                            </div>
                          </div>
                          <div className="text-[11px] font-bold text-neutral-800 bg-white border border-black/[0.08] px-3 py-1 rounded-full font-mono">
                            {isPartialCod
                              ? `₹${advancePaidAmount} Paid • ₹${doorstepDueAmount.toLocaleString('en-IN')} COD on Delivery`
                              : isFullCod
                              ? 'COD — Cash / UPI on Delivery'
                              : 'Prepaid & Insured'}
                          </div>
                        </div>
                      )}

                      {/* Connected Fulfillment Stepper (Responsive) */}
                      {!meta.isTerminalClosed && (
                      <div className="pt-7">
                        <div className="flex items-center justify-between mb-4">
                          <p className="text-[11px] font-mono uppercase tracking-wider text-neutral-400">
                            Fulfillment Journey
                          </p>
                          <span className="text-[11px] font-mono font-semibold text-neutral-400">
                            Stage {meta.stepIndex + 1} of 4
                          </span>
                        </div>

                        {/* Progress Line Bar (Desktop/Tablet) */}
                        <div className="relative mb-6 hidden sm:block">
                          <div className="absolute top-1/2 left-0 right-0 h-1 bg-neutral-200/80 -translate-y-1/2 rounded-full z-0" />
                          <div
                            className="absolute top-1/2 left-0 h-1 bg-[#FF4D24] -translate-y-1/2 rounded-full transition-all duration-700 z-0"
                            style={{
                              width: `${Math.min(100, (meta.stepIndex / 3) * 100)}%`,
                            }}
                          />
                          <div className="relative z-10 flex justify-between">
                            {timeline.map((step, idx) => {
                              const isDone = idx < meta.stepIndex;
                              const isCurrent = idx === meta.stepIndex;
                              return (
                                <div key={idx} className="flex flex-col items-center">
                                  <div
                                    className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs transition-all ${
                                      isDone
                                        ? 'bg-emerald-500 text-white shadow-sm ring-4 ring-emerald-500/20'
                                        : isCurrent
                                        ? 'bg-[#161311] text-white shadow-md ring-4 ring-[#FF4D24]/30 scale-110'
                                        : 'bg-white text-neutral-400 border-2 border-neutral-200'
                                    }`}
                                  >
                                    {isDone ? '✓' : idx + 1}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Stepper Cards Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                          {timeline.map((step, idx) => {
                            const isDone = idx < meta.stepIndex;
                            const isCurrent = idx === meta.stepIndex;
                            return (
                              <div
                                key={idx}
                                className={`p-4 rounded-xl border transition-all ${
                                  isCurrent
                                    ? 'bg-[#161311] text-white border-black/10 shadow-lg ring-1 ring-[#FF4D24]/30'
                                    : isDone
                                    ? 'bg-white border-emerald-500/30 text-emerald-950'
                                    : 'bg-white border-black/[0.06] text-neutral-400 opacity-60'
                                }`}
                              >
                                <div className="flex items-center justify-between mb-2">
                                  <span className="text-xs font-mono font-bold">{idx + 1}</span>
                                  {isDone && (
                                    <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">
                                      Done
                                    </span>
                                  )}
                                  {isCurrent && (
                                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#FF4D24] bg-white/10 px-2.5 py-0.5 rounded flex items-center gap-1">
                                      <span className="w-1.5 h-1.5 rounded-full bg-[#FF4D24] animate-ping" />
                                      Active
                                    </span>
                                  )}
                                  {!isDone && !isCurrent && (
                                    <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                                      Upcoming
                                    </span>
                                  )}
                                </div>
                                <h3 className={`font-bold text-xs ${isCurrent ? 'text-white' : 'text-neutral-900'}`}>
                                  {idx + 1}. {step.title}
                                </h3>
                                <p className={`text-[11px] mt-1 leading-relaxed ${isCurrent ? 'text-neutral-300' : 'text-neutral-500'}`}>
                                  {step.desc}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      )}

                      {/* Purchased Items Section */}
                      {o.items && o.items.length > 0 && (
                        <div className="py-6 border-b border-black/[0.06]">
                          <p className="text-[11px] font-black uppercase tracking-wider text-neutral-400 mb-3">
                            Purchased Drop Items
                          </p>
                          <div className="flex flex-col gap-2.5">
                            {o.items.map((it, idx) => {
                              const baseId = it.id.split('__')[0];
                              const prod = products.find((p) => p.id === it.id || p.id === baseId);
                              const itemImage = it.imageUrl || prod?.image_url;
                              const displayTitle = cleanBrandTitle(it.title || prod?.title || it.id);
                              const itemPrice = it.price || prod?.price || Math.round(o.total / Math.max(1, o.items.length));

                              return (
                                <div
                                  key={idx}
                                  className="flex items-center gap-3.5 p-3 rounded-2xl bg-neutral-50/70 border border-black/[0.04]"
                                >
                                  <div className="w-14 h-14 rounded-xl bg-white border border-black/5 flex items-center justify-center shrink-0 overflow-hidden relative shadow-sm">
                                    {itemImage ? (
                                      <Image
                                        src={itemImage}
                                        alt={displayTitle}
                                        fill
                                        sizes="56px"
                                        className="object-cover"
                                      />
                                    ) : (
                                      <span className="text-xs font-mono font-bold text-neutral-400">RE</span>
                                    )}
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <p className="font-bold text-xs sm:text-sm text-neutral-900 truncate">
                                      {displayTitle}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                      {it.size && (
                                        <span className="text-[10px] font-bold bg-white border border-black/10 px-2 py-0.5 rounded-md text-neutral-700">
                                          Size: {it.size}
                                        </span>
                                      )}
                                      {it.color && (
                                        <span className="text-[10px] font-bold bg-white border border-black/10 px-2 py-0.5 rounded-md text-neutral-700">
                                          Color: {it.color}
                                        </span>
                                      )}
                                      <span className="text-[10px] font-semibold text-neutral-500">
                                        Qty: {it.qty || 1}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <p className="text-xs sm:text-sm font-black text-neutral-900">
                                      {geoFormatPrice(itemPrice * (it.qty || 1))}
                                    </p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Delivery Destination & Payment Breakdown Card */}
                      {o.shipping_address && (
                        <div className="py-6 border-b border-black/[0.06]">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {/* Shipping Destination */}
                            <div className="p-4 rounded-xl bg-neutral-50 border border-black/[0.06] space-y-1">
                              <div className="flex items-center gap-1.5 text-neutral-400">
                                <span className="text-[10px] font-mono uppercase tracking-wider">
                                  Delivery Destination
                                </span>
                              </div>
                              <p className="text-xs font-bold text-neutral-900">
                                {o.shipping_name || 'Valued Customer'}
                              </p>
                              <p className="text-xs text-neutral-600 leading-relaxed">
                                {[o.shipping_address.city, o.shipping_address.state, o.shipping_address.zip].filter(Boolean).join(', ')} • India
                              </p>
                              <p className="text-[10px] text-emerald-700 font-semibold pt-1">
                                ✓ Domestic Pin Serviceable via Delhivery Air
                              </p>
                            </div>

                            {/* Payment Summary */}
                            <div className="p-4 rounded-xl bg-neutral-50 border border-black/[0.06] space-y-1">
                              <div className="flex items-center gap-1.5 text-neutral-400">
                                <span className="text-[10px] font-mono uppercase tracking-wider">
                                  Billing & Payment
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-xs pt-0.5">
                                <span className="text-neutral-600">Payment Mode:</span>
                                <span className="font-bold text-neutral-900">
                                  {isPartialCod
                                    ? 'Partial COD (₹100 Advance + COD)'
                                    : isFullCod
                                    ? 'Cash on Delivery (COD)'
                                    : 'Prepaid Online'}
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-neutral-600">Grand Total:</span>
                                <span className="font-black text-neutral-900">{geoFormatPrice(o.total)}</span>
                              </div>
                              {isPartialCod && (
                                <div className="text-[10px] text-amber-900 font-medium bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded mt-1 space-y-0.5">
                                  <div className="flex justify-between">
                                    <span>Paid Online (UPI Advance):</span>
                                    <strong className="text-emerald-700">{geoFormatPrice(advancePaidAmount)}</strong>
                                  </div>
                                  <div className="flex justify-between">
                                    <span>Balance Due at Doorstep:</span>
                                    <strong>{geoFormatPrice(doorstepDueAmount)}</strong>
                                  </div>
                                </div>
                              )}
                              {isFullCod && (
                                <p className="text-[10px] text-neutral-700 font-medium bg-neutral-100 border border-black/[0.08] px-2 py-1 rounded mt-1">
                                  Pay {geoFormatPrice(o.total)} via Cash or UPI QR to delivery executive
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Live Carrier Air Tracking Card */}
                      {!meta.isTerminalClosed && (rawAwb ? (
                        <div className="mt-6 p-6 rounded-2xl bg-neutral-900 text-white border border-neutral-800 shadow-lg flex flex-col gap-5">
                          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800 pb-4">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-xl bg-white/10 text-emerald-400 flex items-center justify-center text-xs font-mono font-black shrink-0">
                                AIR
                              </div>
                              <div>
                                <h3 className="text-sm font-bold text-white tracking-wide flex items-center gap-2">
                                  <span>Live Air Courier Tracking</span>
                                  <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400 bg-emerald-950/80 px-2 py-0.5 rounded-full border border-emerald-500/30">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                    Active Airway Bill
                                  </span>
                                </h3>
                                <p className="text-xs text-neutral-400 mt-0.5">
                                  Track real-time flight, airport transit, and delivery rider milestones.
                                </p>
                              </div>
                            </div>
                            <div className="text-[11px] font-mono font-bold text-neutral-300 bg-white/5 px-3 py-1 rounded-full border border-white/10">
                              {carrierName} • Priority Air
                            </div>
                          </div>

                          <div className="p-4 rounded-xl bg-white/5 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div>
                              <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 block">
                                Official Air Waybill (AWB)
                              </span>
                              <div className="mt-1 font-mono font-black text-lg text-emerald-400 tracking-wider select-all">
                                {rawAwb}
                              </div>
                              <p className="text-[11px] text-neutral-400 mt-0.5">
                                Destination: {destCity}{destZip ? `, ${destZip}` : ''}
                              </p>
                            </div>

                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                onClick={() => copyToClipboard(rawAwb)}
                                className="no-print px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold border border-white/15 cursor-pointer transition-all flex items-center gap-1.5"
                                title="Copy AWB Number"
                              >
                                <span>{copiedId === rawAwb ? '✓ Copied' : '📋 Copy AWB'}</span>
                              </button>

                              {primaryCourierUrl && (
                                <a
                                  href={primaryCourierUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="no-print px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black no-underline transition-all shadow-md flex items-center gap-1.5 active:scale-95 cursor-pointer"
                                >
                                  <span>🚀 Live Courier Tracker ↗</span>
                                </a>
                              )}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-6 p-5 rounded-2xl bg-neutral-900 text-white border border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                              <h3 className="text-sm font-bold text-white">
                                Printing &amp; QC In Progress
                              </h3>
                            </div>
                            <p className="text-xs text-neutral-400 mt-1">
                              Live Courier AWB &amp; BlueDart/Delhivery tracking link will appear here automatically once your parcel is handed over to the courier (usually 48–72h).
                            </p>
                          </div>
                          {cjOrderId && (
                            <div className="px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-right shrink-0">
                              <span className="text-[9px] font-mono uppercase tracking-wider text-neutral-400 block">Production Ref</span>
                              <span className="font-mono text-xs font-bold text-amber-300">#{cjOrderId}</span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 1-Tap Support Card with Pre-Populated Order ID */}
        {(() => {
          const hasFoundOrder = orders.length > 0;
          const verifiedOrderId = hasFoundOrder ? (orders[0].id.length > 8 ? orders[0].id.slice(0, 8) : orders[0].id) : '';
          const currentEmail = email.trim() || (hasFoundOrder ? orders[0].email : '');

          const waMessage = verifiedOrderId
            ? `Hi Rare Ember Support, I need dispatch assistance regarding Order #${verifiedOrderId}${currentEmail ? ` (${currentEmail})` : ''}. Please check my order status.`
            : `Hi Rare Ember Support, I need help locating my order${currentEmail ? ` (${currentEmail})` : ''}. Could you please check my status?`;

          const waUrl = `https://wa.me/919118211860?text=${encodeURIComponent(waMessage)}`;

          const emailSubject = verifiedOrderId
            ? `Dispatch Assistance — Order #${verifiedOrderId}`
            : 'Order Dispatch Assistance — Rare Ember';
          const emailBody = verifiedOrderId
            ? `Hi Rare Ember Support,\n\nI need dispatch assistance regarding Order #${verifiedOrderId}.\nEmail: ${currentEmail || 'N/A'}\n\nPlease provide an update on dispatch and courier tracking.\n\nThank you!`
            : `Hi Rare Ember Support,\n\nI need help locating my order.\nEmail: ${currentEmail || 'N/A'}\n\nPlease check my account status and let me know if an order was placed under this email.\n\nThank you!`;
          const mailUrl = `mailto:support@rareember.shop?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`;

          return (
            <div className="no-print mt-8 p-6 md:p-8 rounded-2xl bg-[#12100E] text-white border border-white/10 shadow-xl">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[#FF4D24]/20 border border-[#FF4D24]/40 text-[#FF9A3D] text-[10px] font-mono font-bold uppercase tracking-wider">
                    <span>12-Hour Priority SLA</span>
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-white">
                    Need Dispatch Assistance? Contact Support
                  </h3>
                  <p className="text-xs text-neutral-400 max-w-lg leading-relaxed">
                    Direct access to our dedicated dispatch team. Tap below to chat on WhatsApp or send an email with {verifiedOrderId ? <strong>Order #{verifiedOrderId}</strong> : 'your details'} pre-filled.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto shrink-0">
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#25D366] hover:bg-[#20ba5a] text-black font-bold text-xs no-underline active:scale-95 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <span>WhatsApp Support</span>
                  </a>
                  <a
                    href={mailUrl}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-xs no-underline border border-white/15 active:scale-95 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <span>Email Support</span>
                  </a>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Official Tax Invoice / Bill of Supply Modal */}
        {selectedInvoiceOrder && (
          <div className="tax-invoice-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm overflow-y-auto">
            <div className="w-full max-w-2xl my-8">
              {/* Action Bar (hidden when printing) */}
              <div className="no-print flex items-center justify-between mb-3 text-white">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold uppercase tracking-wider">{getReceiptDocumentTitle()}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleEmailInvoice(selectedInvoiceOrder)}
                    disabled={emailingInvoice}
                    className="px-3.5 py-2 rounded bg-white/10 hover:bg-white/20 text-white font-bold text-xs uppercase tracking-wider border border-white/20 shadow-sm cursor-pointer flex items-center gap-1.5 transition-all disabled:opacity-50"
                    title="Send receipt copy directly to your email"
                  >
                    <span>{emailingInvoice ? 'Sending...' : 'Email Receipt'}</span>
                  </button>
                  <a
                    href={`/invoice?orderId=${selectedInvoiceOrder.id}&email=${encodeURIComponent(email.trim().toLowerCase() || selectedInvoiceOrder.email)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded bg-white/10 hover:bg-white/20 text-white font-bold text-xs uppercase tracking-wider border border-white/20 shadow-sm cursor-pointer flex items-center gap-1.5 transition-all text-center"
                    title="Open dedicated receipt page in new tab"
                  >
                    <span>Full Page ↗</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-4 py-2 rounded bg-[#FF4D24] hover:bg-[#e03d15] text-white font-bold text-xs uppercase tracking-wider border-none shadow-md cursor-pointer flex items-center gap-1.5 transition-all"
                  >
                    <span>Print / PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedInvoiceOrder(null)}
                    className="w-8 h-8 rounded bg-white/10 hover:bg-white/20 text-white border-none flex items-center justify-center cursor-pointer text-sm font-bold transition-all"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {emailInvoiceSuccess && (
                <div className="no-print mb-3 px-4 py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold text-center">
                  {emailInvoiceSuccess}
                </div>
              )}

              {/* Printable A4 Tax Invoice Document Sheet */}
              <div className="tax-invoice-sheet bg-white text-[#161311] rounded-2xl p-6 sm:p-10 shadow-2xl border border-black/10 text-left font-sans">
                {/* Top Header */}
                <div className="flex items-start justify-between pb-6 border-b-2 border-neutral-900 gap-4">
                  <div>
                    <div className="text-2xl font-black tracking-tight text-neutral-950">RARE EMBER™</div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF4D24] mt-0.5">
                      {getReceiptDocumentTitle()}
                    </p>
                    <p className="text-[11px] text-neutral-500 mt-1 leading-relaxed">
                      Rare Ember • Bangalore Hub<br />
                      Sourcing Hub: Verified Domestic Maker Network<br />
                      Contact: support@rareember.shop | +91 91182 11860
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="inline-block px-2.5 py-1 rounded bg-neutral-100 border border-neutral-200 text-[10px] font-black uppercase tracking-wider text-neutral-700">
                      Original for Recipient
                    </span>
                    <p className="text-xs font-mono font-bold text-neutral-900 mt-2">
                      {isGstRegistered() ? 'Invoice No:' : 'Receipt No:'} INV-RE-{selectedInvoiceOrder.id.slice(0, 8).toUpperCase()}
                    </p>
                    <p className="text-[11px] text-neutral-500">
                      Date: {new Date(selectedInvoiceOrder.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </p>
                    <p className="text-[11px] font-mono text-neutral-500">
                      Order Ref: #{selectedInvoiceOrder.id.slice(0, 8)}
                    </p>
                  </div>
                </div>

                {/* Billed To & Logistics Details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-5 border-b border-neutral-200 text-xs">
                  <div>
                    <p className="font-black uppercase tracking-wider text-neutral-400 text-[10px] mb-1">
                      Billed To / Delivery Consignee
                    </p>
                    <p className="font-extrabold text-neutral-900 text-sm">
                      {selectedInvoiceOrder.shipping_name || 'Valued Customer'}
                    </p>
                    <p className="text-neutral-600 mt-0.5 leading-relaxed">
                      {[
                        selectedInvoiceOrder.shipping_address?.line1,
                        selectedInvoiceOrder.shipping_address?.city,
                        selectedInvoiceOrder.shipping_address?.state,
                        selectedInvoiceOrder.shipping_address?.zip
                      ].filter(Boolean).join(', ')} • India
                    </p>
                    <p className="text-[11px] font-mono text-neutral-500 mt-1">
                      Email: {selectedInvoiceOrder.email}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="font-black uppercase tracking-wider text-neutral-400 text-[10px] mb-1">
                      Fulfillment &amp; Payment Terms
                    </p>
                    <p className="font-bold text-neutral-900">
                      Payment Method: {selectedInvoiceOrder.payment_method === 'partial_cod'
                        ? 'Partial COD (₹100 Online + COD)'
                        : selectedInvoiceOrder.payment_method?.toUpperCase() === 'COD'
                        ? 'Cash on Delivery (COD)'
                        : 'Prepaid (Online UPI/Cards)'}
                    </p>
                    <p className="text-neutral-600 mt-0.5">
                      Carrier: {selectedInvoiceOrder.courier || 'BlueDart / Delhivery Air Express'}
                    </p>
                    <p className="font-mono text-neutral-700 font-bold mt-0.5">
                      AWB Ref: {selectedInvoiceOrder.tracking_number || 'Awaiting Courier Assignment'}
                    </p>
                    <p className="text-[11px] text-emerald-700 font-bold mt-1">
                      Status: Express Doorstep Delivery Assigned
                    </p>
                  </div>
                </div>

                {/* Itemized Invoice Table */}
                <div className="py-5">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b-2 border-neutral-900 text-[10px] uppercase font-black tracking-wider text-neutral-600">
                        <th className="py-2.5">#</th>
                        <th className="py-2.5">Item Description</th>
                        {isGstRegistered() && <th className="py-2.5 text-center">HSN</th>}
                        <th className="py-2.5 text-center">Variant</th>
                        <th className="py-2.5 text-center">Qty</th>
                        <th className="py-2.5 text-right">Unit Rate</th>
                        <th className="py-2.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {selectedInvoiceOrder.items.map((it, idx) => {
                        const baseId = it.id.split('__')[0];
                        const prod = products.find((p) => p.id === it.id || p.id === baseId);
                        const displayTitle = cleanBrandTitle(it.title || prod?.title || it.id);
                        const unitRate = it.price || prod?.price || Math.round(selectedInvoiceOrder.total / Math.max(1, selectedInvoiceOrder.items.length));
                        return (
                          <tr key={idx}>
                            <td className="py-3 text-neutral-400 font-bold">{idx + 1}</td>
                            <td className="py-3 font-bold text-neutral-900">
                              {displayTitle}
                            </td>
                            {isGstRegistered() && <td className="py-3 text-center font-mono text-neutral-500">6109</td>}
                            <td className="py-3 text-center text-neutral-600">
                              {[it.size ? `Size: ${it.size}` : '', it.color ? `Color: ${it.color}` : ''].filter(Boolean).join(' / ') || 'Standard'}
                            </td>
                            <td className="py-3 text-center font-bold text-neutral-900">{it.qty || 1}</td>
                            <td className="py-3 text-right text-neutral-600">₹{unitRate.toLocaleString('en-IN')}</td>
                            <td className="py-3 text-right font-extrabold text-neutral-900">₹{(unitRate * (it.qty || 1)).toLocaleString('en-IN')}</td>
                          </tr>
                        );
                      })}
                      {selectedInvoiceOrder.payment_method?.toLowerCase().includes('cod') && (
                        <tr>
                          <td className="py-3 text-neutral-400 font-bold">{selectedInvoiceOrder.items.length + 1}</td>
                          <td className="py-3 font-bold text-neutral-900">
                            Cash on Delivery (COD) Express Doorstep Handling
                          </td>
                          {isGstRegistered() && <td className="py-3 text-center font-mono text-neutral-500">6109</td>}
                          <td className="py-3 text-center text-neutral-600">Standard Air</td>
                          <td className="py-3 text-center font-bold text-neutral-900">1</td>
                          <td className="py-3 text-right text-emerald-700 font-bold">FREE</td>
                          <td className="py-3 text-right font-extrabold text-emerald-700">₹0.00</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Totals & Tax Calculation Breakdown */}
                <div className="pt-4 border-t-2 border-neutral-900 flex flex-col sm:flex-row justify-between gap-6 text-xs">
                  <div className="space-y-1.5 max-w-sm">
                    <p className="font-bold text-neutral-900">
                      {isGstRegistered() ? 'Tax Classification:' : 'Billing Notice:'}
                    </p>
                    <p className="text-[11px] text-neutral-500 leading-relaxed">
                      {getGstDeclarationText()}
                    </p>
                    {isGstRegistered() && (
                      <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200 text-[11px] text-neutral-600">
                        <span>Tax Breakdown: CGST (2.5%): ₹{(selectedInvoiceOrder.total * 0.0238).toFixed(2)} | SGST (2.5%): ₹{(selectedInvoiceOrder.total * 0.0238).toFixed(2)}</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 w-full sm:w-64 shrink-0">
                    <div className="flex justify-between text-neutral-600">
                      <span>Subtotal:</span>
                      <span>₹{selectedInvoiceOrder.subtotal || selectedInvoiceOrder.total}</span>
                    </div>
                    {selectedInvoiceOrder.payment_method?.toLowerCase().includes('cod') && (
                      <div className="flex justify-between text-neutral-600">
                        <span>COD Courier Handling:</span>
                        <span className="text-emerald-700 font-bold">FREE (₹0.00)</span>
                      </div>
                    )}
                    <div className="flex justify-between text-neutral-600">
                      <span>Pan-India Air Shipping:</span>
                      <span className="text-emerald-700 font-bold">INCLUDED (₹0 Extra)</span>
                    </div>
                    <div className="flex justify-between text-base font-black text-neutral-950 pt-2 border-t-2 border-neutral-900">
                      <span>TOTAL PAYABLE:</span>
                      <span className="text-[#FF4D24]">₹{selectedInvoiceOrder.total}</span>
                    </div>
                    {(() => {
                      const pm = (selectedInvoiceOrder.payment_method || '').toLowerCase();
                      const isPartial = pm === 'partial_cod' || selectedInvoiceOrder.advance_paid === 100 || selectedInvoiceOrder.shipping_address?.advance_paid === 100;
                      const isCodAny = pm.includes('cod') || isPartial;
                      if (!isCodAny) return null;
                      const adv = selectedInvoiceOrder.advance_paid ?? selectedInvoiceOrder.shipping_address?.advance_paid ?? (isPartial ? 100 : 0);
                      const bal = selectedInvoiceOrder.cod_balance ?? selectedInvoiceOrder.shipping_address?.cod_balance ?? Math.max(0, selectedInvoiceOrder.total - adv);
                      return (
                        <div className="space-y-1">
                          {isPartial && (
                            <div className="flex justify-between text-[11px] font-bold text-emerald-700">
                              <span>Less: Online Advance Paid:</span>
                              <span>−₹{adv}</span>
                            </div>
                          )}
                          <p className="text-[11px] font-bold text-amber-800 text-right bg-amber-50 p-1.5 rounded border border-amber-200">
                            Collectible at Doorstep: ₹{bal}
                          </p>
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* Legal Footer & Signatory */}
                <div className="mt-8 pt-5 border-t border-neutral-200 flex flex-col sm:flex-row items-center justify-between gap-4 text-[10px] text-neutral-500">
                  <div>
                    <p className="font-bold text-neutral-700">Protected by Rare Ember 7-Day Defect &amp; Misprint Protection</p>
                    <p className="mt-0.5">This is a system-generated official retail bill. Certified for domestic delivery.</p>
                  </div>
                  <div className="text-right flex flex-col items-end">
                    <div className="w-24 h-8 border border-dashed border-neutral-300 rounded flex items-center justify-center text-[9px] font-black uppercase text-neutral-400">
                      Rare Ember Seal
                    </div>
                    <span className="text-[10px] font-bold text-neutral-700 mt-1">Authorized Signatory</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

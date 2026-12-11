import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  getSellerGstin,
  isGstRegistered,
  getReceiptDocumentTitle,
  getGstDeclarationText,
} from '@/lib/billing';
import { sendOrderDeliveredInvoiceEmail } from '@/lib/notifications/email';

describe('CGST Section 32 Billing & Receipt Classification', () => {
  const original = process.env.NEXT_PUBLIC_SELLER_GSTIN;
  const originalResend = process.env.RESEND_API_KEY;

  afterEach(() => {
    vi.restoreAllMocks();
    if (original === undefined) {
      delete process.env.NEXT_PUBLIC_SELLER_GSTIN;
    } else {
      process.env.NEXT_PUBLIC_SELLER_GSTIN = original;
    }
    if (originalResend === undefined) {
      delete process.env.RESEND_API_KEY;
    } else {
      process.env.RESEND_API_KEY = originalResend;
    }
  });

  it('defaults to unregistered Bill of Supply / Retail Order Receipt when GSTIN is absent', () => {
    delete process.env.NEXT_PUBLIC_SELLER_GSTIN;
    expect(getSellerGstin()).toBe('');
    expect(isGstRegistered()).toBe(false);
    expect(getReceiptDocumentTitle()).toBe('Bill of Supply / Retail Order Receipt');
    expect(getGstDeclarationText()).toContain('Unregistered under GST');
    expect(getGstDeclarationText()).not.toContain('CGST');
  });

  it('switches to Tax Invoice with GSTIN declaration once NEXT_PUBLIC_SELLER_GSTIN is set', () => {
    process.env.NEXT_PUBLIC_SELLER_GSTIN = '03AABCU9603R1ZM';
    expect(isGstRegistered()).toBe(true);
    expect(getReceiptDocumentTitle()).toBe('Tax Invoice');
    expect(getGstDeclarationText()).toContain('03AABCU9603R1ZM');
  });

  it('omits HSN 6109 and tax breakdowns in delivered receipt email until GSTIN is registered', async () => {
    process.env.RESEND_API_KEY = 're_test_key';
    delete process.env.NEXT_PUBLIC_SELLER_GSTIN;

    const sentHtmls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const body = JSON.parse(String(init?.body || '{}'));
      sentHtmls.push(String(body.html || ''));
      return new Response(JSON.stringify({ id: 'email_1' }), { status: 200 });
    });

    await sendOrderDeliveredInvoiceEmail({
      orderId: 'ord_unreg_1',
      email: 'buyer@example.com',
      total: 749,
      paymentMethod: 'prepaid',
      items: [{ title: 'Chrome Bengaluru Drop', qty: 1, price: 749, size: 'L' }],
    });

    expect(sentHtmls[0]).toContain('Bill of Supply / Retail Order Receipt');
    expect(sentHtmls[0]).not.toContain('6109');
    expect(sentHtmls[0]).not.toContain('HSN');
    expect(sentHtmls[0]).not.toContain('CGST');
    expect(sentHtmls[0]).not.toContain('Composition');

    process.env.NEXT_PUBLIC_SELLER_GSTIN = '29ABCDE1234F1Z5';
    await sendOrderDeliveredInvoiceEmail({
      orderId: 'ord_reg_2',
      email: 'buyer@example.com',
      total: 749,
      paymentMethod: 'prepaid',
      items: [{ title: 'Chrome Bengaluru Drop', qty: 1, price: 749, size: 'L' }],
    });

    expect(sentHtmls[1]).toContain('Tax Invoice');
    expect(sentHtmls[1]).toContain('6109');
    expect(sentHtmls[1]).toContain('CGST');
  });
});

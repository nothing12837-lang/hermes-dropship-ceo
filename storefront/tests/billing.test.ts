import { describe, it, expect, afterEach } from 'vitest';
import {
  getSellerGstin,
  isGstRegistered,
  getReceiptDocumentTitle,
  getGstDeclarationText,
} from '@/lib/billing';

describe('CGST Section 32 Billing & Receipt Classification', () => {
  const original = process.env.NEXT_PUBLIC_SELLER_GSTIN;

  afterEach(() => {
    if (original === undefined) {
      delete process.env.NEXT_PUBLIC_SELLER_GSTIN;
    } else {
      process.env.NEXT_PUBLIC_SELLER_GSTIN = original;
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
});

/**
 * Billing & Document Classification Helper (CGST Act Section 31 / Section 32 Compliance)
 *
 * Under Section 32(1) of the CGST Act, 2017, an unregistered supplier without a GSTIN
 * must NOT charge GST separately or issue a GST "Tax Invoice" showing CGST/SGST/IGST.
 * Until `NEXT_PUBLIC_SELLER_GSTIN` is configured in environment variables, all customer
 * documents and emails render cleanly as a Retail Bill of Supply / Order Receipt.
 */

export function getSellerGstin(): string {
  return (process.env.NEXT_PUBLIC_SELLER_GSTIN || '').trim();
}

export function isGstRegistered(gstinOverride?: string): boolean {
  const gstin = typeof gstinOverride === 'string' ? gstinOverride.trim() : getSellerGstin();
  return gstin.length > 0;
}

export function getReceiptDocumentTitle(gstinOverride?: string): string {
  return isGstRegistered(gstinOverride)
    ? 'Tax Invoice'
    : 'Bill of Supply / Retail Order Receipt';
}

export function getGstDeclarationText(gstinOverride?: string): string {
  const gstin = typeof gstinOverride === 'string' ? gstinOverride.trim() : getSellerGstin();
  if (gstin) {
    return `GSTIN: ${gstin} — Composite supply under HSN 6109 (5% inclusive GST).`;
  }
  return 'Unregistered under GST — No GST charged separately. Price inclusive of garment & ₹0 Pan-India shipping.';
}

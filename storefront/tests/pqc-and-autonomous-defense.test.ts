import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'crypto';
import {
  fixedTimeEqual,
  deriveDomainKey,
  hmacSha3_512,
  generateMlDsa65KeyPair,
  signMlDsa65,
  verifyMlDsa65,
  generateMlKem768KeyPair,
  sealPostQuantumEnvelope,
  openPostQuantumEnvelope,
  isTrustedMutationOrigin,
  readTextWithLimit,
  isSafeHttpsAssetUrl,
} from '@/lib/security/pq-crypto';
import { isAdmin } from '@/lib/security/auth';
import {
  generateSignedStoreCreditV2,
  parseStoreCreditCode,
  verifyStoreCreditCode,
} from '@/lib/store-credit';
import { executeApprovedAction } from '@/lib/agent/control-plane';
import { POST as ordersPost } from '@/app/api/orders/route';
import { POST as verifyPost } from '@/app/api/checkout/verify/route';
import { POST as customerStatusPost } from '@/app/api/loyalty/customer-status/route';
import { GET as pincodeGet } from '@/app/api/pincode/[pin]/route';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('Post-Quantum Cryptography (FIPS 203 ML-KEM-768 & FIPS 204 ML-DSA-65)', () => {
  it('signs and verifies payloads with FIPS 204 ML-DSA-65 and rejects tampering', () => {
    const { publicKeyPem, privateKeyPem } = generateMlDsa65KeyPair();
    const payload = 'rareember:order:RE-12345:1849:INR';
    const sig = signMlDsa65(privateKeyPem, payload);

    expect(verifyMlDsa65(publicKeyPem, payload, sig)).toBe(true);
    expect(verifyMlDsa65(publicKeyPem, payload + '0', sig)).toBe(false);
    expect(verifyMlDsa65(publicKeyPem, payload, 'not-a-valid-sig')).toBe(false);

    const other = generateMlDsa65KeyPair();
    expect(verifyMlDsa65(other.publicKeyPem, payload, sig)).toBe(false);
  });

  it('seals and opens hybrid ML-KEM-768 + HKDF-SHA384 + AES-256-GCM envelopes', () => {
    const alice = generateMlKem768KeyPair();
    const bob = generateMlKem768KeyPair();
    const secret = JSON.stringify({ orderId: 'RE-999', creditInr: 1749 });

    const sealed = sealPostQuantumEnvelope(alice.publicKeyPem, secret, 'rareember:vault:v1');
    const parsed = JSON.parse(sealed);
    expect(parsed.v).toBe('PQ1');
    expect(parsed.kem).toBe('ML-KEM-768');
    expect(parsed.aead).toBe('AES-256-GCM');

    expect(openPostQuantumEnvelope(alice.privateKeyPem, sealed, 'rareember:vault:v1')).toBe(secret);
    expect(() => openPostQuantumEnvelope(bob.privateKeyPem, sealed, 'rareember:vault:v1')).toThrow();
    expect(() => openPostQuantumEnvelope(alice.privateKeyPem, sealed, 'wrong-aad')).toThrow();
  });

  it('isolates domain keys with HKDF-SHA384 and produces 512-bit HMAC-SHA3-512 digests', () => {
    const ikm = 'master-test-ikm-material-0123456789';
    const kOtp = deriveDomainKey(ikm, 'rareember:cod-otp:v1', 64);
    const kCredit = deriveDomainKey(ikm, 'rareember:store-credit:v2', 64);

    expect(kOtp.length).toBe(64);
    expect(kCredit.length).toBe(64);
    expect(kOtp.equals(kCredit)).toBe(false);

    const mac = hmacSha3_512(kCredit, 'msg-a');
    expect(mac).toMatch(/^[0-9a-f]{128}$/);
    expect(fixedTimeEqual(mac, hmacSha3_512(kCredit, 'msg-a'))).toBe(true);
    expect(fixedTimeEqual(mac, 'short')).toBe(false);
  });

  it('issues and verifies v2 128-bit HMAC-SHA3-512 store credit vouchers', async () => {
    const orderId = '7792e434-7bf5-4ff4-9296-cf2f4c2af57f';
    const code = generateSignedStoreCreditV2(orderId, 1099);
    const parsed = parseStoreCreditCode(code);

    expect(parsed).not.toBeNull();
    expect(parsed?.amount).toBe(1099);
    expect(parsed?.sig).toHaveLength(32);

    const mockDb = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                claim_id: 'RE-CLM-V2',
                order_id: orderId,
                voucher_code: code,
                status: 'credit_released',
                credit_amount: 1099,
                is_redeemed: false,
              },
              error: null,
            }),
          }),
          ilike: () => ({
            limit: async () => ({ data: [], error: null }),
          }),
        }),
      }),
    };

    const ok = await verifyStoreCreditCode(code, mockDb);
    expect(ok.valid).toBe(true);

    const tampered = `CREDIT-9999-${parsed!.orderSuffix}-${parsed!.sig}`;
    const bad = await verifyStoreCreditCode(tampered, mockDb);
    expect(bad.valid).toBe(false);
  });
});

describe('Autonomous Attack & Abuse Defense Controls', () => {
  it('survives malformed percent-encoded admin_token cookies without throwing URIError', () => {
    vi.stubEnv('ADMIN_SECRET', 'super-secret-admin-key-123456');
    const req = new NextRequest('https://www.rareember.shop/api/admin/orders', {
      method: 'GET',
      headers: { cookie: 'admin_token=%E0%A4%A; other=1' },
    });
    expect(isAdmin(req)).toBe(false);
  });

  it('blocks cross-origin CSRF cookie mutations while allowing same-origin and Bearer calls', () => {
    vi.stubEnv('ADMIN_SECRET', 'super-secret-admin-key-123456');
    const crossSite = new NextRequest('https://www.rareember.shop/api/admin/orders', {
      method: 'POST',
      headers: {
        cookie: 'admin_token=super-secret-admin-key-123456',
        origin: 'https://evil.example',
        'sec-fetch-site': 'cross-site',
      },
    });
    expect(isTrustedMutationOrigin(crossSite)).toBe(false);
    expect(isAdmin(crossSite)).toBe(false);

    const sameOrigin = new NextRequest('https://www.rareember.shop/api/admin/orders', {
      method: 'POST',
      headers: {
        cookie: 'admin_token=super-secret-admin-key-123456',
        origin: 'https://www.rareember.shop',
        'sec-fetch-site': 'same-origin',
      },
    });
    expect(isAdmin(sameOrigin)).toBe(true);

    const bearer = new NextRequest('https://www.rareember.shop/api/admin/orders', {
      method: 'POST',
      headers: { authorization: 'Bearer super-secret-admin-key-123456' },
    });
    expect(isAdmin(bearer)).toBe(true);
  });

  it('blocks SSRF/private/HTTP asset URLs in isSafeHttpsAssetUrl', () => {
    expect(isSafeHttpsAssetUrl('http://qikink-assets.s3.ap-south-1.amazonaws.com/a.jpg')).toBe(false);
    expect(isSafeHttpsAssetUrl('https://169.254.169.254/latest/meta-data/')).toBe(false);
    expect(isSafeHttpsAssetUrl('https://127.0.0.1/admin')).toBe(false);
    expect(isSafeHttpsAssetUrl('https://10.0.0.1/secret.png')).toBe(false);
    expect(isSafeHttpsAssetUrl('https://user:pass@rareember.shop/x.png')).toBe(false);
    expect(isSafeHttpsAssetUrl('https://evil.example/a.png', ['www.rareember.shop'])).toBe(false);
    expect(isSafeHttpsAssetUrl('https://www.rareember.shop/flame-icon.png', ['www.rareember.shop'])).toBe(true);
  });

  it('enforces strict streaming byte limit in readTextWithLimit (413)', async () => {
    const big = new Request('https://www.rareember.shop/api/test', {
      method: 'POST',
      body: 'x'.repeat(2048),
    });
    const res = await readTextWithLimit(big, 512);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(413);
  });

  it('blocks non-Telegram MCP approval execution when MCP_FOUNDER_APPROVAL_TOKEN is missing or wrong', async () => {
    vi.stubEnv('MCP_FOUNDER_APPROVAL_TOKEN', '');
    const missingToken = await executeApprovedAction({
      approvalId: 'APR-123456ABCDEF',
      founderApproved: true,
      actor: 'hermes-rest',
    });
    expect(missingToken.ok).toBe(false);
    expect(String(missingToken.error)).toContain('MCP_FOUNDER_APPROVAL_TOKEN');

    vi.stubEnv('MCP_FOUNDER_APPROVAL_TOKEN', 'founder-hardware-token-987654');
    const wrongToken = await executeApprovedAction({
      approvalId: 'APR-123456ABCDEF',
      founderApproved: true,
      actor: 'hermes-mcp',
      approvalToken: 'wrong-token',
    });
    expect(wrongToken.ok).toBe(false);
    expect(String(wrongToken.error)).toContain('Invalid or missing out-of-band approvalToken');
  });

  it('blocks direct unauthenticated POST /api/orders partial_cod spoofing', async () => {
    const req = new NextRequest('https://www.rareember.shop/api/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.77' },
      body: JSON.stringify({
        payment_method: 'partial_cod',
        email: 'spoof@example.com',
        items: [{ id: '32646973', qty: 1 }],
        address: { line1: 'MG Road', city: 'Bengaluru', zip: '560001' },
      }),
    });
    const res = await ordersPost(req);
    expect(res.status).toBe(400);
  });

  it('fails closed on /api/checkout/verify with bad signature or missing razorpay fields', async () => {
    vi.stubEnv('RAZORPAY_KEY_ID', 'rzp_test_12345');
    vi.stubEnv('RAZORPAY_KEY_SECRET', 'rzp_secret_12345');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'srv_key_123');

    const badSig = crypto.createHash('sha256').update('bad').digest('hex');
    const req = new NextRequest('https://www.rareember.shop/api/checkout/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.88' },
      body: JSON.stringify({
        razorpay_order_id: 'order_ABC123456',
        razorpay_payment_id: 'pay_XYZ123456',
        razorpay_signature: badSig,
      }),
    });
    const res = await verifyPost(req);
    expect(res.status).toBe(400);
  });

  it('blocks unauthenticated probing on /api/loyalty/customer-status and leading-0 pincodes', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'srv_key_123');
    const statusReq = new NextRequest('https://www.rareember.shop/api/loyalty/customer-status', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.99' },
      body: JSON.stringify({ email: 'victim@example.com' }),
    });
    const statusRes = await customerStatusPost(statusReq);
    expect(statusRes.status).toBe(401);

    const pinReq = new NextRequest('https://www.rareember.shop/api/pincode/012345');
    const pinRes = await pincodeGet(pinReq, { params: Promise.resolve({ pin: '012345' }) });
    expect(pinRes.status).toBe(400);
  });
});

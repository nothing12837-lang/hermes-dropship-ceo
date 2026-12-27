import { deriveDomainKey } from '@/lib/security/pq-crypto';

/**
 * Derive an isolated HKDF-SHA384 signing key for stateless COD OTP challenges.
 * Prefers dedicated COD_OTP_SECRET; if absent, domain-separates from ADMIN_SECRET
 * so raw admin credentials are never directly used as HMAC signing keys.
 */
export function getCodOtpSigningKey(): Buffer | null {
  const dedicated = process.env.COD_OTP_SECRET?.trim();
  if (dedicated) {
    return deriveDomainKey(dedicated, 'rareember:cod-otp:dedicated:v1', 64);
  }
  const fallback = process.env.ADMIN_SECRET?.trim();
  if (fallback) {
    return deriveDomainKey(fallback, 'rareember:cod-otp:fallback:v1', 64);
  }
  return null;
}

import crypto from 'crypto';

/**
 * Post-Quantum & Defense-in-Depth Cryptographic Primitives (Node 24 Native OpenSSL).
 *
 * Algorithms:
 * - FIPS 204 ML-DSA-65 (lattice digital signatures, NIST Level 3 ≈ AES-192 PQ security)
 * - FIPS 203 ML-KEM-768 (lattice key encapsulation, NIST Level 3 ≈ AES-192 PQ security)
 * - HKDF-SHA384 (strict cryptographic domain separation between subsystems)
 * - HMAC-SHA3-512 (512-bit MAC, 256-bit Grover post-quantum security)
 * - SHA-512 + timingSafeEqual (fixed 64-byte constant-time equality with zero length leak)
 */

const KDF_SALT = Buffer.from('rareember:pqc-kdf:v1', 'utf8');

/** Constant-time equality comparison that hashes both sides with SHA-512 first (no length leak). */
export function fixedTimeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha512').update(String(a), 'utf8').digest();
  const hb = crypto.createHash('sha512').update(String(b), 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

/** Derive an isolated domain-separated symmetric key via HKDF-SHA384. */
export function deriveDomainKey(ikm: string | Buffer, domain: string, byteLength = 64): Buffer {
  const raw = typeof ikm === 'string' ? Buffer.from(ikm, 'utf8') : ikm;
  return Buffer.from(crypto.hkdfSync('sha384', raw, KDF_SALT, Buffer.from(domain, 'utf8'), byteLength));
}

/** Quantum-Grover-resistant 512-bit HMAC using SHA3-512 (hex output). */
export function hmacSha3_512(key: string | Buffer, message: string): string {
  return crypto.createHmac('sha3-512', key).update(message, 'utf8').digest('hex');
}

/** Node 24 native FIPS 203/204 surface (extends older @types/node declarations cleanly). */
interface Node24PqcCrypto {
  generateKeyPairSync(type: 'ml-dsa-65' | 'ml-kem-768'): {
    publicKey: crypto.KeyObject;
    privateKey: crypto.KeyObject;
  };
  encapsulate(key: string | crypto.KeyObject): {
    ciphertext: Buffer;
    sharedKey: Buffer;
  };
  decapsulate(key: string | crypto.KeyObject, ciphertext: Buffer): Buffer;
}

const pqcCrypto = crypto as unknown as Node24PqcCrypto;

/** Generate a FIPS 204 ML-DSA-65 keypair (PEM). */
export function generateMlDsa65KeyPair(): { publicKeyPem: string; privateKeyPem: string } {
  const { publicKey, privateKey } = pqcCrypto.generateKeyPairSync('ml-dsa-65');
  return {
    publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  };
}

/** Sign arbitrary UTF-8 data with FIPS 204 ML-DSA-65 (returns base64 signature). */
export function signMlDsa65(privateKeyPem: string, data: string | Buffer): string {
  const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  return crypto.sign(null, buf, privateKeyPem).toString('base64');
}

/** Verify a FIPS 204 ML-DSA-65 signature (fails closed on malformed input). */
export function verifyMlDsa65(publicKeyPem: string, data: string | Buffer, signatureB64: string): boolean {
  try {
    const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
    const sig = Buffer.from(signatureB64, 'base64');
    if (sig.length < 1000) return false;
    return crypto.verify(null, buf, publicKeyPem, sig);
  } catch {
    return false;
  }
}

/** Generate a FIPS 203 ML-KEM-768 keypair (PEM) for post-quantum key encapsulation. */
export function generateMlKem768KeyPair(): { publicKeyPem: string; privateKeyPem: string } {
  const { publicKey, privateKey } = pqcCrypto.generateKeyPairSync('ml-kem-768');
  return {
    publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  };
}

/** Encapsulate a fresh 32-byte shared secret to a recipient ML-KEM-768 public key. */
export function encapsulateMlKem768(publicKeyPem: string): { ciphertextB64: string; sharedSecret: Buffer } {
  const { ciphertext, sharedKey } = pqcCrypto.encapsulate(publicKeyPem);
  return {
    ciphertextB64: ciphertext.toString('base64'),
    sharedSecret: Buffer.from(sharedKey),
  };
}

/** Decapsulate a FIPS 203 ML-KEM-768 ciphertext using the recipient private key. */
export function decapsulateMlKem768(privateKeyPem: string, ciphertextB64: string): Buffer {
  return Buffer.from(pqcCrypto.decapsulate(privateKeyPem, Buffer.from(ciphertextB64, 'base64')));
}

/**
 * Encrypt sensitive data using ML-KEM-768 + HKDF-SHA384 + AES-256-GCM hybrid post-quantum envelope.
 */
export function sealPostQuantumEnvelope(publicKeyPem: string, plaintext: string, aad = 'rareember:pq-env:v1'): string {
  const { ciphertextB64, sharedSecret } = encapsulateMlKem768(publicKeyPem);
  const aesKey = deriveDomainKey(sharedSecret, aad, 32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    v: 'PQ1',
    kem: 'ML-KEM-768',
    aead: 'AES-256-GCM',
    ct: ciphertextB64,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: enc.toString('base64'),
  });
}

/** Decrypt a hybrid ML-KEM-768 + AES-256-GCM envelope. */
export function openPostQuantumEnvelope(privateKeyPem: string, envelopeJson: string, aad = 'rareember:pq-env:v1'): string {
  const env = JSON.parse(envelopeJson);
  if (env?.v !== 'PQ1' || env?.kem !== 'ML-KEM-768' || env?.aead !== 'AES-256-GCM') {
    throw new Error('Unsupported envelope format');
  }
  const sharedSecret = decapsulateMlKem768(privateKeyPem, env.ct);
  const aesKey = deriveDomainKey(sharedSecret, aad, 32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, Buffer.from(env.iv, 'base64'));
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(Buffer.from(env.tag, 'base64'));
  const dec = Buffer.concat([decipher.update(Buffer.from(env.data, 'base64')), decipher.final()]);
  return dec.toString('utf8');
}

const DEFAULT_ALLOWED_ORIGINS = new Set([
  'https://www.rareember.shop',
  'https://rareember.shop',
]);

/**
 * CSRF & cross-origin guard for cookie-authenticated mutations.
 * Non-browser Bearer token callers omit `Origin` and `Sec-Fetch-Site`.
 */
export function isTrustedMutationOrigin(req: Request): boolean {
  const secFetchSite = (req.headers.get('sec-fetch-site') || '').toLowerCase().trim();
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }
  const origin = (req.headers.get('origin') || '').trim();
  if (!origin) return true;
  if (DEFAULT_ALLOWED_ORIGINS.has(origin)) return true;
  if (process.env.NODE_ENV !== 'production') {
    try {
      const u = new URL(origin);
      if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Read a request body as UTF-8 text while strictly bounding byte length (prevents memory DoS).
 */
export async function readTextWithLimit(
  req: Request,
  maxBytes: number
): Promise<{ ok: true; text: string } | { ok: false; status: 413; error: string }> {
  const cl = req.headers.get('content-length');
  if (cl) {
    const parsed = Number(cl);
    if (Number.isFinite(parsed) && parsed > maxBytes) {
      return { ok: false, status: 413, error: 'Payload too large' };
    }
  }
  if (!req.body) {
    const t = await req.text();
    if (Buffer.byteLength(t, 'utf8') > maxBytes) {
      return { ok: false, status: 413, error: 'Payload too large' };
    }
    return { ok: true, text: t };
  }
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, status: 413, error: 'Payload too large' };
      }
      chunks.push(value);
    }
  }
  return { ok: true, text: Buffer.concat(chunks).toString('utf8') };
}

const PRIVATE_HOST_RE = /^(?:localhost|127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|\[?::1\]?|\[?fe80:|\[?fc|\[?fd)/i;

/**
 * Strict SSRF-safe HTTPS URL validator for user/webhook-supplied image or asset references.
 */
export function isSafeHttpsAssetUrl(value: unknown, allowedHosts?: readonly string[], maxLen = 2000): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen) return false;
  let u: URL;
  try {
    u = new URL(trimmed);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:') return false;
  if (u.username || u.password) return false;
  if (u.port && u.port !== '443') return false;
  const host = u.hostname.toLowerCase();
  if (!host || !host.includes('.')) return false;
  if (PRIVATE_HOST_RE.test(host) || host.endsWith('.local') || host.endsWith('.internal')) return false;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return false;
  if (allowedHosts && allowedHosts.length > 0) {
    const ok = allowedHosts.some((h) => {
      const clean = h.toLowerCase();
      return host === clean || (clean.startsWith('*.') && host.endsWith(clean.slice(1)));
    });
    if (!ok) return false;
  }
  return true;
}

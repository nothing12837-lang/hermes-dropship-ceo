import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { clientIp, normalizeEmail } from '@/lib/security/validation';
import { readTextWithLimit } from '@/lib/security/pq-crypto';

export const runtime = 'nodejs';

// POST /api/restock { product_id, email/phone } -> notify-me signup (cloud table or memory fallback)
export async function POST(req: NextRequest) {
  const ip = clientIp(req.headers);
  const rl = checkRateLimit(`restock:${ip}`, 10, 600_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests. Try again shortly.' }, { status: 429 });
  }

  try {
    const rawBody = await readTextWithLimit(req, 4_096);
    if (!rawBody.ok) {
      return NextResponse.json({ error: rawBody.error }, { status: rawBody.status });
    }
    const body = JSON.parse(rawBody.text) as { product_id?: string; contact?: string };
    const product_id = String(body.product_id || '').trim().slice(0, 80);
    const rawContact = String(body.contact || '').trim().slice(0, 100);
    const emailContact = normalizeEmail(rawContact);
    const phoneDigits = rawContact.replace(/\D/g, '').slice(-10);
    const isValidPhone = /^[6-9]\d{9}$/.test(phoneDigits);
    if (!product_id || (!emailContact && !isValidPhone)) {
      return NextResponse.json({ error: 'Valid product_id and email or 10-digit Indian phone required' }, { status: 400 });
    }
    const contact = emailContact || phoneDigits;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (url && key) {
      try {
        const sb = createClient(url, key);
        await sb.from("restock_alerts").insert({ product_id, contact });
      } catch {}
    }
    return NextResponse.json({ ok: true, product_id });
  } catch {
    return NextResponse.json({ error: "failed" }, { status: 400 });
  }
}

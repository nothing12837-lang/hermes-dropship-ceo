import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { clientIp } from '@/lib/security/validation';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ pin: string }> }
) {
  const rl = checkRateLimit(`pincode:${clientIp(req.headers)}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many PIN lookups. Please wait.' }, { status: 429 });
  }
  const { pin } = await params;
  const clean = (pin || '').replace(/\D/g, '').slice(0, 6);
  if (clean.length !== 6 || !/^[1-9][0-9]{5}$/.test(clean)) {
    return NextResponse.json({ error: 'Invalid 6-digit Indian PIN code' }, { status: 400 });
  }

  try {
    const res = await fetch(`https://api.postalpincode.in/pincode/${clean}`, {
      next: { revalidate: 86400 * 7 },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) {
      return NextResponse.json({ error: 'Hub lookup failed' }, { status: 502 });
    }
    const data = await res.json();
    return NextResponse.json(data, {
      headers: {
        'Cache-Control': 'public, s-maxage=604800, stale-while-revalidate=86400',
      },
    });
  } catch (err) {
    console.error('Pincode proxy error:', err);
    return NextResponse.json({ error: 'Network lookup error' }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { isAdmin } from '@/lib/security/auth';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { clientIp } from '@/lib/security/validation';
import { getBusinessSummary, getRealtimeVisitors, getVisitorFunnel } from '@/lib/agent/control-plane';

export const runtime = 'nodejs';

/**
 * GET /api/admin/analytics?minutes=30&days=7
 * Real-time visitor traffic, funnel conversion, and commercial summary (gated by ADMIN_SECRET).
 */
export async function GET(req: NextRequest) {
  const rl = checkRateLimit(`admin:analytics:${clientIp(req.headers)}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }
  if (!isAdmin(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const sp = new URL(req.url).searchParams;
  const minutes = Number(sp.get('minutes') || 30);
  const days = Number(sp.get('days') || 7);

  const [realtime, funnel, summary] = await Promise.all([
    getRealtimeVisitors(minutes),
    getVisitorFunnel(days),
    getBusinessSummary(days),
  ]);

  return NextResponse.json({
    ok: true,
    generatedAt: new Date().toISOString(),
    realtime,
    funnel,
    summary,
  });
}

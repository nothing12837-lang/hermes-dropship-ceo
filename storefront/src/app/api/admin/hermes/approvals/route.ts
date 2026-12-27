import { NextRequest, NextResponse } from 'next/server';
import { isAdmin } from '@/lib/security/auth';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { clientIp } from '@/lib/security/validation';
import {
  IMPORTANT_ACTIONS,
  type ImportantActionName,
  executeApprovedAction,
  listPendingApprovals,
  rejectPendingAction,
  stageImportantAction,
} from '@/lib/agent/control-plane';

export const runtime = 'nodejs';

/**
 * GET  /api/admin/hermes/approvals — list pending and recent approval requests.
 * POST /api/admin/hermes/approvals — stage, approve+execute, or reject an important action.
 */
export async function GET(req: NextRequest) {
  const rl = checkRateLimit(`admin:hermes:get:${clientIp(req.headers)}`, 60, 60_000);
  if (!rl.allowed) return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const list = await listPendingApprovals();
  return NextResponse.json(list, { status: list.ok ? 200 : 500 });
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`admin:hermes:post:${clientIp(req.headers)}`, 40, 60_000);
  if (!rl.allowed) return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const decision = String(body.decision || '').trim().toLowerCase();

  if (decision === 'stage') {
    const action = String(body.action || '').trim() as ImportantActionName;
    if (!IMPORTANT_ACTIONS.has(action)) {
      return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
    }
    const args = (body.args && typeof body.args === 'object' ? body.args : {}) as Record<string, unknown>;
    const staged = await stageImportantAction(action, args, String(body.requestedBy || 'hermes-rest'));
    return NextResponse.json(staged, { status: staged.ok ? 200 : 400 });
  }

  if (decision === 'approve') {
    const approvalId = String(body.approvalId || '').trim();
    const approvalToken = typeof body.approvalToken === 'string' ? body.approvalToken.trim() : undefined;
    // Never accept caller-supplied `actor` — prevents bypassing Telegram/out-of-band gate.
    const res = await executeApprovedAction({
      approvalId,
      founderApproved: body.founderApproved === true,
      actor: 'hermes-rest',
      approvalToken,
    });
    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  }

  if (decision === 'reject') {
    const approvalId = String(body.approvalId || '').trim();
    const res = await rejectPendingAction({
      approvalId,
      reason: body.reason ? String(body.reason) : undefined,
    });
    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  }

  return NextResponse.json(
    { error: 'Invalid decision. Expected stage, approve, or reject.' },
    { status: 400 }
  );
}

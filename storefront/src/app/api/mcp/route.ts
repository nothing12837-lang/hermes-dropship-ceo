import { NextRequest, NextResponse } from 'next/server';
import { isAdmin } from '@/lib/security/auth';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { clientIp } from '@/lib/security/validation';
import {
  type ImportantActionName,
  executeApprovedAction,
  getBusinessSummary,
  getRealtimeVisitors,
  getVisitorFunnel,
  listOrdersOps,
  listPendingApprovals,
  listProductsOps,
  listReturnsOps,
  listSupportOps,
  listInboxEmailsOps,
  readInboxEmailOps,
  lookupCustomerOps,
  rejectPendingAction,
  stageImportantAction,
  triageSupportTicketInternal,
} from '@/lib/agent/control-plane';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

const MCP_TOOLS = [
  {
    name: 'get_realtime_visitors',
    description: 'Get live and 24-hour storefront visitors (5m, 30m, and full custom window up to 7 days / 10080 minutes — pass minutes: 1440 for complete 24-hour unique visitors, countries, cities, devices, referrers, active pages, and products). Safe read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        minutes: { type: 'number', description: 'Lookback window in minutes (5–10080, default 30; pass 1440 for full 24h data access).' },
      },
    },
  },
  {
    name: 'get_visitor_funnel',
    description: 'Get funnel conversion analytics (page_view -> view_item -> add_to_cart -> begin_checkout -> purchase), top traffic sources, cities, and products.',
    inputSchema: {
      type: 'object',
      properties: {
        days: { type: 'number', description: 'Lookback window in days (1-90, default 7).' },
      },
    },
  },
  {
    name: 'get_business_summary',
    description: 'Full live Rare Ember business snapshot: 5m/30m/24h unique visitors, top countries/cities/sources, orders, gross/net revenue, estimated Qikink landed costs, open support tickets, B2B leads, returns, pending approvals, and integration health.',
    inputSchema: {
      type: 'object',
      properties: {
        days: { type: 'number', description: 'Window in days (default 30).' },
      },
    },
  },
  {
    name: 'list_orders',
    description: 'List recent customer orders with Qikink tracking, payment breakdown (prepaid/partial_cod/cod), and estimated factory landed cost.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'Max orders (1-100, default 25).' },
        status: { type: 'string', description: 'Optional filter: paid, partial_paid_cod_pending, pending_cod, processing, shipped, delivered, cancelled, refunded.' },
        syncQikink: { type: 'boolean', description: 'When true, syncs live AWB/courier status from Qikink API first.' },
      },
    },
  },
  {
    name: 'lookup_customer',
    description: 'Customer 360 lookup by email, 10-digit phone number, customer name, or order ID across orders, support tickets, and return claims.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Email, phone, name, or order ID.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'list_support_tickets',
    description: 'List all customer support tickets, callback requests, and custom B2B leads.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'triage_support_ticket_internal',
    description: 'Low-risk internal ticket status update ONLY (open, in_progress, contacted) with optional internal notes. Does NOT send external emails.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Ticket ID (e.g. RE-TKT-...) or Lead ID.' },
        type: { type: 'string', enum: ['ticket', 'lead'], description: 'Record type (default ticket).' },
        status: { type: 'string', enum: ['open', 'in_progress', 'contacted'] },
        notes: { type: 'string' },
      },
      required: ['id', 'status'],
    },
  },
  {
    name: 'list_returns',
    description: 'List customer return, exchange, and store-credit claims.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_products',
    description: 'List active or paused Rare Ember catalog products with Qikink COGS, shipping, GST, and net profit margins.',
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string' },
        status: { type: 'string', enum: ['active', 'paused', 'all'] },
      },
    },
  },
  {
    name: 'send_support_reply',
    description: 'IMPORTANT ACTION (REQUIRES APPROVAL): Stages an official email reply to a customer from support@rareember.shop. Always returns an approvalId preview first; never sends until approve_and_execute is confirmed.',
    inputSchema: {
      type: 'object',
      properties: {
        ticketId: { type: 'string' },
        toEmail: { type: 'string' },
        customerName: { type: 'string' },
        subject: { type: 'string' },
        message: { type: 'string' },
        markResolved: { type: 'boolean' },
      },
      required: ['message'],
    },
  },
  {
    name: 'list_inbox_emails',
    description: 'Read incoming emails in support@rareember.shop (Hostinger Mail INBOX, Sent, Drafts). Safe read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        folder: { type: 'string', description: 'Folder name (default INBOX).' },
        limit: { type: 'number', description: 'Max messages to fetch (1-50, default 15).' },
        unseenOnly: { type: 'boolean', description: 'Return only unread messages.' },
      },
    },
  },
  {
    name: 'read_inbox_email',
    description: 'Read the full body text and headers of a specific support@rareember.shop email by UID.',
    inputSchema: {
      type: 'object',
      properties: {
        uid: { type: 'number', description: 'Email UID from list_inbox_emails.' },
        folder: { type: 'string', description: 'Folder name (default INBOX).' },
      },
      required: ['uid'],
    },
  },
  {
    name: 'reply_inbox_email',
    description: 'IMPORTANT ACTION (REQUIRES APPROVAL): Sends a threaded reply or new email from support@rareember.shop via Hostinger Mail API. Always stages APR-XXXXXX preview first.',
    inputSchema: {
      type: 'object',
      properties: {
        toEmail: { type: 'string', description: 'Optional if inReplyToUid is supplied.' },
        subject: { type: 'string' },
        message: { type: 'string' },
        inReplyToUid: { type: 'number', description: 'Optional UID from INBOX to thread reply directly.' },
        folder: { type: 'string' },
      },
      required: ['message'],
    },
  },
  {
    name: 'fulfill_qikink_order',
    description: 'IMPORTANT ACTION (REQUIRES APPROVAL): Submits a verified order to Qikink live print-on-demand production. Always stages an approvalId first for founder confirmation.',
    inputSchema: {
      type: 'object',
      properties: {
        orderId: { type: 'string' },
        force: { type: 'boolean' },
      },
      required: ['orderId'],
    },
  },
  {
    name: 'update_order_status',
    description: 'IMPORTANT ACTION (REQUIRES APPROVAL): Updates order status (e.g. delivered, shipped, cancelled, refunded) or tracking number. Marking delivered triggers tax invoice + loyalty voucher emails.',
    inputSchema: {
      type: 'object',
      properties: {
        orderId: { type: 'string' },
        status: { type: 'string' },
        trackingNumber: { type: 'string' },
        trackingUrl: { type: 'string' },
        codConfirmed: { type: 'boolean' },
      },
      required: ['orderId'],
    },
  },
  {
    name: 'release_return_action',
    description: 'IMPORTANT ACTION (REQUIRES APPROVAL): Releases 100% signed store credit, approves an exchange, or rejects a return claim.',
    inputSchema: {
      type: 'object',
      properties: {
        claimId: { type: 'string' },
        orderId: { type: 'string' },
        action: { type: 'string', enum: ['release_credit', 'approve_exchange', 'reject'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'update_product',
    description: 'IMPORTANT ACTION (REQUIRES APPROVAL): Updates product price, title, compareAtPrice, or active toggle (enforces AGENTS.md custom-printed drop rules).',
    inputSchema: {
      type: 'object',
      properties: {
        productId: { type: 'string' },
        price: { type: 'number' },
        compareAtPrice: { type: 'number' },
        title: { type: 'string' },
        active: { type: 'boolean' },
      },
      required: ['productId'],
    },
  },
  {
    name: 'run_daily_retention',
    description: 'IMPORTANT ACTION (REQUIRES APPROVAL): Triggers daily loyalty voucher reminder emails to eligible delivered customers.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'delete_record',
    description: 'IMPORTANT ACTION (REQUIRES APPROVAL): Permanently deletes an order/ticket/lead or pauses a product drop.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['order', 'ticket', 'lead', 'product'] },
        id: { type: 'string' },
      },
      required: ['kind', 'id'],
    },
  },
  {
    name: 'list_pending_approvals',
    description: 'Lists pending APR-... founder approval requests waiting for confirmation plus recent executed/rejected history.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'approve_and_execute',
    description: 'Executes a staged APR-... approval request ONLY AFTER founder Ajay explicitly replied yes/approve in chat.',
    inputSchema: {
      type: 'object',
      properties: {
        approvalId: { type: 'string', description: 'e.g. APR-A1B2C3' },
        founderApproved: { type: 'boolean', description: 'Must be true only after explicit founder approval.' },
        approvalToken: { type: 'string', description: 'Optional out-of-band founder confirmation token (required when MCP_FOUNDER_APPROVAL_TOKEN is set).' },
      },
      required: ['approvalId', 'founderApproved'],
    },
  },
  {
    name: 'reject_pending_action',
    description: 'Cancels/rejects a staged APR-... approval request.',
    inputSchema: {
      type: 'object',
      properties: {
        approvalId: { type: 'string' },
        reason: { type: 'string' },
      },
      required: ['approvalId'],
    },
  },
] as const;

const STAGED_TOOLS = new Set<string>([
  'send_support_reply',
  'reply_inbox_email',
  'fulfill_qikink_order',
  'update_order_status',
  'release_return_action',
  'update_product',
  'run_daily_retention',
  'delete_record',
]);

async function executeMcpTool(name: string, args: Record<string, unknown>) {
  if (STAGED_TOOLS.has(name)) {
    return await stageImportantAction(name as ImportantActionName, args, 'hermes-mcp');
  }

  switch (name) {
    case 'get_realtime_visitors':
      return await getRealtimeVisitors(typeof args.minutes === 'number' ? args.minutes : 30);
    case 'get_visitor_funnel':
      return await getVisitorFunnel(typeof args.days === 'number' ? args.days : 7);
    case 'get_business_summary':
      return await getBusinessSummary(typeof args.days === 'number' ? args.days : 30);
    case 'list_orders':
      return await listOrdersOps({
        limit: typeof args.limit === 'number' ? args.limit : 25,
        status: typeof args.status === 'string' ? args.status : undefined,
        syncQikink: Boolean(args.syncQikink),
      });
    case 'lookup_customer':
      return await lookupCustomerOps(String(args.query || ''));
    case 'list_support_tickets':
      return await listSupportOps();
    case 'triage_support_ticket_internal':
      return await triageSupportTicketInternal({
        id: String(args.id || ''),
        type: args.type === 'lead' ? 'lead' : 'ticket',
        status: (args.status as 'open' | 'in_progress' | 'contacted') || 'in_progress',
        notes: typeof args.notes === 'string' ? args.notes : undefined,
      });
    case 'list_returns':
      return await listReturnsOps();
    case 'list_inbox_emails':
      return await listInboxEmailsOps({
        folder: typeof args.folder === 'string' ? args.folder : 'INBOX',
        limit: typeof args.limit === 'number' ? args.limit : 15,
        unseenOnly: Boolean(args.unseenOnly),
      });
    case 'read_inbox_email':
      return await readInboxEmailOps({
        uid: Number(args.uid),
        folder: typeof args.folder === 'string' ? args.folder : 'INBOX',
      });
    case 'list_products':
      return await listProductsOps({
        search: typeof args.search === 'string' ? args.search : undefined,
        status: typeof args.status === 'string' ? args.status : 'active',
      });
    case 'list_pending_approvals':
      return await listPendingApprovals();
    case 'approve_and_execute':
      return await executeApprovedAction({
        approvalId: String(args.approvalId || ''),
        founderApproved: args.founderApproved === true,
        actor: 'hermes-mcp',
        approvalToken: typeof args.approvalToken === 'string' ? args.approvalToken : undefined,
      });
    case 'reject_pending_action':
      return await rejectPendingAction({
        approvalId: String(args.approvalId || ''),
        reason: typeof args.reason === 'string' ? args.reason : undefined,
      });
    default:
      return { ok: false, error: `Unknown MCP tool: ${name}` };
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      Allow: 'GET, POST, OPTIONS',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, Mcp-Session-Id',
    },
  });
}

export async function GET(req: NextRequest) {
  const rl = checkRateLimit(`mcp:get:${clientIp(req.headers)}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: 'Rate limit exceeded' }, { status: 429 });
  }
  if (!isAdmin(req)) {
    return NextResponse.json(
      { ok: false, error: 'Unauthorized. Provide Authorization: Bearer <ADMIN_SECRET>.' },
      { status: 401, headers: { 'WWW-Authenticate': 'Bearer realm="rareember-mcp"' } }
    );
  }
  return NextResponse.json({
    ok: true,
    name: 'rareember-ops-mcp',
    version: '2.0.0',
    protocol: 'MCP JSON-RPC 2.0 (Streamable HTTP)',
    approvalGate: 'strict_required_for_important_actions',
    toolCount: MCP_TOOLS.length,
    tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
  });
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`mcp:${clientIp(req.headers)}`, 90, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32005, message: 'Rate limit exceeded' } },
      { status: 429 }
    );
  }

  if (!isAdmin(req)) {
    return NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Unauthorized. Bearer ADMIN_SECRET required.' } },
      { status: 401, headers: { 'WWW-Authenticate': 'Bearer realm="rareember-mcp"' } }
    );
  }

  let body: JsonRpcRequest;
  try {
    body = (await req.json()) as JsonRpcRequest;
  } catch {
    return NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: invalid JSON' } },
      { status: 400 }
    );
  }

  const id = body.id ?? null;
  const method = String(body.method || '').trim();
  const params = (body.params && typeof body.params === 'object' ? body.params : {}) as Record<string, unknown>;

  if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
    return new NextResponse(null, { status: 202 });
  }

  if (method === 'ping') {
    return NextResponse.json({ jsonrpc: '2.0', id, result: {} });
  }

  if (method === 'initialize') {
    return NextResponse.json({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: String(params.protocolVersion || '2025-03-26'),
        capabilities: { tools: { listChanged: false } },
        serverInfo: {
          name: 'rareember-ops-mcp',
          version: '2.0.0',
        },
        instructions:
          'Rare Ember full business control server. Read tools execute directly. Any sensitive/important action returns APPROVAL_REQUIRED with an APR-... ID and preview; ALWAYS ask Ajay for confirmation before calling approve_and_execute.',
      },
    });
  }

  if (method === 'tools/list') {
    return NextResponse.json({
      jsonrpc: '2.0',
      id,
      result: { tools: MCP_TOOLS },
    });
  }

  if (method === 'tools/call') {
    const toolName = String(params.name || '').trim();
    const toolArgs = (params.arguments && typeof params.arguments === 'object' ? params.arguments : {}) as Record<string, unknown>;
    if (!toolName) {
      return NextResponse.json({
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: 'Missing tools/call params.name' },
      });
    }

    try {
      const output = await executeMcpTool(toolName, toolArgs);
      const ok = Boolean((output as any)?.ok !== false);
      return NextResponse.json({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
          isError: !ok,
        },
      });
    } catch (err: any) {
      console.error('[MCP] Tool execution error:', toolName, err);
      return NextResponse.json({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify({ ok: false, error: 'Tool execution failed' }) }],
          isError: true,
        },
      });
    }
  }

  return NextResponse.json({
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  });
}

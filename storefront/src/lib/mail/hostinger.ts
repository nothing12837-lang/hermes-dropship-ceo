import { normalizeEmail } from '@/lib/security/validation';

const HOSTINGER_MAIL_BASE = 'https://api.mail.hostinger.com/api/v1';

function getHostingerConfig(): { token: string; mailboxId: string | null } | null {
  const token = process.env.HOSTINGER_MAIL_API_TOKEN?.trim();
  if (!token) return null;
  const mailboxId = process.env.HOSTINGER_MAILBOX_ID?.trim() || null;
  return { token, mailboxId };
}

function safeFolder(folder?: string): string {
  const f = (folder || 'INBOX').trim();
  if (
    !/^[A-Za-z0-9._/-]{1,40}$/.test(f) ||
    f.includes('..') ||
    f.includes('//') ||
    f.startsWith('/') ||
    f.endsWith('/')
  ) {
    return 'INBOX';
  }
  return f;
}

async function resolveMailboxId(token: string, configuredId: string | null): Promise<string | null> {
  if (configuredId) return configuredId;
  try {
    const res = await fetch(`${HOSTINGER_MAIL_BASE}/me`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as any;
    const first = json?.data?.mailboxes?.[0]?.resourceId;
    return first ? String(first) : null;
  } catch {
    return null;
  }
}

export async function listHostingerInboxEmails(opts: {
  folder?: string;
  limit?: number;
  unseenOnly?: boolean;
} = {}) {
  const cfg = getHostingerConfig();
  if (!cfg) return { ok: false, error: 'HOSTINGER_MAIL_API_TOKEN is not configured' };

  const mailboxId = await resolveMailboxId(cfg.token, cfg.mailboxId);
  if (!mailboxId) return { ok: false, error: 'Could not resolve Hostinger mailbox resource ID' };

  const folder = safeFolder(opts.folder);
  const perPage = Math.min(50, Math.max(1, Math.round(Number(opts.limit) || 15)));

  try {
    const res = await fetch(
      `${HOSTINGER_MAIL_BASE}/mailboxes/${encodeURIComponent(mailboxId)}/folders/${encodeURIComponent(folder)}/messages?perPage=${perPage}`,
      {
        headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(10000),
      }
    );
    const json = (await res.json()) as any;
    if (!res.ok) {
      return { ok: false, error: json?.message || `Hostinger Mail API HTTP ${res.status}` };
    }

    const rawList = Array.isArray(json?.data) ? json.data : [];
    const mapped = rawList
      .filter((m: any) => (opts.unseenOnly ? Boolean(m.unseen) : true))
      .map((m: any) => ({
        uid: Number(m.uid),
        folder: m.path || folder,
        date: m.date,
        unseen: Boolean(m.unseen),
        subject: m.subject || '(No Subject)',
        fromName: m.from?.name || null,
        fromAddress: m.from?.address || null,
        replyTo: m.replyTo?.[0]?.address || m.from?.address || null,
        inReplyTo: m.inReplyTo || null,
        attachmentsCount: Array.isArray(m.attachments) ? m.attachments.length : 0,
      }));

    return {
      ok: true,
      mailboxAddress: 'support@rareember.shop',
      mailboxId,
      folder,
      totalInFolder: json?.pagination?.total ?? mapped.length,
      emails: mapped,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Hostinger Mail list failed' };
  }
}

export async function readHostingerEmail(params: { uid: number; folder?: string }) {
  const cfg = getHostingerConfig();
  if (!cfg) return { ok: false, error: 'HOSTINGER_MAIL_API_TOKEN is not configured' };

  const uid = Math.round(Number(params.uid));
  if (!Number.isFinite(uid) || uid <= 0) {
    return { ok: false, error: 'Valid positive email uid is required' };
  }

  const mailboxId = await resolveMailboxId(cfg.token, cfg.mailboxId);
  if (!mailboxId) return { ok: false, error: 'Could not resolve Hostinger mailbox resource ID' };

  const folder = safeFolder(params.folder);
  const base = `${HOSTINGER_MAIL_BASE}/mailboxes/${encodeURIComponent(mailboxId)}/folders/${encodeURIComponent(folder)}/messages/${uid}`;

  try {
    const [metaRes, textRes] = await Promise.all([
      fetch(base, {
        headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(10000),
      }),
      fetch(`${base}/text`, {
        headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(10000),
      }),
    ]);

    const metaJson = (await metaRes.json().catch(() => ({}))) as any;
    if (!metaRes.ok) {
      return { ok: false, error: metaJson?.message || `Email UID ${uid} lookup failed (HTTP ${metaRes.status})` };
    }
    const textJson = (await textRes.json().catch(() => ({}))) as any;
    const m = metaJson?.data || metaJson;

    return {
      ok: true,
      uid,
      folder,
      date: m.date,
      unseen: Boolean(m.unseen),
      subject: m.subject || '(No Subject)',
      fromName: m.from?.name || null,
      fromAddress: m.from?.address || null,
      replyTo: m.replyTo?.[0]?.address || m.from?.address || null,
      messageId: m.messageId || null,
      attachments: Array.isArray(m.attachments)
        ? m.attachments.map((a: any) => ({ filename: a.filename, contentType: a.contentType, sizeBytes: a.sizeBytes }))
        : [],
      text: String(textJson?.data?.text || textJson?.text || '').slice(0, 6000),
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Hostinger email read failed' };
  }
}

export async function sendHostingerReply(params: {
  toEmail: string;
  subject: string;
  message: string;
  inReplyToUid?: number;
  folder?: string;
}) {
  const cfg = getHostingerConfig();
  if (!cfg) return { ok: false, error: 'HOSTINGER_MAIL_API_TOKEN is not configured' };

  const mailboxId = await resolveMailboxId(cfg.token, cfg.mailboxId);
  if (!mailboxId) return { ok: false, error: 'Could not resolve Hostinger mailbox resource ID' };

  const toEmail = normalizeEmail(params.toEmail);
  if (!toEmail) {
    return { ok: false, error: 'Valid recipient email is required' };
  }

  const subject = String(params.subject || 'Re: Rare Ember Support').replace(/[\r\n]+/g, ' ').trim();
  const text = String(params.message || '').trim();
  if (!text || text.length < 3) {
    return { ok: false, error: 'Message body is required' };
  }

  const payload: Record<string, unknown> = {
    to: [toEmail],
    subject,
    text,
  };
  if (params.inReplyToUid && Number.isFinite(Number(params.inReplyToUid))) {
    payload.inReplyTo = {
      folder: safeFolder(params.folder),
      uid: Math.round(Number(params.inReplyToUid)),
    };
  }

  try {
    const res = await fetch(`${HOSTINGER_MAIL_BASE}/mailboxes/${encodeURIComponent(mailboxId)}/send`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000),
    });
    const json = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) {
      return { ok: false, error: json?.message || `Hostinger send failed (HTTP ${res.status})` };
    }
    return { ok: true, toEmail, subject, mailboxId, response: json?.data || json };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Hostinger email send failed' };
  }
}

export async function registerHostingerWebhook(webhookUrl: string) {
  const cfg = getHostingerConfig();
  if (!cfg) return { ok: false, error: 'HOSTINGER_MAIL_API_TOKEN is not configured' };

  const mailboxId = await resolveMailboxId(cfg.token, cfg.mailboxId);
  if (!mailboxId) return { ok: false, error: 'Could not resolve Hostinger mailbox resource ID' };

  const res = await fetch(`${HOSTINGER_MAIL_BASE}/mailboxes/${encodeURIComponent(mailboxId)}/webhooks`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      name: 'Rare Ember Hermes Auto-Triage',
      description: 'Auto-drafts support replies and stages APR founder approval on incoming emails',
      events: ['message.received'],
      status: 'active',
      url: webhookUrl,
    }),
    signal: AbortSignal.timeout(12000),
  });
  const json = (await res.json().catch(() => ({}))) as any;
  return { ok: res.ok, status: res.status, data: json?.data || json };
}

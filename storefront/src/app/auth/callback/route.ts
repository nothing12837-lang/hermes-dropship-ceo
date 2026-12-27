import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getCanonicalSiteUrl, safeRedirectPath } from '@/lib/canonical';

/**
 * Supabase Auth Callback Route.
 * Exchanges the auth code using a per-request stateless client (never shares a
 * module-level singleton across concurrent requests) and redirects safely.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') || '/';
  const siteUrl = getCanonicalSiteUrl();

  if (code) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (supabaseUrl && supabaseAnon) {
      try {
        const reqClient = createClient(supabaseUrl, supabaseAnon, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
        const { error } = await reqClient.auth.exchangeCodeForSession(code);
        if (error) {
          console.error('[Auth Callback] Code exchange error:', error.message);
        }
      } catch (e: any) {
        console.error('[Auth Callback] Exception during code exchange:', e?.message || e);
      }
    }
  }

  // Strictly validate relative path against backslashes, control chars, and cross-origin resolution
  const safeNext = safeRedirectPath(next, '/');
  const targetUrl = new URL(safeNext, siteUrl);
  if (targetUrl.origin !== new URL(siteUrl).origin) {
    return NextResponse.redirect(siteUrl);
  }

  return NextResponse.redirect(targetUrl.toString());
}

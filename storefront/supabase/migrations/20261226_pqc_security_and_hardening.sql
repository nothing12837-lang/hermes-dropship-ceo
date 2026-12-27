-- Migration: 20261226_pqc_security_and_hardening.sql
-- Hardens atomic store-credit release, persistent cross-instance rate limiting,
-- COD OTP replay protection, and review moderation columns.

-- 1. Safe order-scoped atomic store-credit release (prevents TOCTOU race unlocking spent credit).
CREATE OR REPLACE FUNCTION public.release_store_credit_atomic(p_code text, p_order_id text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean text := upper(trim(coalesce(p_code, '')));
  v_rc integer := 0;
  v_ret integer := 0;
BEGIN
  IF v_clean = '' OR coalesce(trim(p_order_id), '') = '' THEN
    RETURN false;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('store_credit:' || v_clean));

  UPDATE public.return_claims
  SET is_redeemed = false,
      redeemed_order_id = null,
      updated_at = now()
  WHERE upper(trim(voucher_code)) = v_clean
    AND status = 'credit_released'
    AND is_redeemed = true
    AND redeemed_order_id = p_order_id;
  GET DIAGNOSTICS v_rc = ROW_COUNT;

  UPDATE public.returns
  SET is_redeemed = false,
      redeemed_order_id = null,
      updated_at = now()
  WHERE upper(trim(voucher_code)) = v_clean
    AND status = 'credit_released'
    AND is_redeemed = true
    AND redeemed_order_id = p_order_id;
  GET DIAGNOSTICS v_ret = ROW_COUNT;

  RETURN (v_rc + v_ret) > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.release_store_credit_atomic(text, text) FROM anon, authenticated, PUBLIC;
GRANT EXECUTE ON FUNCTION public.release_store_credit_atomic(text, text) TO service_role;

-- 2. Persistent cross-instance sliding-window rate limiter table & RPC (defeats serverless bypass).
CREATE TABLE IF NOT EXISTS public.security_rate_limits (
  bucket_key text PRIMARY KEY,
  hits integer NOT NULL DEFAULT 1,
  window_reset_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.security_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_rate_limits FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.security_rate_limits FROM anon, authenticated, PUBLIC;
GRANT ALL ON TABLE public.security_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.check_rate_limit_atomic(p_key text, p_limit integer, p_window_ms integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_reset timestamptz := v_now + make_interval(secs => greatest(1, ceil(p_window_ms::numeric / 1000.0))::double precision);
  v_hits integer;
BEGIN
  IF coalesce(trim(p_key), '') = '' OR p_limit <= 0 THEN
    RETURN false;
  END IF;

  INSERT INTO public.security_rate_limits (bucket_key, hits, window_reset_at, updated_at)
  VALUES (p_key, 1, v_reset, v_now)
  ON CONFLICT (bucket_key) DO UPDATE
  SET hits = CASE
        WHEN security_rate_limits.window_reset_at <= v_now THEN 1
        ELSE security_rate_limits.hits + 1
      END,
      window_reset_at = CASE
        WHEN security_rate_limits.window_reset_at <= v_now THEN v_reset
        ELSE security_rate_limits.window_reset_at
      END,
      updated_at = v_now
  RETURNING hits INTO v_hits;

  RETURN v_hits <= p_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.check_rate_limit_atomic(text, integer, integer) FROM anon, authenticated, PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_rate_limit_atomic(text, integer, integer) TO service_role;

-- 3. Single-use consumed token / OTP nonce table (prevents token replay across serverless instances).
CREATE TABLE IF NOT EXISTS public.security_consumed_nonces (
  nonce_hash text PRIMARY KEY,
  purpose text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_security_consumed_nonces_exp ON public.security_consumed_nonces(expires_at);
ALTER TABLE public.security_consumed_nonces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_consumed_nonces FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.security_consumed_nonces FROM anon, authenticated, PUBLIC;
GRANT ALL ON TABLE public.security_consumed_nonces TO service_role;

-- 4. Review moderation column (prevents unauthenticated spam/abusive content from auto-publishing).
ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'approved';
ALTER TABLE public.reviews DROP CONSTRAINT IF EXISTS reviews_status_check;
ALTER TABLE public.reviews ADD CONSTRAINT reviews_status_check CHECK (status IN ('pending', 'approved', 'rejected'));

-- 5. Dedicated client idempotency key column on orders (prevents colliding with stripe_session_id / order_ UUIDs).
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS client_idempotency_key text;
CREATE INDEX IF NOT EXISTS idx_orders_email_idemp ON public.orders(user_email, client_idempotency_key) WHERE client_idempotency_key IS NOT NULL;

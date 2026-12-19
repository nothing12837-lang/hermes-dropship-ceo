-- Security Audit Hardening Migration (run-1)
-- 1. Remove overbroad USING (true) SELECT policy on public.products so inactive/purged rows stay hidden.
DROP POLICY IF EXISTS "public read products" ON public.products;

-- 2. Ensure public.loyalty_vouchers has strict RLS and no anon/authenticated table access.
CREATE TABLE IF NOT EXISTS public.loyalty_vouchers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  customer_email text NOT NULL,
  customer_name text,
  source_order_id text UNIQUE,
  purchased_item_title text,
  amount_inr integer NOT NULL,
  min_order_value integer NOT NULL DEFAULT 669,
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  is_redeemed boolean NOT NULL DEFAULT false,
  redeemed_order_id text,
  redeemed_at timestamptz,
  reminder_sent_at timestamptz
);

ALTER TABLE public.loyalty_vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_vouchers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.loyalty_vouchers FROM anon, authenticated, PUBLIC;
GRANT ALL ON TABLE public.loyalty_vouchers TO service_role;

-- 3. Fix dual-table race in redeem_store_credit_atomic: lock & flip BOTH return_claims and returns atomically.
CREATE OR REPLACE FUNCTION public.redeem_store_credit_atomic(p_code text, p_order_id text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean text := upper(trim(coalesce(p_code, '')));
  v_rc_updated integer := 0;
  v_ret_updated integer := 0;
  v_already_redeemed boolean := false;
BEGIN
  IF v_clean = '' THEN
    RETURN false;
  END IF;

  -- Serialize concurrent attempts on the same voucher code inside one transaction.
  PERFORM pg_advisory_xact_lock(hashtext('store_credit:' || v_clean));

  IF EXISTS (
    SELECT 1 FROM public.return_claims
    WHERE upper(trim(voucher_code)) = v_clean AND is_redeemed = true
  ) OR EXISTS (
    SELECT 1 FROM public.returns
    WHERE upper(trim(voucher_code)) = v_clean AND is_redeemed = true
  ) THEN
    v_already_redeemed := true;
  END IF;

  IF v_already_redeemed THEN
    RETURN false;
  END IF;

  UPDATE public.return_claims
  SET is_redeemed = true,
      redeemed_order_id = p_order_id,
      redeemed_at = now(),
      updated_at = now()
  WHERE upper(trim(voucher_code)) = v_clean
    AND status = 'credit_released'
    AND coalesce(is_redeemed, false) = false;
  GET DIAGNOSTICS v_rc_updated = ROW_COUNT;

  UPDATE public.returns
  SET is_redeemed = true,
      redeemed_order_id = p_order_id,
      redeemed_at = now(),
      updated_at = now()
  WHERE upper(trim(voucher_code)) = v_clean
    AND status = 'credit_released'
    AND coalesce(is_redeemed, false) = false;
  GET DIAGNOSTICS v_ret_updated = ROW_COUNT;

  RETURN (v_rc_updated + v_ret_updated) > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_store_credit_atomic(text, text) FROM anon, authenticated, PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_store_credit_atomic(text, text) TO service_role;

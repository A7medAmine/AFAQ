ALTER TABLE "admin_users" ADD COLUMN "pinned_tabs" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint

-- Each active admin may customize their own pinned console tabs without
-- granting direct UPDATE on admin_users (which holds role_id and is_active).
CREATE OR REPLACE FUNCTION public.set_my_pinned_tabs(p_tabs text[]) RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_tabs text[];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE insufficient_privilege;
  END IF;

  SELECT coalesce(array_agg(t ORDER BY first_ord), '{}')
  INTO v_tabs
  FROM (
    SELECT trim(u.t) AS t, min(u.ord) AS first_ord
    FROM unnest(coalesce(p_tabs, '{}')) WITH ORDINALITY AS u(t, ord)
    WHERE u.t IS NOT NULL AND length(trim(u.t)) > 0
    GROUP BY trim(u.t)
  ) dedup;

  UPDATE public.admin_users
  SET pinned_tabs = v_tabs,
      updated_at = now()
  WHERE user_id = auth.uid() AND is_active = true;

  IF NOT FOUND THEN
    RAISE insufficient_privilege;
  END IF;

  RETURN v_tabs;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.set_my_pinned_tabs(text[]) FROM PUBLIC, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.set_my_pinned_tabs(text[]) TO authenticated;

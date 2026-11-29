CREATE TABLE "monthly_heroes" (
	"award_month" date NOT NULL,
	"member_id" bigint NOT NULL,
	"awarded_by" uuid NOT NULL,
	"awarded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "monthly_heroes_award_month_member_id_pk" PRIMARY KEY("award_month","member_id"),
	CONSTRAINT "monthly_heroes_month_start" CHECK (extract(day from "monthly_heroes"."award_month") = 1)
);
--> statement-breakpoint
ALTER TABLE "monthly_heroes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "monthly_heroes" ADD CONSTRAINT "monthly_heroes_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Clients use the projections below; even HR does not write the ledger directly.
REVOKE ALL ON public.monthly_heroes FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE FUNCTION public.hero_award_month() RETURNS date
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT date_trunc('month', now() AT TIME ZONE 'Africa/Algiers')::date;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.hero_award_month() FROM PUBLIC, anon, authenticated;--> statement-breakpoint

-- Only the display name and approved photo leave the roster, even when signed in.
CREATE FUNCTION public.current_monthly_heroes() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('month', to_char(public.hero_award_month(), 'YYYY-MM'), 'heroes',
    coalesce(jsonb_agg(jsonb_build_object('name', coalesce(nullif(m.preferred_name, ''), m.full_name),
      'photo_url', m.photo_url) ORDER BY coalesce(nullif(m.preferred_name, ''), m.full_name), m.id), '[]'::jsonb))
  FROM public.monthly_heroes h JOIN public.members m ON m.id = h.member_id
  WHERE h.award_month = public.hero_award_month() AND coalesce(m.status, 'active') = 'active';
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.current_monthly_heroes() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.current_monthly_heroes() TO anon, authenticated;--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.portal_member_of_month() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('month', to_char(h.award_month, 'YYYY-MM'))
  FROM public.monthly_heroes h JOIN public.members m ON m.id = h.member_id
  WHERE h.member_id = public.current_member_id() AND h.award_month = public.hero_award_month()
    AND coalesce(m.status, 'active') = 'active';
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.portal_member_of_month() FROM PUBLIC, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.portal_member_of_month() TO authenticated;--> statement-breakpoint

-- hr.manage alone is enough to use this picker without granting broader roster access.
CREATE FUNCTION public.admin_monthly_heroes() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE club_month date := public.hero_award_month();
BEGIN
  IF NOT public.has_permission('hr.manage') THEN RAISE insufficient_privilege; END IF;
  RETURN (SELECT jsonb_build_object('month', to_char(club_month, 'YYYY-MM'), 'members',
    coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.full_name, 'member_code', m.member_code,
      'active', coalesce(m.status, 'active') = 'active', 'awarded', h.member_id IS NOT NULL)
      ORDER BY m.full_name, m.id), '[]'::jsonb))
    FROM public.members m LEFT JOIN public.monthly_heroes h ON h.member_id = m.id AND h.award_month = club_month
    WHERE coalesce(m.status, 'active') = 'active' OR h.member_id IS NOT NULL);
END;
$$;--> statement-breakpoint
CREATE FUNCTION public.set_monthly_hero(p_member_id bigint, p_month date, p_awarded boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.has_permission('hr.manage') THEN RAISE insufficient_privilege; END IF;
  IF p_month IS DISTINCT FROM public.hero_award_month() THEN
    RAISE EXCEPTION 'The award month has changed. Review the current month and try again.';
  END IF;
  IF p_member_id IS NULL OR p_awarded IS NULL THEN RAISE EXCEPTION 'Choose a member and an award action.'; END IF;
  IF p_awarded THEN
    PERFORM 1 FROM public.members WHERE id = p_member_id AND coalesce(status, 'active') = 'active' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Only active members can receive this award.'; END IF;
    INSERT INTO public.monthly_heroes (award_month, member_id, awarded_by) VALUES (p_month, p_member_id, auth.uid())
    ON CONFLICT (award_month, member_id) DO NOTHING;
  ELSE
    DELETE FROM public.monthly_heroes WHERE award_month = p_month AND member_id = p_member_id;
  END IF;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.admin_monthly_heroes(), public.set_monthly_hero(bigint, date, boolean) FROM PUBLIC, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.admin_monthly_heroes(), public.set_monthly_hero(bigint, date, boolean) TO authenticated;

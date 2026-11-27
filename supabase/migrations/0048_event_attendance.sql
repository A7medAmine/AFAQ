CREATE TABLE "event_attendance" (
	"registration_id" bigint PRIMARY KEY NOT NULL,
	"checked_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	"checked_in_by" uuid NOT NULL,
	"source" text NOT NULL
);
--> statement-breakpoint
-- Keep previously issued passes and printed badges readable. Only new
-- registrations get the opaque token, so they never accept the old format.
ALTER TABLE "event_registrations" ADD COLUMN "pass_token" uuid;--> statement-breakpoint
ALTER TABLE "event_registrations" ALTER COLUMN "pass_token" SET DEFAULT gen_random_uuid();--> statement-breakpoint
ALTER TABLE "event_attendance" ADD CONSTRAINT "event_attendance_registration_id_event_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."event_registrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_pass_token_unique" UNIQUE("pass_token");--> statement-breakpoint

-- Resolve the caller, never a member id supplied by the browser. A public
-- signup can match by email only while it is not linked to another member.
CREATE FUNCTION public.portal_event_pass(p_event_id bigint) RETURNS jsonb AS $$
  SELECT CASE WHEN r.status = 'approved' AND r.qr_code IS NOT NULL THEN
    jsonb_build_object('qr_code', r.qr_code, 'checked_in_at', a.checked_in_at) END
  FROM public.members m
  JOIN public.event_registrations r ON r.member_id = m.id
    OR (r.member_id IS NULL AND lower(r.email) = lower(m.email))
  JOIN public.events e ON e.id = r.event_id AND e.is_published
  LEFT JOIN public.event_attendance a ON a.registration_id = r.id
  WHERE m.id = public.current_member_id() AND e.id = p_event_id
  ORDER BY (r.member_id IS NOT NULL) DESC, r.created_at DESC, r.id DESC LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '';--> statement-breakpoint
REVOKE ALL ON FUNCTION public.portal_event_pass(bigint) FROM PUBLIC, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.portal_event_pass(bigint) TO authenticated;--> statement-breakpoint

-- Use the same registration to show the status and to open its pass. This
-- matters if an unlinked public signup and a member signup share an address.
CREATE OR REPLACE FUNCTION public.portal_events()
RETURNS TABLE (id bigint, title_en text, title_ar text, title_fr text,
  description_en text, description_ar text, description_fr text, date date, "time" time,
  location_en text, location_ar text, location_fr text, poster_url text,
  registration_open boolean, is_full boolean, registration_status text) AS $$
  SELECT e.id, e.title_en, e.title_ar, e.title_fr, e.description_en, e.description_ar, e.description_fr,
    e.date, e.time, e.location_en, e.location_ar, e.location_fr, e.poster_url, coalesce(e.registration_open, false),
    coalesce(e.max_participants, 0) > 0 AND (SELECT count(*) FROM public.event_registrations x
      WHERE x.event_id = e.id AND x.status = 'approved') >= e.max_participants, r.status
  FROM public.events e CROSS JOIN public.members m
  LEFT JOIN LATERAL (SELECT x.status FROM public.event_registrations x
    WHERE x.event_id = e.id AND (x.member_id = m.id OR (x.member_id IS NULL AND lower(x.email) = lower(m.email)))
    ORDER BY (x.member_id IS NOT NULL) DESC, x.created_at DESC, x.id DESC LIMIT 1) r ON true
  WHERE m.id = public.current_member_id() AND e.is_published AND (e.date >= current_date OR r.status IS NOT NULL)
  ORDER BY (e.date < current_date), CASE WHEN e.date >= current_date THEN e.date END, e.date DESC;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '';--> statement-breakpoint

-- Same built-in fallback and saved role overrides as the registration guard.
CREATE FUNCTION public.can_manage_event_registrations() RETURNS boolean AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_users u JOIN public.admin_roles r ON r.id = u.role_id
    WHERE u.user_id = auth.uid() AND u.is_active AND (r.name IN ('owner', 'super_admin')
      OR coalesce('events.registrations.manage' = ANY(r.permissions), r.name = 'event_manager'))
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '';--> statement-breakpoint
REVOKE ALL ON FUNCTION public.can_manage_event_registrations() FROM PUBLIC, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.can_manage_event_registrations() TO authenticated;--> statement-breakpoint
CREATE POLICY attendance_events_read ON public.events FOR SELECT TO authenticated
  USING ((SELECT public.can_manage_event_registrations()));--> statement-breakpoint
ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS admin_all_event_registrations ON public.event_registrations;--> statement-breakpoint
CREATE POLICY admin_all_event_registrations ON public.event_registrations FOR ALL TO authenticated
  USING ((SELECT public.can_manage_event_registrations())) WITH CHECK ((SELECT public.can_manage_event_registrations()));--> statement-breakpoint
ALTER TABLE public.event_attendance ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.event_attendance FROM PUBLIC, anon, authenticated;--> statement-breakpoint
GRANT SELECT ON public.event_attendance TO authenticated;--> statement-breakpoint
CREATE POLICY attendance_read ON public.event_attendance FOR SELECT TO authenticated
  USING ((SELECT public.can_manage_event_registrations()));--> statement-breakpoint

-- A paper mark uses the registration id. A scan uses the token, or the id
-- and email on a legacy pass. Both record the first check-in exactly once.
CREATE FUNCTION public.admin_event_check_in(p_event_id bigint, p_registration_id bigint DEFAULT NULL,
  p_pass_token uuid DEFAULT NULL, p_legacy_email text DEFAULT NULL) RETURNS jsonb AS $$
DECLARE
  reg record;
  stamp timestamptz;
  added boolean;
BEGIN
  IF NOT public.can_manage_event_registrations() THEN
    RAISE EXCEPTION 'Not allowed to check in attendees' USING ERRCODE = '42501';
  END IF;
  IF (p_registration_id IS NULL) = (p_pass_token IS NULL) OR (p_pass_token IS NOT NULL AND p_legacy_email IS NOT NULL) THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;
  SELECT r.id, r.full_name INTO reg FROM public.event_registrations r
  WHERE r.event_id = p_event_id AND r.status = 'approved'
    AND (r.pass_token = p_pass_token OR (r.id = p_registration_id
      AND (p_legacy_email IS NULL OR (r.pass_token IS NULL AND lower(r.email) = lower(p_legacy_email)))))
  FOR SHARE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'invalid'); END IF;

  INSERT INTO public.event_attendance(registration_id, checked_in_by, source)
  VALUES (reg.id, auth.uid(), CASE WHEN p_pass_token IS NULL AND p_legacy_email IS NULL THEN 'manual' ELSE 'qr' END)
  ON CONFLICT (registration_id) DO NOTHING RETURNING checked_in_at INTO stamp;
  added := FOUND;
  IF NOT added THEN
    SELECT checked_in_at INTO stamp FROM public.event_attendance WHERE registration_id = reg.id;
  END IF;
  RETURN jsonb_build_object('status', CASE WHEN added THEN 'present' ELSE 'already_present' END,
    'registration_id', reg.id, 'name', reg.full_name, 'checked_in_at', stamp);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';--> statement-breakpoint
REVOKE ALL ON FUNCTION public.admin_event_check_in(bigint,bigint,uuid,text) FROM PUBLIC, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.admin_event_check_in(bigint,bigint,uuid,text) TO authenticated;

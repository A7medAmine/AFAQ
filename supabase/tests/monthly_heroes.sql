-- Run with psql -X -v ON_ERROR_STOP=1 -f supabase/tests/monthly_heroes.sql against a
-- freshly migrated test database with the club's normal member RLS enabled.
BEGIN;
SET LOCAL plpgsql.check_asserts = on;
SET LOCAL TIME ZONE 'Pacific/Honolulu';

DO $$
DECLARE
  club_month date := date_trunc('month', now() AT TIME ZONE 'Africa/Algiers')::date;
  last_month date := (club_month - interval '1 month')::date;
  month_label text := to_char(club_month, 'YYYY-MM');
  hr uuid := gen_random_uuid(); owner_uid uuid := gen_random_uuid();
  a_uid uuid := gen_random_uuid(); b_uid uuid := gen_random_uuid(); points_uid uuid := gen_random_uuid();
  role_id bigint; a bigint; b bigint; points_leader bigint;
  picker jsonb;
BEGIN
  INSERT INTO public.admin_roles (name, label, permissions) VALUES ('test_heroes_hr', 'Test HR', '{hr.manage}') RETURNING id INTO role_id;
  INSERT INTO public.admin_users (user_id, email, role_id) VALUES (hr, 'hr@example.test', role_id),
    (owner_uid, 'owner@example.test', (SELECT id FROM public.admin_roles WHERE name = 'owner'));
  INSERT INTO public.members (full_name, preferred_name, email, photo_url, photo_pending_url, user_id)
    VALUES ('Amina Test', 'Amina', 'a@example.test', '/approved.jpg', '/pending-a.jpg', a_uid) RETURNING id INTO a;
  INSERT INTO public.members (full_name, email, photo_pending_url, user_id)
    VALUES ('Ziad Test', 'b@example.test', '/pending-b.jpg', b_uid) RETURNING id INTO b;
  INSERT INTO public.members (full_name, email, user_id) VALUES ('Points Leader', 'c@example.test', points_uid) RETURNING id INTO points_leader;
  INSERT INTO public.point_entries (member_id, points, reason, created_at)
    VALUES (points_leader, 1000, 'Test', last_month + interval '10 days');
  INSERT INTO public.monthly_heroes (award_month, member_id, awarded_by) VALUES (last_month, a, hr);

  SET LOCAL ROLE anon;
  ASSERT public.current_monthly_heroes() = jsonb_build_object('month', month_label, 'heroes', '[]'::jsonb), 'Past awards must expire';
  ASSERT NOT has_table_privilege(current_user, 'public.monthly_heroes', 'SELECT,INSERT,UPDATE,DELETE');
  ASSERT NOT has_function_privilege(current_user, 'public.portal_member_of_month()', 'EXECUTE');
  ASSERT NOT has_function_privilege(current_user, 'public.admin_monthly_heroes()', 'EXECUTE');
  ASSERT NOT has_function_privilege(current_user, 'public.set_monthly_hero(bigint,date,boolean)', 'EXECUTE');

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', points_uid::text, true);
  ASSERT public.portal_member_of_month() IS NULL, 'Last month’s top scorer must not win automatically';
  BEGIN
    PERFORM public.admin_monthly_heroes(); ASSERT false, 'Ordinary member could read the HR picker';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.set_monthly_hero(points_leader, club_month, true); ASSERT false, 'Ordinary member could award a hero';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  PERFORM set_config('request.jwt.claim.sub', hr::text, true);
  ASSERT NOT EXISTS (SELECT FROM public.members WHERE id = a), 'HR-only fixture must lack roster access';
  ASSERT NOT has_table_privilege(current_user, 'public.monthly_heroes', 'SELECT,INSERT,UPDATE,DELETE');
  picker := public.admin_monthly_heroes();
  ASSERT picker->>'month' = month_label AND picker->'members' @> jsonb_build_array(jsonb_build_object('id', a, 'awarded', false));
  BEGIN
    PERFORM public.set_monthly_hero(a, last_month, false); ASSERT false, 'A stale editor removed an earlier award';
  EXCEPTION WHEN raise_exception THEN NULL; END;
  PERFORM public.set_monthly_hero(a, club_month, true);
  PERFORM set_config('request.jwt.claim.sub', owner_uid::text, true);
  PERFORM public.set_monthly_hero(a, club_month, true);
  PERFORM public.set_monthly_hero(b, club_month, true);

  SET LOCAL ROLE anon;
  ASSERT public.current_monthly_heroes() = jsonb_build_object('month', month_label, 'heroes',
    '[{"name":"Amina","photo_url":"/approved.jpg"},{"name":"Ziad Test","photo_url":null}]'::jsonb),
    'Publish exactly the two display names and approved photos';
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', a_uid::text, true);
  ASSERT public.portal_member_of_month() = jsonb_build_object('month', month_label), 'Zero-point recipient did not get the theme';
  PERFORM set_config('request.jwt.claim.sub', points_uid::text, true);
  ASSERT public.portal_member_of_month() IS NULL, 'A different member inherited the award';

  RESET ROLE;
  ASSERT (SELECT awarded_by = hr FROM public.monthly_heroes WHERE award_month = club_month AND member_id = a), 'Duplicate grant replaced the original award';
  UPDATE public.members SET status = 'suspended' WHERE id = b;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', b_uid::text, true);
  ASSERT public.portal_member_of_month() IS NULL;
  ASSERT jsonb_array_length(public.current_monthly_heroes()->'heroes') = 1, 'Suspended member stayed public';
  PERFORM set_config('request.jwt.claim.sub', hr::text, true);
  ASSERT public.admin_monthly_heroes()->'members' @> jsonb_build_array(jsonb_build_object('id', b, 'awarded', true, 'active', false));
  PERFORM public.set_monthly_hero(b, club_month, false);
  BEGIN
    PERFORM public.set_monthly_hero(b, club_month, true); ASSERT false, 'Inactive member could be awarded';
  EXCEPTION WHEN raise_exception THEN NULL; END;
  PERFORM set_config('request.jwt.claim.sub', a_uid::text, true);
  ASSERT public.portal_member_of_month() IS NOT NULL, 'Removing a co-recipient removed both awards';
  PERFORM set_config('request.jwt.claim.sub', hr::text, true);
  PERFORM public.set_monthly_hero(a, club_month, false);
  PERFORM set_config('request.jwt.claim.sub', a_uid::text, true);
  ASSERT public.portal_member_of_month() IS NULL, 'Removed recipient kept the theme';
  ASSERT public.current_monthly_heroes()->'heroes' = '[]'::jsonb;
  RESET ROLE;
  ASSERT EXISTS (SELECT FROM public.monthly_heroes WHERE member_id = a AND award_month = last_month), 'Earlier award was lost';
END $$;

ROLLBACK;

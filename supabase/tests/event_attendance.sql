-- Run with psql -v ON_ERROR_STOP=1 on a disposable migrated database.
BEGIN;
SET LOCAL plpgsql.check_asserts = on;
INSERT INTO events (id, title_en, date, is_published, registration_open) OVERRIDING SYSTEM VALUE VALUES
  (-481, 'Portal signup', current_date + 1, true, true), (-482, 'Public signup', current_date, true, true),
  (-483, 'Draft', current_date, false, false), (-484, 'Different member', current_date, true, true);
INSERT INTO members (id, user_id, full_name, email) OVERRIDING SYSTEM VALUE VALUES
  (-481, '00000000-0000-4000-8000-000000000481', 'Test member', 'one@attendance.test'),
  (-482, '00000000-0000-4000-8000-000000000482', 'Other member', 'two@attendance.test');
INSERT INTO admin_roles (name, label, permissions) VALUES ('test_door', 'Door', ARRAY['events.registrations.manage']);
INSERT INTO admin_users (role_id, user_id, email) SELECT id, '00000000-0000-4000-8000-000000000483', 'door@attendance.test'
  FROM admin_roles WHERE name = 'test_door';

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000481';
DO $$ BEGIN
  ASSERT portal_register_event(-481) = 'ok';
  ASSERT portal_register_event(-481) = 'duplicate';
  ASSERT (SELECT registration_status FROM portal_events() WHERE id = -481) = 'pending';
  ASSERT portal_event_pass(-481) IS NULL, 'Pending signup must not get a pass';
END $$;
RESET ROLE;
UPDATE event_registrations SET status = 'approved', qr_code = 'stored-member-png' WHERE event_id = -481;
INSERT INTO event_registrations (id, event_id, member_id, full_name, email, status, pass_token, qr_code) OVERRIDING SYSTEM VALUE VALUES
  (-481, -481, NULL, 'Unlinked duplicate', 'one@attendance.test', 'pending', DEFAULT, NULL),
  (-482, -482, NULL, 'Legacy attendee', 'ONE@attendance.test', 'approved', NULL, 'stored-legacy-png'),
  (-483, -483, -481, 'Draft attendee', 'one@attendance.test', 'approved', DEFAULT, 'draft-png'),
  (-484, -484, -482, 'Other member', 'one@attendance.test', 'approved', DEFAULT, 'other-png'),
  (-485, -481, NULL, 'Cancelled attendee', 'cancel@attendance.test', 'cancelled', DEFAULT, NULL);

SET LOCAL ROLE authenticated;
DO $$ BEGIN
  ASSERT (SELECT registration_status FROM portal_events() WHERE id = -481) = 'approved';
  ASSERT portal_event_pass(-481)->>'qr_code' = 'stored-member-png';
  ASSERT portal_event_pass(-482)->>'qr_code' = 'stored-legacy-png', 'Unlinked public signup must match case-insensitively';
  ASSERT portal_event_pass(-483) IS NULL AND portal_event_pass(-484) IS NULL;
  ASSERT (SELECT registration_status FROM portal_events() WHERE id = -484) IS NULL, 'Do not expose another member’s registration';
  ASSERT NOT EXISTS (SELECT 1 FROM event_registrations), 'Members must not read the staff roster';
  BEGIN
    PERFORM admin_event_check_in(-482, -482);
    RAISE EXCEPTION 'A member was able to mark attendance';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000483';
DO $$ DECLARE reg event_registrations%ROWTYPE; first_mark jsonb; second_mark jsonb; BEGIN
  SELECT * INTO STRICT reg FROM event_registrations WHERE event_id = -481 AND member_id = -481;
  ASSERT reg.pass_token IS NOT NULL, 'New portal registrations must get a token';
  ASSERT admin_event_check_in(-482, p_pass_token => reg.pass_token)->>'status' = 'invalid', 'Wrong event';
  ASSERT admin_event_check_in(-481, reg.id, NULL, reg.email)->>'status' = 'invalid', 'Token registrations cannot use legacy codes';
  ASSERT admin_event_check_in(-481, -481)->>'status' = 'invalid', 'Pending signup';
  ASSERT admin_event_check_in(-481, -485)->>'status' = 'invalid', 'Cancelled signup';
  ASSERT admin_event_check_in(-482, -482, NULL, 'two@attendance.test')->>'status' = 'invalid';
  ASSERT NOT EXISTS (SELECT 1 FROM event_attendance WHERE registration_id IN (reg.id, -481, -482, -485));
  first_mark := admin_event_check_in(-481, p_pass_token => reg.pass_token);
  second_mark := admin_event_check_in(-481, reg.id);
  ASSERT first_mark->>'status' = 'present' AND second_mark->>'status' = 'already_present';
  ASSERT first_mark->>'checked_in_at' = second_mark->>'checked_in_at';
  ASSERT (SELECT source = 'qr' AND checked_in_by = auth.uid() FROM event_attendance WHERE registration_id = reg.id);
  ASSERT admin_event_check_in(-482, -482)->>'status' = 'present';
  ASSERT admin_event_check_in(-482, -482, NULL, 'one@attendance.test')->>'status' = 'already_present';
  ASSERT (SELECT source = 'manual' FROM event_attendance WHERE registration_id = -482);
  ASSERT NOT has_table_privilege('authenticated', 'event_attendance', 'INSERT');
  ASSERT NOT has_function_privilege('anon', 'portal_event_pass(bigint)', 'EXECUTE');
  ASSERT NOT has_function_privilege('anon', 'admin_event_check_in(bigint,bigint,uuid,text)', 'EXECUTE');
END $$;

SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000481';
DO $$ BEGIN
  ASSERT portal_event_pass(-481)->>'checked_in_at' IS NOT NULL;
  ASSERT NOT EXISTS (SELECT 1 FROM event_attendance), 'Members cannot read other check-ins';
END $$;
RESET ROLE;
UPDATE members SET status = 'suspended' WHERE id = -481;
UPDATE admin_roles SET permissions = '{}' WHERE name = 'test_door';
SET LOCAL ROLE authenticated;
DO $$ BEGIN ASSERT portal_event_pass(-481) IS NULL, 'Suspended member'; END $$;
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000483';
DO $$ BEGIN ASSERT NOT can_manage_event_registrations(), 'Permission removal must take effect'; END $$;
ROLLBACK;

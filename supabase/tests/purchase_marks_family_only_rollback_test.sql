-- Rollback-only test for 20261128200000_purchase_marks_family_only.sql. Run: the migration text, then
-- this DO block, in ONE statement batch. It always ends with RAISE EXCEPTION 'ROLLBACK_OK ...' so
-- nothing (migration included) persists. Real prod people and lists; one throwaway auth user for
-- the outsider case. Output lines starting FAIL mean a broken expectation.
DO $t$
DECLARE
  andrew uuid := '3255aa03-c5f0-459a-8c8f-e7accf3e3997';
  outsider uuid := 'eeeeeeee-0000-4000-8000-00000000c001';
  steph uuid; paul uuid; hid uuid; ev uuid;
  little_slug text; own_slug text; claire_slug text;
  i_little uuid; i_own uuid; i_claire uuid; i_extra uuid;
  r jsonb; n int; out text[] := '{}';
  before_pairs int; before_claims int; before_status text; steph_email text;
  it jsonb;
BEGIN
  SELECT household_id INTO hid FROM public.household_members WHERE user_id = andrew;
  SELECT id, status INTO ev, before_status FROM public.secret_santa_events WHERE household_id = hid AND occasion = 'Christmas 2026';
  SELECT count(*) INTO before_pairs FROM public.secret_santa_assignments WHERE event_id = ev;
  SELECT count(*) INTO before_claims FROM public.gift_claims;
  out := out || format('0 baseline: status=%s pairings=%s claims=%s', before_status, before_pairs, before_claims);

  SELECT user_id INTO steph FROM public.gift_participants WHERE household_id = hid AND display_name = 'Stephanie Cress';
  SELECT user_id INTO paul FROM public.gift_participants WHERE household_id = hid AND display_name = 'Paul Quiroga';
  SELECT email INTO steph_email FROM auth.users WHERE id = steph;
  SELECT share_slug INTO little_slug FROM public.gift_lists WHERE display_name = 'Little Andrew' AND household_id = hid;
  SELECT share_slug INTO own_slug FROM public.gift_lists WHERE kid_key = 'andrew' AND household_id = hid;
  SELECT share_slug INTO claire_slug FROM public.gift_lists WHERE kid_key = 'claire' AND household_id = hid;
  SELECT i.id INTO i_little FROM public.gift_items i JOIN public.gift_lists l ON l.id = i.list_id WHERE l.share_slug = little_slug AND i.review_status = 'approved' ORDER BY i.sort LIMIT 1;
  SELECT i.id INTO i_extra FROM public.gift_items i JOIN public.gift_lists l ON l.id = i.list_id WHERE l.share_slug = little_slug AND i.review_status = 'approved' ORDER BY i.sort DESC LIMIT 1;
  SELECT i.id INTO i_own FROM public.gift_items i JOIN public.gift_lists l ON l.id = i.list_id WHERE l.share_slug = own_slug AND i.review_status = 'approved' ORDER BY i.sort LIMIT 1;
  SELECT i.id INTO i_claire FROM public.gift_items i JOIN public.gift_lists l ON l.id = i.list_id WHERE l.share_slug = claire_slug AND i.review_status = 'approved' ORDER BY i.sort LIMIT 1;
  INSERT INTO auth.users (id, email, aud, role, created_at, updated_at, email_confirmed_at)
  VALUES (outsider, 'zz-outsider@example.invalid', 'authenticated', 'authenticated', now(), now(), now());

  -- 1. Family member marks a person list (one tap, name from profile)
  PERFORM set_config('request.jwt.claims', json_build_object('sub', steph, 'email', steph_email, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  r := public.mark_gift_purchased(little_slug, i_little, NULL);
  r := public.get_shared_gift_list(little_slug);
  it := (SELECT e FROM jsonb_array_elements(r->'items') e WHERE e->>'id' = i_little::text);
  out := out || format('1 Stephanie marks Little Andrew: visible=%s purchased=%s by=%s marked_by_me=%s', r->>'purchases_visible', it->>'purchased', it->>'claimed_by_name', it->>'marked_by_me');
  RESET ROLE;

  -- 2. Another family member sees it, cannot undo
  PERFORM set_config('request.jwt.claims', json_build_object('sub', paul, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  r := public.get_shared_gift_list(little_slug);
  it := (SELECT e FROM jsonb_array_elements(r->'items') e WHERE e->>'id' = i_little::text);
  out := out || format('2 Paul sees: visible=%s purchased=%s by=%s marked_by_me=%s', r->>'purchases_visible', it->>'purchased', it->>'claimed_by_name', it->>'marked_by_me');
  BEGIN PERFORM public.release_gift_purchase(i_little); out := out || 'FAIL 3 paul undo'::text;
  EXCEPTION WHEN others THEN out := out || ('3 Paul cannot undo Stephanie''s mark: ' || SQLERRM); END;
  RESET ROLE;

  -- 4. Manager (Andrew) sees marks on a list he keeps
  PERFORM set_config('request.jwt.claims', json_build_object('sub', andrew, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  r := public.get_shared_gift_list(little_slug);
  it := (SELECT e FROM jsonb_array_elements(r->'items') e WHERE e->>'id' = i_little::text);
  out := out || format('4 Andrew (manager) sees: visible=%s purchased=%s by=%s', r->>'purchases_visible', it->>'purchased', it->>'claimed_by_name');
  -- 5. Owner of his own list still sees nothing, even after a mark
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', steph, 'email', steph_email, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  r := public.mark_gift_purchased(own_slug, i_own, NULL);
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', andrew, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  r := public.get_shared_gift_list(own_slug);
  out := out || format('5 Andrew on his OWN list: purchases_visible=%s purchase keys=%s (want false false)', r->>'purchases_visible', (r::text LIKE '%purchased%' OR r::text LIKE '%claimed_by_name%' OR r::text LIKE '%marked_by_me%'));
  BEGIN PERFORM public.mark_gift_purchased(own_slug, i_own, NULL); out := out || 'FAIL 6 owner mark'::text;
  EXCEPTION WHEN others THEN out := out || ('6 Andrew cannot mark his own list: ' || SQLERRM); END;
  RESET ROLE;

  -- 7. Signed-out: person list hidden, kid list still visible
  PERFORM set_config('request.jwt.claims', json_build_object('sub', steph, 'email', steph_email, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  r := public.mark_gift_purchased(claire_slug, i_claire, NULL);
  RESET ROLE;
  SET LOCAL ROLE anon;
  PERFORM set_config('request.jwt.claims', '', true);
  r := public.get_shared_gift_list(little_slug);
  out := out || format('7 signed-out on a person list: visible=%s purchase keys=%s (want false false)', r->>'purchases_visible', (r::text LIKE '%purchased%' OR r::text LIKE '%claimed_by_name%'));
  r := public.get_shared_gift_list(claire_slug);
  it := (SELECT e FROM jsonb_array_elements(r->'items') e WHERE e->>'id' = i_claire::text);
  out := out || format('8 signed-out on a kid list (unchanged): visible=%s purchased=%s', r->>'purchases_visible', it->>'purchased');
  BEGIN PERFORM public.mark_gift_purchased(little_slug, i_extra, 'Someone'); out := out || 'FAIL 9 anon mark person list'::text;
  EXCEPTION WHEN others THEN out := out || ('9 signed-out cannot mark a person list: ' || SQLERRM); END;
  RESET ROLE;

  -- 10. Signed-in outsider: no marks shown, cannot mark a person list
  PERFORM set_config('request.jwt.claims', json_build_object('sub', outsider, 'email', 'zz-outsider@example.invalid', 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  r := public.get_shared_gift_list(little_slug);
  out := out || format('10 outsider on a person list: visible=%s purchase keys=%s (want false false)', r->>'purchases_visible', (r::text LIKE '%purchased%' OR r::text LIKE '%claimed_by_name%'));
  BEGIN PERFORM public.mark_gift_purchased(little_slug, i_extra, 'Outsider'); out := out || 'FAIL 11 outsider mark'::text;
  EXCEPTION WHEN others THEN out := out || ('11 outsider cannot mark a person list: ' || SQLERRM); END;
  RESET ROLE;

  -- 12. After the outsider is refused, a family member can still mark the unused item
  PERFORM set_config('request.jwt.claims', json_build_object('sub', paul, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  r := public.mark_gift_purchased(little_slug, i_extra, NULL);
  r := public.get_shared_gift_list(little_slug);
  it := (SELECT e FROM jsonb_array_elements(r->'items') e WHERE e->>'id' = i_extra::text);
  out := out || format('12 Paul can still mark after outsider refused: purchased=%s by=%s', it->>'purchased', it->>'claimed_by_name');
  RESET ROLE;

  out := out || format('13 Secret Santa untouched: status=%s pairings=%s (was %s)', (SELECT status FROM public.secret_santa_events WHERE id = ev),
    (SELECT count(*) FROM public.secret_santa_assignments WHERE event_id = ev), before_pairs);
  out := out || format('14 claims that existed before the test: %s (was %s)', (SELECT count(*) FROM public.gift_claims WHERE claimed_at < now() - interval '1 second'), before_claims);

  RAISE EXCEPTION 'ROLLBACK_OK %', array_to_string(out, E'\n');
END
$t$;

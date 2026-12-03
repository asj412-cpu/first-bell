-- Rollback-only test for 20261203233000_visible_exchange_pairings.sql.
-- Read-only against the live Christmas 2026 assignments, plus a temporary
-- outsider user. Always ends with RAISE EXCEPTION so nothing is kept.
-- Does not draw, lock, unlock, or update assignment rows.
DO $t$
DECLARE
  hh uuid;
  ev uuid;
  andrew uuid;
  andrew_mail text;
  haley uuid;
  emily uuid;
  outsider uuid := 'aaaaaaaa-0000-4000-8000-00000000c003';
  before_n int;
  before_fp text;
  after_n int;
  after_fp text;
  r jsonb;
  n int;
  has_haley boolean;
  has_molly_give boolean;
  has_molly_recv boolean;
  out text[] := '{}';
BEGIN
  SELECT household_id, user_id INTO hh, andrew
  FROM public.household_members
  WHERE role = 'owner'
  LIMIT 1;
  SELECT email INTO andrew_mail FROM auth.users WHERE id = andrew;
  SELECT id INTO ev FROM public.secret_santa_events
    WHERE household_id = hh AND occasion = 'Christmas 2026';
  SELECT user_id INTO haley FROM public.gift_participants
    WHERE household_id = hh AND display_name = 'Haley Stalder' AND user_id IS NOT NULL;
  SELECT user_id INTO emily FROM public.gift_participants
    WHERE household_id = hh AND display_name = 'Emily Cress' AND user_id IS NOT NULL AND in_draw = false
    LIMIT 1;

  SELECT count(*) INTO before_n FROM public.secret_santa_assignments WHERE event_id = ev;
  SELECT string_agg(giver.display_name || '->' || recv.display_name, '|' ORDER BY giver.display_name)
    INTO before_fp
  FROM public.secret_santa_assignments a
  JOIN public.gift_participants giver ON giver.id = a.giver_id
  JOIN public.gift_participants recv ON recv.id = a.receiver_id
  WHERE a.event_id = ev;

  -- 1. Owner sees all 12 Thanksgiving pairs, including Haley → Kevin and Molly's rows
  PERFORM set_config('request.jwt.claims', json_build_object('sub', andrew, 'email', andrew_mail, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  r := public.get_exchange_pairings();
  RESET ROLE;
  n := jsonb_array_length(r->'pairs');
  has_haley := EXISTS (
    SELECT 1 FROM jsonb_array_elements(r->'pairs') p
    WHERE p->>'giver' = 'Haley Stalder' AND p->>'receiver' = 'Kevin Cress'
  );
  has_molly_give := EXISTS (
    SELECT 1 FROM jsonb_array_elements(r->'pairs') p
    WHERE p->>'giver' = 'Molly Cress' AND p->>'receiver' = 'Paul Quiroga'
  );
  has_molly_recv := EXISTS (
    SELECT 1 FROM jsonb_array_elements(r->'pairs') p
    WHERE p->>'giver' = 'Noah Wafford' AND p->>'receiver' = 'Molly Cress'
  );
  IF n = 12 AND r->>'status' = 'locked' AND has_haley AND has_molly_give AND has_molly_recv THEN
    out := out || ARRAY['1 owner sees 12 locked pairs including Haley and Molly: PASS'];
  ELSE
    RAISE EXCEPTION 'FAIL 1 owner n=% status=% haley=% molly_g=% molly_r=%', n, r->>'status', has_haley, has_molly_give, has_molly_recv;
  END IF;

  -- 2. Haley (in the drawing, signed in) sees the same 12, including her own giver row
  IF haley IS NULL THEN
    RAISE EXCEPTION 'FAIL 2 Haley has no linked account in prod';
  END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', haley, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  r := public.get_exchange_pairings();
  RESET ROLE;
  n := jsonb_array_length(r->'pairs');
  has_haley := EXISTS (
    SELECT 1 FROM jsonb_array_elements(r->'pairs') p
    WHERE p->>'giver' = 'Haley Stalder' AND p->>'receiver' = 'Kevin Cress'
  );
  IF n = 12 AND has_haley THEN
    out := out || ARRAY['2 Haley sees 12 pairs including her own: PASS'];
  ELSE
    RAISE EXCEPTION 'FAIL 2 Haley n=% has_haley=%', n, has_haley;
  END IF;

  -- 3. Signed-in participant who is not in the drawing gets no names
  IF emily IS NOT NULL THEN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', emily, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    r := public.get_exchange_pairings();
    RESET ROLE;
    n := jsonb_array_length(COALESCE(r->'pairs', '[]'::jsonb));
    IF n = 0 AND (r->>'ok')::boolean IS NOT TRUE THEN
      out := out || ARRAY['3 non-draw participant sees no pairs: PASS'];
    ELSE
      RAISE EXCEPTION 'FAIL 3 emily n=% ok=%', n, r->>'ok';
    END IF;
  ELSE
    out := out || ARRAY['3 skipped (no signed-in non-draw participant)'];
  END IF;

  -- 4. Outsider (signed in, not in the family) gets no names
  INSERT INTO auth.users (id, email, aud, role, created_at, updated_at)
    VALUES (outsider, 'zz-outsider@example.invalid', 'authenticated', 'authenticated', now(), now());
  PERFORM set_config('request.jwt.claims', json_build_object('sub', outsider, 'email', 'zz-outsider@example.invalid', 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  r := public.get_exchange_pairings();
  RESET ROLE;
  n := jsonb_array_length(COALESCE(r->'pairs', '[]'::jsonb));
  IF n = 0 THEN
    out := out || ARRAY['4 outsider sees no pairs: PASS'];
  ELSE
    RAISE EXCEPTION 'FAIL 4 outsider n=%', n;
  END IF;

  -- 5. Anon cannot execute
  PERFORM set_config('request.jwt.claims', '{}', true);
  BEGIN
    SET LOCAL ROLE anon;
    r := public.get_exchange_pairings();
    RESET ROLE;
    RAISE EXCEPTION 'FAIL 5 anon was allowed';
  EXCEPTION
    WHEN OTHERS THEN
      RESET ROLE;
      IF SQLERRM LIKE 'FAIL 5%' THEN
        RAISE;
      END IF;
      -- permission denied or "Sign in first" are both acceptable
      out := out || ARRAY[format('5 anon refused (%s): PASS', SQLSTATE)];
  END;

  -- 6. Assignments untouched
  SELECT count(*) INTO after_n FROM public.secret_santa_assignments WHERE event_id = ev;
  SELECT string_agg(giver.display_name || '->' || recv.display_name, '|' ORDER BY giver.display_name)
    INTO after_fp
  FROM public.secret_santa_assignments a
  JOIN public.gift_participants giver ON giver.id = a.giver_id
  JOIN public.gift_participants recv ON recv.id = a.receiver_id
  WHERE a.event_id = ev;
  IF after_n = before_n AND after_fp = before_fp AND before_n = 12 THEN
    out := out || ARRAY[format('6 assignments unchanged (%s rows): PASS', after_n)];
  ELSE
    RAISE EXCEPTION 'FAIL 6 assignments changed before=% after=%', before_n, after_n;
  END IF;

  RAISE EXCEPTION 'ROLLBACK_OK %', array_to_string(out, ' | ');
END;
$t$;

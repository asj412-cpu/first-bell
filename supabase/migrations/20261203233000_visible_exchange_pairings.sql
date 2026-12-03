-- Visible Secret Santa pairings for signed-in exchange members (after draw/lock).
-- Additive only: one new read function and its public wrapper. No tables, columns,
-- policies, assignment rows, draw status, or existing function bodies are changed.
-- No service role key is needed or used.
--
--   get_exchange_pairings(): names only (giver → receiver) for Christmas 2026.
--   Callers: a signed-in household member or owner, or a signed-in participant
--   who is in this year's drawing. Anonymous visitors and people outside the
--   exchange get no names. Does not lock, unlock, draw, or edit assignments.

CREATE OR REPLACE FUNCTION private.get_exchange_pairings()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid uuid := (SELECT auth.uid());
  hid uuid;
  event public.secret_santa_events;
  allowed boolean := false;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Sign in first';
  END IF;

  SELECT hm.household_id INTO hid
  FROM public.household_members hm
  WHERE hm.user_id = uid
  LIMIT 1;

  IF hid IS NULL THEN
    SELECT p.household_id INTO hid
    FROM public.gift_participants p
    WHERE p.user_id = uid
    ORDER BY p.created_at
    LIMIT 1;
  END IF;

  IF hid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', NULL, 'pairs', '[]'::jsonb);
  END IF;

  allowed := private.is_household_member(hid)
    OR private.is_gift_household_owner(hid)
    OR EXISTS (
      SELECT 1
      FROM public.gift_participants p
      WHERE p.household_id = hid
        AND p.user_id = uid
        AND p.in_draw
    );

  IF NOT allowed THEN
    RETURN jsonb_build_object('ok', false, 'status', NULL, 'pairs', '[]'::jsonb);
  END IF;

  SELECT e.* INTO event
  FROM public.secret_santa_events e
  WHERE e.household_id = hid AND e.occasion = 'Christmas 2026';

  IF event.id IS NULL OR (event.status IS DISTINCT FROM 'draft' AND event.status IS DISTINCT FROM 'locked') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'status', event.status,
      'pairs', '[]'::jsonb
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'status', event.status,
    'pairs', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'giver', giver.display_name,
        'receiver', recv.display_name
      ) ORDER BY giver.display_name)
      FROM public.secret_santa_assignments a
      JOIN public.gift_participants giver ON giver.id = a.giver_id
      JOIN public.gift_participants recv ON recv.id = a.receiver_id
      WHERE a.event_id = event.id
    ), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_exchange_pairings()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$ SELECT private.get_exchange_pairings(); $$;

REVOKE ALL ON FUNCTION private.get_exchange_pairings() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_exchange_pairings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_exchange_pairings() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_exchange_pairings() TO authenticated;

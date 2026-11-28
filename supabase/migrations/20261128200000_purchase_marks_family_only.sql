-- Purchase marks, family only: a signed-in person who is not in the family
-- cannot see or make marks on a person list (list_kind = 'exchange').
--
-- Additive only: one new helper, and replacement bodies for two existing
-- functions (CREATE OR REPLACE keeps their grants). No tables, columns,
-- policies, claims, Secret Santa pairings, PIN sign-in, or the family link
-- are touched. No service role key is needed or used.
--
--   1. viewer_in_gift_family(): the caller is signed in and belongs to the
--      list's family (household member, claimed family member, or a manager
--      of someone in the family).
--   2. gift_purchase_visible(): on person lists, marks are shown only to
--      signed-in family members who are not the owner. Kids' wish lists are
--      unchanged: signed-out relatives still see marks there.
--   3. mark_gift_purchased(): the same family check on person lists. Owners
--      still get the same neutral refusal. Signed-out visitors still cannot
--      mark a person list. Name handling is unchanged.

CREATE OR REPLACE FUNCTION private.viewer_in_gift_family(p_list uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.gift_lists l
    WHERE l.id = p_list
      AND (SELECT auth.uid()) IS NOT NULL
      AND (
        (SELECT private.is_household_member(l.household_id))
        OR EXISTS (
          SELECT 1 FROM public.gift_participants p
          WHERE p.household_id = l.household_id AND p.user_id = (SELECT auth.uid())
        )
        OR EXISTS (
          SELECT 1 FROM public.gift_managed_members m
          WHERE m.household_id = l.household_id AND m.manager_user_id = (SELECT auth.uid())
        )
      )
  );
$$;
REVOKE ALL ON FUNCTION private.viewer_in_gift_family(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.viewer_in_gift_family(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.gift_purchase_visible(p_list uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN (SELECT auth.uid()) IS NULL THEN NOT EXISTS (
      SELECT 1 FROM public.gift_lists l WHERE l.id = p_list AND l.list_kind = 'exchange'
    )
    ELSE NOT (SELECT private.viewer_owns_list(p_list))
      AND (
        NOT EXISTS (SELECT 1 FROM public.gift_lists l WHERE l.id = p_list AND l.list_kind = 'exchange')
        OR (SELECT private.viewer_in_gift_family(p_list))
      )
  END;
$$;

CREATE OR REPLACE FUNCTION private.mark_gift_purchased(p_slug text, p_item_id uuid, p_name text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  lst public.gift_lists;
  item public.gift_items;
  cname text;
  claim_id uuid;
BEGIN
  IF p_item_id IS NULL OR p_slug IS NULL OR btrim(p_slug) = '' THEN
    RAISE EXCEPTION 'List and item are required';
  END IF;

  SELECT * INTO lst FROM public.gift_lists l WHERE l.share_slug = btrim(p_slug);
  IF lst.id IS NULL THEN
    RAISE EXCEPTION 'List not found';
  END IF;

  -- The list's owner (by link or by email) gets the same neutral refusal as any failure.
  IF private.viewer_owns_list(lst.id) THEN
    RAISE EXCEPTION 'Could not mark that gift';
  END IF;

  IF (SELECT auth.uid()) IS NULL AND lst.list_kind = 'exchange' THEN
    RAISE EXCEPTION 'Sign in to mark a gift';
  END IF;

  -- Person lists: only the family can mark (the same people who can see the marks).
  IF lst.list_kind = 'exchange' AND NOT private.viewer_in_gift_family(lst.id) THEN
    RAISE EXCEPTION 'Could not mark that gift';
  END IF;

  SELECT * INTO item
  FROM public.gift_items i
  WHERE i.id = p_item_id
    AND i.list_id = lst.id
    AND i.review_status = 'approved';

  IF item.id IS NULL THEN
    RAISE EXCEPTION 'Item not found';
  END IF;

  cname := NULLIF(btrim(COALESCE(p_name, '')), '');
  IF cname IS NOT NULL AND char_length(cname) > 80 THEN
    RAISE EXCEPTION 'Name is too long';
  END IF;

  IF cname IS NULL AND (SELECT auth.uid()) IS NOT NULL THEN
    SELECT NULLIF(btrim(gp.display_name), '') INTO cname
    FROM public.gift_participants gp
    WHERE gp.user_id = (SELECT auth.uid())
    ORDER BY gp.created_at
    LIMIT 1;
  END IF;

  IF cname IS NULL THEN
    RAISE EXCEPTION 'Add your name so the family knows who bought it';
  END IF;

  INSERT INTO public.gift_claims (item_id, claimed_by_name, claimed_by)
  VALUES (item.id, cname, (SELECT auth.uid()))
  ON CONFLICT (item_id) DO NOTHING
  RETURNING id INTO claim_id;

  IF claim_id IS NULL THEN
    RAISE EXCEPTION 'Someone already marked that gift';
  END IF;

  -- Kid lists have no owner. Stamp the old columns so the kid iPad view keeps hiding them.
  -- Person lists never get them stamped, so a direct read of gift_items shows an owner nothing.
  IF lst.list_kind IS DISTINCT FROM 'exchange' AND lst.owner_user_id IS NULL AND NOT EXISTS (
    SELECT 1 FROM public.gift_participants p WHERE p.list_id = lst.id AND p.user_id IS NOT NULL
  ) THEN
    UPDATE public.gift_items
    SET claimed_by_name = cname,
        claimed_at = now()
    WHERE id = item.id
      AND claimed_at IS NULL;
  END IF;

  RETURN jsonb_build_object('id', item.id, 'purchased', true);
END;
$$;

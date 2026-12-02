ALTER TABLE "places" ADD COLUMN "size" jsonb;--> statement-breakpoint
ALTER TABLE "things" ADD COLUMN "size" jsonb;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_size_chk" CHECK (size IS NULL OR jsonb_typeof(size) = 'object');--> statement-breakpoint
ALTER TABLE "things" ADD CONSTRAINT "things_size_chk" CHECK (size IS NULL OR jsonb_typeof(size) = 'object');--> statement-breakpoint
-- Real sizes (#484, 1.14.9; packages/shared sizes.ts). `{outside?, inside?}`, each `{w, d, h}` in
-- whole millimetres, checked by the API: a thing's outside as it stands and, when it holds things,
-- its inside; a place's inside and, for furniture, its outside, from which its compartments' insides
-- come. Additive: the release before never reads or writes the columns. The columns follow their
-- rows' RLS; people edit them as any other field (0006's column grants).
GRANT UPDATE (size) ON public.things TO kept_app;--> statement-breakpoint
GRANT UPDATE (size) ON public.places TO kept_app;
--> statement-breakpoint
-- kept.share_link_contents() (0127) had a variable called `size` (its page size), which the new
-- columns made ambiguous in its queries over things and places ("column reference "size" is
-- ambiguous"): every share link page would answer 500. The same function, its variable renamed
-- `per_page`; nothing else changes (owner, grants, and still no size column read: a share link
-- shows only its public fields, kept.share_thing_json()).
CREATE OR REPLACE FUNCTION kept.share_link_contents(p_link uuid, p_page integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, public AS $$
DECLARE
  l public.share_links%ROWTYPE;
  f jsonb;
  subject jsonb;
  ids uuid[];
  in_places uuid[];
  roots uuid[];
  types uuid[];
  tags uuid[];
  total integer;
  items jsonb;
  page integer := greatest(coalesce(p_page, 0), 0);
  per_page constant integer := 60;
  cap constant integer := 1200;
BEGIN
  SELECT * INTO l FROM public.share_links s WHERE s.id = p_link;
  IF l.id IS NULL THEN
    RETURN NULL;
  END IF;

  IF l.scope_type = 'thing' THEN
    SELECT kept.share_thing_json(t) INTO subject FROM public.things t
     WHERE t.id = l.thing_id AND t.location_id = l.location_id AND t.deleted_at IS NULL;
    IF subject IS NULL THEN
      RETURN NULL;
    END IF;
    WITH RECURSIVE inside(id) AS (
      SELECT x.id FROM public.things x WHERE x.container_id = l.thing_id
      UNION
      SELECT x.id FROM public.things x JOIN inside i ON x.container_id = i.id
    )
    SELECT array_agg(i.id) INTO ids FROM inside i;
  ELSIF l.scope_type = 'place' THEN
    SELECT jsonb_build_object('name', p.name, 'isUnplaced', p.is_unplaced,
                              'path', kept.share_path(p.parent_id, NULL))
      INTO subject FROM public.places p
     WHERE p.id = l.place_id AND p.location_id = l.location_id AND p.deleted_at IS NULL;
    IF subject IS NULL THEN
      RETURN NULL;
    END IF;
    WITH RECURSIVE sub(id) AS (
      SELECT l.place_id
      UNION
      SELECT c.id FROM public.places c JOIN sub ON c.parent_id = sub.id WHERE c.deleted_at IS NULL
    ),
    inside(id) AS (
      SELECT x.id FROM public.things x WHERE x.place_id IN (SELECT s.id FROM sub s)
      UNION
      SELECT x.id FROM public.things x JOIN inside i ON x.container_id = i.id
    )
    SELECT array_agg(i.id) INTO ids FROM inside i;
  ELSE
    -- A filtered list (@kept/shared ShareView): the words as the search matches them (`tsq`,
    -- made by the server from @kept/shared tsQuery()), and places, types and tags, each "any of"
    -- or "none of" (`not`). A thing with no type or tag is "none of" any.
    f := l.filter;
    roots := ARRAY(SELECT jsonb_array_elements_text(coalesce(f->'filters'->'place', '[]'))::uuid);
    types := ARRAY(SELECT jsonb_array_elements_text(coalesce(f->'filters'->'type', '[]'))::uuid);
    tags := ARRAY(SELECT jsonb_array_elements_text(coalesce(f->'filters'->'tag', '[]'))::uuid);
    IF cardinality(roots) > 0 THEN
      WITH RECURSIVE sub(id) AS (
        SELECT pl.id FROM public.places pl
         WHERE pl.id = ANY (roots) AND pl.location_id = l.location_id
        UNION
        SELECT c.id FROM public.places c JOIN sub ON c.parent_id = sub.id
      ),
      inside(id) AS (
        SELECT x.id FROM public.things x
         WHERE x.location_id = l.location_id
           AND (x.place_id IN (SELECT s.id FROM sub s) OR x.container_id = ANY (roots))
        UNION
        SELECT x.id FROM public.things x JOIN inside i ON x.container_id = i.id
      )
      SELECT coalesce(array_agg(i.id), ARRAY[]::uuid[]) INTO in_places FROM inside i;
    END IF;
    SELECT array_agg(t.id) INTO ids FROM public.things t
     WHERE t.location_id = l.location_id AND t.deleted_at IS NULL
       AND (f->>'tsq' IS NULL OR t.search_tsv @@ to_tsquery('simple', f->>'tsq'))
       AND (cardinality(roots) = 0
            OR (t.id = ANY (in_places)) <> coalesce(f->'not' ? 'place', false))
       AND (cardinality(types) = 0
            OR coalesce(t.type_id = ANY (types), false) <> coalesce(f->'not' ? 'type', false))
       AND (cardinality(tags) = 0
            OR EXISTS (SELECT 1 FROM public.thing_tags g
                        WHERE g.thing_id = t.id AND g.tag_id = ANY (tags))
               <> coalesce(f->'not' ? 'tag', false));
  END IF;

  ids := coalesce(ids, ARRAY[]::uuid[]);
  SELECT count(*)::integer INTO total FROM public.things t
   WHERE t.id = ANY (ids) AND t.location_id = l.location_id AND t.deleted_at IS NULL
     AND t.review_state = 'confirmed' AND t.lifecycle = 'in_use';
  IF page * per_page >= cap THEN
    items := '[]'::jsonb;
  ELSE
    SELECT coalesce(jsonb_agg(kept.share_thing_json(x.t) ORDER BY x.n), '[]'::jsonb) INTO items
      FROM (SELECT t, row_number() OVER (ORDER BY lower(coalesce(t.name, '')) COLLATE "und-x-icu",
                                                  t.id) AS n
              FROM public.things t
             WHERE t.id = ANY (ids) AND t.location_id = l.location_id AND t.deleted_at IS NULL
               AND t.review_state = 'confirmed' AND t.lifecycle = 'in_use'
             ORDER BY lower(coalesce(t.name, '')) COLLATE "und-x-icu", t.id
             OFFSET page * per_page LIMIT least(per_page, cap - page * per_page)) x;
  END IF;
  RETURN jsonb_build_object(
    'scope', l.scope_type,
    'title', l.title,
    'subject', subject,
    'total', total,
    'page', page,
    'pageSize', per_page,
    'cap', cap,
    'items', items,
    'expiresAt', l.expires_at);
END $$;

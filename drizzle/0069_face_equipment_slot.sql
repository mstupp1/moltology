-- Separate eyewear, visors and headsets into the dedicated `face` equipment slot so characters
-- can wear a hat on `head` and face/ear gear on `face` at the same time.
UPDATE public.equipment_catalog
SET "category" = 'face'
WHERE split_part("slug", '--', 1) IN (
  'soft-shell-visor',
  'creator-headset',
  'dark-sunglasses',
  'season-headset',
  'wire-reading-glasses',
  'tortoiseshell-glasses',
  'holo-glass-visor',
  'headset-microphone',
  'tide-shades',
  'brass-reading-glasses'
) AND "category" <> 'face';--> statement-breakpoint
UPDATE public.user_gear_items g
SET "equippedSlot" = 'face',
    "updatedAt" = now()
FROM public.equipment_catalog c
WHERE g."catalogItemId" = c.id
  AND g."equippedSlot" = 'head'
  AND c."category" = 'face'
  AND NOT EXISTS (
    SELECT 1 FROM public.user_gear_items f
    WHERE f."userId" = g."userId" AND f."equippedSlot" = 'face'
  );--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.character_equipment_snapshot(p_user text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
 SELECT COALESCE(jsonb_object_agg(g."equippedSlot", jsonb_build_object('visualKey', c."appearanceKey", 'rarity',c.rarity)), '{}'::jsonb)
 FROM public.user_gear_items g JOIN public.equipment_catalog c ON c.id=g."catalogItemId"
 WHERE g."userId"=p_user AND g."equippedSlot" IN ('head','face','carapace','belt','legs','antennae','claws-1','claws-2') AND c.kind='gear' AND c."appearanceKey" IS NOT NULL;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.initialize_character(p_user text) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE v_version integer;
BEGIN
 SELECT "equipmentVersion" INTO v_version FROM public.profiles WHERE id=p_user FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Member not found.'; END IF;
 IF v_version >= 1 THEN RETURN; END IF;
 DELETE FROM public.user_gear_items WHERE "userId"=p_user;
 INSERT INTO public.user_gear_items ("userId","catalogItemId","equippedSlot","vaultIndex") VALUES
(p_user,'a1000000-0000-4000-8000-000000000001'::uuid,'carapace',NULL),
(p_user,'a1000000-0000-4000-8000-000000000004'::uuid,'claws-1',NULL),
(p_user,'a1000000-0000-4000-8000-000000000004'::uuid,'claws-2',NULL),
(p_user,'a1000000-0000-4000-8000-000000000007'::uuid,'face',NULL),
(p_user,'a1000000-0000-4000-8000-00000000000a'::uuid,'legs',NULL),
(p_user,'a1000000-0000-4000-8000-00000000000d'::uuid,'antennae',NULL),
(p_user,'a1000000-0000-4000-8000-000000000014'::uuid,'belt',NULL),
(p_user,'a2000000-0000-4000-8000-000000000001'::uuid,NULL,0),
(p_user,'a2000000-0000-4000-8000-000000000002'::uuid,NULL,1),
(p_user,'a2000000-0000-4000-8000-000000000003'::uuid,NULL,2),
(p_user,'a2000000-0000-4000-8000-000000000004'::uuid,NULL,3),
(p_user,'a2000000-0000-4000-8000-000000000005'::uuid,NULL,4),
(p_user,'a2000000-0000-4000-8000-000000000006'::uuid,NULL,5),
(p_user,'a2000000-0000-4000-8000-000000000007'::uuid,NULL,6),
(p_user,'a2000000-0000-4000-8000-000000000007'::uuid,NULL,7),
(p_user,'a2000000-0000-4000-8000-000000000008'::uuid,NULL,8),
(p_user,'a2000000-0000-4000-8000-000000000008'::uuid,NULL,9),
(p_user,'a2000000-0000-4000-8000-000000000009'::uuid,NULL,10),
(p_user,'a2000000-0000-4000-8000-000000000009'::uuid,NULL,11);
 UPDATE public.profiles SET "equipmentVersion"=1, "appearanceRevision"="appearanceRevision"+1,
 "avatarConfig"="avatarConfig" - 'equipment' - 'accessory' - 'claws',
 "equippedAppearance"=public.character_equipment_snapshot(p_user), "updatedAt"=now() WHERE id=p_user;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.commit_character(p_user text,p_revision integer,p_config jsonb,p_placements jsonb) RETURNS integer
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE v_revision integer; v_count integer;
BEGIN
 SELECT "appearanceRevision" INTO v_revision FROM public.profiles WHERE id=p_user FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Member not found.'; END IF;
 IF p_revision IS NULL OR v_revision <> p_revision THEN
   RAISE EXCEPTION 'Your character changed in another session. Reload before saving.' USING ERRCODE='40001';
 END IF;
 IF p_config IS NOT NULL AND (jsonb_typeof(p_config) <> 'object' OR COALESCE(length(p_config->>'seed'),0) NOT BETWEEN 1 AND 128 OR p_config->>'style' IS DISTINCT FROM 'critters') THEN
   RAISE EXCEPTION 'Invalid character configuration.';
 END IF;
 IF p_placements IS NULL OR jsonb_typeof(p_placements) <> 'array' THEN RAISE EXCEPTION 'Invalid equipment placements.'; END IF;
 SELECT count(*) INTO v_count FROM public.user_gear_items WHERE "userId"=p_user;
 IF jsonb_array_length(p_placements) <> v_count OR
   (SELECT count(DISTINCT id) FROM jsonb_to_recordset(p_placements) AS p(id uuid)) <> v_count THEN
   RAISE EXCEPTION 'Include every owned item exactly once.';
 END IF;
 IF EXISTS (
   SELECT 1 FROM jsonb_to_recordset(p_placements) AS p(id uuid,"equippedSlot" text,"vaultIndex" integer)
   LEFT JOIN public.user_gear_items g ON g.id=p.id AND g."userId"=p_user
   LEFT JOIN public.equipment_catalog c ON c.id=g."catalogItemId"
   WHERE g.id IS NULL OR c.id IS NULL OR c.kind <> 'gear' OR c."appearanceKey" IS NULL OR
   NOT ((p."equippedSlot" IS NULL AND p."vaultIndex" BETWEEN 0 AND 19) OR
   (p."vaultIndex" IS NULL AND p."equippedSlot" IS NOT NULL AND p."equippedSlot" IN ('head','face','carapace','belt','legs','antennae','claws-1','claws-2') AND
     c.category = CASE WHEN p."equippedSlot" IN ('claws-1','claws-2') THEN 'claws' ELSE p."equippedSlot" END)) OR
   (p."equippedSlot" IS NULL AND p."vaultIndex" IS NULL)
 ) THEN RAISE EXCEPTION 'Invalid or unowned equipment placement.'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_placements) AS p("equippedSlot" text) WHERE p."equippedSlot" IS NOT NULL GROUP BY p."equippedSlot" HAVING count(*)>1)
 OR EXISTS (SELECT 1 FROM jsonb_to_recordset(p_placements) AS p("vaultIndex" integer) WHERE p."vaultIndex" IS NOT NULL GROUP BY p."vaultIndex" HAVING count(*)>1) THEN
   RAISE EXCEPTION 'Duplicate equipment position.';
 END IF;
 UPDATE public.user_gear_items SET "equippedSlot"=NULL,"vaultIndex"=NULL WHERE "userId"=p_user;
 UPDATE public.user_gear_items g SET "equippedSlot"=p."equippedSlot","vaultIndex"=p."vaultIndex","updatedAt"=now()
 FROM jsonb_to_recordset(p_placements) AS p(id uuid,"equippedSlot" text,"vaultIndex" integer)
 WHERE g.id=p.id AND g."userId"=p_user;
 UPDATE public.profiles SET "avatarConfig"=p_config - 'equipment' - 'accessory' - 'claws',
   "equippedAppearance"=public.character_equipment_snapshot(p_user), "appearanceRevision"=v_revision+1,"updatedAt"=now() WHERE id=p_user;
 RETURN v_revision+1;
END;
$$;--> statement-breakpoint
UPDATE public.profiles p
SET "equippedAppearance" = public.character_equipment_snapshot(p.id),
    "updatedAt" = now()
WHERE EXISTS (
  SELECT 1 FROM public.user_gear_items g
  WHERE g."userId" = p.id AND g."equippedSlot" = 'face'
);--> statement-breakpoint
REVOKE ALL ON FUNCTION public.initialize_character(text), public.commit_character(text,integer,jsonb,jsonb), public.character_equipment_snapshot(text) FROM PUBLIC;

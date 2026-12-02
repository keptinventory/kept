ALTER TABLE "attachments" DROP CONSTRAINT "attachments_one_subject_chk";--> statement-breakpoint
ALTER TABLE "templates" ADD COLUMN "product_url" text;--> statement-breakpoint
ALTER TABLE "templates" ADD COLUMN "outer_size" jsonb;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "place_template_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "attachments_place_template_uq" ON "attachments" USING btree ("place_template_id") WHERE place_template_id IS NOT NULL;--> statement-breakpoint
ALTER TABLE "templates" ADD CONSTRAINT "templates_product_url_chk" CHECK (product_url IS NULL OR (product_url ~ '^https?://' AND char_length(product_url) <= 2000));--> statement-breakpoint
ALTER TABLE "templates" ADD CONSTRAINT "templates_outer_size_chk" CHECK (outer_size IS NULL OR jsonb_typeof(outer_size) = 'object');--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_place_template_photo_chk" CHECK (place_template_id IS NULL OR role = 'photo');--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_one_subject_chk" CHECK (num_nonnulls(thing_id, place_id, purchase_id, meter_reading_id, warranty_id, claim_id,
                       loan_id, incident_id, valuation_id, service_record_id,
                       expiring_document_id, fuel_entry_id, condition_room_id,
                       floor_plan_id, place_template_id) <= 1);--> statement-breakpoint
-- A furniture template's picture (#432, 1.14.9). The template is account-level (shared into
-- locations, 0038); its picture is an ordinary photo attachment whose file is in one of the
-- locations the template is shared with, so the file keeps its location's storage, dedupe,
-- derivatives, purge and export. One per template (the unique index above); a photo only (the
-- CHECK). Furniture made from the template shows it until it has a photo of its own; it is
-- referenced from the template, never copied per piece.
--
-- The template's admins set it through the template's own routes (templates/place-templates.ts,
-- an account-level `template.update`); the generic attachment routes never read or change one.
-- Deleting the template deletes its picture's attachment; the file is then an orphan the purge
-- takes, unless an undoable event still names it (0107's hold).
--
-- Additive: the release before ignores the column; it would list nothing new, since a template
-- picture is no location document (LOCATION_OWN_SQL and the document search leave it out here).
ALTER TABLE public.attachments ADD CONSTRAINT attachments_place_template_fk
  FOREIGN KEY (place_template_id) REFERENCES public.templates (id) ON DELETE CASCADE;
--> statement-breakpoint
-- The picture's file is in a location the template is shared with (read as the caller: the
-- template's admins see where it is shared, 0038).
CREATE FUNCTION kept.guard_attachment_place_template() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.place_template_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.template_locations tl
        WHERE tl.template_id = NEW.place_template_id AND tl.location_id = NEW.location_id) THEN
    RAISE EXCEPTION 'a template''s picture is in a location the template is shared with'
      USING ERRCODE = 'insufficient_privilege', CONSTRAINT = 'attachments_place_template';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER attachments_guard_place_template BEFORE INSERT ON public.attachments
  FOR EACH ROW EXECUTE FUNCTION kept.guard_attachment_place_template();
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION kept.guard_attachment_place_template() FROM PUBLIC, kept_app, kept_system;
--> statement-breakpoint
-- The pictures of these templates, to sign their thumbnails: only of a place template the caller
-- administers or that is shared with a location they can see. A viewer there sees the picture
-- on furniture made from it (not the template itself: 0038 shows templates to members and up).
-- Read as the definer because the file is in one location and the template may be shared with
-- others whose members can't read that location's files.
CREATE FUNCTION kept.place_template_pictures(p_template_ids uuid[])
RETURNS TABLE (template_id uuid, file_id uuid, mime text, thumb_key text, display_key text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT a.place_template_id, f.id, f.mime, th.storage_key, di.storage_key
    FROM public.attachments a
    JOIN public.templates t ON t.id = a.place_template_id
    JOIN public.files f ON f.id = a.file_id AND f.location_id = a.location_id
    LEFT JOIN public.file_derivatives th ON th.file_id = f.id AND th.variant = 'thumb'
    LEFT JOIN public.file_derivatives di ON di.file_id = f.id AND di.variant = 'display'
   WHERE a.place_template_id = ANY (p_template_ids)
     AND t.archived_at IS NULL AND t.applies_to = 'place'
     AND (t.owner_account_id IN (SELECT kept.admin_account_ids())
          OR EXISTS (SELECT 1 FROM public.template_locations tl
                      WHERE tl.template_id = t.id
                        AND tl.location_id IN (SELECT kept.visible_location_ids())))
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION kept.place_template_pictures(uuid[]) FROM PUBLIC, kept_system;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION kept.place_template_pictures(uuid[]) TO kept_app;
--> statement-breakpoint
-- A place template's product link and outer size (#432): columns, not payload keys, because the
-- release before reads a place template's payload strictly and would leave such a template out.
GRANT UPDATE (product_url, outer_size) ON public.templates TO kept_app;

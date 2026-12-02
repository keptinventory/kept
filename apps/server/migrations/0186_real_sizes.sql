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

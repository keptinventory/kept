CREATE TABLE "label_templates" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"owner_account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"page_w" double precision NOT NULL,
	"page_h" double precision NOT NULL,
	"cols" integer NOT NULL,
	"rows" integer NOT NULL,
	"cell_w" double precision NOT NULL,
	"cell_h" double precision NOT NULL,
	"gap_x" double precision DEFAULT 0 NOT NULL,
	"gap_y" double precision DEFAULT 0 NOT NULL,
	"margin_top" double precision DEFAULT 0 NOT NULL,
	"margin_bottom" double precision DEFAULT 0 NOT NULL,
	"margin_left" double precision DEFAULT 0 NOT NULL,
	"margin_right" double precision DEFAULT 0 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" integer DEFAULT 1 NOT NULL,
	"change_seq" bigint,
	CONSTRAINT "label_templates_owner_id_uq" UNIQUE("owner_account_id","id"),
	CONSTRAINT "label_templates_name_chk" CHECK (char_length(name) BETWEEN 1 AND 80),
	CONSTRAINT "label_templates_page_chk" CHECK (page_w >= 20 AND page_w <= 1000 AND page_h >= 20 AND page_h <= 1000),
	CONSTRAINT "label_templates_cells_chk" CHECK (cols BETWEEN 1 AND 50 AND rows BETWEEN 1 AND 100 AND cols * rows <= 200),
	CONSTRAINT "label_templates_cell_chk" CHECK (cell_w >= 5 AND cell_w <= 1000 AND cell_h >= 5 AND cell_h <= 1000),
	CONSTRAINT "label_templates_space_chk" CHECK (gap_x >= 0 AND gap_x <= 200 AND gap_y >= 0 AND gap_y <= 200 AND margin_top >= 0 AND margin_top <= 200
          AND margin_bottom >= 0 AND margin_bottom <= 200 AND margin_left >= 0 AND margin_left <= 200
          AND margin_right >= 0 AND margin_right <= 200)
);
--> statement-breakpoint
CREATE TABLE "printer_profiles" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"owner_account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"offset_x" double precision DEFAULT 0 NOT NULL,
	"offset_y" double precision DEFAULT 0 NOT NULL,
	"scale_x" double precision DEFAULT 100 NOT NULL,
	"scale_y" double precision DEFAULT 100 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" integer DEFAULT 1 NOT NULL,
	"change_seq" bigint,
	CONSTRAINT "printer_profiles_owner_id_uq" UNIQUE("owner_account_id","id"),
	CONSTRAINT "printer_profiles_name_chk" CHECK (char_length(name) BETWEEN 1 AND 80),
	CONSTRAINT "printer_profiles_offset_chk" CHECK (offset_x >= -20 AND offset_x <= 20 AND offset_y >= -20 AND offset_y <= 20),
	CONSTRAINT "printer_profiles_scale_chk" CHECK (scale_x >= 90 AND scale_x <= 110 AND scale_y >= 90 AND scale_y <= 110)
);
--> statement-breakpoint
ALTER TABLE "label_templates" ADD CONSTRAINT "label_templates_owner_account_id_owner_accounts_id_fk" FOREIGN KEY ("owner_account_id") REFERENCES "public"."owner_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "printer_profiles" ADD CONSTRAINT "printer_profiles_owner_account_id_owner_accounts_id_fk" FOREIGN KEY ("owner_account_id") REFERENCES "public"."owner_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "label_templates_owner_idx" ON "label_templates" USING btree ("owner_account_id");--> statement-breakpoint
CREATE INDEX "printer_profiles_owner_idx" ON "printer_profiles" USING btree ("owner_account_id");
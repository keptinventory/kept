CREATE TABLE "label_webhooks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"location_id" uuid NOT NULL,
	"url" text NOT NULL,
	"header_name" text,
	"config_ciphertext" jsonb NOT NULL,
	"key_version" integer NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" integer DEFAULT 1 NOT NULL,
	"change_seq" bigint,
	CONSTRAINT "label_webhooks_location_uq" UNIQUE("location_id"),
	CONSTRAINT "label_webhooks_url_chk" CHECK (char_length(url) BETWEEN 1 AND 500),
	CONSTRAINT "label_webhooks_url_scheme_chk" CHECK (url ~ '^https?://'),
	CONSTRAINT "label_webhooks_header_name_chk" CHECK (header_name IS NULL OR char_length(header_name) BETWEEN 1 AND 100),
	CONSTRAINT "label_webhooks_key_version_chk" CHECK (key_version >= 1)
);
--> statement-breakpoint
ALTER TABLE "label_webhooks" ADD CONSTRAINT "label_webhooks_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE cascade ON UPDATE no action;
CREATE TABLE "progress_media" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"mime" text NOT NULL,
	"bytes" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "progress_media_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "progress_photos" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"change_seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"taken_at" text NOT NULL,
	"date" date NOT NULL,
	"taken_at_source" text NOT NULL,
	"pose" text,
	"media_id" text NOT NULL,
	"thumb_id" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"bytes" integer NOT NULL,
	"purged_at" bigint,
	CONSTRAINT "progress_photos_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "poses" jsonb;--> statement-breakpoint
ALTER TABLE "progress_media" ADD CONSTRAINT "progress_media_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress_photos" ADD CONSTRAINT "progress_photos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "progress_photos_user_id_change_seq_index" ON "progress_photos" USING btree ("user_id","change_seq");--> statement-breakpoint
CREATE INDEX "progress_photos_user_id_date_index" ON "progress_photos" USING btree ("user_id","date");
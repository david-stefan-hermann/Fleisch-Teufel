CREATE TABLE "plan_entries" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"change_seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"date" date NOT NULL,
	"slot" integer NOT NULL,
	"meal_name" text,
	"meal_id" text,
	"items" jsonb,
	"name" text NOT NULL,
	"portions" double precision NOT NULL,
	"position" double precision NOT NULL,
	"logged_at" bigint,
	CONSTRAINT "plan_entries_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "shopping_items" ADD COLUMN "origin" text;--> statement-breakpoint
ALTER TABLE "plan_entries" ADD CONSTRAINT "plan_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plan_entries_user_id_change_seq_index" ON "plan_entries" USING btree ("user_id","change_seq");
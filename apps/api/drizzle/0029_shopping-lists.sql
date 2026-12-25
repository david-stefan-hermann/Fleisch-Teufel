CREATE TABLE "shopping_checks" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"change_seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"item_id" text NOT NULL,
	"done_at" bigint,
	CONSTRAINT "shopping_checks_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "shopping_groups" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"change_seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"list_id" text NOT NULL,
	"name" text NOT NULL,
	"position" double precision NOT NULL,
	CONSTRAINT "shopping_groups_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "shopping_items" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"change_seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"list_id" text NOT NULL,
	"group_id" text,
	"text" text NOT NULL,
	"auto_named" boolean,
	"position" double precision NOT NULL,
	CONSTRAINT "shopping_items_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "shopping_lists" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"change_seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"name" text NOT NULL,
	"position" double precision NOT NULL,
	"purged_at" bigint,
	CONSTRAINT "shopping_lists_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "shopping_photos" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"change_seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"item_id" text NOT NULL,
	"photo_id" text NOT NULL,
	"position" double precision NOT NULL,
	CONSTRAINT "shopping_photos_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "shopping_checks" ADD CONSTRAINT "shopping_checks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shopping_groups" ADD CONSTRAINT "shopping_groups_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shopping_items" ADD CONSTRAINT "shopping_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shopping_lists" ADD CONSTRAINT "shopping_lists_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shopping_photos" ADD CONSTRAINT "shopping_photos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shopping_checks_user_id_change_seq_index" ON "shopping_checks" USING btree ("user_id","change_seq");--> statement-breakpoint
CREATE INDEX "shopping_groups_user_id_change_seq_index" ON "shopping_groups" USING btree ("user_id","change_seq");--> statement-breakpoint
CREATE INDEX "shopping_items_user_id_change_seq_index" ON "shopping_items" USING btree ("user_id","change_seq");--> statement-breakpoint
CREATE INDEX "shopping_lists_user_id_change_seq_index" ON "shopping_lists" USING btree ("user_id","change_seq");--> statement-breakpoint
CREATE INDEX "shopping_photos_user_id_change_seq_index" ON "shopping_photos" USING btree ("user_id","change_seq");
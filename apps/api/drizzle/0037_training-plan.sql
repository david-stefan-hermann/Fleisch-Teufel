CREATE TABLE "training_changes" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"change_seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"session_id" text NOT NULL,
	"kind" text NOT NULL,
	"place" text NOT NULL,
	"label" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"at" bigint NOT NULL,
	"lost" boolean,
	"purged_at" bigint,
	CONSTRAINT "training_changes_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "training_plans" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"change_seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"name" text NOT NULL,
	"units" jsonb NOT NULL,
	"cycle" jsonb NOT NULL,
	"purged_at" bigint,
	CONSTRAINT "training_plans_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "training_rows" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"change_seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"session_id" text NOT NULL,
	"exercise_id" text NOT NULL,
	"name" text NOT NULL,
	"position" double precision NOT NULL,
	"extra" boolean NOT NULL,
	"target" jsonb,
	"added" integer,
	"skipped" boolean NOT NULL,
	"by" jsonb,
	"sets" jsonb NOT NULL,
	"seen" jsonb,
	"marks" jsonb,
	CONSTRAINT "training_rows_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "training_sessions" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"change_seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"plan_id" text NOT NULL,
	"unit_id" text NOT NULL,
	"unit_name" text,
	"date" date NOT NULL,
	"state" text NOT NULL,
	"log" jsonb,
	"base_ms" integer,
	"minutes" integer,
	"logged" boolean,
	"seen" jsonb,
	"marks" jsonb,
	"purged_at" bigint,
	CONSTRAINT "training_sessions_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "exercise_entries" ADD COLUMN "from_plan" jsonb;--> statement-breakpoint
ALTER TABLE "training_changes" ADD CONSTRAINT "training_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_plans" ADD CONSTRAINT "training_plans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_rows" ADD CONSTRAINT "training_rows_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_sessions" ADD CONSTRAINT "training_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "training_changes_user_id_change_seq_index" ON "training_changes" USING btree ("user_id","change_seq");--> statement-breakpoint
CREATE INDEX "training_plans_user_id_change_seq_index" ON "training_plans" USING btree ("user_id","change_seq");--> statement-breakpoint
CREATE INDEX "training_rows_user_id_change_seq_index" ON "training_rows" USING btree ("user_id","change_seq");--> statement-breakpoint
CREATE INDEX "training_sessions_user_id_change_seq_index" ON "training_sessions" USING btree ("user_id","change_seq");